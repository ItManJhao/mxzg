/**
 * 通用发奖反馈状态：保存当前会话的展示队列、编号去重和已同步资产版本。
 * RewardController 提交回执，RewardBinding 记录展示进度。实时通知和历史恢复共用编号去重。
 */
import { EventDispatcher } from "../../framework/EventDispatcher";
import { BaseModel } from "../../framework/BaseModel";
import type { RewardNotice, RewardPhase, RewardProgress } from "./data/RewardNoticeData";

declare module "../../framework/EventDispatcher" {
    interface EventPayloads {
        /** 已提交的奖励队列和展示进度，角色资产仍由统一快照更新。 */
        "reward.updated": RewardProgress;
    }
}

export class RewardModel extends BaseModel {
    /** 已接纳回执编号到完整指纹和弹窗展示状态；换号清空，防止同一成功结果重复播放或被冲突内容覆盖。 */
    private readonly accepted = new Map<string, { fingerprint: string; presented: boolean }>();
    /** 按到达顺序等待展示的不可变通知；队首完成之前不丢弃任何后续批次。 */
    private readonly queue: RewardNotice[] = [];
    /** 应用已接纳的最高资产版本，重置为0后等待下一份统一快照。 */
    private observedRevision = 0;
    /** 主城宿主可用时为true，关闭入口或重置后为false。 */
    private ready = false;
    /** 正在展示的队首编号；窗口真正关闭后清空。 */
    private activeReceiptId: string | null = null;
    /** 队首失败说明；非空时阻止自动重试，不影响已经提交的资产。 */
    private failureMessage = "";

    /** 返回冻结的展示快照；入队时复制原回执，展示只读取冻结的数据。 */
    public get snapshot(): RewardProgress {
        return Object.freeze({
            phase: this.phase,
            ready: this.ready,
            assetRevision: this.observedRevision,
            pending: Object.freeze(this.queue.slice()),
            activeReceiptId: this.activeReceiptId,
            message: this.failureMessage,
            acceptedCount: this.accepted.size,
        });
    }

    /** 协议或展示端完成一次状态变更后发布快照，监听方看到同一份队列。 */
    public notify(): void {
        EventDispatcher.instance.emit("reward.updated", this.snapshot);
    }

    /** 冻结实时通知或历史回执的展示数据；同编号同内容返回 false，冲突内容拒绝且不覆盖已有队列。 */
    public accept(value: RewardNotice): boolean {
        const notice = this.freezeNotice(value);
        const fingerprint = this.fingerprint(notice);
        const previous = this.accepted.get(notice.receiptId);
        if (previous !== undefined) {
            if (previous.fingerprint !== fingerprint) {
                throw new Error("发奖反馈回执编号对应的内容不一致：" + notice.receiptId);
            }
            return false;
        }
        this.accepted.set(notice.receiptId, { fingerprint, presented: false });
        if (notice.mode !== "SILENT") {
            this.queue.push(notice);
        }
        this.incrementVersion();
        return true;
    }

    /** 只在最后一个奖励窗真实打开时登记；稍到的原操作能确认展示，无需再弹一次。 */
    public markPresented(receiptId: string): void {
        const record = this.accepted.get(receiptId);
        if (record) {
            record.presented = true;
        }
    }

    /** 已排队或失败等待重试的结果返回 false。记录随原奖励去重数据一同清理。 */
    public wasPresented(receiptId: string): boolean {
        return this.accepted.get(receiptId)?.presented === true;
    }

    /** 记录应用已提交的统一快照版本；旧版本不降低展示门槛。 */
    public observeRevision(revision: number): boolean {
        if (!Number.isSafeInteger(revision) || revision < 0) {
            throw new Error("发奖反馈的已同步资产版本无效");
        }
        if (revision <= this.observedRevision) {
            return false;
        }
        this.observedRevision = revision;
        this.incrementVersion();
        return true;
    }

    /** 设置展示宿主可用状态，不中途完成当前窗口或清掉排队结果。 */
    public setReady(ready: boolean): boolean {
        if (this.ready === ready) {
            return false;
        }
        this.ready = ready;
        this.incrementVersion();
        return true;
    }

