/** 日记奖励弹窗的共用显示生命周期。子窗决定档位来源和单档操作。 */
import { _decorator, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { AdventureDiaryController } from "../AdventureDiaryController";
import type { AdventureDiaryDialogArgs, AdventureDiaryState } from "../data/AdventureDiaryData";
import { AdventureDiaryEvent } from "../utils/AdventureDiaryEvent";
import { AdventureDiaryRewardCell } from "./AdventureDiaryRewardCell";

const { ccclass, property } = _decorator;

@ccclass("AdventureDiaryRewardDialog")
export class AdventureDiaryRewardDialog extends BaseView<AdventureDiaryDialogArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Node) private closeButton!: Node;
    @property(SuperScroll) private rewardScroll!: SuperScroll;

    /** 开窗期间读取本期快照，掉出开放范围时关闭弹窗。 */
    protected openRewards<T>(tiers: (state: AdventureDiaryState) => readonly T[],
        paint: (cell: AdventureDiaryRewardCell, tier: T, state: AdventureDiaryState, busy: boolean) => void): void {
        const controller = AdventureDiaryController.instance;
        this.onClick(this.closeButton, this.close);
        this.bindPanelScale(this.panel, 0.985, 0.87);
        this.bindScroll<T>(this.rewardScroll, (node, tier) => {
            const state = controller.model.availableAt(controller.nowMs);
            if (state) {
                paint(node.getComponent(AdventureDiaryRewardCell)!, tier, state, controller.busy);
            }
        });
        const render = () => {
            const state = controller.model.availableAt(controller.nowMs);
            if (state) {
                this.rewardScroll.list.setData(tiers(state));
            } else {
                this.close();
            }
        };
        const refresh = this.createRefreshListener(render);
        this.onEvent(AdventureDiaryEvent.Changed, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        render();
    }

    protected readonly inspect = ({ itemId, quantity }: RewardStripItemData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
