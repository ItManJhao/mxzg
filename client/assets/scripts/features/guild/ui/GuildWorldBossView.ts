/**
 * 世界首领主界面。从公会大厅打开，显示当期首领、阶段倒计时和跨服双榜。
 * 页面管理倒计时与演出，出阵、掠夺及记录查询由控制器完成。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GuildWorldBossPlaybackData } from "../data/GuildModelData";
import type { WorldBossDetailsMode } from "../data/GuildViewData";
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { GuildWorldBossRankKind, GuildWorldBossState } from "../../../game/protocol/Protocol";
import { BattleSessionManager } from "../../battle/BattleSessionManager";
import { ComicBattleStage } from "../../battle/ui/ComicBattleStage";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { RulesView } from "../../common/ui/RulesView";
import type { MainFormation } from "../../hero/data/HeroSnapshotData";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { FormationView } from "../../hero/ui/FormationView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HERO_SKIN_MODELS } from "../../hero/data/HeroPortraitData";
import { GuildModel } from "../GuildModel";
import { GuildWorldBossController } from "../GuildWorldBossController";
import { GuildWorldBossModel } from "../GuildWorldBossModel";
import { GuildWorldBossDetailsView } from "./GuildWorldBossDetailsView";
import { GuildWorldBossRankCell } from "./GuildWorldBossRankCell";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-world-boss",
    prefab: "bundles/module/guild/prefabs/GuildWorldBossView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-feature",
    // 全屏背景与战场背景均已绑定 BlockInputEvents，切换时保留公共导航。
})
@ccclass("GuildWorldBossView")
export class GuildWorldBossView extends BaseView<{ guildId: string }> {
    /** 原版地图独立铺满视口，并在战报期间隐藏。 */
    @property(UITransform) private background: UITransform | null = null;
    /** 无战报时显示的活动操作、首领和双榜。 */
    @property(UITransform) private layout: UITransform | null = null;
    /** 战报期间覆盖地图的战斗底图。 */
    @property(UITransform) private battleBackground: UITransform | null = null;
    /** 按首领战、掠夺战顺序设置冻结战报使用的原图。 */
    @property([SpriteFrame]) private battleMaps: SpriteFrame[] = [];
    /** 挂载原始战报播放器，演出结束后隐藏。 */
    @property(Node) private battleHost: Node | null = null;
    /** 返回公会大厅。 */
    @property(Button) private backButton: Button | null = null;
    /** 查看世界首领原版玩法规则。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 展开两种排名的奖励档位。 */
    @property(Button) private rewardsButton: Button | null = null;
    /** 打开自己的掠夺及防守记录。 */
    @property(Button) private historyButton: Button | null = null;
    /** 存在未读掠夺记录时亮起。 */
    @property(Node) private historyDot: Node | null = null;
    /** 打开独立阵容或恢复尚未确认的操作。 */
    @property(Button) private challengeButton: Button | null = null;
    /** 按阶段显示挑战或恢复操作。 */
    @property(Label) private challengeLabel: Label | null = null;
    /** 查看本组其他公会可供掠夺的对手。 */
    @property(Button) private plunderButton: Button | null = null;
    /** 当前挑战阶段的剩余次数。 */
    @property(Label) private challengeCount: Label | null = null;
    /** 当前掠夺阶段的剩余次数。 */
    @property(Label) private plunderCount: Label | null = null;
    /** 挑战剩余冷却用绿色显示，并与剩余次数分开。 */
    @property(Label) private challengeCooldown: Label | null = null;
    /** 掠夺剩余冷却用绿色显示，并与剩余次数分开。 */
    @property(Label) private plunderCooldown: Label | null = null;
    /** 当前处于挑战阶段且还有机会时显示。 */
    @property(Node) private challengeDot: Node | null = null;
    /** 当前处于掠夺阶段且还有机会和对手时显示。 */
    @property(Node) private plunderDot: Node | null = null;
    /** 预告、挑战、掠夺及休战的当前倒计时。 */
    @property(Label) private phaseLabel: Label | null = null;

    @property(CountdownLabel) private phaseClock: CountdownLabel | null = null;
    /** 活动进行时显示首领名及铭牌。 */
    @property(Node) private bossTitle: Node | null = null;
    /** 读取当前原表首领的本地语言名。 */
    @property(Label) private bossName: Label | null = null;
    /** 模型准备完成前显示该首领的头像。 */
    @property(Sprite) private bossPortrait: Sprite | null = null;
    /** 首领原始 Spine 待机的挂点。 */
    @property(Node) private bossActorHost: Node | null = null;
    /** 与公会、个人榜顺序相同的两个页签。 */
    @property(UITabGroup) private rankGroup: UITabGroup | null = null;
    /** 榜类型切换时更新成员名称字段。 */
    @property(Label) private memberHeading: Label | null = null;
    /** 中间滚动区使用固定序列化行。 */
    @property(SuperScroll) private rankingList: SuperScroll | null = null;
    /** 无排名时显示，根据请求状态更新。 */
    @property(Label) private rankEmpty: Label | null = null;
    /** 本人或本公会在当前榜单中的固定位置。 */
    @property(GuildWorldBossRankCell) private ownRank: GuildWorldBossRankCell | null = null;
    /** 当前显示的榜类型，打开主界面时默认公会榜。 */
    private rankKind: GuildWorldBossRankKind = "GUILD";
    /** 当前渲染的首领外观编号，变化或关页时释放。 */
    private bossSkin = 0;
    /** 由真实首领待机资源实例化的节点。 */
    private actor: Node | null = null;
    /** 同一阶段的截止时间只自动补读一次；失败可手动刷新。 */
    private requestedBoundary = 0;
    /** 当前活动页面还可响应战报和计时事件时为真。 */
    private opened = false;
    /** 最近回放等待异步加载和播放期间递增，阻止旧回调接管。 */
    private replayGeneration = 0;
    /** 无本次结算的历史回放关闭句柄。 */
    private stopHistoryReplay: (() => void) | null = null;
    /** 正在看掠夺记录的原始战报时为真。 */
    private reviewing = false;
    /** 将真实新战斗交给共用展示器和战果窗口。 */
    private settlement: SettledBattlePlayback | null = null;

    /** 绑定预制体、读取当前活动及公会榜。 */
    public onOpen(args?: { guildId: string }): void {
        super.onOpen(args);
        if (!args || args.guildId !== GuildModel.instance.snapshot?.guild?.id
            || !this.background || !this.layout || !this.battleBackground || this.battleMaps.length !== 2 || !this.battleHost
            || !this.backButton || !this.rulesButton || !this.rewardsButton || !this.historyButton || !this.historyDot
            || !this.challengeButton || !this.challengeLabel || !this.plunderButton || !this.challengeCount || !this.plunderCount
            || !this.challengeCooldown || !this.plunderCooldown || !this.challengeDot || !this.plunderDot
            || !this.phaseLabel || !this.phaseClock || !this.bossTitle || !this.bossName || !this.bossPortrait || !this.bossActorHost
            || !this.rankGroup
            || !this.memberHeading || !this.rankingList || !this.rankEmpty || !this.ownRank) {
            throw new Error("世界首领公会资格或预制体绑定缺失");
        }
        this.opened = true;
        this.rankingList.validateBindings();
        this.settlement = new SettledBattlePlayback(this, this.battleHost, GlobalI18n.instance.t("guild.worldBoss"), () => this.restoreLayout());
        this.onClick(this.backButton, () => this.close());
        this.onClick(this.rulesButton, () => this.openRules());
        this.onClick(this.rewardsButton, () => this.openDetails("rewards"));
        this.onClick(this.historyButton, () => this.openDetails("history"));
        this.onClick(this.plunderButton, () => {
            if (this.canFight(true)) {
                this.openDetails("plunder");
            }
        });
        this.onClick(this.challengeButton, () => this.challenge());
        this.ownListener(this.rankGroup.onChange(key => this.changeTab(key === "GUILD" ? "GUILD" : "PERSONAL")));
        this.onEvent(GuildEvent.WorldBossUpdated, this.render);
        this.onEvent(GuildEvent.Updated, this.checkMembership);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.tick, 1);
        GuildWorldBossController.instance.setVisible(args.guildId);
        this.render();
    }

    /** 关闭时请求仍由模块确认，页面演出、列表及计时器立即解除。 */
    public onClose(): void {
        this.opened = false;
        this.unschedule(this.tick);
        this.phaseClock?.stop();
        GuildWorldBossController.instance.setVisible(null);
        this.settlement?.close();
        this.settlement = null;
        this.stopReplay();
        this.releaseBoss();
        if (this.rankingList?.node.isValid && this.rankingList.content?.isValid) {
            this.rankingList.list.clear();
        }
    }

    /** 读取当前公会的活动快照，退会后及时将旧页面关闭。 */
    private checkMembership(): void {
        if (this.args?.guildId !== GuildModel.instance.snapshot?.guild?.id) {
            this.close();
        }
    }

    /** 屏幕布局按旧版全屏设计缩放，背景独立填满窄屏。 */
    private fit(): void {
        const { width, height } = ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.background!.setContentSize(width, height);
        this.battleBackground!.setContentSize(width, height);
        this.layout!.node.setScale(width / this.layout!.width, height / this.layout!.height, 1);
    }

    /** 根据服务器开放状态更新记录入口、标题、待机、排行榜和新战报。 */
    private render(): void {
        if (!this.opened || this.settlement?.active || this.reviewing) {
            return;
        }
        const model = GuildWorldBossModel.instance;
        const manager = BattleSessionManager.instance;
        const current = manager.get("guild-world-boss");
        if (current) {
            if (current.payload.guildId === this.args?.guildId) {
                this.showField(current.payload.boss);
                this.settlement!.play(current);
                return;
            }
            manager.clear(current);
        }
        const playback = model.takePlayback();
        if (playback) {
            this.play(playback);
            return;
        }
        const state = model.state?.guildId === this.args?.guildId ? model.state : null;
        const ranking = model.rankings.get(this.rankKind);
        this.historyDot!.active = state?.eligible === true && state.hasNewRecord;
        this.rewardsButton!.interactable = !!state;
        this.historyButton!.interactable = state?.eligible === true;
        this.rankGroup!.select(this.rankKind, false);
        this.memberHeading!.string = this.rankKind === "GUILD" ? GlobalI18n.instance.t("guild.guildHeading") : GlobalI18n.instance.t("guild.playerHeading");
        this.rankEmpty!.node.active = !ranking?.entries.length;
        this.rankEmpty!.string = !state && GuildWorldBossController.instance.busy ? GlobalI18n.instance.t("guild.rankingReading") : GlobalI18n.instance.t("guild.rankingNone");
        this.rankingList!.list.setData(ranking?.entries ?? [], (node, row) =>
            node.getComponent(GuildWorldBossRankCell)!.paint(row));
        this.ownRank!.paint(ranking?.personal, true);
        this.renderBoss(state?.eligible ? state.boss : undefined);
        this.tick();
    }

    /** 以服务器校准秒显示阶段和冷却，按钮颜色随开放条件更新。 */
    private tick(): void {
        if (!this.opened || this.settlement?.active || this.reviewing) {
            return;
        }
        const controller = GuildWorldBossController.instance;
        const model = GuildWorldBossModel.instance;
        const current = model.state;
        const state = current?.guildId === this.args?.guildId ? current : null;
        const now = GlobalClock.instance.nowSeconds();
        const canRecover = controller.needsRetry || !state;
        const challengePhase = state?.eligible === true && state.stage === "CHALLENGE";
        const plunderPhase = state?.eligible === true && state.stage === "PLUNDER";
        this.challengeLabel!.string = controller.needsRetry ? GlobalI18n.instance.t("guild.recoverRequest") : !state ? GlobalI18n.instance.t("guild.refresh") : GlobalI18n.instance.t("guild.fight");
        this.challengeButton!.interactable = !controller.busy;
        this.plunderButton!.interactable = !!state && !controller.busy && !controller.needsRetry;
        this.challengeButton!.getComponent(Sprite)!.grayscale = !canRecover && !challengePhase;
        this.plunderButton!.getComponent(Sprite)!.grayscale = !plunderPhase;
        this.challengeCount!.node.active = challengePhase;
        this.plunderCount!.node.active = plunderPhase;
        this.challengeDot!.active = challengePhase && state.usedChallenges < state.maxChallenges;
        this.plunderDot!.active = plunderPhase && state.usedPlunders < state.maxPlunders && model.opponents?.entries.length !== 0;
        this.challengeCooldown!.node.active = false;
        this.plunderCooldown!.node.active = false;
        if (!state || now === null) {
            this.phaseClock!.stop();
            this.phaseLabel!.string = controller.busy ? GlobalI18n.instance.t("guild.activitySyncing") : GlobalI18n.instance.t("guild.activityPending");
            return;
        }
        this.renderAttempts(this.challengeCount!, this.challengeCooldown!, state.maxChallenges, state.usedChallenges,
            state.challengeAvailableAtSeconds - now);
        this.renderAttempts(this.plunderCount!, this.plunderCooldown!, state.maxPlunders, state.usedPlunders,
            state.plunderAvailableAtSeconds - now);
        if (!state.eligible) {
            this.phaseClock!.stop();
            this.phaseLabel!.string = state.eligibleAtSeconds > now
                ? GlobalI18n.instance.t("guild.bossServerDate") : GlobalI18n.instance.t("guild.activityClosed");
        } else if (state.stage === "IDLE") {
            this.phaseClock!.stop();
            this.phaseLabel!.string = GlobalI18n.instance.t("guild.activityEnded");
        } else {
            const prefixKey = {
                FORECAST: "guild.activityForecast",
                CHALLENGE: "guild.activityChallenge",
                PLUNDER: "guild.activityPlunder",
            } as const;
            this.phaseClock!.startUntil(state.nextStageTime, { prefixKey: prefixKey[state.stage] });
        }
        if (state.nextStageTime > 0 && state.nextStageTime <= now
            && this.requestedBoundary !== state.nextStageTime && !controller.busy && !controller.needsRetry) {
            this.requestedBoundary = state.nextStageTime;
            controller.refreshVisible();
        }
    }

    /** 仅在本阶段还有可用次数且冷却未结束时显示绿色秒数。 */
    private renderAttempts(count: Label, cooldown: Label, maximum: number, used: number, remainingCooldown: number): void {
        const remaining = Math.max(0, maximum - used);
        count.string = GlobalI18n.instance.t("guild.attemptCount", remaining, maximum);
        cooldown.node.active = count.node.active && remaining > 0 && remainingCooldown > 0;
        cooldown.string = cooldown.node.active ? Math.ceil(remainingCooldown) + "s" : "";
    }

    /** 更新首领牌和原版星级外观，骨骼异步失败时保留原头像。 */
    private renderBoss(boss?: GuildWorldBossState["boss"]): void {
        this.bossTitle!.active = !!boss;
        const shape = boss && HERO_SKIN_MODELS[boss.templateId];
        const levelIndex = shape && boss ? shape[0].findIndex(limit => limit >= boss.star) : -1;
        const skin = shape ? shape[1][levelIndex < 0 ? shape[1].length - 1 : levelIndex] : boss?.templateId ?? 0;
        if (skin === this.bossSkin) {
            return;
        }
        this.releaseBoss();
        this.bossSkin = skin;
        this.bossPortrait!.node.active = !!boss;
        if (!boss || !skin) {
            return;
        }
        const face = HeroCatalog.find(boss.templateId);
        this.bossName!.string = face?.name ?? GlobalI18n.instance.t("guild.worldBoss");
        GlobalRes.setSprite(this.bossPortrait!.node, GameAssetPathUtils.head(boss.templateId) ?? face?.icon ?? null);
        this.actor = BattleSpineService.instance.mountBattleSpine(this.bossActorHost!, String(skin),
            () => { /* 加载失败继续使用头像。 */ }, {
                scale: 1.1,
                seatY: -5,
                onReady: () => {
                    if (this.opened && this.bossSkin === skin) {
                        this.bossPortrait!.node.active = false;
                    }
                },
            }).node;
    }

    /** 切首领或关页时释放当前 Spine 实例。 */
    private releaseBoss(): void {
        this.bossSkin = 0;
        if (this.actor?.isValid) {
            this.actor.destroy();
        }
        this.actor = null;
    }

    /** 双榜共享布局，换榜时回到该列表开头。 */
    private changeTab(kind: GuildWorldBossRankKind): void {
        this.rankKind = kind;
        this.rankingList!.toStart();
        GuildWorldBossController.instance.selectRanking(this.rankKind);
        this.render();
    }

    /** 使用已对照的日服时段和当前服务端次数规则，展示参与和邮件说明。 */
    private openRules(): void {
        const level = GuildWorldBossModel.instance.state?.minHeroLevel ?? 80;
        void GlobalUI.instance.openChild(this, RulesView, {
            title: GlobalI18n.instance.t("guild.worldBoss"),
            message: [
                GlobalI18n.instance.t("guild.bossRule1"),
                GlobalI18n.instance.t("guild.bossRule2", level),
                GlobalI18n.instance.t("guild.bossRule3"),
                GlobalI18n.instance.t("guild.bossRule4"),
                GlobalI18n.instance.t("guild.bossRule5"),
            ].join("\n"),
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }

    /** 打开奖励、掠夺候选或掠夺记录弹窗。 */
    private openDetails(mode: WorldBossDetailsMode): void {
        void GlobalUI.instance.openChild(this, GuildWorldBossDetailsView, {
            mode,
            openFormation: (target, owner) => this.openFormation(target, owner),
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }

    /** 连接恢复时使用待确认请求，否则进入独立出战阵容。 */
    private challenge(): void {
        const controller = GuildWorldBossController.instance;
        if (controller.needsRetry || !GuildWorldBossModel.instance.state) {
            controller.refreshVisible();
        } else if (this.canFight(false)) {
            this.openFormation();
        }
    }

    /** 提前解释当前窗口的资格不足、冷却和次数，最终由服务器检查。 */
    private canFight(plunder: boolean): boolean {
        const state = GuildWorldBossModel.instance.state;
        const now = GlobalClock.instance.nowSeconds();
        if (!state || now === null || now >= state.nextStageTime) {
            GuildWorldBossController.instance.refreshVisible();
            return false;
        }
        if (!state.eligible) {
            GlobalUI.instance.toast(state.eligibleAtSeconds > now ? GlobalI18n.instance.t("guild.bossServerDate") : GlobalI18n.instance.t("guild.activityClosed"));
            return false;
        }
        if (state.stage !== (plunder ? "PLUNDER" : "CHALLENGE")) {
            GlobalUI.instance.toast(plunder ? GlobalI18n.instance.t("guild.plunderWindow") : GlobalI18n.instance.t("guild.challengeWindow"));
            return false;
        }
        const used = plunder ? state.usedPlunders : state.usedChallenges;
        const maximum = plunder ? state.maxPlunders : state.maxChallenges;
        const ready = plunder ? state.plunderAvailableAtSeconds : state.challengeAvailableAtSeconds;
        if (used >= maximum || now < ready) {
            GlobalUI.instance.toast(used >= maximum ? GlobalI18n.instance.t("guild.bossNoAttempts") : GlobalI18n.instance.t("guild.bossCooldown"));
            return false;
        }
        return true;
    }

    /** 先保存专用阵容，确认后关闭候选窗并使用当前轮次发起战斗。 */
    private openFormation(targetRoleId?: string, candidates?: GuildWorldBossDetailsView): void {
        const state = GuildWorldBossModel.instance.state;
        if (!this.opened || !state || !this.canFight(!!targetRoleId)) {
            return;
        }
        if (!HeroRosterModel.instance.snapshot.heroes.some(hero => hero.level >= state.minHeroLevel)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.heroLevelMissing", state.minHeroLevel));
            return;
        }
        const controller = GuildWorldBossController.instance;
        void GlobalUI.instance.openChild(candidates ?? this, FormationView, {
            title: GlobalI18n.instance.t("guild.bossFormationTitle"),
            closeAfterSave: true,
            formation: {
                read: () => this.readFormation(),
                allowOwnedHero: hero => hero.level >= state.minHeroLevel,
                save: (draft, done) => controller.saveFormation(draft, done),
                watch: changed => GlobalEvent.instance.on(GuildEvent.WorldBossUpdated, this, changed),
            },
            complete: confirmed => {
                if (confirmed && this.opened) {
                    candidates?.close();
                    controller.fight(state.roundStartSeconds, targetRoleId);
                }
            },
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }

    /** 复用已解锁阵型及槽位，出战位置属于世界首领自己的阵容。 */
    private readFormation(): MainFormation | null {
        const current = HeroRosterModel.instance.snapshot.mainFormation;
        const formation = GuildWorldBossModel.instance.state?.formation;
        if (!current || !formation) {
            return null;
        }
        return {
            ...current,
            ...formation,
            assistanceUnlocked: false,
            options: current.options?.map(row => ({
                formationId: row.formationId,
                openPositions: row.openPositions.filter(position => position < 9),
            })),
        };
    }

    /** 新战斗与续播共用战场，掠夺保留原来的攻防地图。 */
    private showField(boss: boolean): void {
        GlobalUI.instance.closeChildren(this);
        this.layout!.node.active = false;
        this.background!.node.active = false;
        this.battleBackground!.node.active = true;
        this.battleHost!.active = true;
        this.battleBackground!.getComponent(Sprite)!.spriteFrame = this.battleMaps[boss ? 0 : 1];
    }

    /** 新战斗显示伤害与积分，历史战报直接回放原始攻防。 */
    private play(playback: GuildWorldBossPlaybackData): void {
        const receipt = playback.receipt;
        const boss = receipt?.kind === "CHALLENGE";
        this.showField(boss);
        if (receipt) {
            const points = receipt.addedPoints;
            const session = BattleSessionManager.instance.start("guild-world-boss", playback.bytes,
                GlobalI18n.instance.t("guild.worldBoss"), {
                guildId: receipt.state.guildId, boss,
                bytes: playback.bytes,
                // 原版首领战结算表示已完成挑战，以实际伤害和积分为准；掠夺显示真实胜负。
                won: receipt.kind === "CHALLENGE" || receipt.replay.outcome === "ATTACKER_WIN",
                notice: GlobalI18n.instance.t("guild.bossSettlement", LocalizedNumberUtils.formatCompact(receipt.damage), LocalizedNumberUtils.formatCompact(points)),
                rewards: [],
            });
            this.settlement!.play(session);
            return;
        }
        this.reviewing = true;
        const generation = ++this.replayGeneration;
        const stale = () => !this.opened || generation !== this.replayGeneration;
        const failed = (error: unknown) => {
            if (!stale()) {
                GlobalLog.shared.classified("MODULE", "warn", "GuildWorldBossView", "世界首领回放失败：" + String(error));
                this.restoreLayout();
            }
        };
        void ComicBattleStage.open(this.battleHost!, playback.bytes, {
            title: GlobalI18n.instance.t("guild.worldBoss"), complete: async () => this.restoreLayout(), stale,
            formation: GlobalI18n.instance.t("guild.worldBossTeam"), fail: failed,
        }).then(stop => {
            if (stale()) {
                stop();
            } else {
                this.stopHistoryReplay = stop;
            }
        }, failed);
    }

    /** 返回活动面板并刷新可见状态。 */
    private restoreLayout(): void {
        this.stopReplay();
        if (this.opened) {
            this.layout!.node.active = true;
            this.background!.node.active = true;
            this.battleHost!.active = false;
            this.battleBackground!.node.active = false;
            this.render();
        }
    }

    /** 废止当前历史回放资源和迟到的关闭回调。 */
    private stopReplay(): void {
        this.replayGeneration++;
        this.reviewing = false;
        this.stopHistoryReplay?.();
        this.stopHistoryReplay = null;
    }
}
