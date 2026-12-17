/** 秘境商城彩虹灵石来源窗。积天入口随留存快照显隐，前往时由福利壳选择可见页签。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { SecretShopSourceArgs } from "../data/SecretShopData";
import { RetentionModel } from "../RetentionModel";
import { RetentionEvent } from "../utils/RetentionEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "secret-shop-source",
    prefab: "bundles/module/commerce/prefabs/SecretShopSourceView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SecretShopSourceView")
export class SecretShopSourceView extends BaseView<SecretShopSourceArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private goButton!: Button;
    @property(I18nText) private unlockHint!: I18nText;

    private opened = false;

    /** 福利快照可能晚于弹窗就绪，显示期内始终按最新页签状态绘制。 */
    public onOpen(args: SecretShopSourceArgs): void {
        super.onOpen(args);
        if (!this.opened) {
            this.opened = true;
            this.bindPanelScale(this.panel, 0.97, 0.91);
            this.onClick(this.closeButton, this.close);
            this.onClick(this.goButton, this.go);
            this.onEvent(RetentionEvent.Changed, this.createRefreshListener(this.render));
        }
        this.render();
    }

    /** 关窗后由基类解绑按钮及留存监听。 */
    public onClose(): void {
        this.opened = false;
    }

    private render(): void {
        const state = RetentionModel.instance.state;
        const canGo = !!(state?.rechargeDaysLow.visible || state?.rechargeDaysHigh.visible);
        this.goButton.node.active = canGo;
        this.unlockHint.node.active = !canGo;
        if (!canGo) {
            this.unlockHint.setKey("commerce.secretShop.source.unlock", state?.rechargeDaysLow.requiredLevel ?? 6);
        }
    }

    /** 先关来源窗，再由福利壳按当前可见性切换低档或高档。 */
    private go(): void {
        const navigate = this.args!.goToRetention;
        if (this.opened && this.goButton.node.active) {
            this.close();
            navigate();
        }
    }
}
