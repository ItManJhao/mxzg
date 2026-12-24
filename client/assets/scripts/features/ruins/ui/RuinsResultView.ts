/** 战果只展示本次回执；父页关闭不确认结算，重新进入仍可领取待确认的播放结果。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { RuinsChallengeReceipt } from "../data/RuinsData";
import { RuinsRulesUtils as Rules } from "../utils/RuinsRulesUtils";
import { RuinsGoals } from "./RuinsGoals";
import { RuinsItemSlot } from "./RuinsItemSlot";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsDialog } from "./RuinsDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ruins-result",
    prefab: "bundles/module/ruins/prefabs/RuinsResultView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("RuinsResultView")
export class RuinsResultView extends RuinsDialog<RuinsChallengeReceipt & { onClosed: () => void }> {
    @property(I18nText) private outcome!: I18nText;
    @property(I18nText) private waves!: I18nText;
    @property(RuinsGoals) private goals!: RuinsGoals;
    @property(I18nText) private stars!: I18nText;
    @property(Node) private loot!: Node;
    @property(I18nText) private lootTitle!: I18nText;
    @property([RuinsItemSlot]) private rewards: RuinsItemSlot[] = [];
    @property(I18nText) private loss!: I18nText;
    @property(Button) private confirm!: Button;

    /** 只在用户点击确定或关闭时通知播放会话消费结果。 */
    public onOpen(): void {
        const result = this.args!;
        const mission = Rules.mission(result.missionId);
        const dismiss = () => {
            this.close();
            result.onClosed();
        };
        this.onClick(this.confirm, dismiss);
        this.outcome.setKey(result.won ? "ruins.won" : "ruins.lost", mission.chapter, mission.level);
        this.stars.setKey("ruins.stars", result.completedTargets.length, result.bestTargets.length);
        this.loss.node.active = !result.won;
        this.loot.active = result.won;
        this.lootTitle.setKey(result.firstClear ? "ruins.first" : "ruins.again");
        this.rewards.forEach((slot, i) => {
            slot.show(result.rewards[i]);
            this.onClick(slot.node, () => slot.inspect(this));
        });
        this.showPanel(() => {
            const lines = result.battleReports.map((report, index) =>
                GlobalI18n.instance.t(report.outcome === "ATTACKER_WIN" ? "ruins.waveWon" : "ruins.waveLost", index + 1));
            this.waves.setKey("ruins.value", lines.join("　·　"));
            this.goals.show(mission.targets, result.completedTargets);
        }, dismiss);
    }
}
