/**
 * 酒馆派遣协议入口，管理读任务、刷新、派遣及领赏。
 * 沿账号通道处理真实回包，断线后保留原操作编号，换号由应用清空在途请求。
 */
import { ErrorUtils } from "../../core/ErrorUtils";
import { RequestIdUtils } from "../../core/RequestIdUtils";
import { ServerClock } from "../../core/ServerClock";
import { BaseController } from "../../framework/BaseController";
import { UIManager } from "../../framework/ui/UIManager";
import { SocketFailure } from "../../platform/GameSocketClient";
import { Protocol, type ProtocolName, type TavernDispatchReceipt, type TavernDispatchState } from "../../platform/Protocol";
import { ProtocolRouter } from "../../platform/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import type { RewardBinding } from "../reward/RewardBinding";
import type { RewardNotice } from "../reward/data/RewardNoticeData";
import { TavernDispatchModel } from "./TavernDispatchModel";

declare module "../../framework/EventDispatcher" {
    interface EventPayloads {
        "tavern.dispatch.updated": undefined;
    }
}

/** 一笔写入的协议及原业务请求编号，断线重试时原样发送。 */
type DispatchCommand =
    | { readonly name: typeof Protocol.TAVERN_DISPATCH_REFRESH; readonly body: { requestId: string; expectedRevision: number } }
    | { readonly name: typeof Protocol.TAVERN_DISPATCH_START; readonly body: { requestId: string; taskId: string; heroIds: readonly string[] } }
    | { readonly name: typeof Protocol.TAVERN_DISPATCH_CLAIM; readonly body: { requestId: string; taskId: string } };

export class TavernDispatchController extends BaseController {
    /** 由应用统一装配的酒馆派遣模块。 */
    public static readonly instance = new TavernDispatchController();

    /** 当前应用的认证通道，模块销毁后清空。 */
    private operations: AccountOperations | null = null;

    /** 真实领赏回执交给通用奖励队列并按编号去重。 */
    private rewards: Pick<RewardBinding, "restore"> | null = null;

    /** 酒馆窗口打开时主动查询列表，关窗后仍恢复原写入。 */
    private visible = false;

    /** 同一连接只处理一笔酒馆读写，避免列表和派遣结果交错。 */
    private inFlight = false;

    /** 已送出但尚无明确结果的操作，重连后重放原编号。 */
    private pending: DispatchCommand | null = null;

    /** 断线后的写回执可能是历史状态，完成后补读当前货架。 */
    private reloadAfterReplay = false;

    /** 一键领取时尚未提交的任务实例；明确失败、换号或领取完毕后清空。 */
    private readonly claimQueue: string[] = [];

    /** 读写、等待恢复或批量领奖期间为真，页面禁用新操作。 */
    public get busy(): boolean {
        return this.inFlight || this.pending !== null || this.claimQueue.length > 0;
    }

    /** 注入共用认证、恢复与发奖展示入口。 */
    public configure(operations: AccountOperations, rewards: Pick<RewardBinding, "restore">): void {
        this.operations = operations;
        this.rewards = rewards;
    }

    /** 首次打开与重开读取任务，关闭只解除主动查询。 */
    public setVisible(visible: boolean): void {
        this.visible = visible;
        if (visible) {
            this.refreshVisible();
        }
    }

    /** 重新鉴权、开窗或跨天后补读任务，关窗后也恢复未完成的批量领取。 */
    public refreshVisible(): void {
        if (this.visible || this.pending || this.claimQueue.length > 0) {
            this.send();
        }
    }

    /** 玩家确认刷新后提交当时显示的版本，服务端拒绝过期报价。 */
    public refreshTasks(expectedRevision: number): void {
        this.submit({
            name: Protocol.TAVERN_DISPATCH_REFRESH,
            body: { requestId: RequestIdUtils.create(), expectedRevision },
        });
    }

    /** 提交当前任务选择的英雄实例，服务端校验点数、条件和占用。 */
    public dispatch(taskId: string, heroIds: readonly string[]): void {
        this.submit({
            name: Protocol.TAVERN_DISPATCH_START,
            body: { requestId: RequestIdUtils.create(), taskId, heroIds: [...heroIds] },
        });
    }

    /** 提交已结束任务的领奖意图，奖励以权威回执为准。 */
    public claim(taskId: string): void {
        this.submit({ name: Protocol.TAVERN_DISPATCH_CLAIM, body: { requestId: RequestIdUtils.create(), taskId } });
    }

