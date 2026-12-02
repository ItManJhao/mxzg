/**
 * 公会副本伤害榜和排名奖励共用的复用行。
 * 根据页面交付的数据展示成员或奖励档位，奖励点击交回所属页面。
 */
import { _decorator, Component, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { SuperContent } from "../../../kernel/framework/ui/SuperContent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import type { GuildDungeonDamageRank, GuildDungeonRankReward, GuildDungeonReward } from "../../../game/protocol/Protocol";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("GuildDungeonRankingCell")
export class GuildDungeonRankingCell extends Component {
    /** 前三名使用的金、银、铜名次旗。 */
    @property([SpriteFrame]) private badges: SpriteFrame[] = [];
    /** 普通伤害榜成员使用原版浅色花纹底框。 */
    @property(Node) private memberBackdrop: Node | null = null;
    /** 本人排名无论是否上榜均使用黄色底框。 */
    @property(Node) private personalBackdrop: Node | null = null;
    /** 公会副本排名奖励的独立底框。 */
    @property(Node) private tierBackdrop: Node | null = null;
    /** 世界首领复用奖励行时显示其原有底框。 */
    @property(Node) private worldTierBackdrop: Node | null = null;
    /** 渲染前三名旗帜，榜外和普通名次用数字标签。 */
    @property(Sprite) private badge: Sprite | null = null;
    /** 普通名次、奖励区间和未上榜状态的文本。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 伤害榜成员头像区，奖励档隐藏。 */
    @property(Node) private avatarNode: Node | null = null;
    /** 用服务端角色头像编号加载的头像图层。 */
    @property(Sprite) private avatar: Sprite | null = null;
    /** 伤害榜成员真实昵称。 */
    @property(Label) private nickname: Label | null = null;
    /** 伤害榜成员战斗时对应的角色等级。 */
    @property(Label) private level: Label | null = null;
    /** 伤害榜累计有效伤害值。 */
    @property(Label) private damage: Label | null = null;
    /** 由策划档位决定的奖励物品格。 */
    @property(SuperScroll) private rewards: SuperScroll | null = null;
    /** 奖励列表仅初次使用时绑定一次。 */
    private rewardsBound = false;
    /** 首次绑定时保存预制体奖励视口的宽度、横向位置和原左边距，复用时以此恢复。 */
    private rewardStrip: { width: number; x: number; paddingLeft: number } | null = null;
    /** 当前展示档位的奖励详情回调，复用或销毁时替换。 */
    private inspect: ((reward: GuildDungeonReward) => void) | null = null;

    /** 用权威角色和伤害填充复用行，并高亮本人在榜内及固定区的名次。 */
    public paintMember(row: GuildDungeonDamageRank, personal: boolean): void {
        this.paintRank(row.rank || null, row.rank ? String(row.rank) : "未上榜");
        this.memberBackdrop!.active = !personal;
        this.personalBackdrop!.active = personal;
        this.tierBackdrop!.active = false;
        this.worldTierBackdrop!.active = false;
        this.avatarNode!.active = true;
        this.nickname!.node.active = true;
        this.level!.node.active = true;
        this.damage!.node.active = true;
        this.rewards!.node.active = false;
        this.inspect = null;
        this.nickname!.string = row.nickname;
        this.level!.string = `Lv.${row.level}`;
        this.damage!.string = String(row.damage);
        GlobalRes.setSprite(this.avatar!.node, [GameAssetPathUtils.head(row.avatarId) ?? "hero/ui/head-icon_0", "hero/ui/head-icon_0"]);
    }

    /** 选用相应玩法奖励底框。世界首领奖品按配置顺序，公会副本从右往左按配置填充。 */
    public paintRewards(tier: GuildDungeonRankReward, inspect: (reward: GuildDungeonReward) => void,
        useConfigOrder = false): void {
        this.bindRewards();
        const single = tier.first === tier.last;
        this.paintRank(single ? tier.first : null, single ? String(tier.first) : `${tier.first}-${tier.last}`);
        this.memberBackdrop!.active = false;
        this.personalBackdrop!.active = false;
        this.tierBackdrop!.active = !useConfigOrder;
        this.worldTierBackdrop!.active = useConfigOrder;
        this.avatarNode!.active = false;
        this.nickname!.node.active = false;
        this.level!.node.active = false;
        this.damage!.node.active = false;
        this.rewards!.node.active = true;
        this.inspect = inspect;
        this.fitRewardStrip(tier.rewards.length, useConfigOrder);
        this.rewards!.list.setData(useConfigOrder ? tier.rewards : Array.from(tier.rewards).reverse());
        this.rewards!.toStart();
    }

    /** 销毁复用格时解除内层事件并释放详情回调。 */
    protected onDestroy(): void {
        if (this.rewardsBound && this.rewards?.content?.isValid) {
            this.rewards.list.node.targetOff(this);
        }
        this.inspect = null;
    }

    /** 使用前三旗帜或普通文本绘制当前排名。 */
    private paintRank(rank: number | null, text: string): void {
        const frame = rank ? this.badges[rank - 1] : null;
        this.badge!.node.active = !!frame;
        this.badge!.spriteFrame = frame ?? null;
        this.rankLabel!.node.active = !frame;
        this.rankLabel!.string = text;
    }

    /** 记住预制体尺寸并建立内层奖励列表的绘制和选择事件。 */
    private bindRewards(): void {
        if (this.rewardsBound) {
            return;
        }
        const list = this.rewards!;
        list.validateBindings();
        this.rewardStrip = {
            width: list.content!.parent!.getComponent(UITransform)!.width,
            x: list.node.position.x,
            paddingLeft: list.list.paddingLeft,
        };
        list.list.node.on(SuperContent.RENDER_ITEM, this.paintItem, this);
        list.list.node.on(SuperContent.SELECT_ITEM, this.openItem, this);
        this.rewardsBound = true;
    }

    /** 取原视口可容纳的格数，额外宽度向左延伸，短行由列表边距补齐。 */
    private fitRewardStrip(count: number, alignRight: boolean): void {
        const scroll = this.rewards!;
        const list = scroll.list;
        const initial = this.rewardStrip!;
        const host = scroll.node.getComponent(UITransform)!;
        const view = scroll.content!.parent!.getComponent(UITransform)!;
        const stride = list.explicitCellSize.width + list.spacingX;
        const columns = Math.floor((initial.width - initial.paddingLeft - list.paddingRight + list.spacingX) / stride);
        const extra = alignRight ? Math.max(0, count - columns) * stride : 0;
        const leading = alignRight ? Math.max(0, columns - count) * stride : 0;
        host.width = initial.width + extra;
        view.width = host.width;
        const { y, z } = scroll.node.position;
        scroll.node.setPosition(initial.x - extra * (1 - host.anchorX) * scroll.node.scale.x, y, z);
        list.paddingLeft = initial.paddingLeft + leading;
    }

    /** 复用常规物品格渲染服务器奖品编号和数量。 */
    private paintItem(node: Node, reward: GuildDungeonReward): void {
        node.getComponent(BagItemView)!.show(reward, false, BagItemCatalog.face(reward.itemId, reward.quantity));
    }

    /** 仅转交当前奖励档位的查看物品动作。 */
    private openItem(reward: GuildDungeonReward): void {
        this.inspect?.(reward);
    }
}
