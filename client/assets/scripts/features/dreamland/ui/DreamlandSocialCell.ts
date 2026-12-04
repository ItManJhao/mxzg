/** 梦境社交列表的通用行。头像、奖励与操作使用预制体既有挂点，行复用时解除旧点击意图。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { DreamlandSocialRow } from "../data/DreamlandViewData";
import { _decorator, Button, Component, Label, Node } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardStrip } from "../../common/ui/RewardStrip";

const { ccclass, property } = _decorator;

@ccclass("DreamlandSocialCell")
export class DreamlandSocialCell extends Component {
    /** 排名、楼层奖励档位或英雄名。 */
    @property(Label) private title: Label | null = null;
    /** 楼层、战力或者派遣角色信息。 */
    @property(Label) private detail: Label | null = null;
    /** 排名行的玩家画像容器。 */
    @property(Node) private portrait: Node | null = null;
    /** 玩家头像载入目标。 */
    @property(Node) private face: Node | null = null;
    /** 玩家头像框载入目标。 */
    @property(Node) private border: Node | null = null;
    /** 派遣英雄头像载入目标。 */
    @property(Node) private heroIcon: Node | null = null;
    /** 排行位置显示在头像下方。 */
    @property(Label) private marker: Label | null = null;
    /** 奖励按服务器配置顺序使用固定图标槽。 */
    @property([Node]) private rewardSlots: Node[] = [];
    /** 由公共奖励条控制既有格子的显示和回收。 */
    @property(RewardStrip) private rewards!: RewardStrip;
    /** 背包品质框对应奖励图标槽。 */
    @property([Node]) private rewardFrames: Node[] = [];
    /** 奖励道具图片对应奖励图标槽。 */
    @property([Node]) private rewardIcons: Node[] = [];
    /** 奖励的实际发送数量。 */
    @property([Label]) private rewardCounts: Label[] = [];
    /** 可执行的派遣或借用操作。 */
    @property(Button) private actionButton: Button | null = null;
    /** 操作及限制状态的简短说明。 */
    @property(Label) private actionLabel: Label | null = null;
    /** 行每次复用均替换数据，迟到图片与点击据此辨别当前行。 */
    private row: DreamlandSocialRow | null = null;
    private stopAction?: () => void;

    /** 首次初始化只绑定一次操作入口。 */
    protected onLoad(): void {
        this.stopAction = UIButton.bind(this.actionButton!.node, () => this.row?.action?.());
    }

    /** 绑定虚拟列表的当前行并切换图标、画像、奖励或按钮。 */
    public paint(row: DreamlandSocialRow): void {
        this.row = row;
        const stillBound = () => this.node.isValid && this.row === row;
        this.title!.string = row.title;
        this.detail!.string = row.detail ?? "";
        this.portrait!.active = !!row.portrait;
        if (row.portrait) {
            RolePortraitUtils.paint(this.face, this.border, row.portrait.headId, row.portrait.headBorderId);
        }
        this.heroIcon!.active = !!row.icon;
        GlobalRes.setSprite(this.heroIcon!, row.icon ?? null, stillBound);
        this.marker!.string = row.marker ?? "";
        this.actionButton!.node.active = !!row.button;
        this.actionButton!.interactable = !!row.action;
        this.actionLabel!.string = row.button ?? "";
        this.rewards.configure(row.rewards ?? [], undefined, (slot, reward) => {
            const index = this.rewardSlots.indexOf(slot);
            const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
            this.rewardCounts[index].string = reward ? LocalizedNumberUtils.formatCompact(reward.quantity) : "";
            GlobalRes.setSprite(this.rewardFrames[index], face?.frame ?? null, stillBound);
            GlobalRes.setSprite(this.rewardIcons[index], face?.icon ?? null, stillBound);
        });
    }

    /** 虚拟行销毁时解除点击并作废在途资源。 */
    protected onDestroy(): void {
        this.stopAction?.();
        this.row = null;
    }
}
