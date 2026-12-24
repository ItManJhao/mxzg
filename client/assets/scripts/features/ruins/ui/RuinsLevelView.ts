/** 遗迹关卡弹窗。展示同源守军和奖励预览，点击挑战时离开弹窗，直接使用当前已保存阵容。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { RuinsMission } from "../data/RuinsData";
import { RuinsRulesUtils as Rules } from "../utils/RuinsRulesUtils";
import { RuinsGoals } from "./RuinsGoals";
import { RuinsItemSlot } from "./RuinsItemSlot";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsDialog } from "./RuinsDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ruins-level",
    prefab: "bundles/module/ruins/prefabs/RuinsLevelView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RuinsLevelView")
export class RuinsLevelView extends RuinsDialog<number> {
    @property(I18nText) private stage!: I18nText;
    @property(I18nText) private power!: I18nText;
    @property([Node]) private rows: Node[] = [];
    @property([Node]) private guards: Node[] = [];
    @property([Node]) private frames: Node[] = [];
    @property([I18nText]) private grades: I18nText[] = [];
    @property(Node) private single!: Node;
    @property(RuinsGoals) private goals!: RuinsGoals;
    @property([RuinsItemSlot]) private rewards: RuinsItemSlot[] = [];
    @property([I18nText]) private headings: I18nText[] = [];
    @property(I18nText) private hint!: I18nText;
    @property(Button) private sweep!: Button;
    @property(Sprite) private sweepFrame!: Sprite;
    @property(Button) private challenge!: Button;
    @property(Sprite) private challengeFrame!: Sprite;

    /** 静态守军与奖品只绘制一次，重连后重新投影本关最佳记录和挑战次数。 */
    public onOpen(missionId: number): void {
        const mission = Rules.mission(missionId);
        this.stage.setKey("ruins.mission", mission.chapter, mission.level);
        this.power.setKey("ruins.power", mission.requireFighting);
        this.paintTeams(mission);
        this.rewards.forEach((slot, index) => {
            slot.show(index < 3 ? mission.firstReward[index] : mission.reward[index - 3]);
            this.onClick(slot.node, () => slot.inspect(this));
        });
        this.onClick(this.sweep, () => this.enterMission(missionId, true));
        this.onClick(this.challenge, () => this.enterMission(missionId, false));
        this.showPanel(() => {
            const state = this.controller.state;
            const best = state?.levels.find(row => row.missionId === missionId)?.bestTargets ?? [];
            const full = best.length === mission.targets.length;
            this.goals.show(mission.targets, best);
            this.headings[0].setKey(best.length ? "ruins.claimed" : "ruins.first");
            this.hint.setKey(full ? "ruins.sweepReady" : "ruins.sweepHint");
            this.challengeFrame.grayscale = !state?.canChallengeCount;
            this.sweepFrame.grayscale = !full || !state?.canChallengeCount;
        });
    }

    /** 按实际队号与站位排列，第二队不存在时显示单波说明。 */
    private paintTeams(mission: RuinsMission): void {
        this.rows.forEach((row, wave) => {
            const team = mission.guards.filter(unit => unit.team === wave + 1).sort((a, b) => a.position - b.position);
            row.active = !!team.length;
            team.forEach((guard, index) => {
                const slot = wave * 6 + index;
                GlobalRes.setSprite(this.frames[slot], GameAssetPathUtils.qualityFrame(Math.min(5, guard.star - 1)));
                GlobalRes.setSprite(this.guards[slot], HeroCatalog.find(guard.templateId)?.icon);
                this.grades[slot].setKey("ruins.grade", guard.star, guard.level);
            });
        });
        this.single.active = !this.rows[1].active;
    }

    /** 入口只给出可用性提示，瞄准的关卡与扣次规则交给服务端复核。 */
    private enterMission(missionId: number, sweep: boolean): void {
        const state = this.controller.state;
        if (!state || this.controller.busy) {
            return;
        }
        if (!state.canChallengeCount) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.noAttempts"));
            return;
        }
        if (sweep && this.sweepFrame.grayscale) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.sweepHint"));
            return;
        }
        this.close();
        if (sweep) {
            this.controller.sweep(missionId);
        } else {
            this.controller.challenge(missionId);
        }
    }
}
