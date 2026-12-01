/**
 * 公会副本弹窗。显示当前六关、首领待机、共享血量、次数、奖表和前三伤害榜。
 * 挑战、次数购买与战报经模块控制器交付，关页后停止首领待机和战场演出。
 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { GameLog } from "../../../core/GameLog";
import { ServerClock } from "../../../core/ServerClock";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { ResManager } from "../../../framework/assets/ResManager";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildDungeonReward, GuildDungeonState } from "../../../platform/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BattleReplayPreview } from "../../battle/ui/BattleReplayPreview";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ChapterEndView } from "../../battle/ui/ChapterEndView";
import { BattleReplayUtils } from "../../battle/utils/BattleReplayUtils";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import type { MainFormation } from "../../hero/data/HeroSnapshotUtils";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { FormationView } from "../../hero/ui/FormationView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { GuildDungeonController } from "../GuildDungeonController";
import { GuildDungeonModel, type GuildDungeonPlayback } from "../GuildDungeonModel";
import { GuildModel } from "../GuildModel";
import { GuildDungeonRankingView, type GuildDungeonRankingMode } from "./GuildDungeonRankingView";

const { ccclass, property } = _decorator;

/** 大厅确认的公会编号，用于退会等成员变更时管理子窗。 */
export interface GuildDungeonViewArgs {
    readonly guildId: string;
}

