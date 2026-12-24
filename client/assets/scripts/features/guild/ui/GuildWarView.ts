/**
 * 公会战地图：展示赛程、匹配、三路推进和战果，提供编队、战报及宝箱入口。
 * 地图资源和回放挂点保存在预制体，赛程、对局及领取交由公会战控制器处理。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { GuildWarViewArgs } from "../data/GuildViewData";
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BattleSessionManager } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { ComicBattleStage } from "../../battle/ui/ComicBattleStage";
import { RulesView } from "../../common/ui/RulesView";
import { FormationView } from "../../hero/ui/FormationView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import type { MainFormation } from "../../hero/data/HeroSnapshotData";
import { GuildModel } from "../GuildModel";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarLineupView } from "./GuildWarLineupView";
import { GuildWarHistoryView } from "./GuildWarHistoryView";
import { GuildWarRewardView } from "./GuildWarRewardView";
import type { GuildWarState } from "../../../game/protocol/Protocol";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-war",
    prefab: "bundles/module/guild/prefabs/GuildWarView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-feature",
    // 全屏背景与回放背景均已绑定 BlockInputEvents，切换时保留公共导航。
})
@ccclass("GuildWarView")
export class GuildWarView extends BaseView<GuildWarViewArgs> {
    /** 战场底图，随可见区域铺满。 */
    @property(UITransform) private background: UITransform | null = null;
    /** 两座城堡、四座传送门及赛程说明，按原版 640×1280 坐标对齐底图。 */
    @property(UITransform) private layout: UITransform | null = null;
    /** 右上角返回公会大厅的入口。 */
    @property(Button) private backButton: Button | null = null;
    /** 右侧查看赛程和匹配规则的入口。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 右侧战果宝箱入口，按返回的赛程状态提示可用条件。 */
    @property(Button) private chestButton: Button | null = null;
    /** 地图中间显示阶段、轮空或活跃人数的文字。 */
    @property(Label) private statusLabel: Label | null = null;
    /** 蓝方主城上方的对手名牌，只在权威匹配成功后显示。 */
    @property(Label) private opponentLabel: Label | null = null;
    /** 己方左、中、右城池入口，备战和调整阶段显示己方三路队列。 */
    @property([Button]) private ownTowers: Button[] = [];
    /** 敌方左、中、右城池入口，备战和调整阶段不公开阵容。 */
    @property([Button]) private enemyTowers: Button[] = [];
    /** 备战时提交个人公会战阵容的入口。 */
    @property(Button) private formationButton: Button | null = null;
    /** 己方主城下方根据阶段显示城池用途。 */
    @property(Label) private lineupHint: Label | null = null;
    /** 保存阵容后沿用同一入口显示修改编队。 */
    @property(Label) private formationCaption: Label | null = null;
    /** 备战与调整阶段，三座己方城池显示已出战队伍计数。 */
    @property([Label]) private roadCounts: Label[] = [];
    /** 开战后敌方三路的存活队伍计数，前两个阶段对己方隐藏。 */
    @property([Label]) private enemyCounts: Label[] = [];
    /** 己方左、中、右路后接对方左、中、右路的队伍进度填充。 */
    @property([Sprite]) private roadProgress: Sprite[] = [];
    /** 己方左、中、右路后接对方左、中、右路城池的正常图片。 */
    @property([SpriteFrame]) private normalTowers: SpriteFrame[] = [];
    /** 顺序与正常城池相同，服务端确认该路失守后使用。 */
    @property([SpriteFrame]) private brokenTowers: SpriteFrame[] = [];
    /** 对应路段的交战效果，沿用地图传送门同帧循环。 */
    @property([Sprite]) private clashes: Sprite[] = [];
    /** 居中显示公会胜负，不属于任一场玩家对战。 */
    @property(Sprite) private resultBanner: Sprite | null = null;
    /** 依次为公会获胜和战败的原版大横幅。 */
    @property([SpriteFrame]) private resultFrames: SpriteFrame[] = [];
    /** 玩家具备本轮宝箱领取资格时显示。 */
    @property(Node) private rewardReminder: Node | null = null;
    /** 回放时显示原版公会战实际战斗底图。 */
    @property(UITransform) private replayBackground: UITransform | null = null;
    /** 复用当前玩法页面挂载正式战报，退出后恢复地图。 */
    @property(Node) private replayHost: Node | null = null;
    /** 角色提交队伍后，在实际所在城池显示选中标记。 */
    @property([Sprite]) private ownRoadMarks: Sprite[] = [];
    /** 两侧四个传送门效果挂点，保持预制体保存的相对位置。 */
    @property([Sprite]) private portals: Sprite[] = [];
    /** 旧版 12 帧/秒的传送门循环序列，索引与源图帧号相同。 */
    @property([SpriteFrame]) private portalFrames: SpriteFrame[] = [];
    /** 页面解绑后为 false，停止读取状态和推进传送门。 */
    private opened = false;
    /** 打开或关闭时清零的传送门已播放秒数。 */
    private portalElapsed = 0;
    /** 四个传送门当前共同使用的帧编号，打开后从第零帧开始。 */
    private portalFrame = 0;
    /** 当前播放清理函数，关闭或主动退出时调用。 */
    private stopReplay: (() => void) | null = null;
    /** 每次启动或取消回放变化，拒绝旧的加载承诺覆盖新页面。 */
    private replayGeneration = 0;
    private readonly duel = new BattleSessionStage();

    /** 检查地图与编队静态绑定、接好城池入口，再读取当前公会的赛程。 */
    public onOpen(args?: GuildWarViewArgs): void {
        super.onOpen(args);
        if (!args || args.guildId !== GuildModel.instance.snapshot?.guild?.id
            || !this.background || !this.layout || !this.backButton || !this.rulesButton || !this.chestButton
            || !this.statusLabel || !this.opponentLabel || !this.formationButton || !this.formationCaption || !this.lineupHint
            || this.ownTowers.length !== 3 || this.enemyTowers.length !== 3
            || this.roadCounts.length !== 3 || this.enemyCounts.length !== 3 || this.ownRoadMarks.length !== 3
            || this.roadProgress.length !== 6 || this.normalTowers.length !== 6 || this.brokenTowers.length !== 6
            || this.clashes.length !== 3 || !this.resultBanner || this.resultFrames.length !== 2
            || !this.rewardReminder || !this.replayBackground || !this.replayHost
            || this.portals.length !== 4 || this.portalFrames.length !== 15) {
            throw new Error("公会战预制体绑定或当前会籍无效");
        }
        this.opened = true;
        this.fit();
        this.onClick(this.backButton, () => this.back());
        this.onClick(this.rulesButton, () => this.openRules());
        this.onClick(this.chestButton, () => this.openChest());
        this.onClick(this.formationButton, () => this.openFormation());
        this.ownTowers.forEach((tower, index) => this.onClick(tower, () => this.openTower(true, index + 1)));
        this.enemyTowers.forEach((tower, index) => this.onClick(tower, () => this.openTower(false, index + 1)));
        this.onEvent(GuildEvent.WarUpdated, this.render);
        this.onEvent(GuildEvent.Updated, this.checkMembership);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.tick, 1);
        GuildWarController.instance.setVisible(args.guildId);
        this.render();
        const manager = BattleSessionManager.instance;
        const current = manager.get("guild-war");
        if (current) {
            if (current.payload.guildId === args.guildId) {
                this.startReplay(current.bytes, true);
            } else {
                manager.clear(current);
            }
        }
    }

    /** 停止倒计时、地图演出与独立回放，归还窗口的赛程订阅。 */
    public onClose(): void {
        if (!this.opened) {
            return;
        }
        this.opened = false;
        this.duel.detach();
        this.finishReplay();
        this.unschedule(this.tick);
        this.portalElapsed = 0;
        this.portalFrame = 0;
        GuildWarController.instance.setVisible(null);
    }

    /** 使用旧版动作速率推进传送门与交战烟雾的原始序列。 */
    public update(dt: number): void {
        if (!this.opened) {
            return;
        }
        this.portalElapsed = (this.portalElapsed + dt) % (this.portalFrames.length / 12);
        const frame = Math.floor(this.portalElapsed * 12) % this.portalFrames.length;
        if (frame !== this.portalFrame) {
            this.portalFrame = frame;
            for (const sprite of [...this.portals, ...this.clashes]) {
                sprite.spriteFrame = this.portalFrames[frame]!;
            }
        }
    }

    /** 地图和战报底图铺满可见视口，城池保持三条路线的相对位置。 */
    private fit(): void {
        const size = ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.background!.setContentSize(size.width, size.height);
        this.layout!.node.setScale(size.width / this.layout!.width, size.height / this.layout!.height, 1);
        this.replayBackground!.setContentSize(size.width, size.height);
        this.replayHost!.getComponent(UITransform)!.setContentSize(size.width, size.height);
    }

    /** 当前会籍已变化时关闭此页，避免旧公会的布局继续显示。 */
    private checkMembership(): void {
        const current = GuildModel.instance.snapshot;
        if (current && current.guild?.id !== this.args?.guildId) {
            this.close();
        }
    }

    /** 服务端边界到达时交给控制器补读，并更新地图中央的秒数。 */
    private tick(): void {
        GuildWarController.instance.refreshAtBoundary();
        this.render();
    }

    /** 根据当前公会的服务端赛程绘制地图、战线与领奖入口。 */
    private render(): void {
        if (!this.opened) {
            return;
        }
        const snapshot = GuildWarModel.instance.snapshot;
        const state = snapshot?.guildId === this.args?.guildId ? snapshot : null;
        const opponent = state?.opponent;
        const plate = this.opponentLabel!.node.parent!;
        plate.active = !!opponent;
        this.opponentLabel!.string = opponent ? `[${opponent.serverId}] ${opponent.name}` : "";
        const waiting = GuildWarController.instance.busy ? GlobalI18n.instance.t("guild.warScheduleLoading") : GlobalI18n.instance.t("guild.warSchedulePending");
        this.statusLabel!.string = state ? this.stageCaption(state) : waiting;
        const preparing = state?.stage === "PREPARE" && state.matchStatus === "MATCHED";
        const adjusting = state?.stage === "ADJUST" && state.matchStatus === "MATCHED";
        const currentBattle = state?.battle?.roundStartSeconds === state?.roundStartSeconds ? state?.battle : undefined;
        this.statusLabel!.node.parent!.active = !currentBattle || currentBattle.result === "NONE" && currentBattle.status === "SETTLED";
        this.resultBanner!.node.active = !!currentBattle && currentBattle.result !== "NONE";
        if (this.resultBanner!.node.active) {
            this.resultBanner!.spriteFrame = this.resultFrames[currentBattle!.result === "WIN" ? 0 : 1];
        }
        this.rewardReminder!.active = !!state?.rewardClaimable;
        this.formationButton!.node.active = preparing;
        this.formationCaption!.string = state?.lineup?.ownRoad ? GlobalI18n.instance.t("guild.warChangeFormation") : GlobalI18n.instance.t("guild.warSetTeam");
        this.lineupHint!.node.parent!.active = preparing || adjusting;
        this.lineupHint!.string = preparing ? GlobalI18n.instance.t("guild.warSetupHint") : GlobalI18n.instance.t("guild.warLeaderHint");
        this.renderRoadCounts(preparing || adjusting ? state : null, currentBattle);
    }

    /** 备战时显示己方人数，开战后根据真实存活人数和失守线路渲染城池。 */
    private renderRoadCounts(state: GuildWarState | null, battle: GuildWarState["battle"]): void {
        const lineup = state?.lineup;
        const counts = [0, 0, 0];
        lineup?.members.forEach(team => counts[team.road - 1]++);
        const ownRoad = lineup?.ownRoad ?? GuildWarModel.instance.snapshot?.lineup?.ownRoad;
        this.roadCounts.forEach((label, index) => {
            const road = battle?.roads.find(entry => entry.road === index + 1);
            const ownAlive = road?.ownAlive ?? counts[index];
            const ownTotal = road?.ownTotal ?? counts[index];
            this.paintTower(label, this.ownTowers[index], index, !!lineup || !!road, ownAlive, ownTotal, road?.result === "LOSE");
            this.paintTower(this.enemyCounts[index], this.enemyTowers[index], index + 3, !!road,
                road?.opponentAlive ?? 0, road?.opponentTotal ?? 0, road?.result === "WIN");
            this.ownRoadMarks[index].node.active = (!!lineup || !!road) && ownRoad === index + 1;
            if (index !== 1) {
                const portalIndex = index === 0 ? 0 : 1;
                this.portals[portalIndex].node.active = road?.result !== "WIN";
                this.portals[portalIndex + 2].node.active = road?.result !== "LOSE";
            }
            const fighting = battle?.status === "FIGHTING" && !!road && road.ownAlive > 0 && road.opponentAlive > 0;
            const clash = this.clashes[index].node;
            clash.active = fighting;
            if (fighting && road) {
                const front = road.ownAlive / (road.ownAlive + road.opponentAlive) - 0.5;
                const distance = this.enemyTowers[index].node.position.y - this.ownTowers[index].node.position.y;
                clash.setPosition(clash.position.x, 50 + distance * front, clash.position.z);
            }
        });
    }

    /** 启用城池队数、存活比例和失守图，未开战保持正常城池。 */
    private paintTower(label: Label, tower: Button, index: number, visible: boolean, alive: number, total: number,
        destroyed: boolean): void {
        label.node.parent!.active = visible;
        label.string = `${alive}/${total}`;
        this.roadProgress[index].fillRange = total > 0 ? alive / total : destroyed ? 0 : 1;
        tower.node.getComponent(Sprite)!.spriteFrame = destroyed ? this.brokenTowers[index] : this.normalTowers[index];
    }

    /** 准备阶段查看己方编队，开战后两侧同一路的城池打开真实战况。 */
    private openTower(own: boolean, road: number): void {
        const state = GuildWarModel.instance.snapshot;
        if (!state) {
            return;
        }
        if (state.battle && ["FIGHTING", "REST"].includes(state.stage)) {
            const ownName = GuildModel.instance.snapshot?.guild?.name ?? GlobalI18n.instance.t("guild.ownGuild");
            void GlobalUI.instance.openChild(this, GuildWarHistoryView, {
                road, ownName, opponentName: state.opponent?.name,
                sides: [GlobalI18n.instance.t("guild.ownSide"), state.opponent ? `[${state.opponent.serverId}]` : GlobalI18n.instance.t("guild.enemySide")],
                play: (bytes: Uint8Array, current: boolean) => this.startReplay(bytes, current),
            }).catch(() => {
                // 预制体加载失败使用框架反馈。
            });
            return;
        }
        if (state.matchStatus !== "MATCHED" || (state.stage !== "PREPARE" && state.stage !== "ADJUST")) {
            return;
        }
        if (!own) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.enemyPrivate"));
            return;
        }
        if (!state.lineup) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warQueueSync"));
            return;
        }
        void GlobalUI.instance.openChild(this, GuildWarLineupView).catch(() => {
            // 加载失败由通用框架反馈。
        });
    }

    /** 从详情切到原公会战回放场景，双方称谓取自冻结战报，关闭后丢弃迟到加载。 */
    private startReplay(bytes: Uint8Array, current: boolean): void {
        if (!this.opened) {
            return;
        }
        this.finishReplay();
        const generation = this.replayGeneration;
        GlobalUI.instance.closeChildren(this);
        this.layout!.node.active = false;
        this.background!.node.active = false;
        this.replayBackground!.node.active = true;
        this.replayHost!.active = true;
        if (current) {
            const manager = BattleSessionManager.instance;
            const session = manager.get("guild-war") ?? manager.start("guild-war", bytes,
                GlobalI18n.instance.t("guild.enemyFormation"), { guildId: this.args!.guildId });
            void this.duel.attach(session, this.replayHost!, () => {
                this.duel.confirm();
                this.finishReplay();
            }, session.report.names.attacker || GlobalI18n.instance.t("guild.warFormation"));
            return;
        }
        const stale = () => !this.opened || this.replayGeneration !== generation;
        const back = () => {
            if (!stale()) {
                this.finishReplay();
            }
        };
        const failed = (error: unknown) => {
            if (!stale()) {
                GlobalLog.shared.classified("MODULE", "warn", "GuildWarView", "公会战战报播放失败：" + String(error));
                GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warReplayFailed"));
                this.finishReplay();
            }
        };
        void ComicBattleStage.open(this.replayHost!, bytes, {
            title: GlobalI18n.instance.t("guild.enemyFormation"), complete: async () => back(), stale,
            formation: names => names.attacker || GlobalI18n.instance.t("guild.warFormation"), fail: failed,
        }).then(stop => {
                if (stale()) {
                    stop();
                } else {
                    this.stopReplay = stop;
                }
            }, failed);
    }

    /** 取消正在加载或播放的战报，并在地图仍打开时恢复战线。 */
    private finishReplay(): void {
        this.replayGeneration++;
        const stop = this.stopReplay;
        this.stopReplay = null;
        stop?.();
        if (this.opened) {
            this.replayHost!.active = false;
            this.replayBackground!.node.active = false;
            this.background!.node.active = true;
            this.layout!.node.active = true;
            this.render();
        }
    }

    /** 备战时编辑独立英雄及女神阵容，首次选择人数最少的路线。 */
    private openFormation(): void {
        const lineup = GuildWarModel.instance.snapshot?.lineup;
        if (!lineup) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warFormationSync"));
            return;
        }
        if (!lineup.canSave) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warFormationIneligible"));
            return;
        }
        const heroes = HeroRosterModel.instance.snapshot.heroes;
        if (!heroes.some(hero => hero.level >= lineup.minHeroLevel)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.heroLevelMissing", lineup.minHeroLevel));
            return;
        }
        const controller = GuildWarController.instance;
        const counts = [0, 0, 0];
        lineup.members.forEach(member => counts[member.road - 1]++);
        const initialRoad = lineup.ownRoad || counts.indexOf(Math.min(...counts)) + 1;
        void GlobalUI.instance.openChild(this, FormationView, {
            title: GlobalI18n.instance.t("guild.warFormationTitle"),
            roadSelection: { initialRoad, requirement: GlobalI18n.instance.t("guild.warHeroLevel", lineup.minHeroLevel) },
            formation: {
                read: () => this.readFormation(),
                readGoddessId: () => GuildWarModel.instance.snapshot?.lineup?.goddessId,
                allowOwnedHero: hero => hero.level >= lineup.minHeroLevel,
                save: (draft, done, road) => controller.saveFormation(road ?? initialRoad, draft, done),
                watch: changed => GlobalEvent.instance.on(GuildEvent.WarUpdated, this, changed),
            },
            complete: () => {},
        }).catch(() => {
            // 加载失败由通用框架反馈。
        });
    }

    /** 读取实际公会战站位，九号助战格仅由服务端返回的开放位置启用。 */
    private readFormation(): MainFormation | null {
        const current = HeroRosterModel.instance.snapshot.mainFormation;
        const lineup = GuildWarModel.instance.snapshot?.lineup;
        if (!current || !lineup?.canSave) {
            return null;
        }
        const formationId = lineup.formationId || current.formationId;
        const assistanceUnlocked = lineup.openPositions.includes(9);
        return {
            version: lineup.revision,
            formationId,
            unlockedIds: current.unlockedIds,
            assistanceUnlocked,
            slots: lineup.slots,
            options: current.options?.map(option => ({
                formationId: option.formationId,
                openPositions: option.formationId === lineup.formationId && lineup.openPositions.length
                    ? lineup.openPositions
                    : option.openPositions.filter(position => position !== 9 || assistanceUnlocked),
            })),
        };
    }

    /** 仅显示已确认的匹配结果，秒数取服务端校准时钟。 */
    private stageCaption(state: GuildWarState): string {
        const now = GlobalClock.instance.nowSeconds();
        const remaining = now === null ? 0 : Math.max(0, state.nextStageTime - now);
        const countdown = remaining > 0
            ? [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
                .map(value => String(value).padStart(2, "0")).join(":")
            : "";
        switch (state.stage) {
            case "REST":
                return GlobalI18n.instance.t("guild.warSchedule");
            case "LOCKED":
                return countdown ? GlobalI18n.instance.t("guild.warNotOpenCountdown", countdown) : GlobalI18n.instance.t("guild.warNotOpen");
        }
        switch (state.matchStatus) {
            case "MATCHING":
                return GlobalI18n.instance.t("guild.warMatching");
            case "INACTIVE":
                return GlobalI18n.instance.t("guild.warNotMatched", state.activeMembers, state.minimumActiveMembers);
            case "BYE":
                return GlobalI18n.instance.t("guild.warBye");
        }
        if (state.matchStatus !== "MATCHED") {
            return GlobalI18n.instance.t("guild.warMissingResult");
        }
        if (state.stage === "FIGHTING") {
            return state.battle?.status === "SETTLED" ? GlobalI18n.instance.t("guild.warEnded")
                : GlobalI18n.instance.t("guild.warOngoing");
        }
        const phase = state.stage === "PREPARE" ? GlobalI18n.instance.t("guild.warMemberPhase") : GlobalI18n.instance.t("guild.warLeaderPhase");
        const eligibility = state.eligibleMember ? GlobalI18n.instance.t("guild.warEligible") : GlobalI18n.instance.t("guild.warIneligible");
        return `${phase}${countdown ? " " + countdown : ""}\n${eligibility}`;
    }

    /** 返回公会大厅，采用子窗打开时由父页继续显示。 */
    private back(): void {
        const backToGuild = this.args?.backToGuild;
        this.close();
        backToGuild?.();
    }

    /** 打开原公会战赛程、路战和发奖规则。 */
    private openRules(): void {
        void GlobalUI.instance.openChild(this, RulesView, {
            title: GlobalI18n.instance.t("guild.war"),
            message: [
                GlobalI18n.instance.t("guild.warRule1"),
                GlobalI18n.instance.t("guild.warRule2"),
                GlobalI18n.instance.t("guild.warRule3"),
                GlobalI18n.instance.t("guild.warRule4"),
            ].join("\n"),
        }).catch(() => { /* 开窗加载失败由通用框架反馈。 */ });
    }

    /** 可用期内打开本会奖池，其他时段给出服务器阶段对应的提示。 */
    private openChest(): void {
        const state = GuildWarModel.instance.snapshot;
        if (!state || state.guildId !== this.args?.guildId) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warSync"));
        } else if (state.rewardAvailable) {
            void GlobalUI.instance.openChild(this, GuildWarRewardView).catch(() => {
                // 预制体加载失败使用框架反馈。
            });
        } else if (state.stage === "LOCKED") {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warServerClosed"));
        } else if (state.stage === "REST") {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warNoEvent"));
        } else if (state.matchStatus !== "MATCHED") {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warChestEmpty"));
        } else {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warChestAfter"));
        }
    }
}
