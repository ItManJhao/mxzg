/**
 * 英雄名册控制器接收统一资产快照，提交英雄、阵容和召唤资格。
 * 发送和接收召唤、英雄锁定协议；获得反馈与名册快照各自使用服务端结果。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { ProtocolStateUtils, STATE_PROTOCOLS } from "../../game/protocol/ProtocolStateUtils";
import type { AccountOperations } from "../account/AccountOperations";
import type { AccountModel } from "../account/AccountModel";
import { BagModel } from "../bag/BagModel";
import type { RewardBinding } from "../reward/RewardBinding";
import { FirstSummonUtils } from "./utils/FirstSummonUtils";
import type { SummonCount, SummonPool, SummonQuote } from "./data/FirstSummonData";
import { HeroRosterModel } from "./HeroRosterModel";
import { HeroRosterEvent } from "./utils/HeroRosterEvent";

const summonShortageKeys: Record<SummonPool, string> = {
    NORMAL: "hero.roster.normalShort",
    FRIENDSHIP: "hero.roster.friendshipShort",
    ADVANCED: "hero.roster.advancedShort",
    POINTS: "hero.roster.pointsShort",
};

export class HeroRosterController extends BaseController {
    /** 应用唯一模块，独立于窗口开关。 */
    static readonly instance = new HeroRosterController(HeroRosterModel.instance);

    /** 应用提供的账号操作入口，模块销毁时释放。 */
    private operations: Pick<AccountOperations, "send"> | null = null;
    /** 应用共用的获得反馈，回包成功后交给它展示实际所得。 */
    private rewards: Pick<RewardBinding, "restore"> | null = null;
    /** 当前角色钻石余额沿用统一快照。 */
    private account: AccountModel | null = null;
    /** 等待当前抽取回包时锁住按钮，成功、失败或模块重置后恢复。 */
    private waitingForSummon = false;
    /** 当前英雄锁定指令在途时为 true，回包、失败或会话重置后释放。 */
    private waitingForLock = false;

    /**
     * @param model 当前英雄名册，提供服务端免费时间。
     * @param bag 当前背包，提供已同步的召唤券余量。
     */
    constructor(private readonly model: HeroRosterModel, private readonly bag = BagModel.instance) {
        super();
    }

    /** 注入账号请求、统一角色资料及通用获得反馈。 */
    public configure(operations: Pick<AccountOperations, "send">, rewards: Pick<RewardBinding, "restore">,
        account?: AccountModel): void {
        this.operations = operations;
        this.rewards = rewards;
        this.account = account ?? null;
    }

    /** 在一次召唤结束前，窗口禁用再次点击。 */
    public get summoning(): boolean {
        return this.waitingForSummon;
    }

    /** 登记统一资产状态及英雄操作回包，身份协调由应用层处理。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            ...STATE_PROTOCOLS, Protocol.HERO_NORMAL_SUMMON, Protocol.HERO_SUMMON, Protocol.HERO_LOCK_SET,
        ]));
        this.resetSession();
    }

    /** 应用重置时清空名册、免费资格和英雄操作的等待状态。 */
    protected onResetSession(): void {
        this.waitingForSummon = false;
        this.waitingForLock = false;
        this.model.reset();
        this.notify();
    }

    /** 将希望设定的锁定值发给服务端；名册仅在收到新的统一快照后更新。 */
    public setLocked(heroId: string, locked: boolean): void {
        const operations = this.operations;
        if (!operations || this.waitingForLock) {
            return;
        }
        this.waitingForLock = true;
        operations.send(this, Protocol.HERO_LOCK_SET, { heroId, locked },
            error => this.onLockFailed(error), value => {
                const receipt = value as { heroId: string; locked: boolean };
                if (receipt?.heroId !== heroId || receipt.locked !== locked) {
                    throw new Error("锁定回包与本次操作不符");
                }
            });
    }

    /** 根据当前名册冷却、账户和背包快照显示本次价格。 */
    public quote(pool: SummonPool, count: SummonCount): SummonQuote | null {
        const state = this.model.snapshot;
        const legacySingle = pool === "NORMAL" && count === 1;
        if (!legacySingle && !state.summonDetails) {
            return null;
        }
        const remaining = count === 1 && (pool === "ADVANCED" || pool === "NORMAL")
            ? this.model.summonCooldown(pool) : -1;
        if (remaining === null) {
            return null;
        }
        const cost = FirstSummonUtils.cost(pool, count);
        const quote = FirstSummonUtils.quote(pool, count, remaining === 0, this.bag.quantity(cost.item_type));
        return pool === "POINTS" && state.summonDetails?.pointsCost
            ? { ...quote, items: state.summonDetails.pointsCost } : quote;
    }

    /** 按可见价格检查余额，钻石扣款不会超过此次点击确认的金额。 */
    public summon(pool: SummonPool = "NORMAL", count: SummonCount = 1, maxDiamonds = 0): void {
        const operations = this.operations;
        if (this.summoning || !operations) {
            return;
        }
        const quote = this.quote(pool, count);
        if (!quote) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.roster.sync"));
            return;
        }
        if (pool === "POINTS" && !this.model.snapshot.summonDetails?.pointsExchangeAvailable) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.roster.pointsLocked"));
            return;
        }
        if (this.bag.quantity(quote.itemId) < quote.items) {
            GlobalUI.instance.toast(GlobalI18n.instance.t(summonShortageKeys[pool]));
            return;
        }
        if (quote.diamonds > (this.account?.snapshot.role?.diamonds ?? 0)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.roster.diamondsShort"));
            return;
        }
        if (quote.diamonds > maxDiamonds) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.roster.priceChanged"));
            return;
        }
        this.setSummoning(true);
        if (pool === "NORMAL" && count === 1) {
            operations.send(this, Protocol.HERO_NORMAL_SUMMON, {}, error => this.onSummonFailed(error));
        } else {
            operations.send(this, Protocol.HERO_SUMMON, { pool, count, maxDiamonds }, error => this.onSummonFailed(error), value => {
                const receipt = value as { pool: SummonPool; count: SummonCount };
                if (receipt.pool !== pool || receipt.count !== count) {
                    throw new Error("召唤回包与当前召唤池或次数不一致");
                }
            });
        }
    }

    /** 按协议交付统一快照、召唤结果或锁定结果。 */
    onNotify(protocol: ProtocolName, data: unknown): void {
        switch (protocol) {
            case Protocol.SESSION_LOGIN:
            case Protocol.SESSION_AUTHENTICATE:
            case Protocol.STATE_CHANGED:
                this.onHeroState(protocol, data);
                break;
            case Protocol.HERO_NORMAL_SUMMON:
            case Protocol.HERO_SUMMON:
                this.onSummoned(data);
                break;
            case Protocol.HERO_LOCK_SET:
                this.onLockSet(data as { locked: boolean });
                break;
            default:
                // 路由会拒绝非法回包；模块仅忽略不属于自身的通知，不触碰Model。
                GlobalLog.shared.warnOnce("MODULE", "HeroRosterController", "UNHANDLED_PROTOCOL:" + protocol,
                    "英雄名册未登记协议：" + protocol + "；已忽略，未更新数据");
                return;
        }
    }

    /** 从同一份统一快照提交名册、阵容和召唤资格，奖励回执不会再次修改英雄。 */
    private onHeroState(protocol: ProtocolName, data: unknown): void {
        const state = ProtocolStateUtils.statePayload(protocol, data);
        this.model.replace(HeroRosterModel.readSnapshot(state));
        this.notify();
    }

    /** 把本次实际获得的英雄交给通用获得窗，名册由统一快照更新。 */
    private onSummoned(data: unknown): void {
        this.rewards?.restore(FirstSummonUtils.reward(data));
        this.setSummoning(false);
    }

    /** 成功回包仅释放按钮并反馈结果，锁定标记由统一快照刷新。 */
    private onLockSet(receipt: { locked: boolean }): void {
        this.waitingForLock = false;
        GlobalUI.instance.toast(receipt.locked ? GlobalI18n.instance.t("hero.roster.locked") : GlobalI18n.instance.t("hero.roster.unlocked"));
    }

    /** 释放本次设值请求，恢复连接后由快照读取已提交状态。 */
    private onLockFailed(error: unknown): void {
        this.waitingForLock = false;
        const message = error instanceof SocketFailure && error.interrupted
            ? GlobalI18n.instance.t("hero.roster.lockInterrupted")
            : error instanceof Error ? error.message : GlobalI18n.instance.t("hero.roster.lockFailed");
        GlobalUI.instance.toast(message);
    }

    /** 释放按钮并飘字说明失败；断线后的资产由服务端快照同步。 */
    private onSummonFailed(error: unknown): void {
        this.setSummoning(false);
        const message = error instanceof SocketFailure && error.interrupted
            ? GlobalI18n.instance.t("hero.roster.summonInterrupted")
            : error instanceof Error ? error.message : GlobalI18n.instance.t("hero.roster.summonFailed");
        GlobalUI.instance.toast(message);
    }

    /** 延后通知，确保同一快照的角色、背包和名册已全部提交。 */
    private notify(): void {
        GlobalEvent.publishNotification(() => this.emit(HeroRosterEvent.Updated, {
            revision: this.model.version,
        }));
    }

    /** 更新召唤等待状态，操作结束后刷新所有按钮。 */
    private setSummoning(waiting: boolean): void {
        this.waitingForSummon = waiting;
        GlobalEvent.publishNotification(() => this.emit(HeroRosterEvent.SummonProgress, undefined));
    }

    /** 应用结束时释放账号通道和获得反馈。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
        this.account = null;
    }
}
