/**
 * 公会战地图：展示赛程、匹配、三路推进和战果，提供编队、战报及宝箱入口。
 * 地图资源和回放挂点保存在预制体，赛程、对局及领取交由公会战控制器处理。
 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GameLog } from "../../../core/GameLog";
import { ServerClock } from "../../../core/ServerClock";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { BattleReplayPreview } from "../../battle/ui/BattleReplayPreview";
import { RulesView } from "../../common/ui/RulesView";
import { FormationView } from "../../hero/ui/FormationView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import type { MainFormation } from "../../hero/data/HeroSnapshotUtils";
import { GuildModel } from "../GuildModel";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarLineupView } from "./GuildWarLineupView";
import { GuildWarHistoryView } from "./GuildWarHistoryView";
import { GuildWarRewardView } from "./GuildWarRewardView";
import type { GuildWarState } from "../../../platform/Protocol";

/** 两个入口提供当前会籍，主城入口返回时切到公会大厅。 */
export interface GuildWarViewArgs {
    /** 发起查询前确认的当前公会编号。 */
    readonly guildId: string;
    /** 从公会大厅打开时省略，关闭后自然露出父页。 */
    readonly backToGuild?: () => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-war",
    prefab: "bundles/module/guild/prefabs/GuildWarView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-feature",
    modal: { mask: false, closeOnOutside: false },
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
        this.listen(this.backButton, () => this.back());
        this.listen(this.rulesButton, () => this.openRules());
        this.listen(this.chestButton, () => this.openChest());
        this.listen(this.formationButton, () => this.openFormation());
        this.ownTowers.forEach((tower, index) => this.listen(tower, () => this.openTower(true, index + 1)));
        this.enemyTowers.forEach((tower, index) => this.listen(tower, () => this.openTower(false, index + 1)));
        this.ownListener(EventDispatcher.instance.on("guild.war.updated", this, this.render));
        this.ownListener(EventDispatcher.instance.on("guild.updated", this, this.checkMembership));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.tick, 1);
        GuildWarController.instance.setVisible(args.guildId);
        this.render();
    }

    /** 停止倒计时、地图演出与独立回放，归还窗口的赛程订阅。 */
    public onClose(): void {
        if (!this.opened) {
            return;
        }
        this.opened = false;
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

    /** 仅保留本次按钮监听，关闭时不移除其他窗口的回调。 */
    private listen(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action, this);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action, this);
            }
        });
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
        const waiting = GuildWarController.instance.busy ? "正在读取公会战赛程" : "等待公会战赛程同步";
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
        this.formationCaption!.string = state?.lineup?.ownRoad ? "修改编队" : "设置队伍";
        this.lineupHint!.node.parent!.active = preparing || adjusting;
        this.lineupHint!.string = preparing ? "点击己方城池查看或更换路线" : "会长和副会长可点击己方城池调整队列";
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
            const ownName = GuildModel.instance.snapshot?.guild?.name ?? "己方公会";
            void UIManager.instance.openChild(this, GuildWarHistoryView, {
                road, ownName, opponentName: state.opponent?.name,
                sides: ["己方", state.opponent ? `[${state.opponent.serverId}]` : "对方"],
                play: (bytes: Uint8Array) => this.startReplay(bytes),
            }).catch(() => {
                // 预制体加载失败使用框架反馈。
            });
            return;
        }
        if (state.matchStatus !== "MATCHED" || (state.stage !== "PREPARE" && state.stage !== "ADJUST")) {
            return;
        }
        if (!own) {
            UIManager.instance.toast("对方的布阵信息是机密");
            return;
        }
        if (!state.lineup) {
            UIManager.instance.toast("正在同步公会战队列");
            return;
        }
        void UIManager.instance.openChild(this, GuildWarLineupView).catch(() => {
            // 加载失败由通用框架反馈。
        });
    }

    /** 从详情切到原公会战回放场景，双方称谓取自冻结战报，关闭后丢弃迟到加载。 */
    private startReplay(bytes: Uint8Array): void {
        if (!this.opened) {
            return;
        }
        this.finishReplay();
        const generation = this.replayGeneration;
        UIManager.instance.closeChildren(this);
        this.layout!.node.active = false;
        this.background!.node.active = false;
        this.replayBackground!.node.active = true;
        this.replayHost!.active = true;
        const stale = () => !this.opened || this.replayGeneration !== generation;
        const back = () => {
            if (!stale()) {
                this.finishReplay();
            }
        };
        const failed = (error: unknown) => {
            if (!stale()) {
                GameLog.shared.classified("MODULE", "warn", "GuildWarView", "公会战战报播放失败：" + String(error));
                UIManager.instance.toast("公会战战报播放失败");
                this.finishReplay();
            }
        };
        void BattleReplayPreview.open(this.replayHost!, bytes, false, back, undefined, "对方阵容", true,
            async () => back(), false, stale, undefined, undefined, names => names.attacker || "公会战阵容", failed).then(stop => {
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
            UIManager.instance.toast("正在同步公会战阵容");
            return;
        }
        if (!lineup.canSave) {
            UIManager.instance.toast("当前没有本轮编队资格");
            return;
        }
        const heroes = HeroRosterModel.instance.snapshot.heroes;
        if (!heroes.some(hero => hero.level >= lineup.minHeroLevel)) {
            UIManager.instance.toast(`没有达到 ${lineup.minHeroLevel} 级的可出战英雄`);
            return;
        }
        const controller = GuildWarController.instance;
        const counts = [0, 0, 0];
        lineup.members.forEach(member => counts[member.road - 1]++);
        const initialRoad = lineup.ownRoad || counts.indexOf(Math.min(...counts)) + 1;
        void UIManager.instance.openChild(this, FormationView, {
            title: "公会战布阵",
            roadSelection: { initialRoad, requirement: `${lineup.minHeroLevel} 级及以上英雄才可出战` },
            formation: {
                read: () => this.readFormation(),
                readGoddessId: () => GuildWarModel.instance.snapshot?.lineup?.goddessId,
                allowOwnedHero: hero => hero.level >= lineup.minHeroLevel,
                save: (draft, done, road) => controller.saveFormation(road ?? initialRoad, draft, done),
                watch: changed => EventDispatcher.instance.on("guild.war.updated", this, changed),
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
        const now = ServerClock.instance.nowSeconds();
        const remaining = now === null ? 0 : Math.max(0, state.nextStageTime - now);
        const countdown = remaining > 0
            ? [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
                .map(value => String(value).padStart(2, "0")).join(":")
            : "";
        switch (state.stage) {
            case "REST":
                return "公会战每周二、四、六举行\n请做好准备";
            case "LOCKED":
                return countdown ? `公会战尚未开放\n开放倒计时 ${countdown}` : "公会战尚未开放";
        }
        switch (state.matchStatus) {
            case "MATCHING":
                return "正在匹配公会\n请稍候";
            case "INACTIVE":
                return `本轮未进入匹配\n活跃成员 ${state.activeMembers} / ${state.minimumActiveMembers}`;
            case "BYE":
                return "本轮公会战轮空\n暂无匹配对手";
        }
        if (state.matchStatus !== "MATCHED") {
            return "本轮暂无匹配结果";
        }
        if (state.stage === "FIGHTING") {
            return state.battle?.status === "SETTLED" ? "本轮公会战已结束"
                : "公会战进行中\n点击城池查看战况";
        }
        const phase = state.stage === "PREPARE" ? "成员编队阶段" : "会长调整阶段";
        const eligibility = state.eligibleMember ? "已获得本轮参赛资格" : "本轮匹配名单未包含当前成员";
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
        void UIManager.instance.openChild(this, RulesView, {
            title: "公会战",
            message: [
                "1、公会战每周二、四、六举行，新服开服满三个自然日后解锁。",
                "2、活动日 0 点自动匹配，最近三天活跃成员不少于 5 人的公会优先匹配，找不到对手时轮空。",
                "3、0:00 至 19:00 为成员编队阶段，80 级及以上英雄可出战。19:00 至 20:00 由会长和副会长调整三路出场顺序。",
                "4、20:00 开始三路自动对战，攻破更多城池的一方获胜。参战成员当日可领取战果宝箱，公会成员通过邮件获得奖励。",
            ].join("\n"),
        }).catch(() => { /* 开窗加载失败由通用框架反馈。 */ });
    }

    /** 可用期内打开本会奖池，其他时段给出服务器阶段对应的提示。 */
    private openChest(): void {
        const state = GuildWarModel.instance.snapshot;
        if (!state || state.guildId !== this.args?.guildId) {
            UIManager.instance.toast("正在同步公会战状态");
        } else if (state.rewardAvailable) {
            void UIManager.instance.openChild(this, GuildWarRewardView).catch(() => {
                // 预制体加载失败使用框架反馈。
            });
        } else if (state.stage === "LOCKED") {
            UIManager.instance.toast("区服尚未开放公会战");
        } else if (state.stage === "REST") {
            UIManager.instance.toast("今天没有公会战");
        } else if (state.matchStatus !== "MATCHED") {
            UIManager.instance.toast("本轮暂无战果宝箱");
        } else {
            UIManager.instance.toast("本轮公会战结算后可领取战果宝箱");
        }
    }
}
