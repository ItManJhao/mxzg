/** 主线左上角的独立入口，随锚点启停。计时与可领资格由在线奖励模块提供。 */
import { _decorator, Button, Component, Node, Sprite } from "cc";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { OnlineRewardController } from "../OnlineRewardController";
import { OnlineRewardEvent } from "../utils/OnlineRewardEvent";
import { OnlineRewardUtils } from "../utils/OnlineRewardUtils";

const { ccclass, property } = _decorator;

@ccclass("OnlineRewardEntry")
export class OnlineRewardEntry extends Component {
    @property(Button) button!: Button;
    @property(Sprite) private icon!: Sprite;
    @property(Node) private glow!: Node;
    @property(I18nText) private caption!: I18nText;

    private stop?: () => void;

    /** 进入主线校时，整页隐藏时不再更新入口。 */
    protected onEnable(): void {
        this.stop = GlobalEvent.instance.on(OnlineRewardEvent.Changed, this, this.render);
        this.render();
        OnlineRewardController.instance.status();
    }

    protected onDisable(): void {
        this.stop?.();
        this.unschedule(this.tick);
    }

    private readonly render = (): void => {
        const state = OnlineRewardController.instance.model.state;
        this.unschedule(this.tick);
        this.button.node.active = !!state && !state.completed;
        if (state && !state.completed) {
            const next = state.tiers.find(tier => !tier.normalClaimed)!;
            GlobalRes.setSprite(this.icon.node, BagItemCatalog.face(next.rewardItemId, next.rewardCount).icon);
            this.tick();
            this.schedule(this.tick, 1);
        }
    };

    private readonly tick = (): void => {
        const { state, onlineSeconds } = OnlineRewardController.instance.model;
        if (!state) {
            return;
        }
        const ready = OnlineRewardUtils.claimable(state, onlineSeconds);
        this.glow.active = ready;
        if (ready) {
            this.caption.setKey("onlineReward.ready");
        } else {
            const left = OnlineRewardUtils.remaining(state, onlineSeconds)!;
            this.caption.setKey("onlineReward.clock", OnlineRewardUtils.formatTime(left));
        }
    };
}
