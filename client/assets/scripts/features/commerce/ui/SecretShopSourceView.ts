/** 秘境商城彩虹灵石来源窗。两条积天入口随各自的留存快照独立开关。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { RetentionModuleState } from "../data/RetentionData";
import type { SecretShopSourceArgs, SecretShopTrack } from "../data/SecretShopData";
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
    @property(Button) private highButton!: Button;
    @property(I18nText) private highHint!: I18nText;

    private opened = false;

    /** 福利快照可能晚于弹窗就绪，显示期内始终按最新页签状态绘制。 */
    public onOpen(args: SecretShopSourceArgs): void {
        super.onOpen(args);
        if (!this.opened) {
            this.opened = true;
            this.bindPanelScale(this.panel, 0.97, 0.91);
            this.onClick(this.closeButton, this.close);
            this.onClick(this.goButton, () => this.go("rechargeDaysLow"));
            this.onClick(this.highButton, () => this.go("rechargeDaysHigh"));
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
        this.showSource(this.goButton, this.unlockHint, state?.rechargeDaysLow, 6);
        this.showSource(this.highButton, this.highHint, state?.rechargeDaysHigh, 13);
    }

    private showSource(button: Button, hint: I18nText, track: RetentionModuleState | undefined, level: number): void {
        button.node.active = !!track?.visible;
        hint.node.active = !track?.visible;
        if (hint.node.active) {
            hint.setKey("commerce.secretShop.source.unlock", track?.requiredLevel ?? level);
        }
    }

    private go(track: SecretShopTrack): void {
        if (this.opened && RetentionModel.instance.state?.[track].visible) {
            const navigate = this.args!.goToRetention;
            this.close();
            navigate(track);
        }
    }
}
