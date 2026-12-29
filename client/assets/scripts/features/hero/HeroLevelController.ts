/**
 * 读取英雄和余额快照供详情显示普通升级与强化进阶的条件，每次点击发送一次请求。
 * 成功回包用于光效，实际成长和余额由服务端统一快照更新。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import type { HeroLevelQuote, HeroStageQuote } from "./data/HeroUtilityData";
import { BaseController } from "../../kernel/framework/BaseController";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagModel } from "../bag/BagModel";
import { HeroRosterModel } from "./HeroRosterModel";
import type { HeroLevelReceipt, HeroStageReceipt } from "./data/HeroGrowthData";
import { HeroLevelEvent } from "./utils/HeroLevelEvent";
import { HeroLevelQuoteUtils } from "./utils/HeroLevelQuoteUtils";

export class HeroLevelController extends BaseController {
    /** 应用的普通升级和强化进阶入口，详情页共用。 */
    public static readonly instance = new HeroLevelController(HeroRosterModel.instance, BagModel.instance);

    /** 应用提供的账号请求入口，在销毁时释放。 */
    private operations: Pick<AccountOperations, "send"> | null = null;
    /** 应用提供的角色快照，报价读取其中的金币。 */
    private account: AccountModel | null = null;
    /** 发出一次成长请求后禁用连点，收到回包或模块重置时解除。 */
    private upgrading = false;

    /**
     * @param roster 提供英雄当前等级、阶级及星级。
     * @param bag 提供英雄经验和进阶石的当前数量。
     */
    public constructor(
        private readonly roster: HeroRosterModel,
        private readonly bag: BagModel,
    ) {
        super();
    }

    /** 注入发送成长指令的账号通道和报价使用的角色资料。 */
    public configure(operations: Pick<AccountOperations, "send">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    /** 模块开启时登记普通升级和强化进阶的即时回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.HERO_LEVEL_UPGRADE,
            Protocol.HERO_STAGE_ADVANCE,
        ]));
    }

    /** 有成长请求在途时禁用重复操作，原快照的报价仍可展示。 */
    public get busy(): boolean {
        return this.upgrading;
    }

    /** 用当前资产快照计算普通升级的条件和费用。 */
    public describe(heroId: string): HeroLevelQuote {
        const hero = this.roster.snapshot.heroes.find(row => row.id === heroId);
        const gold = this.account?.snapshot.role?.gold ?? -1;
        const heroExp = this.bag.snapshot.synced ? this.bag.quantity(HeroLevelQuoteUtils.EXPERIENCE_ITEM_ID) : -1;
        return HeroLevelQuoteUtils.describe(hero, gold, heroExp);
    }

    /** 用统一快照显示当前阶的进阶等级、星级和费用。 */
    public describeStage(heroId: string): HeroStageQuote {
        const hero = this.roster.snapshot.heroes.find(row => row.id === heroId);
        const gold = this.account?.snapshot.role?.gold ?? -1;
        const stone = this.bag.snapshot.synced ? this.bag.quantity(HeroLevelQuoteUtils.STAGE_STONE_ITEM_ID) : -1;
        return HeroLevelQuoteUtils.describeStage(hero, gold, stone);
    }

    /** 根据当前报价发送一次升级，等待期间忽略连点，并核对回执的英雄、起始等级与实际升幅。 */
    public upgrade(heroId: string): void {
        if (this.upgrading) {
            return;
        }
        const operations = this.operations;
        const quote = this.describe(heroId);
        if (!operations || quote.status === "unavailable" || quote.status === "resonating" || quote.fromLevel === null) {
            GlobalUI.instance.toast(GlobalI18n.instance.t(quote.status === "resonating" ? "magicCube.training" : "heroGrowth.leveling.pending"));
            return;
        }
        const request = {
            heroId,
            expectedLevel: quote.fromLevel,
            levels: quote.levels || 1,
        };
        this.upgrading = true;
        this.emit(HeroLevelEvent.Updated, {});
        operations.send(this, Protocol.HERO_LEVEL_UPGRADE, request, error => this.onUpgradeFailed(error), body => {
            const receipt = body as HeroLevelReceipt;
            if (receipt.heroId !== request.heroId || receipt.fromLevel !== request.expectedLevel
                || receipt.toLevel - receipt.fromLevel !== request.levels) {
                throw new Error("升级回执与本次请求不符");
            }
        });
    }

    /** 先提示不满足的进阶条件，再把实例 ID 和原阶级交由服务端复核并提交。 */
    public advanceStage(heroId: string): void {
        if (this.upgrading) {
            return;
        }
        const quote = this.describeStage(heroId);
        const operations = this.operations;
        if (!operations || quote.stage === null || quote.status === "unavailable" || quote.status === "resonating") {
            GlobalUI.instance.toast(GlobalI18n.instance.t(quote.status === "resonating" ? "magicCube.training" : "heroGrowth.stage.pending"));
            return;
        }
        if (quote.status !== "ready") {
            GlobalUI.instance.toast(quote.status === "max" ? GlobalI18n.instance.t("heroGrowth.stage.maximum") : GlobalI18n.instance.t("heroGrowth.stage.requirement"));
            return;
        }
        if (!quote.goldEnough || !quote.stoneEnough) {
            GlobalUI.instance.toast(!quote.goldEnough ? GlobalI18n.instance.t("heroGrowth.stage.goldMissing") : GlobalI18n.instance.t("heroGrowth.stage.stoneMissing"));
            return;
        }
        const request = { heroId, expectedStage: quote.stage };
        this.upgrading = true;
        this.emit(HeroLevelEvent.Updated, {});
        operations.send(this, Protocol.HERO_STAGE_ADVANCE, request,
            error => this.onUpgradeFailed(error, true), body => {
                const receipt = body as HeroStageReceipt;
                if (receipt.heroId !== heroId || receipt.fromStage !== request.expectedStage) {
                    throw new Error("进阶回执与本次请求不符");
                }
            });
    }

    /** 成功回包解除等待并通知界面，实际等级和阶级仍交由统一快照更新。 */
    public onNotify(name: ProtocolName, body: unknown): void {
        switch (name) {
            case Protocol.HERO_LEVEL_UPGRADE: {
                const { heroId, fromLevel, toLevel } = body as HeroLevelReceipt;
                this.upgrading = false;
                this.emit(HeroLevelEvent.Updated, { heroId, fromLevel, toLevel });
                break;
            }
            case Protocol.HERO_STAGE_ADVANCE: {
                const { heroId, fromStage, toStage } = body as HeroStageReceipt;
                this.upgrading = false;
                this.emit(HeroLevelEvent.Updated, { heroId, fromStage, toStage });
                break;
            }
        }
    }

    /** 成长操作未收到有效结果时恢复按钮，提示服务端原因或等待重连快照同步。 */
    private onUpgradeFailed(error: unknown, stage = false): void {
        this.upgrading = false;
        this.emit(HeroLevelEvent.Updated, {});
        const i18n = GlobalI18n.instance;
        const message = error instanceof SocketFailure && error.interrupted
            ? i18n.t(stage ? "heroGrowth.stage.resultPending" : "heroGrowth.leveling.resultPending")
            : error instanceof Error ? error.message : i18n.t(stage ? "heroGrowth.stage.failed" : "heroGrowth.leveling.failed");
        GlobalUI.instance.toast(message);
    }

    /** 角色数据重置时清除成长按钮的等待状态。 */
    protected onResetSession(): void {
        this.upgrading = false;
        this.emit(HeroLevelEvent.Updated, {});
    }

    /** 应用销毁后释放账号请求入口和报价引用。 */
    protected onDispose(): void {
        this.account = null;
        this.operations = null;
    }
}