    /** 仅在宿主、资产快照及失败状态均允许时占用队首，保证一笔反馈等待关闭后才开始下一笔。 */
    public beginDisplay(): RewardNotice | null {
        if (this.phase !== "queued") {
            return null;
        }
        const notice = this.queue[0];
        this.activeReceiptId = notice.receiptId;
        this.incrementVersion();
        return notice;
    }

    /** 当前批次展示完成才移除队首；重复完成或其他编号不能消费排队结果。 */
    public completeDisplay(receiptId: string): void {
        this.requireActive(receiptId);
        this.queue.shift();
        this.activeReceiptId = null;
        this.failureMessage = "";
        this.incrementVersion();
    }

    /** 保留失败队首并解除展示占用；后续状态同步或新通知不会自动再次打开失败窗口。 */
    public failDisplay(receiptId: string, message: string): void {
        this.requireActive(receiptId);
        this.activeReceiptId = null;
        this.failureMessage = message || "奖励反馈展示失败";
        this.incrementVersion();
    }

    /** 显式解除失败暂停，仍复用原队首与原编号，不重新发奖。 */
    public retry(): boolean {
        if (!this.failureMessage) {
            return false;
        }
        this.failureMessage = "";
        this.incrementVersion();
        return true;
    }

    /** 换号或应用销毁清空所有展示状态；不承担角色归属或通信连接校验。 */
    protected onReset(): void {
        this.accepted.clear();
        this.queue.length = 0;
        this.observedRevision = 0;
        this.ready = false;
        this.activeReceiptId = null;
        this.failureMessage = "";
    }

    /** 根据队首、宿主和快照计算阶段，不保存另一套可能失真的状态字段。 */
    private get phase(): RewardPhase {
        if (!this.queue.length) {
            return "idle";
        }
        if (this.failureMessage) {
            return "failed";
        }
        if (this.activeReceiptId) {
            return "showing";
        }
        if (!this.ready) {
            return "waiting-ready";
        }
        if (this.queue[0].assetRevision > this.observedRevision) {
            return "waiting-state";
        }
        return "queued";
    }

    /** 在消费或暂停前核对当前批次，避免错误完成调用移除另一笔奖励。 */
    private requireActive(receiptId: string): void {
        if (this.activeReceiptId !== receiptId || this.queue[0]?.receiptId !== receiptId) {
            throw new Error("发奖反馈完成的批次与当前队首不一致");
        }
    }

    /** 复制并冻结展示字段，避免外部修改已入队或已去重的回执。 */
    private freezeNotice(notice: RewardNotice): RewardNotice {
        const heroes = notice.heroes ?? [];
        const repeat = notice.repeatSummon;
        return Object.freeze({
            schemaVersion: notice.schemaVersion,
            receiptId: notice.receiptId,
            roleId: notice.roleId,
            assetRevision: notice.assetRevision,
            mode: notice.mode,
            items: Object.freeze(notice.items.map(item => Object.freeze({
                itemId: item.itemId,
                credited: item.credited,
            }))),
            ...(heroes.length ? { heroes: Object.freeze(heroes.map(hero => Object.freeze({ ...hero }))) } : {}),
            ...(notice.summonBatch && heroes.length > 1 ? { summonBatch: true as const } : {}),
            ...(repeat ? { repeatSummon: Object.freeze({ pool: repeat.pool, count: repeat.count }) } : {}),
            ...(notice.roleUpgrade ? { roleUpgrade: Object.freeze({
                beforeLevel: notice.roleUpgrade.beforeLevel,
                afterLevel: notice.roleUpgrade.afterLevel,
            }) } : {}),
        });
    }

    /** 以稳定字段和物品ID排序比较同笔入账，客户端的展示参数不影响回执去重。 */
    private fingerprint(notice: RewardNotice): string {
        return JSON.stringify([
            notice.schemaVersion,
            notice.receiptId,
            notice.roleId,
            notice.assetRevision,
            notice.mode,
            notice.items.map(item => [item.itemId, item.credited]).sort((left, right) => left[0] - right[0]),
            notice.roleUpgrade ? [notice.roleUpgrade.beforeLevel, notice.roleUpgrade.afterLevel] : null,
            (notice.heroes || []).map(hero => [hero.instanceId, hero.templateId, hero.level, hero.star, hero.stage])
                .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
        ]);
    }
}
