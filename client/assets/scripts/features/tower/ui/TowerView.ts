/** 幻境之塔入口：楼层时间轴、奖励预览和出阵由塔状态驱动，战斗结果使用通用播放。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TowerFloorData, TowerReward, TowerState } from "../data/TowerModelData";
import type { TowerFloorStatus } from "../data/TowerViewData";
import { _decorator, AudioSource, Button, Label, Node, UITransform, Vec2 } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { BattleSessionManager } from "../../battle/BattleSessionManager";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import type { MainFormation } from "../../hero/data/HeroSnapshotData";
import { FormationView } from "../../hero/ui/FormationView";
import { RankingDetailView } from "../../ranking/ui/RankingDetailView";
import { TowerController } from "../TowerController";
import { TowerModel } from "../TowerModel";
import { TowerFloorCell } from "./TowerFloorCell";
import { TowerFloorDetailView } from "./TowerFloorDetailView";
import { TowerMilestoneView } from "./TowerMilestoneView";
import { TowerEvent } from "../utils/TowerEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "tower",
    prefab: "bundles/module/tower/prefabs/TowerView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("TowerView")
export class TowerView extends BaseView {
    /** 塔场景的展示容器，战报播放时整体隐藏。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 旧地图在战斗演出时铺满。 */
    @property(Node) private battleBackground: Node | null = null;
    /** 原战场复用到此挂点。 */
    @property(Node) private battleHost: Node | null = null;
    /** 塔页面背景音乐。 */
    @property(AudioSource) private lobbyMusic: AudioSource | null = null;
    /** 塔战斗背景音乐。 */
    @property(AudioSource) private battleMusic: AudioSource | null = null;
    /** 返回主城。 */
    @property(Button) private backButton: Button | null = null;
    /** 查看挑战条件、钥匙恢复和扫荡规则。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 查询进度以及确定断线中的挑战结果。 */
    @property(Button) private refreshButton: Button | null = null;
    /** 当前塔体力及自然恢复倒计时。 */
    @property(Label) private energyLabel: Label | null = null;
    /** 显示最高已通关层与当前扫荡次数。 */
    @property(Label) private progressLabel: Label | null = null;
    /** 进入独立层数领奖列表。 */
    @property(Button) private milestoneButton: Button | null = null;
    /** 直接查看本服塔榜，不经过排行大厅。 */
    @property(Button) private rankButton!: Button;
    /** 里程碑实时状态。 */
    @property(Label) private milestoneLabel: Label | null = null;
    /** 当前挑战层或最高层的奖励区标题。 */
    @property(Label) private floorRewardsTitle: Label | null = null;
    /** 奖励区优先提示一档可领取奖励，其后显示下一档。 */
    @property(Label) private milestoneTitle: Label | null = null;
    /** 前 3 个按钮对应本层奖励，后 2 个按钮对应里程碑奖励。 */
    @property([Button]) private rewardButtons: Button[] = [];
    /** 奖励预览格的品质框，随当前楼层和里程碑更新。 */
    @property([Node]) private rewardFrames: Node[] = [];
    /** 奖励预览格的物品图标，空格在刷新时隐藏。 */
    @property([Node]) private rewardIcons: Node[] = [];
    /** 奖励预览格的实际配置数量。 */
    @property([Label]) private rewardQuantities: Label[] = [];
    /** 楼层首通和里程碑的固定奖励区各自保持现有布局。 */
    @property(RewardStrip) private floorRewards!: RewardStrip;
    @property(RewardStrip) private milestoneRewards!: RewardStrip;
    /** 独立塔阵容入口。 */
    @property(Button) private formationButton: Button | null = null;
    /** 当前可挑战层及其余层共用列表。 */
    @property(SuperScroll) private floors: SuperScroll | null = null;

    /** 当前页面负责停止演出以及恢复塔状态。 */
    private playback: SettledBattlePlayback | null = null;
    /** 当前打开期最近一次已查询的自然恢复或跨日边界。 */
    private checkedTime = 0;
    /** 最近自动定位的挑战楼层，普通状态刷新不打断玩家滚动。 */
    private focusedFloor = 0;
    /** 虚拟列表只持有降序楼层号，进度或请求状态变化时只重绘可见行。 */
    private listedFloors = 0;
    /** 各个预览格对应当前奖励，重绘时一起替换。 */
    private visibleRewards: (TowerReward | undefined)[] = [];

    /** 绑定当前显示期的按钮、服务器状态、场景音乐与自然恢复。 */
    public onOpen(): void {
        if (!this.panel || !this.battleHost || !this.battleBackground || !this.backButton || !this.rulesButton || !this.refreshButton
            || !this.energyLabel || !this.progressLabel || !this.milestoneButton || !this.milestoneLabel
            || !this.formationButton || !this.floors || !this.lobbyMusic || !this.battleMusic
            || !this.floorRewardsTitle || !this.milestoneTitle
            || [this.rewardButtons, this.rewardFrames, this.rewardIcons, this.rewardQuantities].some(slots => slots.length !== 5)) {
            throw new Error("幻境之塔预制体绑定不完整");
        }
        this.floors.validateBindings();
        this.playback = new SettledBattlePlayback(this, this.battleHost, GlobalI18n.instance.t("tower.title"), () => this.finishBattle());
        this.onClick(this.backButton, () => this.close());
        this.onClick(this.rulesButton, () => this.showRules());
        this.onClick(this.refreshButton, () => TowerController.instance.refreshVisible());
        this.onClick(this.milestoneButton, () => this.showMilestone());
        this.onClick(this.rankButton, () => {
            void GlobalUI.instance.openChild(this, RankingDetailView, { kind: "TOWER" })
                .catch(() => { /* 开窗失败由 GlobalUI 提示。 */ });
        });
        this.onClick(this.formationButton, () => this.openFormation());
        this.rewardButtons.forEach((button, index) => this.onClick(button, () => this.inspectReward(index)));
        this.bindScroll(this.floors, this.renderFloor, this.selectFloor);
        this.onEvent(TowerEvent.Updated, this.render);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.updateTime, 1);
        AudioPreferences.playMusic(this.lobbyMusic);
        TowerController.instance.setVisible(true);
        this.render();
    }

    /** 页面离开时撤销倒计时、播放和页面音源。 */
    public onClose(): void {
        TowerController.instance.setVisible(false);
        this.unschedule(this.updateTime);
        this.playback?.close();
        this.playback = null;
        this.focusedFloor = 0;
        this.listedFloors = 0;
        this.visibleRewards = [];
        if (this.battleMusic) {
            AudioPreferences.stopMusic(this.battleMusic);
        }
        if (this.lobbyMusic) {
            AudioPreferences.stopMusic(this.lobbyMusic);
        }
    }

    /** 适配完整可见根视口，塔面板留出顶栏与底栏位置。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, box.width / panel.width, Math.max(1, box.height - 170) / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 冻结播放期间保留原战报，其他时间绘制层数、次数和可领档数。 */
    private render = (): void => {
        if (this.playback?.active) {
            return;
        }
        const model = TowerModel.instance;
        const controller = TowerController.instance;
        const state = model.state;
        const manager = BattleSessionManager.instance;
        const resuming = manager.get("tower");
        const battle = resuming?.payload ?? model.takeBattle();
        if (battle) {
            this.panel!.node.active = false;
            this.battleBackground!.active = true;
            this.battleHost!.active = true;
            const session = resuming ?? manager.start("tower", battle.bytes, GlobalI18n.instance.t("tower.title"), battle, battle.skipPlayback);
            if (!session.finished) {
                AudioPreferences.playMusic(this.battleMusic!);
            }
            this.playback!.play(session, () => AudioPreferences.stopMusic(this.battleMusic!));
            return;
        }
        this.refreshButton!.interactable = !controller.busy;
        this.rulesButton!.interactable = !!state;
        this.formationButton!.interactable = !!state && !controller.busy;
        this.milestoneButton!.interactable = !!state && !controller.busy;
        const claimableCount = (state?.milestones ?? [])
            .filter(row => !row.claimed && row.floor <= (state?.highestCleared ?? 0)).length;
        this.milestoneLabel!.string = claimableCount ? GlobalI18n.instance.t("tower.rewardsCount", claimableCount) : GlobalI18n.instance.t("tower.rewards");
        this.progressLabel!.string = state
            ? GlobalI18n.instance.t("tower.progress", state.highestCleared, state.maxFloor, state.sweeps, state.sweepLimit)
            : controller.busy ? GlobalI18n.instance.t("tower.progressLoading") : GlobalI18n.instance.t("tower.progressRetry");
        this.drawEnergy(state);
        const current = state ? Math.min(state.highestCleared + 1, state.maxFloor) : 0;
        const total = state?.maxFloor ?? 0;
        if (total !== this.listedFloors) {
            this.floors!.list.setData(Array.from({ length: total }, (_, index) => total - index));
            this.listedFloors = total;
        } else if (total) {
            this.floors!.list.refreshVisible(true);
        }
        this.drawRewards(state, current);
        if (current && current !== this.focusedFloor && this.focusFloor(current)) {
            this.focusedFloor = current;
        }
    };

    /** 给右侧可复用层卡展示当前进度和服务器扫荡报价。 */
    private renderFloor(node: Node, floor: number): void {
        const model = TowerModel.instance;
        const state = model.state!;
        node.getComponent(TowerFloorCell)!.render(model.floorPreview(floor), this.floorStatus(state, floor),
            !TowerController.instance.busy, state.nextSweepCostDiamonds);
    }

    /** 任意层均可查看详情与战报，最高已通关层在详情继续扫荡。 */
    private selectFloor(floor: number): void {
        if (TowerModel.instance.state && !TowerController.instance.busy) {
            this.inspectFloor(TowerModel.instance.floorPreview(floor));
        }
    }

    /** 用列表自身定位计算把目标层停在视口下部，显示上方后续楼层。 */
    private focusFloor(floor: number): boolean {
        const scroll = this.floors!;
        const state = TowerModel.instance.state;
        if (!state || floor < 1 || floor > state.maxFloor) {
            return false;
        }
        const index = state.maxFloor - floor;
        const offset = scroll.list.centeredOffset(index);
        const height = scroll.content!.parent!.getComponent(UITransform)!.height;
        scroll.restorePosition(new Vec2(offset.x, offset.y - height * 0.30));
        return true;
    }

    /** 左栏分别展示当前挑战奖励和首个未领取里程碑，空槽清理前一层图标。 */
    private drawRewards(state: TowerState | null, current: number): void {
        const floor = state && TowerModel.instance.floorPreview(current);
        const sweeping = !!state && state.highestCleared >= state.maxFloor;
        const rewards = (sweeping ? floor?.sweepRewards : floor?.firstRewards) ?? [];
        const milestone = state?.milestones.find(row => !row.claimed);
        this.floorRewardsTitle!.string = floor
            ? GlobalI18n.instance.t(sweeping ? "tower.sweepFloorRewards" : "tower.challengeFloorRewards", floor.floor) : GlobalI18n.instance.t("tower.challengeRewards");
        this.milestoneTitle!.string = milestone
            ? GlobalI18n.instance.t("tower.milestoneFloor", milestone.floor) : state?.milestones.length ? GlobalI18n.instance.t("tower.milestonesDone") : GlobalI18n.instance.t("tower.milestones");
        this.visibleRewards = [rewards[0], rewards[1], rewards[2], milestone?.rewards[0], milestone?.rewards[1]];
        this.floorRewards.configure(rewards, undefined, this.paintReward);
        this.milestoneRewards.configure(milestone?.rewards ?? [], undefined, this.paintReward);
    }

    /** 按固定槽位置绘制品质框、图标和本地化数量。 */
    private readonly paintReward = (node: Node, reward: TowerReward | null): void => {
        const index = this.rewardButtons.findIndex(button => button.node === node);
        const face = reward ? BagItemCatalog.face(reward.itemId, reward.quantity) : null;
        GlobalRes.setSprite(this.rewardFrames[index], face?.frame ?? null);
        GlobalRes.setSprite(this.rewardIcons[index], face ? [face.icon, face.fallback] : null);
        this.rewardQuantities[index].string = reward ? LocalizedNumberUtils.formatCompact(reward.quantity) : "";
    };

    /** 预览只读取本层静态奖励的物品信息。 */
    private inspectReward(index: number): void {
        const reward = this.visibleRewards[index];
        if (!reward) {
            return;
        }
        const face = BagItemCatalog.face(reward.itemId, reward.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 挑战仅指向下一层，封顶后保留末层扫荡。 */
    private floorStatus(state: TowerState, floor: number): TowerFloorStatus {
        if (floor === state.highestCleared + 1 && floor <= state.maxFloor) {
            return "current";
        }
        if (floor > state.highestCleared) {
            return "locked";
        }
        return floor === state.highestCleared ? "sweep" : "passed";
    }

    /** 服务端时间到达自然恢复或自动重置点时，仅发一次权威查询。 */
    private updateTime = (): void => {
        const state = TowerModel.instance.state;
        this.drawEnergy(state);
        if (!state || TowerController.instance.busy || this.playback?.active) {
            return;
        }
        const now = GlobalClock.instance.nowSeconds();
        const due = [state.nextEnergyAtSeconds, state.sweepResetAtSeconds]
            .find(time => time > 0 && now !== null && time <= now && time !== this.checkedTime);
        if (due !== undefined) {
            this.checkedTime = due;
            TowerController.instance.refreshVisible();
        }
    };

    /** 显示最近一次服务端确认的钥匙和下一把自然恢复的剩余时间。 */
    private drawEnergy(state: TowerState | null): void {
        if (!state) {
            this.energyLabel!.string = GlobalI18n.instance.t("tower.keyNone");
            return;
        }
        const now = GlobalClock.instance.nowSeconds();
        const left = state.nextEnergyAtSeconds > 0 && now !== null ? Math.max(0, state.nextEnergyAtSeconds - now) : null;
        this.energyLabel!.string = left === null
            ? GlobalI18n.instance.t("tower.keys", state.energy, state.maxEnergy)
            : GlobalI18n.instance.t("tower.keysRecharge", state.energy, state.maxEnergy, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
    }

    /** 在独立详情窗查看守军与奖励，当前可挑战层才能前往出阵。 */
    private inspectFloor(floor: TowerFloorData): void {
        void GlobalUI.instance.openChild(this, TowerFloorDetailView, {
            floor,
            canChallenge: () => {
                const state = TowerModel.instance.state;
                return !!state && !TowerController.instance.busy && state.energy > 0
                    && this.floorStatus(state, floor.floor) === "current";
            },
            challenge: () => this.openFormation(floor.floor),
            sweep: () => {
                const state = TowerModel.instance.state;
                if (state?.highestCleared === floor.floor && !TowerController.instance.busy) {
                    this.confirmSweep(state);
                }
            },
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 按当前区服恢复间隔和钥匙上限生成规则说明。 */
    private showRules(): void {
        const state = TowerModel.instance.state;
        if (!state) {
            return;
        }
        const minutes = state.rechargeSeconds / 60;
        const message = [
            GlobalI18n.instance.t("tower.ruleFirst"),
            GlobalI18n.instance.t("tower.ruleKey"),
            Number.isInteger(minutes)
                ? GlobalI18n.instance.t("tower.ruleRechargeMinutes", minutes, state.maxEnergy)
                : GlobalI18n.instance.t("tower.ruleRechargeSeconds", state.rechargeSeconds, state.maxEnergy),
            GlobalI18n.instance.t("tower.ruleSweep", state.sweepLimit),
        ].join("\n");
        void GlobalUI.instance.openChild(this, RulesView, { title: GlobalI18n.instance.t("tower.title"), message })
            .catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 复用现有出阵交互和阵型配置，保存和读取均使用塔专用阵容。 */
    private openFormation(floor?: number): void {
        const controller = TowerController.instance;
        const source = (): MainFormation | null => {
            const state = TowerModel.instance.state;
            const main = HeroRosterModel.instance.snapshot.mainFormation;
            if (!main || !state) {
                return null;
            }
            return {
                ...main, assistanceUnlocked: false,
                options: main.options?.map(row => ({
                    formationId: row.formationId, openPositions: row.openPositions.filter(position => position !== 9),
                })),
                version: state.formationVersion, formationId: state.formationId, slots: state.slots,
            };
        };
        void GlobalUI.instance.openChild(this, FormationView, {
            title: GlobalI18n.instance.t("tower.formation"),
            formation: { read: source, save: (draft, done) => controller.saveFormation(draft, done) },
            complete: confirmed => {
                if (confirmed && floor !== undefined && this.playback) {
                    controller.challenge(floor);
                }
            },
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 明示扫荡的最高通关层和服务端报价，确认后带原报价提交。 */
    private confirmSweep(state: TowerState): void {
        if (state.sweeps >= state.sweepLimit) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("tower.sweepLimit"));
            return;
        }
        const quote = state.nextSweepCostDiamonds;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: GlobalI18n.instance.t("tower.sweepTitle"),
            message: quote > 0 ? GlobalI18n.instance.t("tower.sweepConfirm", LocalizedNumberUtils.formatCompact(quote), state.highestCleared)
                : GlobalI18n.instance.t("tower.sweepFree", state.highestCleared),
            onConfirm: () => TowerController.instance.sweep(state.highestCleared, quote),
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 打开塔页所属的层数奖励列表，关闭塔时一起回收。 */
    private showMilestone(): void {
        void GlobalUI.instance.openChild(this, TowerMilestoneView, { jump: target => this.focusFloor(target) })
            .catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 已结算战报结束后恢复原塔页面，无需再次发奖。 */
    private finishBattle(): void {
        this.battleHost!.active = false;
        this.battleBackground!.active = false;
        this.panel!.node.active = true;
        AudioPreferences.playMusic(this.lobbyMusic!);
        this.render();
    }
}
