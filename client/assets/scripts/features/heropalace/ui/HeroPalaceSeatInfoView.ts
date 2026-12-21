/** 殿堂席位名片。只展示主界面传入的上榜快照，头像和头像框沿用角色资料的资源映射。 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { HeroPalaceSeat } from "../data/HeroPalaceData";

const { ccclass, property } = _decorator;

interface HeroPalaceSeatInfoArgs {
    readonly seat: HeroPalaceSeat;
}

@UIRegistry.view({
    id: "heroPalaceSeatInfo",
    prefab: "bundles/module/heropalace/prefabs/HeroPalaceSeatInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroPalaceSeatInfoView")
export class HeroPalaceSeatInfoView extends BaseView<HeroPalaceSeatInfoArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Node) private face!: Node;
    @property(Node) private border!: Node;
    @property(Label) private playerName!: Label;
    @property(I18nText) private level!: I18nText;
    @property(Label) private power!: Label;
    @property(I18nText) private rank!: I18nText;
    @property(Sprite) private crown!: Sprite;
    @property([SpriteFrame]) private crowns: SpriteFrame[] = [];

    /** 首次显示时接管母版关闭按钮，关闭后由基类解除监听。 */
    public onBind(): void {
        this.bindPanelScale(this.panel, 0.94, 0.94);
        this.onClick(this.closeButton, this.close);
    }

    /** 沿用席位快照中的真实名次与主力战力，不请求其他角色的资料。 */
    public onOpen({ seat }: HeroPalaceSeatInfoArgs): void {
        RolePortraitUtils.paint(this.face, this.border, seat.headId, seat.borderId);
        this.playerName.string = seat.name;
        this.level.setKey("ranking.level", seat.level);
        this.power.string = String(seat.power);
        this.rank.setKey("heroPalace.seatRank", seat.rankNo);
        this.crown.spriteFrame = this.crowns[seat.rankNo - 1];
    }
}
