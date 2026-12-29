/** 英雄详情设置。保护与分享使用当前实例，评价只按英雄模板打开本服列表。 */
import { _decorator, Button, UITransform } from "cc";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { HeroFashionView } from "../../fashion/ui/HeroFashionView";
import { HeroFashionUtils } from "../../fashion/utils/HeroFashionUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroCommentController } from "../HeroCommentController";
import { HeroRosterController } from "../HeroRosterController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroEvent } from "../utils/HeroEvent";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";

const { ccclass, property } = _decorator;

interface HeroSettingsArgs {
    readonly heroId: string;
}

@UIRegistry.view({
    id: "hero-settings-dialog",
    prefab: "bundles/module/hero/prefabs/HeroSettingsDialog",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroSettingsDialog")
export class HeroSettingsDialog extends BaseView<HeroSettingsArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(UIButton) private lockButton!: UIButton;
    @property(I18nText) private lockText!: I18nText;
    @property(I18nText) private status!: I18nText;
    @property(Button) private fashionButton!: Button;
    @property(Button) private shareButton!: Button;
    @property(Button) private commentButton!: Button;

    /** 绑定当前实例。名册移除英雄时一并收起菜单。 */
    public onOpen({ heroId }: HeroSettingsArgs): void {
        this.bindPanelScale(this.panel, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        const current = () => HeroRosterModel.instance.snapshot.heroes.find(row => row.id === heroId);
        const refresh = () => {
            const hero = current();
            if (!hero) {
                this.close();
                return;
            }
            this.fashionButton.node.active = HeroFashionUtils.forTemplate(hero.templateId).length > 0;
            this.lockButton.setDisabled(hero.locked === undefined);
            this.lockText.setKey(hero.locked ? "hero.detail.unlock" : "hero.detail.lock");
            this.status.setKey(hero.locked === undefined ? "hero.detail.lockSync"
                : hero.locked ? "hero.detail.currentlyLocked" : "hero.detail.willProtect");
        };
        this.onEvent(HeroRosterEvent.Updated, refresh);
        this.onClick(this.lockButton.node, () => {
            const hero = current();
            if (hero?.locked !== undefined) {
                HeroRosterController.instance.setLocked(hero.id, !hero.locked);
                this.close();
            }
        });
        this.onClick(this.fashionButton, () => {
            this.close();
            void GlobalUI.instance.open(HeroFashionView, { heroId }).catch(() => {});
        });
        this.onClick(this.shareButton, () => {
            GlobalEvent.instance.emit(HeroEvent.ShareRequested, { heroId, accepted: () => this.close() });
        });
        this.onClick(this.commentButton, () => {
            const hero = current();
            if (hero && HeroCommentController.instance.open(hero.templateId)) {
                this.close();
            }
        });
        refresh();
    }
}
