/** 祭坛货币获取途径窗。展示统一背包余额，前往动作沿父页链返回祭坛遣散页签。 */
import { _decorator, Button, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { AltarController } from "../AltarController";
import type { AltarSourceGuideArgs } from "../data/AltarData";
import { AltarEvent } from "../utils/AltarEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "altar-source-guide",
    prefab: "bundles/module/altar/prefabs/AltarSourceGuideView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("AltarSourceGuideView")
export class AltarSourceGuideView extends BaseView<AltarSourceGuideArgs> {
    @property(UITransform) private _panel!: UITransform;
    @property(Label) private _balance!: Label;
    @property(Button) private _close!: Button;
    @property(Button) private _go!: Button;

    /** 余额随本次打开期间的统一背包快照更新。 */
    public onOpen(args?: AltarSourceGuideArgs): void {
        this.bindPanelScale(this._panel, 0.97, 0.90);
        this.onClick(this._close, this.close);
        this.onClick(this._go, () => {
            this.close();
            args?.onNavigate();
        });
        this.onEvent(AltarEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
    }

    /** 货币数量只从当前角色资产读取。 */
    private render(): void {
        this._balance.string = GlobalI18n.instance.t("altar.owned", AltarController.instance.balance(this.args!.itemId));
    }
}