    /** 将已结束的任务逐笔交给现有领取协议；每笔独立使用服务端幂等编号和实际奖品。 */
    public claimAll(): void {
        const state = TavernDispatchModel.instance.snapshot;
        const now = ServerClock.instance.nowSeconds();
        if (!this.isInitialized || !this.visible || this.busy || !state || now === null) {
            return;
        }
        this.claimQueue.push(...state.tasks
            .filter(task => task.endsAt > 0 && task.endsAt <= now)
            .map(task => task.taskId));
        this.sendNextClaim();
    }

    /** 接纳账号通道交付的快照或回执，再通知打开的窗口。 */
    public onNotify(protocol: ProtocolName, data: unknown): void {
        let reload = false;
        const model = TavernDispatchModel.instance;
        switch (protocol) {
            case Protocol.TAVERN_DISPATCH_LIST:
                model.commit(data as TavernDispatchState);
                break;
            case Protocol.TAVERN_DISPATCH_REFRESH:
            case Protocol.TAVERN_DISPATCH_START:
            case Protocol.TAVERN_DISPATCH_CLAIM: {
                const receipt = data as TavernDispatchReceipt;
                model.commit(receipt.state);
                this.pending = null;
                reload = this.reloadAfterReplay;
                this.reloadAfterReplay = false;
                if (receipt.rewardNotice) {
                    this.rewards?.restore(receipt.rewardNotice as RewardNotice);
                }
                break;
            }
            default:
                return;
        }
        this.inFlight = false;
        if (reload && (this.visible || this.claimQueue.length > 0)) {
            this.send();
        } else {
            this.sendNextClaim();
        }
        this.emit("tavern.dispatch.updated", undefined);
    }

    /** 注册四种只对当前认证角色交付的协议回包。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.TAVERN_DISPATCH_LIST,
            Protocol.TAVERN_DISPATCH_REFRESH,
            Protocol.TAVERN_DISPATCH_START,
            Protocol.TAVERN_DISPATCH_CLAIM,
        ]));
    }

    /** 换号后撤销上个角色的请求、刷新意图和已读取任务。 */
    protected onResetSession(): void {
        this.visible = false;
        this.inFlight = false;
        this.pending = null;
        this.reloadAfterReplay = false;
        this.claimQueue.length = 0;
        TavernDispatchModel.instance.reset();
    }

    /** 应用退出后释放认证通道与奖励监听能力。 */
    protected onDispose(): void {
        this.operations = null;
        this.rewards = null;
    }

    /** 已有请求或窗口关闭时忽略重复点击，首笔有效动作登记原编号。 */
    private submit(command: DispatchCommand): void {
        if (!this.isInitialized || !this.visible || this.busy || !TavernDispatchModel.instance.snapshot) {
            return;
        }
        this.pending = command;
        this.send();
    }

    /** 前一任务得到确定回执后领取下一项，重连后按新快照和服务器时钟复核。 */
    private sendNextClaim(): void {
        const now = ServerClock.instance.nowSeconds();
        if (now === null) {
            return;
        }
        const tasks = TavernDispatchModel.instance.snapshot?.tasks ?? [];
        while (this.claimQueue.length > 0) {
            const taskId = this.claimQueue.shift()!;
            if (tasks.some(task => task.taskId === taskId && task.endsAt > 0 && task.endsAt <= now)) {
                this.pending = {
                    name: Protocol.TAVERN_DISPATCH_CLAIM,
                    body: { requestId: RequestIdUtils.create(), taskId },
                };
                this.send();
                return;
            }
        }
    }

    /** 发送读取或原操作，核对写回执编号后经公共分发入口提交。 */
    private send(): void {
        if (!this.isInitialized || !this.operations || this.inFlight) {
            return;
        }
        const command = this.pending;
        this.inFlight = true;
        this.emit("tavern.dispatch.updated", undefined);
        void this.operations.deliver(command?.name ?? Protocol.TAVERN_DISPATCH_LIST, command?.body ?? {}, frame => {
            if (command && (frame.body as TavernDispatchReceipt)?.requestId !== command.body.requestId) {
                throw new Error("酒馆回执与本次操作不符");
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.onFailure(command, error));
    }

    /** 中断时保留原操作和其余领奖项，明确拒绝则停止批量并更新可见窗口。 */
    private onFailure(command: DispatchCommand | null, error: unknown): void {
        this.inFlight = false;
        const interrupted = error instanceof SocketFailure && error.interrupted;
        if (interrupted && command) {
            this.reloadAfterReplay = true;
        }
        if (!interrupted) {
            this.pending = null;
            this.reloadAfterReplay = false;
            this.claimQueue.length = 0;
        }
        this.emit("tavern.dispatch.updated", undefined);
        if (!interrupted && (this.visible || command)) {
            UIManager.instance.toast(ErrorUtils.messageOf(error));
            if (command && this.visible) {
                this.refreshVisible();
            }
        }
    }
}
