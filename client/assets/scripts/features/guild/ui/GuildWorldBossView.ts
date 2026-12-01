/**
 * 世界首领主界面。从公会大厅打开，显示当期首领、阶段倒计时和跨服双榜。
 * 页面管理倒计时与演出，出阵、掠夺及记录查询由控制器完成。
 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { GameLog } from "../../../core/GameLog";
import { ServerClock } from "../../../core/ServerClock";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { ResManager } from "../../../framework/assets/ResManager";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildWorldBossRankKind, GuildWorldBossState } from "../../../platform/Protocol";
import { BattleReplayPreview } from "../../battle/ui/BattleReplayPreview";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { RulesView } from "../../common/ui/RulesView";
import type { MainFormation } from "../../hero/data/HeroSnapshotUtils";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { FormationView } from "../../hero/ui/FormationView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HERO_SKIN_MODELS } from "../../hero/utils/HeroPortraitData";
import { GuildModel } from "../GuildModel";
import { GuildWorldBossController } from "../GuildWorldBossController";
import { GuildWorldBossModel, type GuildWorldBossPlayback } from "../GuildWorldBossModel";
import { GuildWorldBossDetailsView, type WorldBossDetailsMode } from "./GuildWorldBossDetailsView";
import { GuildWorldBossRankCell } from "./GuildWorldBossRankCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-world-boss",
    prefab: "bundles/module/guild/prefabs/GuildWorldBossView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-feature",
    modal: { mask: false, closeOnOutside: false },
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
    /** 活动进行时显示首领名及铭牌。 */
    @property(Node) private bossTitle: Node | null = null;
    /** 读取当前原表首领的本地语言名。 */
    @property(Label) private bossName: Label | null = null;
    /** 模型准备完成前显示该首领的头像。 */
    @property(Sprite) private bossPortrait: Sprite | null = null;
    /** 首领原始 Spine 待机的挂点。 */
    @property(Node) private bossActorHost: Node | null = null;
    /** 与公会、个人榜顺序相同的两个页签。 */
    @property([Button]) private rankTabs: Button[] = [];
    /** 与页签同序的亮起纹理。 */
    @property([Node]) private rankHighlights: Node[] = [];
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
            || !this.phaseLabel || !this.bossTitle || !this.bossName || !this.bossPortrait || !this.bossActorHost
            || this.rankTabs.length !== 2 || this.rankHighlights.length !== 2
            || !this.memberHeading || !this.rankingList || !this.rankEmpty || !this.ownRank) {
            throw new Error("世界首领公会资格或预制体绑定缺失");
        }
        this.opened = true;
        this.rankingList.validateBindings();
        this.settlement = new SettledBattlePlayback(this, this.battleHost, "世界首领", () => this.restoreLayout());
        this.bind(this.backButton, () => this.close());
        this.bind(this.rulesButton, () => this.openRules());
        this.bind(this.rewardsButton, () => this.openDetails("rewards"));
        this.bind(this.historyButton, () => this.openDetails("history"));
        this.bind(this.plunderButton, () => {
            if (this.canFight(true)) {
                this.openDetails("plunder");
            }
        });
        this.bind(this.challengeButton, () => this.challenge());
        this.rankTabs.forEach((tab, index) => this.bind(tab, () => this.changeTab(index)));
        this.ownListener(EventDispatcher.instance.on("guild.worldboss.updated", this, this.render));
        this.ownListener(EventDispatcher.instance.on("guild.updated", this, this.checkMembership));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.tick, 1);
        GuildWorldBossController.instance.setVisible(args.guildId);
        this.render();
    }

    /** 关闭时请求仍由模块确认，页面演出、列表及计时器立即解除。 */
    public onClose(): void {
        this.opened = false;
        this.unschedule(this.tick);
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

    /** 将按钮监听归到本次打开的页面生命周期。 */
    private bind(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
    }

    /** 根据服务器开放状态更新记录入口、标题、待机、排行榜和新战报。 */
    private render(): void {
        if (!this.opened || this.settlement?.active || this.reviewing) {
            return;
        }
        const model = GuildWorldBossModel.instance;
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
        this.rankHighlights.forEach((node, index) => {
            node.active = index === (this.rankKind === "GUILD" ? 0 : 1);
        });
        this.memberHeading!.string = this.rankKind === "GUILD" ? "公会名字" : "玩家名字";
        this.rankEmpty!.node.active = !ranking?.entries.length;
        this.rankEmpty!.string = !state && GuildWorldBossController.instance.busy ? "正在读取排名…" : "暂无排名";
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
        const now = ServerClock.instance.nowSeconds();
        const canRecover = controller.needsRetry || !state;
        const challengePhase = state?.eligible === true && state.stage === "CHALLENGE";
        const plunderPhase = state?.eligible === true && state.stage === "PLUNDER";
        this.challengeLabel!.string = controller.needsRetry ? "恢复请求" : !state ? "刷新" : "战斗";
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
            this.phaseLabel!.string = controller.busy ? "正在同步活动…" : "等待活动同步";
            return;
        }
        this.renderAttempts(this.challengeCount!, this.challengeCooldown!, state.maxChallenges, state.usedChallenges,
            state.challengeAvailableAtSeconds - now);
        this.renderAttempts(this.plunderCount!, this.plunderCooldown!, state.maxPlunders, state.usedPlunders,
            state.plunderAvailableAtSeconds - now);
        if (state.eligible) {
            const phase = { FORECAST: "活动即将开启", CHALLENGE: "挑战阶段", PLUNDER: "掠夺阶段", IDLE: "活动已结束" }[state.stage];
            this.phaseLabel!.string = state.stage === "IDLE" ? phase : phase + "　" + this.countdown(state.nextStageTime - now);
        } else {
            this.phaseLabel!.string = state.eligibleAtSeconds > now
                ? "开服第三天 08:00 开启" : "活动尚未开放";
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
        count.string = "次数 " + remaining + "/" + maximum;
        cooldown.node.active = count.node.active && remaining > 0 && remainingCooldown > 0;
        cooldown.string = cooldown.node.active ? Math.ceil(remainingCooldown) + "s" : "";
    }

    /** 显示活动截止时刻的非负时分秒。 */
    private countdown(seconds: number): string {
        const remaining = Math.max(0, Math.ceil(seconds));
        return [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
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
        this.bossName!.string = face?.name ?? "世界首领";
        ResManager.setSprite(this.bossPortrait!.node, GameAssetPathUtils.head(boss.templateId) ?? face?.icon ?? null);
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
    private changeTab(index: number): void {
        this.rankKind = index === 0 ? "GUILD" : "PERSONAL";
        this.rankingList!.toStart();
        GuildWorldBossController.instance.selectRanking(this.rankKind);
        this.render();
    }

    /** 使用已对照的日服时段和当前服务端次数规则，展示参与和邮件说明。 */
    private openRules(): void {
        const level = GuildWorldBossModel.instance.state?.minHeroLevel ?? 80;
        void UIManager.instance.openChild(this, RulesView, {
            title: "世界首领",
            message: [
                "1、开服第三天 08:00 开启世界首领。",
                "2、08:00–14:00 为挑战阶段，14:00–20:00 为掠夺阶段。每阶段各有 3 次机会，每次间隔 120 秒。仅 "
                    + level + " 级及以上英雄可出战。",
                "3、挑战首领按造成的伤害获得积分。掠夺并击败其他公会成员后，可获得对方当前积分的 25%。",
                "4、活动结束后通过邮件发放个人和公会排名奖励。未参与挑战或掠夺的成员不获公会排名奖励。",
                "5、活动期间更换公会会清除已获得的积分和参战记录。",
            ].join("\n"),
        }).catch(() => { /* 通用开窗入口提示。 */ });
    }

    /** 打开奖励、掠夺候选或掠夺记录弹窗。 */
    private openDetails(mode: WorldBossDetailsMode): void {
        void UIManager.instance.openChild(this, GuildWorldBossDetailsView, {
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
        const now = ServerClock.instance.nowSeconds();
        if (!state || now === null || now >= state.nextStageTime) {
            GuildWorldBossController.instance.refreshVisible();
            return false;
        }
        if (!state.eligible) {
            UIManager.instance.toast(state.eligibleAtSeconds > now ? "开服第三天 08:00 开启" : "活动尚未开放");
            return false;
        }
        if (state.stage !== (plunder ? "PLUNDER" : "CHALLENGE")) {
            UIManager.instance.toast(plunder ? "14:00–20:00 为掠夺阶段" : "08:00–14:00 为挑战阶段");
            return false;
        }
        const used = plunder ? state.usedPlunders : state.usedChallenges;
        const maximum = plunder ? state.maxPlunders : state.maxChallenges;
        const ready = plunder ? state.plunderAvailableAtSeconds : state.challengeAvailableAtSeconds;
        if (used >= maximum || now < ready) {
            UIManager.instance.toast(used >= maximum ? "本阶段次数已用完" : "冷却中，请稍后再试");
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
            UIManager.instance.toast("没有达到 " + state.minHeroLevel + " 级的可出战英雄");
            return;
        }
        const controller = GuildWorldBossController.instance;
        void UIManager.instance.openChild(candidates ?? this, FormationView, {
            title: "世界首领布阵",
            closeAfterSave: true,
            formation: {
                read: () => this.readFormation(),
                allowOwnedHero: hero => hero.level >= state.minHeroLevel,
                save: (draft, done) => controller.saveFormation(draft, done),
                watch: changed => EventDispatcher.instance.on("guild.worldboss.updated", this, changed),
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

    /** 新战斗显示伤害与积分，历史战报直接回放原始攻防。 */
    private play(playback: GuildWorldBossPlayback): void {
        UIManager.instance.closeChildren(this);
        this.layout!.node.active = false;
        this.background!.node.active = false;
        this.battleBackground!.node.active = true;
        this.battleHost!.active = true;
        const receipt = playback.receipt;
        this.battleBackground!.getComponent(Sprite)!.spriteFrame = this.battleMaps[receipt?.kind === "CHALLENGE" ? 0 : 1];
        if (receipt) {
            const points = receipt.addedPoints;
            this.settlement!.play({
                bytes: playback.bytes,
                // 原版首领战结算表示已完成挑战，以实际伤害和积分为准；掠夺显示真实胜负。
                won: receipt.kind === "CHALLENGE" || receipt.replay.outcome === "ATTACKER_WIN",
                notice: "本次伤害 " + receipt.damage + "　获得积分 " + points,
                rewards: [],
            });
            return;
        }
        this.reviewing = true;
        const generation = ++this.replayGeneration;
        const stale = () => !this.opened || generation !== this.replayGeneration;
        const failed = (error: unknown) => {
            if (!stale()) {
                GameLog.shared.classified("MODULE", "warn", "GuildWorldBossView", "世界首领回放失败：" + String(error));
                this.restoreLayout();
            }
        };
        void BattleReplayPreview.open(this.battleHost!, playback.bytes, false, undefined, undefined, "世界首领",
            true, async () => this.restoreLayout(), false, stale, undefined, undefined, "世界首领阵容", failed).then(stop => {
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
