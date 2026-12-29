/** 冥域胜败和首通奖励只读本场冻结回执，手动返回才消费待确认结果。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { HadesChallengeReceipt } from "../data/HadesData";
import { HadesRulesUtils as Rules } from "../utils/HadesRulesUtils";
import { HadesDialog } from "./HadesDialog";
import { HadesItemSlot } from "./HadesItemSlot";

interface ResultArgs {
    receipt: HadesChallengeReceipt;
    dismiss: () => void;
    replay: () => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades-result",
    prefab: "bundles/module/hades/prefabs/HadesResultView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("HadesResultView")
export class HadesResultView extends HadesDialog<ResultArgs> {
    @property(I18nText) private outcome!: I18nText;
    @property(I18nText) private mission!: I18nText;
    @property(Node) private loot!: Node;
    @property([HadesItemSlot]) private rewards: HadesItemSlot[] = [];
    @property(I18nText) private loss!: I18nText;
    @property(I18nText) private fee!: I18nText;
    @property(Button) private replay!: Button;
    @property(Button) private back!: Button;

    /** 回放与返回均先关结果窗，只有返回触发确认。 */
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
        const { domain, floor, won, rewards } = receipt;
        const i18n = GlobalI18n.instance;
        this.mission.setKey("hades.battle", i18n.t("hades.domain" + domain), floor);
        this.outcome.setKey(won ? "hades.win" : "hades.lose");
        this.fee.setKey("hades.charged", i18n.t("hades.ticket" + domain), Rules.floor(domain, floor).cost.quantity);
        this.loss.node.active = !won;
        this.loot.active = won;
        this.bindRewards(this.rewards);
        this.rewards.forEach((slot, index) => slot.show(rewards[index]));
    }
}
