/** 共鸣选将弹窗。选择依据为实例 ID，外部资产变化时按原槽与最新候选重新核对。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { Protocol } from "../../../game/protocol/Protocol";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { MagicCubeController } from "../MagicCubeController";
import { MagicCubeEvent } from "../utils/MagicCubeEvent";
import { MagicCubeUtils } from "../utils/MagicCubeUtils";
import { MagicCubeCell } from "./MagicCubeCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "magic-cube-select",
    prefab: "bundles/module/magiccube/prefabs/MagicCubeSelectView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("MagicCubeSelectView")
export class MagicCubeSelectView extends BaseView<{ slotIndex: number }> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private cancelButton!: Button;
    @property(UIButton) private confirmButton!: UIButton;
    @property(SuperScroll) private board!: SuperScroll;
    @property(Node) private empty!: Node;
    private readonly controller = MagicCubeController.instance;
    private chosen = "";

    /** 只在放入成功后主动收起，失败时保留合法选择。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.93);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.cancelButton, this.close);
        this.onClick(this.confirmButton.node, () => {
            if (this.chosen) {
                this.controller.place(this.args!.slotIndex, this.chosen);
            }
        });
        this.bindScroll<OwnedHeroData>(this.board, (node, hero) => {
            node.getComponent(MagicCubeCell)!.showChoice(hero, this.chosen === hero.id);
        }, hero => {
            this.chosen = hero.id;
            this.board.list.refreshVisible(true);
            this.confirmButton.setDisabled(false);
        });
        this.onEvent(MagicCubeEvent.UPDATED, this.render);
        this.onEvent(MagicCubeEvent.SETTLED, operation => {
            if (operation === Protocol.MAGIC_CUBE_PLACE) {
                this.close();
            }
        });
        this.render();
    }

    private render(): void {
        const state = this.controller.model.state;
        const slot = state?.slots[this.args!.slotIndex - 1];
        if (state && (!MagicCubeUtils.active(state) || !slot || slot.heroId)) {
            this.close();
            return;
        }
        const rows = this.controller.candidates();
        if (!rows.some(hero => hero.id === this.chosen)) {
            this.chosen = "";
        }
        this.board.list.setData(rows);
        this.empty.active = rows.length === 0;
        this.confirmButton.setDisabled(!this.chosen || this.controller.busy);
    }
}
