/**
 * 提交真实英雄升星，回包仅确认本次结果，英雄与库存由统一快照刷新。
 * 材料选择归页面草稿，本模块由应用持有，页面打开关闭不重建协议监听。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import type { HeroStarMaterialsData, HeroStarReceipt } from "./data/HeroControllerData";
import type { HeroStarRecipeData } from "./data/HeroUtilityData";
import type { HeroAwakenState } from "./data/HeroSnapshotData";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import { HeroRosterModel } from "./HeroRosterModel";
import { HeroStarUtils } from "./utils/HeroStarUtils";
import { HeroEvent } from "./utils/HeroEvent";

/** 重新鉴权只重放同一笔操作及其报价，避免首免和付费切换时误扣。 */
interface AwakenCommand extends HeroAwakenState {
    readonly heroId: string;
    readonly requestId: string;
    readonly expectedCostDiamonds: number;
}

export class HeroStarController extends BaseController {
    /** 应用唯一的升星模块，页面复用现有名册和账号。 */
    public static readonly instance = new HeroStarController();
    /** 会话认证后的公共通信入口，模块销毁时清空。 */
    private operations: Pick<AccountOperations, "send" | "deliver" | "refreshSnapshot"> | null = null;
    private readonly awaken = new SerialRequestGate<AwakenCommand>();
    private readRevision: (() => number) | null = null;
    private awaitingRevision: number | null = null;
    private recovery?: ReturnType<typeof setTimeout>;
    /** 只读角色等级用于提示条件，缺失时不猜测已解锁。 */
    private account: AccountModel | null = null;
    /** 应用唯一的通用奖励入口，将实际升星返还随快照版本交付给玩家。 */
    private rewards: Pick<RewardBinding, "restoreItems"> | null = null;
    /** 升星请求在途时禁用重复提交，回包、失败或会话变化后释放。 */
    private waiting = false;

    /** 注入账号通道、已同步角色和通用返还展示入口。 */
    public configure(operations: Pick<AccountOperations, "send" | "deliver" | "refreshSnapshot">, account: AccountModel,
        rewards: Pick<RewardBinding, "restoreItems">, readRevision: () => number): void {
        this.readRevision = readRevision;
        this.operations = operations;
        this.account = account;
        this.rewards = rewards ?? null;
    }

    /** 订单仍在处理时，页面用当前值控制重复点击。 */
    public get busy(): boolean {
        return this.waiting || this.awaken.busy;
    }

    /** 创造法阵与详情的等级门槛使用同一个判断。 */
    public eligible(recipe: HeroStarRecipeData): boolean {
        return !this.gateMessage(recipe);
    }

    /** 角色及本区世界等级满足其一，14 星再检查已同步名册中的持有数量。 */
    public gateMessage(recipe: HeroStarRecipeData): string {
        const role = this.account?.snapshot.role;
        const roster = HeroRosterModel.instance.snapshot;
        const i18n = GlobalI18n.instance;
        const world = roster.godEquipment?.worldLevel ?? 0;
        if (!role || (role.level < recipe.roleLevel && world < recipe.worldLevel)) {
            return i18n.t("hero.growth.eitherLevel", i18n.t("hero.growth.roleLevel", recipe.roleLevel),
                i18n.t("hero.growth.worldLevel", recipe.worldLevel));
        }
        return HeroStarUtils.eligible(recipe, roster.heroes, role.level, world) ? ""
            : i18n.t("hero.awaken.roster", recipe.minimumOwnedStar, recipe.minimumOwnedHeroes,
                HeroStarUtils.ownedCount(recipe, roster.heroes));
    }

