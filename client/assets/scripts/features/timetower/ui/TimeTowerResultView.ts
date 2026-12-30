/** 时空魔塔结算只认服务器回执中的本关、连跳和扣心明细。 */
import { _decorator, Button, Node } from "cc";
import { TimeTowerPresentationUtils } from "../utils/TimeTowerPresentationUtils";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { TimeTowerChallengeReceipt, TimeTowerReward } from "../data/TimeTowerData";
import { TimeTowerDialog } from "./TimeTowerDialog";

const { ccclass, property } = _decorator;

interface ResultArgs {
    receipt: TimeTowerChallengeReceipt;
    dismiss: () => void;
    replay: () => void;
}

@UIRegistry.view({
    id: "timetower-result",
    prefab: "bundles/module/timetower/prefabs/TimeTowerResultView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("TimeTowerResultView")
export class TimeTowerResultView extends TimeTowerDialog<ResultArgs> {
    @property(I18nText) private outcome!: I18nText;
    @property(I18nText) private score!: I18nText;
    @property(Node) private normal!: Node;
    @property([Node]) private baseItems: Node[] = [];
    @property([I18nText]) private baseCounts: I18nText[] = [];
    @property(Node) private jump!: Node;
    @property(I18nText) private detail!: I18nText;
    @property([Node]) private extraItems: Node[] = [];
    @property([I18nText]) private extraCounts: I18nText[] = [];
    @property(I18nText) private notice!: I18nText;
    @property(Node) private lost!: Node;
    @property(Button) private replay!: Button;
    @property(Button) private back!: Button;

    /** 与回放共用冻结回执。本关、连跳和扣心三部分不从当前账号状态反推。 */
    public onOpen({ receipt, replay, dismiss }: ResultArgs): void {
        const done = () => {
            this.close();
            dismiss();
        };
        this.showPanel(undefined, done);
        this.onClick(this.back, done);
        this.onClick(this.replay, () => {
            this.close();
            replay();
        });
        const { title, grade, jump } = TimeTowerPresentationUtils.result(receipt);
        this.outcome.setKey(title, receipt.mission);
        this.normal.active = receipt.won;
        this.lost.active = !receipt.won;
        this.jump.active = jump;
        this.notice.node.active = !jump;
        if (!receipt.won) {
            this.score.setKey("timetower.heartLost");
            this.notice.setKey("timetower.afterLoss", receipt.state.remainingHearts, receipt.state.maxHearts);
            return;
        }
        this.score.setKey(grade ? "timetower.score" : "timetower.bossWin", receipt.mark, grade);
        this.items(receipt.rewards, this.baseItems, this.baseCounts);
        if (jump) {
            this.detail.setKey("timetower.jump", receipt.jumpedCount, receipt.jumpedToMission);
            this.items(receipt.jumpRewards, this.extraItems, this.extraCounts);
        } else {
            this.notice.setKey("timetower.afterWin", receipt.state.currentLayer, receipt.state.remainingHearts);
        }
    }

    private items(items: readonly TimeTowerReward[], icons: Node[], counts: I18nText[]): void {
        icons.forEach((icon, index) => {
            const item = items[index];
            counts[index].node.active = icon.active = !!item;
            if (item) {
                GlobalRes.setSprite(icon, GameAssetPathUtils.item(item.itemId));
                counts[index].setKey("timetower.quantity", item.quantity);
            }
        });
    }
}
