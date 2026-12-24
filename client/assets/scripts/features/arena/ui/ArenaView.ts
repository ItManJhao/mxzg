/** 竞技场四页共用窗口，负责绑定原资源和触发角色行为。榜单、周宝箱和奖励档位均来自竞技场模型。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import type { MarketOffer } from "../../market/data/MarketModelData";
import type { ArenaOpponentData, ArenaRankingData, ArenaReward, ArenaState } from "../data/ArenaModelData";
import { _decorator, AudioSource, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { AccountModel } from "../../account/AccountModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BattleSessionManager } from "../../battle/BattleSessionManager";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { MarketBuyView } from "../../market/ui/MarketBuyView";
import { ArenaController } from "../ArenaController";
import { ArenaModel } from "../ArenaModel";
import { ArenaDialogs } from "./ArenaDialogs";
import { ArenaEntryCell } from "./ArenaEntryCell";
import { ArenaHistoryView } from "./ArenaHistoryView";
import { ArenaRankCell } from "./ArenaRankCell";
import { ArenaRewardCell } from "./ArenaRewardCell";
import { ArenaEvent } from "../utils/ArenaEvent";

const { ccclass, property } = _decorator;
const i18n = GlobalI18n.instance;
const tabs = ["challenge", "ranking", "daily", "season"] as const;
type ArenaTab = (typeof tabs)[number];

/** 附着在主城上的竞技弹窗退出时将背景音源交还给调用方。 */
interface ArenaViewArgs {
    readonly resumeHomeMusic?: () => void;
    /** 从当前账号快照读取竞技券购买所需的钻石余额。 */
    readonly account?: AccountModel;
}