    /** 提交配方行中的选择，客户端不修改任何英雄或库存。 */
    public upgrade(heroId: string, expectedStar: number, rows: readonly HeroStarMaterialsData[]): void {
        const operations = this.operations;
        if (!operations || this.busy) {
            return;
        }
        // 选择后名册可能已刷新。只检查将被消耗的实例，允许槽员本体升星。
        const roster = HeroRosterModel.instance.snapshot.heroes;
        if (roster.some(hero => hero.resonance !== undefined && rows.some(row => row.heroIds.includes(hero.id)))) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("magicCube.inSlot"));
            return;
        }
        this.waiting = true;
        this.emit(HeroEvent.StarUpdated, undefined);
        operations.send(this, Protocol.HERO_STAR_UPGRADE, { heroId, expectedStar, materials: rows },
            error => this.onFailure(error), body => {
                const receipt = body as HeroStarReceipt;
                if (receipt.heroId !== heroId || receipt.fromStar !== expectedStar || receipt.toStar !== expectedStar + 1) {
                    throw new Error("升星回包与本次请求不符");
                }
            });
    }

    /** 同次点击锁定方案和报价，关窗不改变命令；成功后仍由名册更新面板。 */
    public selectAwaken(heroId: string, selection: HeroAwakenState, expectedCostDiamonds: number): void {
        if (!this.operations || this.busy) {
            return;
        }
        this.awaken.enqueue({ ...selection, heroId, expectedCostDiamonds, requestId: RequestIdUtils.create() });
        this.emit(HeroEvent.AwakenUpdated, undefined);
        this.resume();
    }

    /** 断线重连后保留原幂等键；前次会话的迟到回包不能解除下一角色的等待。 */
    public resume(): void {
        const command = this.awaken.pending;
        if (!command || !this.operations || !this.awaken.begin()) {
            return;
        }
        clearTimeout(this.recovery);
        void this.operations.deliver(Protocol.HERO_AWAKEN_SELECT, command, frame => {
            if (this.awaken.pending === command) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.awaken.pending !== command) {
                return;
            }
            if (error instanceof SocketFailure && error.code === "BUSY" && this.awaken.reloadAfterReplay) {
                this.awaken.fail(true, true);
                this.recovery = setTimeout(() => this.resume(), 350);
                return;
            }
            const interrupted = error instanceof SocketFailure && (error.interrupted || error.unauthorized);
            this.awaken.fail(true, interrupted);
            if (!interrupted) {
                this.emit(HeroEvent.AwakenUpdated, undefined);
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            }
        });
    }

    /** 先到回执等候资产推送，推送先到则直接按已接纳版本解锁操作。 */
    public observeAssets(revision: number): void {
        if (this.awaitingRevision !== null && revision >= this.awaitingRevision) {
            clearTimeout(this.recovery);
            this.awaitingRevision = null;
            this.awaken.complete();
            this.emit(HeroEvent.AwakenUpdated, undefined);
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.awaken.saved"));
        }
    }

    /** 只接收明确登记的回执，等待资产快照期间禁用再次改选。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.HERO_STAR_UPGRADE:
                this.onSuccess(data as HeroStarReceipt);
                break;
            case Protocol.HERO_AWAKEN_SELECT: {
                const receipt = data as { requestId: string; heroId: string; assetRevision: number };
                const command = this.awaken.pending;
                if (!command || receipt.requestId !== command.requestId || receipt.heroId !== command.heroId) {
                    throw new SocketFailure("INVALID_MESSAGE");
                }
                this.awaitingRevision = receipt.assetRevision;
                this.observeAssets(this.readRevision!());
                if (this.awaitingRevision !== null) {
                    this.recovery = setTimeout(() => {
                        void this.operations?.refreshSnapshot().catch(error => {
                            if (this.awaken.pending === command && !(error instanceof SocketFailure && error.interrupted)) {
                                GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.feedback.requestFailed"));
                            }
                        });
                    }, 1200);
                }
                break;
            }
        }
    }

    /** 与公共长连接路由绑定，账号变更不需要页面重新注册。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.HERO_STAR_UPGRADE, Protocol.HERO_AWAKEN_SELECT]));
    }

    /** 换号会清除等待状态，旧连接回包由公共账号通道隔离。 */
    protected onResetSession(): void {
        clearTimeout(this.recovery);
        this.awaken.reset();
        this.awaitingRevision = null;
        this.emit(HeroEvent.AwakenUpdated, undefined);
        this.waiting = false;
        this.emit(HeroEvent.StarUpdated, undefined);
    }

    /** 应用销毁后释放网络、角色和返还展示依赖。 */
    protected onDispose(): void {
        this.operations = null;
        this.account = null;
        this.rewards = null;
        this.readRevision = null;
    }

    /** 交付实际返还到通用奖励队列，再发布成功事件，仍由统一快照刷新资产。 */
    private onSuccess(receipt: HeroStarReceipt): void {
        this.waiting = false;
        this.rewards?.restoreItems(receipt.requestId, receipt.assetRevision, receipt.refunded);
        this.emit(HeroEvent.StarUpdated, receipt);
        GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.star.upgraded", receipt.toStar));
    }

    /** 发送失败释放按钮，断线后以重连拿到的英雄快照判断结果。 */
    private onFailure(error: unknown): void {
        this.waiting = false;
        this.emit(HeroEvent.StarUpdated, undefined);
        const message = error instanceof SocketFailure && error.interrupted ? GlobalI18n.instance.t("heroGrowth.star.resultPending")
            : error instanceof Error ? error.message : GlobalI18n.instance.t("heroGrowth.star.failed");
        GlobalUI.instance.toast(message);
    }
}
