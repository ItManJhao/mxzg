/**
 * 公会战成员布阵详情，显示已提交的角色资料和固定九宫阵位。
 * 读取公会战控制器核验后的冻结快照，不访问对手阵容或当前英雄库存。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GuildWarMemberDetailArgs } from "../data/GuildViewData";
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { GoddessPresentationUtils } from "../../goddess/utils/GoddessPresentationUtils";
import { FormationSlotView } from "../../hero/ui/FormationSlotView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { GuildWarMemberFormation } from "../../../game/protocol/Protocol";
import { GuildModel } from "../GuildModel";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-war-member-detail",
    prefab: "bundles/module/guild/prefabs/GuildWarMemberDetailView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildWarMemberDetailView")
export class GuildWarMemberDetailView extends BaseView<GuildWarMemberDetailArgs> {
    /** 按原角色资料页宽高适配的纸面。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭阵容详情并回到己方队列。 */
    @property(Button) private closeButton: Button | null = null;
    /** 有权限且完整快照到达后展示的角色、路线和阵位集合。 */
    @property(Node) private details: Node | null = null;
    /** 资料尚在读取或不再可查看时的提示。 */
    @property(Label) private status: Label | null = null;
    /** 服务端冻结角色头像。 */
    @property(Node) private face: Node | null = null;
    /** 服务端冻结角色头像边框。 */
    @property(Node) private frame: Node | null = null;
    /** 提交阵容时的角色等级。 */
    @property(Label) private level: Label | null = null;
    /** 当前查看对象的角色名及区服。 */
    @property(Label) private nickname: Label | null = null;
    /** 本会名称，和地图中的己方一致。 */
    @property(Label) private guild: Label | null = null;
    /** 保存后的路线和实际出战次序。 */
    @property(Label) private road: Label | null = null;
    /** 提交阵容时冻结的队伍战力。 */
    @property(Label) private power: Label | null = null;
    /** 阵型图标依冻结阵型加载。 */
    @property(Sprite) private matrix: Sprite | null = null;
    /** 对应旧版编号 1～9 的固定站位，九号为助阵。 */
    @property([FormationSlotView]) private slots: FormationSlotView[] = [];
    /** 只有该队实际提交女神时才显示独立冻结槽。 */
    @property(Node) private goddessSlot: Node | null = null;
    /** 对应该次报名冻结的女神外观。 */
    @property(Sprite) private goddessPortrait: Sprite | null = null;
    /** 展示报名时的女神名称和等级。 */
    @property(Label) private goddessCaption: Label | null = null;
    /** 页面关闭后停止对队伍更新的响应。 */
    private opened = false;
    /** 已绘制快照引用，更新或关页时失效。 */
    private painted: GuildWarMemberFormation | null = null;

    /** 校验站位和女神槽绑定，接收唯一模型的阵容更新。 */
    public onOpen(args?: GuildWarMemberDetailArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.details || !this.status || !this.face || !this.frame
            || !this.level || !this.nickname || !this.guild || !this.road || !this.power || !this.matrix
            || !this.goddessSlot || !this.goddessPortrait || !this.goddessCaption
            || this.slots.length !== 9 || new Set(this.slots.map(slot => slot.position)).size !== 9) {
            throw new Error("公会战阵容详情预制体或查看参数不完整");
        }
        this.slots.forEach(slot => slot.validateBindings());
        this.opened = true;
        const close = this.closeButton.node;
        this.onClick(close, this.close);
        this.onEvent(GuildEvent.WarUpdated, this.render);
        this.bindPanelScale(this.panel!, 0.94, 0.75);
        this.fitPanelScale(this.panel!, 0.94, 0.75);
        GuildWarController.instance.readMemberDetail(args.roleId);
        this.render();
    }

    /** 关闭后停止接受此成员的阵容读取结果。 */
    public onClose(): void {
        this.opened = false;
        this.painted = null;
        if (this.args) {
            GuildWarController.instance.closeMemberDetail(this.args.roleId);
        }
    }

    /** 已提交信息更新后绘制资料、静态阵位和冻结女神。 */
    private render(): void {
        if (!this.opened) {
            return;
        }
        const detail = GuildWarModel.instance.memberDetail(this.args!.roleId);
        this.details!.active = !!detail;
        this.status!.node.active = !detail;
        if (!detail || detail === this.painted) {
            this.painted = detail;
            return;
        }
        this.painted = detail;
        RolePortraitUtils.paint(this.face, this.frame, detail.avatarId, detail.frameId);
        this.level!.string = String(detail.level);
        this.nickname!.string = detail.serverId ? `[${detail.serverId}] ${detail.nickname}` : detail.nickname;
        this.guild!.string = GuildModel.instance.snapshot?.guild?.name ?? "";
        const road = [GlobalI18n.instance.t("guild.leftRoad"), GlobalI18n.instance.t("guild.middleRoad"), GlobalI18n.instance.t("guild.rightRoad")][detail.road - 1];
        this.road!.string = GlobalI18n.instance.t("guild.memberOrder", road, detail.sort);
        this.power!.string = LocalizedNumberUtils.formatCompact(detail.power);
        GlobalRes.setSprite(this.matrix!.node, GameAssetPathUtils.ui("hero", "hero-select_spr-matrix-2-" + detail.formationId),
            () => this.opened && this.painted === detail);
        const heroes = new Map(detail.heroes.map(hero => [hero.position, hero]));
        const goddess = detail.goddess;
        this.goddessSlot!.active = !!goddess;
        if (goddess) {
            this.goddessCaption!.string = `${GoddessPresentationUtils.displayName(goddess.type)}\nLv.${goddess.level}`;
            const skin = GoddessPresentationUtils.skinType(goddess.type, goddess.skin);
            GlobalRes.setSprite(this.goddessPortrait!.node, GameAssetPathUtils.portrait(skin),
                () => this.opened && this.painted === detail);
        }
        this.slots.forEach(slot => {
            const hero = heroes.get(slot.position);
            slot.show(true, true, hero ? {
                face: GameAssetPathUtils.portrait(hero.portraitIconId) ?? HeroCatalog.find(hero.templateId)?.icon ?? null,
                stars: hero.star,
                level: hero.level,
            } : null, slot.position === 9 ? GlobalI18n.instance.t("guild.support") : "");
        });
    }
}
