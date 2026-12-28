/** 聊天分享只读镜像。只消费本次详情，不查询发送者现有名册或本地同名英雄。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroPortraitDisplayUtils } from "../../hero/utils/HeroPortraitDisplayUtils";
import { VideoController } from "../VideoController";
import { HeroShareDisplayUtils } from "../utils/HeroShareDisplayUtils";
import { VideoEvent } from "../utils/VideoEvent";
import { HeroShareCell } from "./HeroShareCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-share-detail",
    prefab: "bundles/module/video/prefabs/HeroShareDetailView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroShareDetailView")
export class HeroShareDetailView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private sender!: I18nText;
    @property(Node) private face!: Node;
    @property(Node) private rim!: Node;
    @property(I18nText) private identity!: I18nText;
    @property(I18nText) private growth!: I18nText;
    @property(I18nText) private power!: I18nText;
    @property([I18nText]) private stats: I18nText[] = [];
    @property([Button]) private tabs: Button[] = [];
    @property([Node]) private selected: Node[] = [];
    @property(SuperScroll) private rows!: SuperScroll;
    private tab = 0;

    /** 身份变化、退会或分享失效时收起旧镜像。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        this.onEvent(VideoEvent.INVALID, this.close);
        this.onEvent(VideoEvent.CHANGED, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.tabs.forEach((button, i) => this.onClick(button, () => {
            this.tab = i;
            this.render();
            this.rows.scrollToTop();
        }));
        this.render();
    }

    /** 关窗释放详情。下次查看由服务端重新核对可见性。 */
    public onClose(): void {
        VideoController.instance.clearDetail();
    }

    /** 昵称来自对应的聊天卡片，属性与技能均采用同一份镜像。 */
    private render(): void {
        const detail = VideoController.instance.model.detail;
        if (!detail) {
            this.close();
            return;
        }
        const { hero } = detail;
        const config = ProjectConfigStore.instance;
        const template = config.getConfig(GlobalConfig.HeroType, hero.templateId);
        const name = config.getConfig(GlobalConfig.Language, hero.templateId)?.value ?? String(hero.templateId);
        this.sender.setKey("video.detail.sender", detail.senderName);
        GlobalRes.setSprite(this.rim, GameAssetPathUtils.qualityFrame(Math.min(6, hero.star)));
        GlobalRes.setSprite(this.face, HeroPortraitDisplayUtils.faces(hero.fashionId, GameAssetPathUtils.hero(template?.item_id ?? 0)));
        this.identity.setKey("video.detail.identity", name, hero.star, hero.level);
        const evolution = hero.evolution;
        const form = evolution?.type ? GlobalI18n.instance.t("video.detail.evolved", evolution.type, evolution.level)
            : GlobalI18n.instance.t("video.detail.original");
        this.growth.setKey("video.detail.growth", hero.stage ?? "—", form);
        this.power.setKey("video.detail.power", hero.panelStats?.power ?? "—");
        HeroShareDisplayUtils.stats(detail).forEach((label, i) => this.stats[i].setKey("video.detail.text", label));
        this.selected.forEach((node, i) => node.active = i === this.tab);
        const rows = this.tab === 0 ? HeroShareDisplayUtils.abilities(detail) : HeroShareDisplayUtils.equipment(detail);
        this.rows.list.setData(rows, (node, row) => node.getComponent(HeroShareCell)!.show(row));
    }
}