@UIRegistry.view({
    id: "guild-dungeon",
    prefab: "bundles/module/guild/prefabs/GuildDungeonView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("GuildDungeonView")
export class GuildDungeonView extends BaseView<GuildDungeonViewArgs> {
    /** 首领详情主体用设计尺寸缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭副本弹窗。 */
    @property(Button) private closeButton: Button | null = null;
    /** 按当前服务端首领模板显示名称。 */
    @property(Label) private bossLabel: Label | null = null;
    /** 骨骼资源加载失败时使用同首领的头像。 */
    @property(Sprite) private portrait: Sprite | null = null;
    /** 首领待机加载成功后隐藏头像替代层。 */
    @property(Node) private fallbackPortrait: Node | null = null;
    /** 显示原版待机动作的静态父节点。 */
    @property(Node) private bossActorHost: Node | null = null;
    /** 血条左端的首领本人头像。 */
    @property(Sprite) private healthPortrait: Sprite | null = null;
    /** 共享血量百分数，非零残血向上取至可见精度。 */
    @property(Label) private healthLabel: Label | null = null;
    /** 随剩余血量比例变化的进度纹理。 */
    @property(Sprite) private healthFill: Sprite | null = null;
    /** 本角色当天可立即使用的次数，包含购买后尚未使用的次数。 */
    @property(Label) private attemptLabel: Label | null = null;
    /** 本角色当天还能购买的次数，由服务端确认。 */
    @property(Label) private purchaseLabel: Label | null = null;
    /** 显示当前加载、重置及开放状态。 */
    @property(Label) private statusLabel: Label | null = null;
    /** 进入独立布阵或打开次数购买确认，网络不确定时用于恢复。 */
    @property(Button) private challengeButton: Button | null = null;
    /** 平时显示战斗，遇到未确认请求时显示恢复操作。 */
    @property(Label) private challengeLabel: Label | null = null;
    /** 玩家还有可用挑战次数时亮起的红点。 */
    @property(Node) private challengeDot: Node | null = null;
    /** 展开当前首领的伤害排行详情。 */
    @property(Button) private rankingButton: Button | null = null;
    /** 展开当前首领按名次发放的奖励。 */
    @property(Button) private rankRewardsButton: Button | null = null;
    /** 打开玩法规则说明。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 战斗结束时直接发放的常规奖品。 */
    @property(SuperScroll) private battleRewards: SuperScroll | null = null;
    /** 击杀后邮件发放给终结者的奖品。 */
    @property(SuperScroll) private killRewards: SuperScroll | null = null;
    /** 对应窗口范围内六个关卡指示组。 */
    @property([Node]) private stageNodes: Node[] = [];
    /** 六关首领头像按真实模板读取。 */
    @property([Sprite]) private stagePortraits: Sprite[] = [];
    /** 窗口范围内六个真实关卡编号。 */
    @property([Label]) private stageNames: Label[] = [];
    /** 未来关卡的锁标记。 */
    @property([Node]) private stageLocks: Node[] = [];
    /** 当前共享首领所在位置的高亮。 */
    @property([Node]) private stageHighlights: Node[] = [];
    /** 当前关卡头像底部的交战标识。 */
    @property([Node]) private stageCurrentMarkers: Node[] = [];
    /** 已击败关卡的状态标记。 */
    @property([Node]) private stageClears: Node[] = [];
    /** 伤害前三行，榜单空位隐藏。 */
    @property([Node]) private topRows: Node[] = [];
    /** 伤害前三成员的真实昵称。 */
    @property([Label]) private topNames: Label[] = [];
    /** 伤害前三成员当前首领的累计伤害。 */
    @property([Label]) private topAmounts: Label[] = [];
    /** 播放战报期间铺满视口的战斗背景。 */
    @property(UITransform) private battleBackground: UITransform | null = null;
    /** 挂载通用战斗播放器，关闭窗口时销毁其中的演出。 */
    @property(Node) private battleHost: Node | null = null;

    /** 为真时才能显示事件中的战报，关闭即取消迟到演出。 */
    private opened = false;
    /** 已刷新过的上海日界秒，避免旧回包导致持续补读。 */
    private refreshedBoundary = 0;
    /** 本页正在显示的首领模板，防止旧图标异步覆盖。 */
    private portraitTemplate = 0;
    /** 对应当前首领的骨骼节点，首领变化或关闭窗口时释放。 */
    private bossActor: Node | null = null;
    /** 当前唯一播放的战报编号，关闭和结算都用它确认归属。 */
    private activeBattleId: string | null = null;
    /** 当前战报是否已开始打开结算弹窗。 */
    private showingResult = false;
    /** 通用播放器返回的清理函数，待播资源就绪后接收。 */
    private stopReplay: (() => void) | null = null;

    /** 绑定预制体入口与模块事件，再从服务器读取共享进度。 */
    public onOpen(args?: GuildDungeonViewArgs): void {
        super.onOpen(args);
        if (!args || GuildModel.instance.snapshot?.guild?.id !== args.guildId
            || !this.panel || !this.closeButton || !this.bossLabel || !this.portrait || !this.fallbackPortrait
            || !this.healthLabel || !this.healthFill || !this.healthPortrait || !this.attemptLabel || !this.statusLabel
            || !this.purchaseLabel || !this.challengeButton || !this.challengeLabel || !this.challengeDot
            || !this.rankingButton || !this.rankRewardsButton || !this.rulesButton || !this.battleRewards || !this.killRewards
            || !this.bossActorHost || !this.battleBackground || !this.battleHost
            || [this.stageNodes, this.stagePortraits, this.stageNames, this.stageLocks, this.stageHighlights,
                this.stageCurrentMarkers, this.stageClears].some(fields => fields.length !== 6)
            || [this.topRows, this.topNames, this.topAmounts].some(fields => fields.length !== 3)) {
            throw new Error("公会副本成员或界面绑定缺失");
        }
        this.opened = true;
        this.bindClick(this.closeButton, () => this.close());
        this.bindClick(this.challengeButton, () => this.challenge());
        this.bindClick(this.rulesButton, () => this.openRules());
        this.bindClick(this.rankingButton, () => this.openRanking("damage"));
        this.bindClick(this.rankRewardsButton, () => this.openRanking("rewards"));
        this.bindRewards(this.battleRewards);
        this.bindRewards(this.killRewards);
        this.ownListener(EventDispatcher.instance.on("guild.dungeon.updated", this, this.render));
        this.ownListener(EventDispatcher.instance.on("guild.updated", this, this.checkMembership));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.refreshAfterReset, 1);
        GuildDungeonController.instance.setVisible(args.guildId);
        this.render();
    }

    /** 关页停止自动更新、解除本页播放器并保留会话中的原写请求。 */
    public onClose(): void {
        this.opened = false;
        this.unschedule(this.refreshAfterReset);
        GuildDungeonController.instance.setVisible(null);
        this.releaseBossActor();
        for (const list of [this.battleRewards, this.killRewards]) {
            if (list?.node.isValid && list.content?.isValid) {
                list.list.clear();
            }
        }
        this.stopBattle();
    }

    /** 将静态窗口按设计比例适配，在战场状态中铺满视口背景。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, box.width / panel.width, box.height * 0.9 / panel.height);
        panel.node.setScale(scale, scale, 1);
        this.battleBackground!.setContentSize(box.width, box.height);
    }

    /** 挂载按钮事件并随弹窗关闭解除。 */
    private bindClick(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
    }

    /** 绑定奖励格点击，查看详情只使用当前奖品资料。 */
    private bindRewards(list: SuperScroll): void {
        list.validateBindings();
        const content = list.list.node;
        content.on(SuperContent.RENDER_ITEM, this.renderReward, this);
        content.on(SuperContent.SELECT_ITEM, this.inspectReward, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.targetOff(this);
            }
        });
    }

    /** 上海午夜后按日界标记补读一次，刷新失败时由玩家发起重试。 */
    private refreshAfterReset(): void {
        const boundary = GuildDungeonModel.instance.state?.resetAtSeconds;
        const now = ServerClock.instance.nowSeconds();
        if (boundary && now !== null && now >= boundary && this.refreshedBoundary !== boundary
            && !GuildDungeonController.instance.busy) {
            this.refreshedBoundary = boundary;
            GuildDungeonController.instance.refreshVisible();
        }
    }

    /** 退出或切换公会后，关闭旧公会详情及它的子窗。 */
    private checkMembership(): void {
        const state = GuildModel.instance.snapshot;
        if (state && state.guild?.id !== this.args?.guildId) {
            this.close();
        }
    }

    /** 渲染服务端状态和全部可用挑战次数，清除跨公会与过期快照的显示。 */
    private render(): void {
        if (!this.opened || this.activeBattleId) {
            return;
        }
        const model = GuildDungeonModel.instance;
        const playback = model.takePlayback();
        if (playback) {
            this.play(playback);
            return;
        }
        const controller = GuildDungeonController.instance;
        const snapshot = model.state;
        const state = snapshot?.guildId === this.args?.guildId ? snapshot : null;
        const now = ServerClock.instance.nowSeconds();
        const valid = !!state && now !== null && now < state.resetAtSeconds;
        this.renderBoss(state?.boss);
        this.renderStages(state?.stages ?? []);
        this.renderTopDamage(state?.topDamage ?? []);
        this.battleRewards!.list.setData(state?.battleRewards ?? []);
        this.killRewards!.list.setData(state?.killRewards ?? []);
        this.attemptLabel!.string = valid ? String(state.remainingAttempts) : "—";
        this.purchaseLabel!.string = valid ? String(state.remainingPurchases) : "—";

        this.rankingButton!.interactable = !!state && !controller.busy && !controller.needsRetry;
        this.rankRewardsButton!.interactable = !!state;
        this.challengeButton!.interactable = controller.canRecoverAssets
            || (!controller.busy && (controller.needsRetry || !state || state.challengeOpen));
        this.challengeLabel!.string = controller.canRecoverAssets ? "同步资产" : controller.needsRetry ? "重试" : state ? "战斗" : "刷新";
        this.challengeDot!.active = !!valid && state.challengeOpen && state.remainingAttempts > 0;
        this.statusLabel!.string = controller.busy ? "同步中…" : state && !state.challengeOpen ? "当前首领挑战尚未开放"
            : state && !valid ? "等待今日次数同步"
                : "";
    }

    /** 显示当前首领头像、待机和百分比。异步载入仅在当前首领存续时切换。 */
    private renderBoss(boss: GuildDungeonState["boss"] | undefined): void {
        const face = boss ? HeroCatalog.find(boss.templateId) : null;
        this.bossLabel!.string = boss ? face?.name ?? `首领 ${boss.id}` : "等待首领资料";
        const ratio = boss ? boss.hp / boss.maxHp : 0;
        this.healthFill!.fillRange = ratio;
        this.healthLabel!.string = boss ? `${Math.ceil(ratio * 10000) / 100}%` : "—";
        const template = boss?.templateId ?? 0;
        if (template === this.portraitTemplate) {
            return;
        }
        this.releaseBossActor();
        this.portraitTemplate = template;
        this.fallbackPortrait!.active = template > 0;
        const source = GameAssetPathUtils.head(template) ?? face?.icon ?? null;
        ResManager.setSprite(this.portrait!.node, source);
        ResManager.setSprite(this.healthPortrait!.node, source);
        if (template > 0) {
            this.bossActor = BattleSpineService.instance.mountBattleSpine(this.bossActorHost!, String(template),
                () => { /* 保留已加载的首领头像，骨骼缺失由共用服务记录。 */ }, {
                    face: -1,
                    scale: 0.78,
                    seatY: 4,
                    onReady: () => {
                        if (this.opened && this.portraitTemplate === template) {
                            this.fallbackPortrait!.active = false;
                        }
                    },
                }).node;
        }
    }

    /** 清除上一只首领的待机节点，资源随节点释放。 */
    private releaseBossActor(): void {
        this.portraitTemplate = 0;
        if (this.bossActor?.isValid) {
            this.bossActor.destroy();
        }
        this.bossActor = null;
    }

    /** 按服务端六关状态显示通关、交战与锁定标记。 */
    private renderStages(stages: GuildDungeonState["stages"]): void {
        for (let index = 0; index < this.stageNodes.length; index++) {
            const stage = stages[index];
            this.stageNodes[index].active = !!stage;
            if (!stage) {
                continue;
            }
            this.stageNames[index].string = `关卡${stage.id}`;
            this.stageLocks[index].active = stage.status === "LOCKED";
            this.stageHighlights[index].active = stage.status === "CURRENT";
            this.stageCurrentMarkers[index].active = stage.status === "CURRENT";
            this.stageClears[index].active = stage.status === "CLEARED";
            const source = GameAssetPathUtils.head(stage.templateId) ?? HeroCatalog.find(stage.templateId)?.icon ?? null;
            ResManager.setSprite(this.stagePortraits[index].node, source);
        }
    }

    /** 只显示实际有伤害的前三名，空榜保留详情入口。 */
    private renderTopDamage(rows: GuildDungeonState["topDamage"]): void {
        for (let index = 0; index < this.topRows.length; index++) {
            const row = rows[index];
            this.topRows[index].active = !!row;
            this.topNames[index].string = row?.nickname ?? "";
            this.topAmounts[index].string = row ? String(row.damage) : "";
        }
    }

    /** 使用通用物品格显示真实配置品及数量。 */
    private renderReward(node: Node, reward: GuildDungeonReward): void {
        node.getComponent(BagItemView)!.show(reward, false, BagItemCatalog.face(reward.itemId, reward.quantity));
    }

    /** 物品图标点击转到共用描述窗口。 */
    private inspectReward(reward: GuildDungeonReward): void {
        void UIManager.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 由 UIManager 统一反馈开窗异常。 */ });
    }

    /** 打开当前首领奖励表或伤害详细榜。 */
    private openRanking(mode: GuildDungeonRankingMode): void {
        void UIManager.instance.openChild(this, GuildDungeonRankingView, { mode })
            .catch(() => { /* 由 UIManager 统一反馈开窗异常。 */ });
    }

    /** 展示每日次数和击杀奖励的玩法规则。 */
    private openRules(): void {
        void UIManager.instance.openChild(this, RulesView, {
            title: "公会副本规则",
            message: [
                "1. 每次挑战可获得公会贡献和金币。",
                "2. 每天可免费挑战 2 次，也可用钻石购买次数。挑战次数于每日 0 点重置。",
                "3. 击杀首领可获得击杀奖励。",
                "4. 首领击杀后，按公会成员实际伤害排名发放奖励。重复击杀同一首领时，击杀和排名奖励只发一次。",
            ].join("\n"),
        }).catch(() => { /* 由 UIManager 统一反馈开窗异常。 */ });
    }

    /** 有次数时每次都先确认独立阵容，免费用完后才询问是否购买。 */
    private challenge(): void {
        const controller = GuildDungeonController.instance;
        const state = GuildDungeonModel.instance.state;
        if (controller.canRecoverAssets) {
            controller.recoverAssets();
            return;
        }
        if (controller.needsRetry || !state) {
            controller.refreshVisible();
            return;
        }
        if (state.guildId !== this.args?.guildId || !state.challengeOpen) {
            return;
        }
        const now = ServerClock.instance.nowSeconds();
        if (now === null || now >= state.resetAtSeconds) {
            controller.refreshVisible();
            return;
        }
        if (state.remainingAttempts > 0) {
            this.editFormation(state.boss.id);
        } else {
            this.confirmPurchase(state);
        }
    }

    /** 只使用本次服务端报价，扣费确认后才打开布阵。 */
    private confirmPurchase(state: GuildDungeonState): void {
        if (!state.remainingPurchases || !state.nextPurchaseDiamonds) {
            UIManager.instance.toast("今天挑战次数已达到上限");
            return;
        }
        void UIManager.instance.openChild(this, ConfirmView, {
            title: "购买次数",
            message: `是否使用 ${state.nextPurchaseDiamonds} 钻石购买 1 次挑战机会？`,
            onConfirm: () => GuildDungeonController.instance.purchaseAttempt(state, current => {
                if (this.opened && current.guildId === this.args?.guildId) {
                    this.editFormation(current.boss.id);
                }
            }),
        }).catch(() => { /* 由 UIManager 统一反馈开窗异常。 */ });
    }

    /** 复用独立阵容编辑器，保存后的首领由控制器再次校验。 */
    private editFormation(bossId: number): void {
        const controller = GuildDungeonController.instance;
        void UIManager.instance.openChild(this, FormationView, {
            title: "公会副本布阵",
            closeAfterSave: true,
            formation: {
                read: () => this.readFormation(),
                save: (draft, done) => controller.saveFormation(draft, done),
                watch: changed => EventDispatcher.instance.on("guild.dungeon.updated", this, changed),
            },
            complete: confirmed => {
                if (confirmed && this.opened) {
                    controller.challenge(bossId);
                }
            },
        }).catch(() => { /* 开窗失败由 UIManager 统一反馈。 */ });
    }

    /** 阵型开放和名册来自统一快照，版本和站位始终取自公会副本。 */
    private readFormation(): MainFormation | null {
        const unlocked = HeroRosterModel.instance.snapshot.mainFormation;
        const state = GuildDungeonModel.instance.state;
        if (!unlocked || !state || state.guildId !== this.args?.guildId) {
            return null;
        }
        return {
            ...unlocked,
            ...state.formation,
            assistanceUnlocked: false,
            options: unlocked.options?.map(row => ({
                formationId: row.formationId,
                openPositions: row.openPositions.filter(position => position < 9),
            })),
        };
    }

    /** 播放服务端冻结战报，关闭弹窗或替换视图时终止迟到挂载。 */
    private play(playback: GuildDungeonPlayback): void {
        const { receipt, bytes } = playback;
        this.activeBattleId = receipt.battleId;
        UIManager.instance.closeChildren(this);
        this.panel!.node.active = false;
        this.battleBackground!.node.active = true;
        this.battleHost!.active = true;
        const isCurrent = () => this.opened && this.activeBattleId === receipt.battleId;
        const completed = async () => this.showResult(playback);
        const playbackFailed = (error: unknown) => {
            if (isCurrent()) {
                GameLog.shared.classified("MODULE", "warn", "GuildDungeonView", "战报播放失败：" + String(error));
                void completed();
            }
        };
        void BattleReplayPreview.open(this.battleHost!, bytes, false, undefined, undefined, "公会副本",
            true, completed, false, () => !isCurrent(), undefined, undefined, "公会副本阵容", playbackFailed).then(stop => {
            if (isCurrent()) {
                this.stopReplay = stop;
            } else {
                stop();
            }
        }, playbackFailed);
    }

    /** 展示本场伤害、击杀状态及原回执奖品，回放也只读取这份冻结记录。 */
    private showResult(playback: GuildDungeonPlayback): void {
        const { receipt, bytes } = playback;
        if (!this.opened || this.activeBattleId !== receipt.battleId || this.showingResult) {
            return;
        }
        this.showingResult = true;
        const { units, names } = BattleReplayUtils.parse(bytes);
        const returnToBoss = () => {
            if (this.opened && this.activeBattleId === receipt.battleId) {
                this.stopBattle();
                this.render();
            }
        };
        void UIManager.instance.openChild(this, ChapterEndView, {
            units,
            names,
            rewards: receipt.rewards,
            won: receipt.killed,
            settledBattle: true,
            notice: `${receipt.killed ? "首领已击败 · " : ""}本次伤害 ${receipt.damage}`,
            onClosed: returnToBoss,
        }).catch(returnToBoss);
    }

    /** 解除活动战场并恢复首领窗口，播放停止前先撤销当前场标记。 */
    private stopBattle(): void {
        this.activeBattleId = null;
        this.showingResult = false;
        this.stopReplay?.();
        this.stopReplay = null;
        if (this.panel && this.battleHost && this.battleBackground) {
            this.panel.node.active = true;
            this.battleHost.active = false;
            this.battleBackground.node.active = false;
        }
    }
}
