/** 英雄遣散确认窗。读取当前选择与返还预览，成功回执到达时关闭自身。 */
import { _decorator, Button, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { AltarController } from "../AltarController";
import type { AltarConfirmArgs } from "../data/AltarData";
import { AltarEvent } from "../utils/AltarEvent";
import { AltarItemCell } from "./AltarItemCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "altar-confirm",
    prefab: "bundles/module/altar/prefabs/AltarConfirmView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("AltarConfirmView")
export class AltarConfirmView extends BaseView<AltarConfirmArgs> {
    @property(UITransform) private _panel!: UITransform;
    @property(RewardStrip) private _rewards!: RewardStrip;
    @property(Button) private _close!: Button;
    @property(Button) private _confirm!: Button;
    @property(UIStateSwitch) private _warning!: UIStateSwitch;
    /** 当前窗口已提交的持久请求号，断线重试仍对应同一笔交易。 */
    private submittedRequestId: string | null = null;

    /** 打开时冻结本次选择，在资产变化或回执派发后更新当前交易预览。 */
    public onOpen(args?: AltarConfirmArgs): void {
        if (!args?.heroIds.length) {
            this.close();
            return;
        }
        const controller = AltarController.instance;
        this.submittedRequestId = null;
        this.bindPanelScale(this._panel, 0.97, 0.90);
        this.onClick(this._close, this.close);
        this.onClick(this._confirm, () => {
            if (controller.sacrifice(args.heroIds)) {
                this.submittedRequestId = controller.sacrificeRequestId;
            }
        });
        this.onEvent(AltarEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.onEvent(AltarEvent.Sacrificed, receipt => {
            if (receipt.requestId === this.submittedRequestId) {
                this.close();
            }
        });
        this.render();
    }

    /** 按提交前现有的角色、名册、背包和 VIP 状态绘制。 */
    private render(): void {
        const heroIds = this.args!.heroIds;
        const controller = AltarController.instance;
        if (this.submittedRequestId && controller.busy) {
            this._confirm.interactable = false;
            return;
        }
        const chosen = controller.candidates().filter(row => heroIds.includes(row.hero.id));
        const allowed = chosen.length === heroIds.length && chosen.every(row => !row.blocked)
            && chosen.length < controller.rosterCount && controller.protectionReady;
        this._warning.setState(chosen.some(row => row.hero.star >= 5) ? "highStar" : "normal");
        this._confirm.interactable = allowed && !controller.busy;
        this._rewards.configure(controller.previewSacrifice(heroIds), undefined,
            (node, row) => node.getComponent(AltarItemCell)!.render(row));
    }
}