@UIRegistry.view({
    id: "arena",
    prefab: "bundles/module/arena/prefabs/ArenaView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("ArenaView")
export class ArenaView extends BaseView<ArenaViewArgs> {
    /** 主窗口和镶在顶部的冠军赛横幅一起显隐。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 进入录像场景时启用原竞技场背景。 */
    @property(Node) private battleBackground: Node | null = null;
    /** 通用录像挂在玩法页自己的战场节点。 */
    @property(Node) private battleHost: Node | null = null;
    /** 菜单和战场分别复用对应原音乐。 */
    @property(AudioSource) private lobbyMusic: AudioSource | null = null;
    /** 录像期间播放原竞技场战场配乐。 */
    @property(AudioSource) private battleMusic: AudioSource | null = null;
    /** 关闭主窗口回到主城。 */
    @property(Button) private backButton: Button | null = null;
    /** 顶栏冠军赛入口。 */
    @property(Button) private championButton: Button | null = null;
    /** 联网后取得下一组候选。 */
    @property(Button) private refreshButton: Button | null = null;
    /** 换对手时显示服务端冷却。 */
    @property(Label) private refreshLabel: Label | null = null;
    /** 当前竞技积分。 */
    @property(Label) private scoreLabel: Label | null = null;
    /** 当前实际排行或榜外说明。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 选敌读取中或候选为空时的玩法状态。 */
    @property(Label) private phaseLabel: Label | null = null;
    /** 背包实际门票数量。 */
    @property(Label) private ticketLabel: Label | null = null;
    /** 打开购买一张门票的确认窗口。 */
    @property(Button) private ticketButton: Button | null = null;
    /** 原版四页选项卡，从挑战到排名奖励。 */
    @property(UITabGroup) private tabGroup: UITabGroup = null!;
    /** 挑战、排行和共用奖表三块静态区域。 */
    @property(UIStateSwitch) private pages: UIStateSwitch = null!;
    /** 挑战候选列表。 */
    @property(SuperScroll) private entries: SuperScroll | null = null;
    /** 排行玩家列表。 */
    @property(SuperScroll) private rankingEntries: SuperScroll | null = null;
    /** 每日和赛季共享一套奖励表。 */
    @property(SuperScroll) private rewardEntries: SuperScroll | null = null;
    /** 排行底部原黄色卡。 */
    @property(ArenaRankCell) private ownRank: ArenaRankCell | null = null;
    /** 奖励页底部显示自身档位。 */
    @property(ArenaRewardCell) private ownRewards: ArenaRewardCell | null = null;
    /** 点击编辑当前竞技场的独立防守阵容。 */
    @property(Button) private defenseButton: Button | null = null;
    /** 打开从当前账号读取的挑战记录。 */
    @property(Button) private historyButton: Button | null = null;
    /** 点选跳过开关，资格和偏好交控制器管理。 */
    @property(Button) private skipButton: Button | null = null;
    /** 只在实际启用跳过时显示原版对勾。 */
    @property(Node) private skipCheck: Node | null = null;
    /** 挑战剩余时间，按服务器时间每秒刷新。 */
    @property(CountdownLabel) private challengeClock: CountdownLabel = null!;
    /** 每日结算与赛季结算倒计时。 */
    @property(CountdownLabel) private rewardClock: CountdownLabel = null!;
    /** 进度条上的六个周宝箱入口。 */
    @property([Button]) private chestButtons: Button[] = [];
    /** 周宝箱实际目标次数。 */
    @property([Label]) private chestLabels: Label[] = [];
    /** 静态共用宝箱的关闭和已达成样式，各三档。 */
    @property([SpriteFrame]) private chestFrames: SpriteFrame[] = [];
    /** 已参加的挑战次数。 */
    @property(Label) private weeklyCount: Label | null = null;
    /** 达成间距之间线性填充周进度条。 */
    @property(Sprite) private weeklyFill: Sprite | null = null;
    /** 进入竞技场独立商店。 */
    @property(Button) private shopButton: Button | null = null;

    /** 当前显示页关闭时中止录像，防止迟到结果穿透到主城。 */
    private playback: SettledBattlePlayback | null = null;
    /** 切页仅切换呈现，权威结算由控制器保存。 */
    private tab: ArenaTab = "challenge";
    /** 已刷新过的上海日界周期，避免同一个截止点每秒发包。 */
    private checkedReset = 0;

    /** 建立四页及旧挑战操作，读取竞技场和赛季所需数据。 */
    public onOpen(args?: ArenaViewArgs): void {
        super.onOpen(args);
        const controller = ArenaController.instance;
        for (const list of [this.entries, this.rankingEntries, this.rewardEntries]) {
            list!.validateBindings();
        }
        this.playback = new SettledBattlePlayback(this, this.battleHost!, i18n.t("arena.title"), () => this.finishBattle());
        this.tabGroup.select(this.tab, false);
        this.ownListener(this.tabGroup.onChange(key => this.setTab(key as ArenaTab)));
        this.tabGroup.onReselect = key => this.setTab(key as ArenaTab);
        this.chestButtons.forEach((button, index) => this.onClick(button, () => this.openChest(index)));
        this.onClick(this.backButton!, () => this.close());
        this.onClick(this.championButton!, () => GlobalUI.instance.toast(i18n.t("arena.championsClosed")));
        this.onClick(this.refreshButton!, () => controller.refreshOpponents());
        this.onClick(this.ticketButton!, () => this.confirmTicket());
        this.onClick(this.defenseButton!, () => ArenaDialogs.openDefense(this));
        this.onClick(this.historyButton!, () => this.openHistory());
        this.onClick(this.skipButton!, () => controller.setSkipBattle(!controller.skipBattle));
        this.onClick(this.shopButton!, () => ArenaDialogs.openShop(this));
        this.listenReward(this.rewardEntries!.list.node);
        this.listenReward(this.ownRewards!.node.parent!);
        this.onEvent(ArenaEvent.Updated, this.render);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.checkReset, 1);
        AudioPreferences.playMusic(this.lobbyMusic!);
        controller.setVisible(true);
        controller.openRanking();
        this.render();
    }

    /** 关窗释放列表事件、音源和正在播放的战报。 */
    public onClose(): void {
        ArenaController.instance.setVisible(false);
        this.unschedule(this.checkReset);
        this.challengeClock.stop();
        this.rewardClock.stop();
        this.tabGroup.onReselect = undefined;
        this.playback?.close();
        this.playback = null;
        if (this.battleMusic) {
            AudioPreferences.stopMusic(this.battleMusic);
        }
        if (this.lobbyMusic) {
            AudioPreferences.stopMusic(this.lobbyMusic);
        }
        this.args?.resumeHomeMusic?.();
    }

    /** 用原窗口宽度和横幅范围适配屏幕，战场本身填满可见区域。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, box.width / panel.width, box.height / 1154);
        panel.node.setScale(scale, scale, 1);
        this.battleBackground!.getComponent(UITransform)!.setContentSize(box.width, box.height);
    }

    /** 赛季奖励内层列表把物品选择交给统一道具说明窗。 */
    private listenReward(content: Node): void {
        content.on(ArenaRewardCell.INSPECT, this.inspectReward, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.targetOff(this);
            }
        });
    }

    /** 切换页签时读取需要的真实榜单或赛季，并把新奖表复位。 */
    private setTab(tab: ArenaTab): void {
        this.tab = tab;
        const controller = ArenaController.instance;
        if (tab === "ranking") {
            controller.openRanking();
        } else if (tab !== "challenge") {
            controller.openSeason();
            controller.openRanking();
            this.rewardEntries!.toStart();
        }
        this.render();
    }

    /** 消费一次已结算战报。其他更新只重画活动中的页签。 */
    private render = (): void => {
        if (this.playback?.active) {
            return;
        }
        const model = ArenaModel.instance;
        const manager = BattleSessionManager.instance;
        const current = manager.get("arena");
        const battle = current?.payload ?? model.takeBattle();
        if (battle) {
            this.panel!.node.active = false;
            this.battleBackground!.active = true;
            this.battleHost!.active = true;
            const session = current ?? manager.start("arena", battle.bytes, i18n.t("arena.title"), battle, battle.skipPlayback);
            if (!session.finished) {
                AudioPreferences.playMusic(this.battleMusic!);
            }
            this.playback!.play(session, () => AudioPreferences.stopMusic(this.battleMusic!));
            return;
        }
        const tab = tabs.indexOf(this.tab);
        this.pages.setState(this.tab);
        if (tab === 0) {
            this.paintChallenge(model.state);
        } else if (tab === 1) {
            this.paintRankings();
        } else {
            this.paintRewards();
        }
        this.drawClocks();
    };

    /** 对手按战力由低至高展示，是否免费和是否有票均以当前服务端状态为准。 */
    private paintChallenge(state: ArenaState | null): void {
        const controller = ArenaController.instance;
        const model = ArenaModel.instance;
        const own = model.ranking?.own;
        this.rankLabel!.string = i18n.t("arena.rank", own ? own.rank || i18n.t("progressUi.unranked") : "—");
        this.scoreLabel!.string = i18n.t("arena.points", state ? LocalizedNumberUtils.formatCompact(state.score) : "—");
        this.ticketLabel!.string = state ? LocalizedNumberUtils.formatCompact(state.ticketBalance) : "—";
        this.ticketButton!.interactable = !!state && !controller.busy;
        const entries = [...(state?.opponents ?? [])].sort((a, b) => a.power - b.power);
        this.phaseLabel!.node.active = entries.length === 0;
        this.phaseLabel!.string = i18n.t(state ? "arena.noOpponent" : "arena.loading");
        this.entries!.list.setData<ArenaOpponentData>(entries, (node, entry) => {
            node.getComponent(ArenaEntryCell)!.render(entry, !!state && !controller.busy,
                () => this.challenge(entry, state!), (state?.freeRemaining ?? 0) > 0);
        });
        this.skipCheck!.active = controller.skipBattle;
        this.paintChests();
    }

    /** 先检查真实次数，不能挑战时复用现有购票确认。 */
    private challenge(entry: ArenaOpponentData, state: ArenaState): void {
        const controller = ArenaController.instance;
        if (controller.busy) {
            return;
        }
        if (state.freeRemaining > 0 || state.ticketBalance > 0) {
            controller.challenge(entry.id, entry.roleId);
        } else {
            this.confirmTicket();
        }
    }

    /** 本期榜单和下方个人行直接使用服务端返回的资料。 */
    private paintRankings(): void {
        const ranking = ArenaModel.instance.ranking;
        const controller = ArenaController.instance;
        const own = ranking?.own;
        this.rankingEntries!.list.setData<ArenaRankingData>(ranking?.entries ?? [], (node, row) => {
            const isOwn = row.roleId === own?.roleId;
            const canLike = !isOwn && !row.liked && !controller.busy && !!ranking?.likesRemaining;
            node.getComponent(ArenaRankCell)!.paint(row, isOwn, canLike ? () => controller.like(row.roleId) : null);
        });
        this.ownRank!.node.active = !!own;
        if (own) {
            this.ownRank!.paint(own, true, null);
        }
    }

    /** 根据日或赛季奖表和自己最新排行渲染底部预计档位。 */
    private paintRewards(): void {
        const model = ArenaModel.instance;
        const tiers = this.tab === "daily" ? model.season?.dailyTiers : model.season?.seasonTiers;
        this.rewardEntries!.list.setData(tiers ?? [], (node, tier) => {
            const interval = tier.minRank === tier.maxRank ? String(tier.minRank) : `${tier.minRank}-${tier.maxRank}`;
            node.getComponent(ArenaRewardCell)!.paint(interval, tier.maxRank, tier.rewards);
        });
        const rank = model.ranking?.own.rank;
        const own = rank ? tiers?.find(tier => tier.minRank <= rank && rank <= tier.maxRank) : undefined;
        this.ownRewards!.paint(i18n.t("arena.rank", rank === 0 ? i18n.t("progressUi.unranked") : rank ?? "—"), 0, own?.rewards ?? [], true);
    }

    /** 原奖箱按每档真实次数推进，已达成和已领取以活动快照显示。 */
    private paintChests(): void {
        const season = ArenaModel.instance.season;
        const chests = season?.chests ?? [];
        const count = season?.seasonChallenges ?? 0;
        this.weeklyCount!.string = season ? i18n.t("arena.challengeCount",count) : "";
        this.chestButtons.forEach((button, index) => {
            const chest = chests[index];
            this.chestLabels[index].string = chest ? String(chest.requiredChallenges) : "";
            button.node.active = !!chest;
            if (chest) {
                const type = Math.max(0, [1, 2, 4].indexOf(chest.boxPic));
                const frame = (count >= chest.requiredChallenges || chest.claimed ? 3 : 0) + type;
                button.node.getComponent(Sprite)!.spriteFrame = this.chestFrames[frame] ?? this.chestFrames[0];
            }
        });
        const reached = chests.findIndex(chest => count < chest.requiredChallenges);
        const current = chests[reached];
        const previous = chests[reached - 1]?.requiredChallenges ?? 0;
        this.weeklyFill!.fillRange = !chests.length ? 0 : !current ? 1
            : (reached + (count - previous) / (current.requiredChallenges - previous)) / chests.length;
    }

    /** 宝箱内容通过活动真实奖表显示，达成后允许确认领取。 */
    private openChest(index: number): void {
        const season = ArenaModel.instance.season;
        const chest = season?.chests[index];
        if (!season || !chest) {
            return;
        }
        const eligible = season.seasonChallenges >= chest.requiredChallenges && !chest.claimed;
        const rewards = chest.rewards.map(prize => `${BagItemCatalog.face(prize.itemId, prize.quantity).title} ×${LocalizedNumberUtils.formatCompact(prize.quantity)}`);
        const status = chest.claimed ? i18n.t("progressUi.claimed")
            : i18n.t("arena.weeklyChallengeCount", season.seasonChallenges, chest.requiredChallenges);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("arena.weeklyChest"), message: [status, ...rewards].join("\n"), showCancel: eligible,
            confirmText: i18n.t(eligible ? "progressUi.claim" : "progressUi.confirm"), onConfirm: () => {
                if (eligible) {
                    ArenaController.instance.claimChest(chest.id);
                }
            },
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 通过共用道具资料展示奖励的真实数量、品质与说明。 */
    private inspectReward(prize: ArenaReward): void {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(prize.itemId, prize.quantity),
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 挑战记录保留独立弹窗，回放按照钮来源保持不跳过。 */
    private openHistory(): void {
        ArenaController.instance.refreshHistory();
        void GlobalUI.instance.openChild(this, ArenaHistoryView).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 沿用原数量购买窗口，服务端仍负责扣钻、出票和幂等回执。 */
    private confirmTicket(): void {
        const offer = this.ticketOffer();
        if (!offer) {
            return;
        }
        const controller = ArenaController.instance;
        void GlobalUI.instance.openChild(this, MarketBuyView, {
            offer,
            refreshOn: [ArenaEvent.Updated],
            read: () => {
                const current = this.ticketOffer();
                const diamonds = this.args?.account?.snapshot.role?.diamonds;
                if (!current || diamonds === undefined) {
                    return null;
                }
                const maximum = Math.min(0x7fffffff, Math.floor(diamonds / current.costQuantity));
                return { offer: current, maximum, busy: controller.busy };
            },
            buy: quantity => controller.buyTicket(quantity),
        }).catch(() => { /* 由页面管理器反馈加载异常。 */ });
    }

    /** 竞技券的单次发放数量固定，单价取当前竞技场快照。 */
    private ticketOffer(): MarketOffer | null {
        const state = ArenaModel.instance.state;
        if (!state) {
            return null;
        }
        return {
            productId: 900501, itemId: 900501, quantity: 1, costItemId: 900002,
            costQuantity: state.ticketPriceDiamonds, purchaseLimit: 0, purchased: 0,
            discount: 0, purchasable: true,
        };
    }

    /** 根据当前页算挑战、每日和赛季秒数，等待权威时间时保留空文案。 */
    private drawClocks(): void {
        const model = ArenaModel.instance;
        const season = model.season;
        const cooldown = ArenaController.instance.refreshCooldown();
        this.refreshLabel!.string = cooldown > 0 ? this.timeText(cooldown) : i18n.t("arena.refreshOpponents");
        this.refreshButton!.interactable = !ArenaController.instance.busy && cooldown === 0;
        const now = GlobalClock.instance.nowSeconds();
        const challengeEnd = season?.challengeEndsAt ?? season?.seasonEndsAt;
        const rewardEnd = this.tab === "daily" ? season?.dailyEndsAt : season?.seasonEndsAt;
        this.updateClock(this.challengeClock, challengeEnd, now, "arena.challengeTime");
        this.updateClock(this.rewardClock, rewardEnd, now, "arena.settlementTime");
    }

    /** 仅在服务端截止点和校准时钟就绪时展示倒计时。 */
    private updateClock(clock: CountdownLabel, deadline: number | undefined, now: number | null, formatKey: string): void {
        clock.node.active = !!deadline && now !== null;
        if (deadline && now !== null) {
            clock.startUntil(deadline, { mode: "dhms", formatKey });
        } else {
            clock.stop();
        }
    }

    /** 将换敌冷却格式化为日、时、分、秒。 */
    private timeText(seconds: number): string {
        const remaining = Math.max(0, seconds);
        const days = Math.floor(remaining / 86400);
        const clock = [Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60]
            .map(part => String(part).padStart(2, "0")).join(":");
        return days ? i18n.t("common.countdown.days", days) + " " + clock : clock;
    }

    /** 在上海日界后只申请一次新的次数和奖表。 */
    private checkReset = (): void => {
        this.drawClocks();
        const resetAt = ArenaModel.instance.state?.resetAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        const controller = ArenaController.instance;
        if (resetAt && now !== null && resetAt < now && resetAt !== this.checkedReset && !controller.busy && !this.playback?.active) {
            this.checkedReset = resetAt;
            controller.refreshVisible();
            if (this.tab !== "challenge") {
                controller.openRanking();
            }
        }
    };

    /** 关闭结果窗后恢复挑战页和此前滚动位置。 */
    private finishBattle(): void {
        AudioPreferences.stopMusic(this.battleMusic!);
        this.battleHost!.active = false;
        this.battleBackground!.active = false;
        this.panel!.node.active = true;
        AudioPreferences.playMusic(this.lobbyMusic!);
        this.render();
    }
}
