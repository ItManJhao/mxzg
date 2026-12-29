/** 重生英雄单选窗。候选资格来自祭坛控制器，单选草稿在确认后交还主窗。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { AltarController } from "../AltarController";
import type { AltarCandidateData, AltarRebornPickerArgs } from "../data/AltarData";
import { AltarEvent } from "../utils/AltarEvent";
import { AltarHeroCell } from "./AltarHeroCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "altar-reborn-picker",
    prefab: "bundles/module/altar/prefabs/AltarRebornPickerView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("AltarRebornPickerView")
export class AltarRebornPickerView extends BaseView<AltarRebornPickerArgs> {
    @property(UITransform) private _panel!: UITransform;
    @property(SuperScroll) private _heroes!: SuperScroll;
    @property(Button) private _close!: Button;
    @property(Button) private _confirm!: Button;
    @property(UIStateSwitch) private _listState!: UIStateSwitch;
    private selected: string | null = null;

    /** 登记本次候选列表与单选回调，旧草稿不会跨开窗复用。 */
    public onOpen(args?: AltarRebornPickerArgs): void {
        this.selected = args?.selectedHeroId ?? null;
        this.bindPanelScale(this._panel, 0.97, 0.90);
        this.bindScroll(this._heroes, this.renderHero, this.select);
        this.onEvent(AltarEvent.Updated, this.render);
        this.onClick(this._close, this.close);
        this.onClick(this._confirm, this.confirm);
        this.render();
    }

    /** 后到名册变更可以撤销失效的选择。 */
    private render(): void {
        const controller = AltarController.instance;
        const rows = controller.rebornCandidates();
        if (controller.rosterCount <= 1 || !rows.some(row => row.hero.id === this.selected && !row.blocked)) {
            this.selected = null;
        }
        this._listState.setState(rows.length ? "ready" : controller.protectionReady ? "empty" : "loading");
        this._heroes.list.setData(rows);
        this._confirm.interactable = !!this.selected && controller.protectionReady && !controller.busy;
    }

    /** 已锁定或占用的候选格保留状态提示，禁止选择。 */
    private renderHero(node: Node, row: AltarCandidateData): void {
        const controller = AltarController.instance;
        node.getComponent(AltarHeroCell)!.render(row, row.hero.id === this.selected,
            controller.protectionReady && !controller.busy && controller.rosterCount > 1);
    }

    /** 切换到当前候选英雄，选择持久 ID 供主窗读最新配置。 */
    private select(row: AltarCandidateData): void {
        if (AltarHeroCell.canSelect(row)) {
            this.selected = row.hero.id;
            this._heroes.list.refreshVisible(true);
            this._confirm.interactable = true;
        }
    }

    /** 子窗关闭后才交付本次选择，网络操作由祭坛主窗触发。 */
    private confirm(): void {
        const selected = this.selected;
        const onPick = this.args?.onPick;
        if (selected && onPick) {
            this.close();
            onPick(selected);
        }
    }
}
