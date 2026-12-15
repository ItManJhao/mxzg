/** 签到奖励格。复用奖励条的图标、详情点击与回收机制，同日二签优先显示高亮。 */
import { _decorator, Component, Node } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { RetentionTierData } from "../data/RetentionData";

const { ccclass, property } = _decorator;

@ccclass("RetentionSignInCell")
export class RetentionSignInCell extends Component {
    @property(RewardStrip) private rewards!: RewardStrip;
    @property(Node) private highlight!: Node;
    @property(Node) private bonus!: Node;
    @property(Node) private claimed!: Node;

    /** 滚动复用时同步替换当前格奖励和点击行为。 */
    public show(day: RetentionTierData, select: (reward: RewardStripItemData) => void): void {
        const bonus = day.bonusState === "CLAIMABLE";
        this.highlight.active = bonus || day.state === "CLAIMABLE";
        this.bonus.active = bonus;
        this.claimed.active = !bonus && day.state === "CLAIMED";
        this.rewards.configure(day.rewards, select, this.paintDay);
    }

    /** 签到奖励中的普通装备沿用背包格的星级标记。 */
    private readonly paintDay = (node: Node, reward: RewardStripItemData | null): void => {
        const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : undefined;
        const stars = reward && ProjectConfigStore.instance.getConfig(GlobalConfig.EquipmentType, reward.itemId)?.star;
        node.getComponent(BagItemView)!.show(reward, false, face, true, false, false, stars ?? 0);
    };
}
