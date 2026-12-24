/** 日常副本的共用关卡页，切换类型后各自读取次数。沿用已有金币页预制体的资源路径和脚本绑定。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { DAILY_DUNGEON_ENTRIES, DAILY_DUNGEON_KINDS, type DailyDungeonKind } from "../data/DailyDungeonData";
import type {
    DailyDungeonItem,
    DailyDungeonStage,
    DailyDungeonState,
} from "../data/DungeonModelData";
import type { GoldDungeonArgs } from "../data/DungeonViewData";
import { _decorator, Button, director, Director, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { EntryGateUtils } from "../../../game/config/EntryGateUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { AccountModel } from "../../account/AccountModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ComicBattleStage } from "../../battle/ui/ComicBattleStage";
import { ChapterEndView } from "../../battle/ui/ChapterEndView";
import { RulesView } from "../../common/ui/RulesView";
import { DailyDungeonController } from "../DailyDungeonController";
import { DailyDungeonModel } from "../DailyDungeonModel";
import { GoldDungeonStageCell } from "./GoldDungeonStageCell";
import { DailyDungeonEvent } from "../utils/DailyDungeonEvent";

const { ccclass, property } = _decorator;
const i18n = GlobalI18n.instance;

@UIRegistry.view({
    id: "gold-dungeon",
    prefab: "bundles/module/dungeon/prefabs/GoldDungeonView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("GoldDungeonView")
export class GoldDungeonView extends BaseView<GoldDungeonArgs> {
    /** 预制体存放关卡页签、次数与关卡内容。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 战报播放时按当前副本显示旧战场。 */
    @property(Node) private _battleBackground: Node | null = null;
    /** 播放器将现有 BattlePage 挂入此处。 */
    @property(Node) private _battleHost: Node | null = null;
    /** 返回副本大厅。 */
    @property(Button) private _backButton: Button | null = null;
    /** 成功挑战或扫荡后刷新当日剩余次数。 */
    @property(Label) private _countLabel: Label | null = null;
    /** 打开日常副本共用的只读说明，不查询或消费次数。 */
    @property(Button) private _rulesButton: Button | null = null;
    /** 各类型复用同一份关卡卡与滚动列表，尺寸和间距由 Prefab 提供。 */
    @property(SuperScroll) private _list: SuperScroll | null = null;
    /** 副本状态尚未同步或跨日失效时提供重新查询。 */
    @property(Button) private _retryButton: Button | null = null;
    /** 查询中禁用重复操作并显示真实加载状态。 */
    @property(Label) private _retryLabel: Label | null = null;
    /** 五类副本按原顺序绑定对应的页签按钮。 */
    @property([Button]) private _tabButtons: Button[] = [];
    /** 由预制体放置的选中光效，类型切换时只显示一份。 */
    @property([Node]) private _tabSelection: Node[] = [];
    /** 各类型未达等级门槛时的原锁定图，与页签一一对应。 */
    @property([Node]) private _tabLocks: Node[] = [];
    @property(UITabGroup) private _tabGroup: UITabGroup = null!;
    @property(UIStateSwitch) private _stageStates: UIStateSwitch = null!;
    /** 关卡顶部横幅复用同一 Sprite，切换时替换图。 */
    @property(Sprite) private _banner: Sprite | null = null;
    /** 当前分类名称随页签和语种切换。 */
    @property(I18nText) private _bannerTitle: I18nText = null!;
    /** 按页签顺序绑定的原横幅。 */
    @property([SpriteFrame]) private _bannerFrames: SpriteFrame[] = [];
    /** 按页签顺序绑定的原副本战场。 */
    @property([SpriteFrame]) private _battleFrames: SpriteFrame[] = [];

    /** 当前副本优先恢复未结束的挑战，空闲时按指定类型或金币打开。 */
    private kind: DailyDungeonKind = "gold";
    private readonly playback = new BattleSessionStage();
    /** 从接管战报到结果关闭之间为 true，禁止重复呈现。 */
    private presenting = false;
    /** 已开始打开本次结算窗口，播放完成或异常回调都只交付一次。 */
    private settling = false;
    /** 页面离开后阻止迟到资源或结算反馈重新挂回旧页面。 */
    private closed = true;
    /** 首次出现可挑战的关卡时安排一次公共开场预热，五个页签共用本页的资源引用。 */
    private openingWarmScheduled = false;
    /** 已发起查询的服务器重置时间，每次跨日只补查一次。 */
    private checkedReset = 0;
    /** 绑定页签、说明及跨日检查，默认展示金币副本，首个可挑战列表预热开场。 */
    public onOpen(args?: GoldDungeonArgs): void {
        super.onOpen(args);
        if (!args?.account || !this._panel || !this._battleHost || !this._battleBackground || !this._list
            || !this._retryButton || !this._retryLabel || !this._countLabel || !this._rulesButton || !this._backButton
            || !this._banner
            || [this._tabButtons, this._tabSelection, this._tabLocks, this._bannerFrames, this._battleFrames]
                .some(bindings => bindings.length !== DAILY_DUNGEON_KINDS.length)) {
            throw new Error("日常副本缺少预制体绑定或返回入口");
        }
        this.bindScroll(this._list, this.renderStage);
        this.closed = false;
        this.openingWarmScheduled = false;
        this.checkedReset = 0;
        this.onClick(this._backButton, args.backToHall);
        this.onClick(this._rulesButton, this.openRules.bind(this));
        this.onClick(this._retryButton, () => {
            if (this.presenting) {
                this.presenting = false;
                this.render();
            } else {
                DailyDungeonController.instance.refreshVisible();
            }
        });
        this.bindPanelScale(this._panel!);
        this.onEvent(DailyDungeonEvent.Updated, this.onDungeonUpdated);
        this.kind = BattleSessionManager.instance.get("gold-dungeon")?.payload.kind
            ?? DailyDungeonController.instance.pendingBattleKind() ?? args.initialKind ?? "gold";
        this._tabGroup.select(this.kind, false);
        this.ownListener(this._tabGroup.onChange(key => this.selectKind(key as DailyDungeonKind)));
        this._tabGroup.onLockedClick = key => this.selectKind(key as DailyDungeonKind);
        this.ownListener(() => { this._tabGroup.onLockedClick = undefined; });
        for (const [index, kind] of DAILY_DUNGEON_KINDS.entries()) {
            const button = this._tabButtons[index];
            const reminder = new RedDotBinding(button.node, DAILY_DUNGEON_ENTRIES[kind].reminder);
            this.ownListener(() => reminder.dispose());
        }
        this.schedule(this.checkReset, 1);
        this.ownListener(() => this.unschedule(this.checkReset));
        this.updateArtwork();
        DailyDungeonController.instance.setVisible(this.kind);
        this.render();
    }

    /** 停止当前战报及页面监听，已结算资产由服务端快照保留。 */
    public onClose(): void {
        this.closed = true;
        DailyDungeonController.instance.setVisible(null);
        this.playback.detach();
        this.presenting = false;
        this.settling = false;
    }

    /** 列表可见时按旧开关切换类型，进入战场后不再响应隐藏页签的点击。 */
    private selectKind(kind: DailyDungeonKind): void {
        if (this.kind === kind || this.presenting || DailyDungeonController.instance.awaitingBattle(this.kind)) {
            this._tabGroup.select(this.kind, false);
            return;
        }
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, DAILY_DUNGEON_ENTRIES[kind].gate);
        const level = this.args?.account.snapshot.role?.level ?? 0;
        if (!EntryGateUtils.isEntryOpen(gate, level, 0)) {
            this._tabGroup.select(this.kind, false);
            GlobalUI.instance.toast(i18n.t("dungeon.levelGate", gate.level, i18n.t("dungeon." + kind)));
            return;
        }
        this.kind = kind;
        this.checkedReset = 0;
        this.updateArtwork();
        DailyDungeonController.instance.setVisible(kind);
        this.render();
        this._list!.toStart();
    }

    /** 刷新五类页签的选中与锁定图，再绑定当前横幅及战场。 */
    private updateArtwork(): void {
        const index = DAILY_DUNGEON_KINDS.indexOf(this.kind);
        const level = this.args?.account.snapshot.role?.level ?? 0;
        for (const [position, kind] of DAILY_DUNGEON_KINDS.entries()) {
            const selected = position === index;
            const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, DAILY_DUNGEON_ENTRIES[kind].gate);
            this._tabGroup.setLocked(kind, kind !== this.kind && !EntryGateUtils.isEntryOpen(gate, level, 0));
            const scale = selected ? 1 : 0.8;
            this._tabButtons[position].node.setScale(scale, scale, 1);
        }
        this._tabGroup.select(this.kind, false);
        this._banner!.spriteFrame = this._bannerFrames[index];
        this._bannerTitle.setKey("dungeon." + this.kind);
        this._battleBackground!.getComponent(Sprite)!.spriteFrame = this._battleFrames[index];
    }

    /** 后台返回其他类型时保留当前列表、滚动位置与待展示战报。 */
    private onDungeonUpdated(kind: DailyDungeonKind): void {
        if (kind === this.kind) {
            this.render();
        }
    }

    /** 显示权威剩余次数和列表，挑战在途揭开战场；拒绝或中断后恢复列表。 */
    private render(): void {
        if (this.closed || this.presenting) {
            return;
        }
        const model = DailyDungeonModel.instance;
        const controller = DailyDungeonController.instance;
        const session = BattleSessionManager.instance.get("gold-dungeon");
        const entering = controller.awaitingBattle(this.kind);
        this._panel!.node.active = !entering && !session;
        this._battleBackground!.active = entering || !!session;
        this._battleHost!.active = !!session;
        if (session) {
            this.presenting = true;
            this.afterDraw(() => {
                if (BattleSessionManager.instance.get("gold-dungeon") === session) {
                    const stageId = Number(session.report.scenario.split(":")[2]);
                    const stage = model.stagesFor(session.payload.kind).find(row => row.stageId === stageId);
                    void this.playback.attach(session, this._battleHost!, () => this.showSettlement(session),
                        i18n.t("dungeon.formation", session.title), undefined, stage?.titleLanguageId);
                }
            });
            return;
        }
        if (entering) {
            return;
        }
        const state = model.stateFor(this.kind);
        const busy = controller.busy(this.kind);
        const refresh = !state || this.expiredReset() !== null;
        this._stageStates.setState(refresh ? "retry" : "stages");
        this._retryButton!.interactable = !busy;
        this._retryLabel!.string = i18n.t(busy ? "dungeon.syncing" : "dungeon.retry");
        this._countLabel!.string = refresh ? i18n.t("dungeon.pendingAttempts") : this.remainingText(state!);
        const stages = refresh ? [] : model.stagesFor(this.kind);
        this._list!.list.setData(stages);
        if (!this.openingWarmScheduled && stages.some(stage => stage.canChallenge && !stage.cleared)) {
            this.openingWarmScheduled = true;
            this.afterDraw(() => ComicBattleStage.warmChallengeOpening(this._battleHost!));
        }
    }

    /** 沿用旧版“今日剩余次数”措辞，只展示服务端总上限扣除当日用量后的结果。 */
    private remainingText(state: DailyDungeonState): string {
        return i18n.t("dungeon.remainingAttempts", Math.max(0, state.totalLimit - state.wins));
    }

    /** 先让列表或战场背景画出一帧，再开始资源工作；提前离页时解除本次一次性回调。 */
    private afterDraw(action: () => void): void {
        const done = () => {
            director.off(Director.EVENT_AFTER_DRAW, done);
            detach();
            action();
        };
        director.on(Director.EVENT_AFTER_DRAW, done);
        const detach = this.onViewClose(() => director.off(Director.EVENT_AFTER_DRAW, done));
    }

    /** 复用同一预制卡片，按其关卡绑定价格、限制原因与点击回调。 */
    private renderStage(node: Node, stage: DailyDungeonStage): void {
        const state = DailyDungeonModel.instance.stateFor(this.kind);
        if (!state) {
            return;
        }
        const controller = DailyDungeonController.instance;
        const title = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, stage.titleLanguageId)?.value;
        const pendingStage = controller.pendingStageId(this.kind);
        const canConfirm = pendingStage === stage.stageId;
        const unlocked = stage.unlocked && state.power > stage.requiredPower;
        const price = pendingStage === null && stage.canChallenge ? state.nextCostDiamonds : 0;
        node.getComponent(GoldDungeonStageCell)!.render({
            title: title ?? i18n.t("dungeon.stageTitle", this.dungeonTitle(), stage.stageId),
            ribbon: stage.ribbon,
            unlocked,
            cleared: stage.cleared,
            canChallenge: !controller.busy(this.kind) && !this.presenting
                && (pendingStage === null ? stage.canChallenge : canConfirm),
            condition: this.stageCondition(state, stage),
            action: i18n.t(canConfirm ? "dungeon.confirmResult" : !unlocked ? "dungeon.locked"
                : stage.cleared ? "tower.sweep" : "progressUi.challenge"),
            price,
            affordable: price <= (this.args?.account.snapshot.role?.diamonds ?? 0),
            rewards: stage.rewardPreview,
        }, () => this.challenge(stage.stageId), item => this.showReward(item));
    }

    /** 只解释服务端拒绝的资格，未开关卡优先显示其等级或前置通关限制。 */
    private stageCondition(state: DailyDungeonState, stage: DailyDungeonStage): string {
        if (stage.canChallenge) {
            return "";
        }
        if (!stage.unlocked) {
            const level = this.args?.account.snapshot.role?.level ?? 0;
            if (stage.minimumLevel && level < stage.minimumLevel) {
                return i18n.t("dungeon.levelRequired", stage.minimumLevel);
            }
            return stage.stageId > 1 ? i18n.t("dungeon.previousStage", stage.stageId - 1)
                : i18n.t("dungeon.notOpen", this.dungeonTitle());
        }
        if (state.wins >= state.totalLimit) {
            return i18n.t("dungeon.exhausted");
        }
        return state.power > 0 && state.power <= stage.requiredPower
            ? i18n.t("dungeon.powerRequired", LocalizedNumberUtils.formatCompact(stage.requiredPower))
            : i18n.t("dungeon.formationRequired");
    }

    /** 排队跨日查询，时间以服务器校准为准，界面不自行增加次数。 */
    private checkReset(): void {
        const deadline = this.expiredReset();
        if (deadline !== null && this.checkedReset !== deadline && !DailyDungeonController.instance.busy(this.kind)) {
            this.checkedReset = deadline;
            DailyDungeonController.instance.refreshVisible();
        }
    }

    /** 已到重置时刻时返回应查询的服务器秒，未知或未到时刻则返回 null。 */
    private expiredReset(): number | null {
        const deadline = DailyDungeonModel.instance.stateFor(this.kind)?.resetAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        return deadline && now !== null && now > deadline ? deadline : null;
    }

    /** 提交当前有效关卡，由控制器决定新挑战、扫荡或原请求重试；跨日先刷新。 */
    private challenge(stageId: number): void {
        if (this.closed || this.presenting) {
            return;
        }
        const controller = DailyDungeonController.instance;
        if (DailyDungeonModel.instance.stateFor(this.kind) && this.expiredReset() === null) {
            controller.challenge(this.kind, stageId);
        } else {
            controller.refreshVisible();
        }
    }

    /** 沿用旧版语言配置和通用说明窗；关闭后保留当前副本页签与滚动位置。 */
    private openRules(): void {
        const config = ProjectConfigStore.instance;
        const title = config.getConfig(GlobalConfig.Language, 42028)?.value ?? i18n.t("city.daily");
        const message = config.getConfig(GlobalConfig.Language, 42029)?.value?.replace(/\\n/g, "\n");
        if (!message) {
            GlobalUI.instance.toast(i18n.t("dungeon.rulesUnavailable"));
            return;
        }
        void GlobalUI.instance.openChild(this, RulesView, { title, message }).catch(() => {
            // 开窗错误由 GlobalUI 统一处理。
        });
    }

    /** 点击预览奖励只说明物品与配置数量，不写库存。 */
    private showReward(item: DailyDungeonItem): void {
        const face = BagItemCatalog.face(item.itemId, item.quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face }).catch(() => {
            // 开窗错误由 GlobalUI 统一处理。
        });
    }

    /** 战报结束显示权威胜负与奖励，关闭后恢复关卡页。 */
    private async showSettlement(session: BattleSession<"gold-dungeon">): Promise<void> {
        if (this.closed || !this.presenting || this.settling) {
            return;
        }
        this.settling = true;
        try {
            const { units, names } = session.report;
            const battle = session.payload;
            await GlobalUI.instance.openChild(this, ChapterEndView, {
                won: battle.won,
                rewards: battle.rewards,
                notice: i18n.t("dungeon.gained"),
                units,
                names,
                onClosed: () => this.restoreStage(),
            });
        } catch {
            this.showSettlementRetry(session);
        }
    }

    /** 结算窗打开失败只解除渲染，保留原战报。重试按钮重新显示本场结果，不再提交挑战。 */
    private showSettlementRetry(session: BattleSession<"gold-dungeon">): void {
        if (this.closed || BattleSessionManager.instance.get("gold-dungeon") !== session) {
            return;
        }
        this.playback.detach();
        this.settling = false;
        this._battleHost!.active = false;
        this._battleBackground!.active = false;
        this._panel!.node.active = true;
        this._stageStates.setState("retry");
        this._retryButton!.interactable = true;
        this._retryLabel!.string = i18n.t("dungeon.retry");
    }

    /** 收起本场播放，重新读取当前副本状态后展示列表，不触发新的结算或发奖。 */
    private restoreStage(): void {
        if (this.closed) {
            return;
        }
        this.playback.confirm();
        this.presenting = false;
        this.settling = false;
        this.render();
    }

    /** 副本名用于关卡缺省标题与战报双方名称。 */
    private dungeonTitle(): string {
        return i18n.t("dungeon." + this.kind);
    }
}
