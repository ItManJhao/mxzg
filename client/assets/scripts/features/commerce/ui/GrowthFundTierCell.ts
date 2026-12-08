/** 成长基金列表格，显示两笔钻石及档位状态，重用时覆盖上一档的交互。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { GrowthFundTierState } from "../data/FundData";

const { ccclass, property } = _decorator;

@ccclass("GrowthFundTierCell")
export class GrowthFundTierCell extends Component {
    @property(Label) private levelLabel!: Label;
    @property(Label) private baseLabel!: Label;
    @property(Label) private bonusLabel!: Label;
    @property(Label) private actionLabel!: Label;
    @property(UIButton) private baseReward!: UIButton;
    @property(UIButton) private bonusReward!: UIButton;
    @property(UIButton) private actionButton!: UIButton;
    @property(Node) private redDot!: Node;

    private claim?: () => void;
    private openBase?: () => void;
    private openBonus?: () => void;
    private releases: Array<() => void> = [];

    /** 展示服务端档位；未购买的领取按钮仍可提示玩家先购买。 */
    public show(tier: GrowthFundTierState, base: number, bonus: number, purchased: boolean, busy: boolean,
        claim: () => void, openReward: (quantity: number) => void): void {
        this.claim = claim;
        this.openBase = () => openReward(base);
        this.openBonus = () => openReward(bonus);
        const i18n = GlobalI18n.instance;
        const status = tier.claimed ? "claimed" : purchased && !tier.claimable ? "unreached" : "claim";
        this.levelLabel.string = i18n.t("commerce.fund.growth.tier", tier.level);
        this.baseLabel.string = `×${base}`;
        this.bonusLabel.string = `×${bonus}`;
        this.actionLabel.string = i18n.t("commerce.fund.growth." + status);
        this.actionButton.setDisabled(tier.claimed || (purchased && (!tier.claimable || busy)));
        this.redDot.active = tier.claimable;
    }

    /** 在列表格启用期间绑定点击，滑动取消点击沿用 SuperScroll。 */
    protected onEnable(): void {
        this.releases = [
            this.baseReward.onClick(() => this.openBase?.()),
            this.bonusReward.onClick(() => this.openBonus?.()),
            this.actionButton.onClick(() => this.claim?.()),
        ];
    }

    /** 回收到滚动池时解除点击监听。 */
    protected onDisable(): void {
        for (const release of this.releases) {
            release();
        }
        this.releases = [];
    }

    /** 销毁格子时释放它持有的当前档位回调。 */
    protected onDestroy(): void {
        this.claim = undefined;
        this.openBase = undefined;
        this.openBonus = undefined;
    }
}
