/**
 * 公会战三路队列卡片，同时用在跟随拖动的预制体挂点。
 * 代表英雄、队伍战力和顺序均来自已确认的本轮快照，拖动交给窗口处理。
 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { _decorator, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { HeroIconCellView } from "../../hero/ui/HeroIconCellView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { GuildWarRoadMember } from "../../../game/protocol/Protocol";

const { ccclass, property } = _decorator;

@ccclass("GuildWarLineupCell")
export class GuildWarLineupCell extends Component {
    /** 卡片左上角的本路线出战序号。 */
    @property(Label) private orderLabel: Label | null = null;
    /** 区分左路、中路和右路的序号底图。 */
    @property(Sprite) private roadBadge: Sprite | null = null;
    /** 序号背景依次对应左、中、右路；预制体绑定实际素材。 */
    @property([SpriteFrame]) private roadBadgeFrames: SpriteFrame[] = [];
    /** 服务端已确认的角色昵称。 */
    @property(Label) private nameLabel: Label | null = null;
    /** 当前已提交公会战阵容的战力。 */
    @property(Label) private powerLabel: Label | null = null;
    /** 本人卡的高亮背景，复用到其他成员时隐藏。 */
    @property(Node) private ownBackground: Node | null = null;
    /** 代表英雄，沿用英雄格的品质和星级规则。 */
    @property(HeroIconCellView) private heroIcon: HeroIconCellView | null = null;
    /** 复用格当前绑定的成员，尚未渲染时为空；用于命中拖动和目标位置。 */
    private boundTeam: GuildWarRoadMember | null = null;

    /** 返回当前显示队伍；调用者只从可见卡片读取。 */
    public get team(): GuildWarRoadMember | null {
        return this.boundTeam;
    }

    /** 同步卡片轮次数据和本人标记，并通过英雄格加载代表英雄。 */
    public render(team: GuildWarRoadMember, own: boolean): void {
        this.boundTeam = team;
        this.orderLabel!.string = String(team.sort);
        this.roadBadge!.spriteFrame = this.roadBadgeFrames[team.road - 1];
        this.nameLabel!.string = team.nickname;
        this.powerLabel!.string = LocalizedNumberUtils.formatCompact(team.power);
        this.ownBackground!.active = own;
        const hero = HeroCatalog.find(team.templateId);
        this.heroIcon!.node.active = !!hero;
        if (hero) {
            this.heroIcon!.show({
                kind: "catalog",
                name: hero.name,
                showName: false,
                face: hero.icon,
                elem: hero.elem,
                level: team.heroLevel,
                stars: team.star,
                locked: false,
                deployed: false,
            });
            this.heroIcon!.button!.enabled = false;
        }
    }

    /** 检查列表卡与拖动卡都会用到的静态预制体挂点。 */
    public validateBindings(): void {
        if (!this.orderLabel || !this.roadBadge || this.roadBadgeFrames.length !== 3
            || !this.nameLabel || !this.powerLabel || !this.ownBackground || !this.heroIcon) {
            throw new Error("公会战队伍卡片预制体绑定不完整");
        }
        this.heroIcon.validateBindings();
    }
}
