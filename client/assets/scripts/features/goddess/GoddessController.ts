/** 女神养成的认证通信入口。角色资产归共用快照，培养结果只更新本模块。 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { Protocol, type GoddessOperation, type GoddessState, type GoddessTrainingReceipt,
    type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import { ProtocolStateUtils, STATE_PROTOCOLS } from "../../game/protocol/ProtocolStateUtils";
import { GoddessModel } from "./GoddessModel";
import { GoddessEvent } from "./utils/GoddessEvent";

export class GoddessController extends BaseController {
    /** 唯一女神操作入口，供培养窗和布阵选项使用。 */
    public static readonly instance = new GoddessController();
    /** 培养业务的可读失败反馈，网络失败沿用共用错误文字。 */
    private static readonly trainingMessageKeys: Readonly<Record<string, string>> = {
        GODDESS_NOT_UNLOCKED: "goddess.errorLocked",
        GODDESS_TRAINING_VIP: "goddess.errorVip",
        GODDESS_TRAINING_LEVEL: "goddess.errorLevel",
        GODDESS_TRAINING_MAX: "goddess.errorMax",
        GODDESS_COST_INSUFFICIENT: "goddess.errorCost",
        GODDESS_TRAINING_INITIAL: "goddess.initial",
        GODDESS_REQUEST_CONFLICT: "goddess.errorConflict",
        GODDESS_REQUEST_INVALID: "goddess.errorInvalid",
        GODDESS_VERSION_CHANGED: "goddess.errorVersion",
    };
    /** 应用注入的认证通道，退出应用时解除。 */
    private operations: AccountOperations | null = null;
    /** 读与培养使用同一通道，培养期间到达的查询延后处理。 */
    private readonly requests = new SerialRequestGate<GoddessOperation>();
    /** 本角色是否打开过女神；重连后恢复已使用的模块，换号清零。 */
    private opened = false;
    /** 前一笔操作在途时合并的刷新意图，操作结束后只执行一次。 */
    private refreshPending = false;
    /** 同一培养版本内，穿脱后的外观优先于更早发出的旧查询。 */
    private fashionOverride?: { equippedFashionId?: number };

    /** 配置当前应用的唯一账号通道。 */
    public configure(operations: AccountOperations): void {
        this.operations = operations;
    }

    /** 供页面禁用重复的查询和培养操作。 */
    public get busy(): boolean {
        return this.requests.inFlight;
    }

    /** 穿脱不推进培养版本。立即刷新当前立绘，并在旧报价返回后补读一次。 */
    public syncFashion(equippedFashionId: number | undefined, changed: boolean): void {
        const model = GoddessModel.instance;
        const current = model.snapshot;
        if (!changed && current?.equippedFashionId === equippedFashionId) {
            return;
        }
        if (this.busy) {
            this.fashionOverride = { equippedFashionId };
            this.refreshPending = true;
        }
        if (current && current.equippedFashionId !== equippedFashionId) {
            model.update({ ...current, equippedFashionId });
            this.emit(GoddessEvent.Updated, undefined);
        }
    }

    /** 从权威持久数据读取当前持有女神和报价。 */
    public read(): void {
        if (!this.operations) {
            return;
        }
        if (this.requests.pending) {
            this.refreshPending = true;
            return;
        }
        if (!this.requests.begin()) {
            return;
        }
        this.opened = true;
        this.emit(GoddessEvent.Updated, undefined);
        void this.operations.deliver(Protocol.GODDESS_INFO, {},
            frame => ProtocolRouter.instance.dispatch(this, frame), error => this.fail(error));
    }

    /** 使用玩家已看到的版本提交一次培养，余额和持有由服务器事务再次核验。 */
    public train(type: number, operation: GoddessOperation, quantity = 1): void {
        const state = GoddessModel.instance.snapshot;
        if (!this.operations || !state || !this.requests.begin(operation)) {
            return;
        }
        this.emit(GoddessEvent.Updated, undefined);
        const command = { type, operation, expectedVersion: state.version };
        this.operations.send(this, Protocol.GODDESS_TRAIN, operation === "SOUL" ? { ...command, quantity } : command,
            error => this.fail(error));
    }

    /** 回包更新唯一 Model；已打开模块在重连或 VIP 变动后补读。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        switch (name) {
            case Protocol.GODDESS_INFO:
            case Protocol.GODDESS_TRAIN:
                const state = name === Protocol.GODDESS_INFO ? payload as GoddessState : (payload as GoddessTrainingReceipt).state;
                GoddessModel.instance.update(this.fashionOverride ? { ...state, ...this.fashionOverride } : state);
                if (name === Protocol.GODDESS_TRAIN) {
                    const action = this.requests.pending;
                    if (action === "RESET") {
                        this.emit(GoddessEvent.ResetCompleted, undefined);
                    }
                    const key = action === "SOUL" ? "goddess.soulSuccess" : action === "WASH" ? "goddess.washSuccess"
                        : action === "RESET" ? "goddess.resetSuccess" : "goddess.trainSuccess";
                    GlobalUI.instance.toast(GlobalI18n.instance.t(key));
                }
                this.finish();
                break;
            case Protocol.SESSION_AUTHENTICATE:
                if (this.opened) {
                    this.read();
                }
                break;
            case Protocol.STATE_CHANGED:
                this.refreshIfVipChanged(payload);
                break;
        }
    }

    /** 登记当前业务回包和统一状态入口，初次登录使用空模块，恢复鉴权才补读。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.GODDESS_INFO, Protocol.GODDESS_TRAIN,
            ...STATE_PROTOCOLS]));
    }

    /** 清除旧身份的报价、已访问标记和在途状态。 */
    protected onResetSession(): void {
        this.requests.reset();
        this.opened = false;
        this.refreshPending = false;
        this.fashionOverride = undefined;
        GoddessModel.instance.reset();
    }

    /** 应用销毁后解除认证通道。 */
    protected onDispose(): void {
        this.operations = null;
    }

    /** VIP 任务推进可能解锁女神，已读取时按统一快照差异补读。 */
    private refreshIfVipChanged(payload: unknown): void {
        const vip = ProtocolStateUtils.statePayload(Protocol.STATE_CHANGED, payload).vip as { level?: number } | undefined;
        const previous = GoddessModel.instance.snapshot;
        if (previous && vip?.level !== undefined && vip.level !== previous.vipLevel) {
            if (this.busy) {
                this.refreshPending = true;
            } else {
                this.read();
            }
        }
    }

    /** 释放操作并更新按钮；若操作期间收到新报价意图则合并补读。 */
    private finish(): void {
        this.requests.complete();
        const refresh = this.refreshPending;
        this.refreshPending = false;
        this.fashionOverride = undefined;
        this.emit(GoddessEvent.Updated, undefined);
        if (refresh) {
            this.read();
        }
    }

    /** 失败使用统一飘字，报价过期时补读当前培养状态。 */
    private fail(error: unknown): void {
        const code = error instanceof SocketFailure ? error.code : "";
        if (code === "GODDESS_VERSION_CHANGED") {
            this.refreshPending = true;
        }
        this.finish();
        const key = GoddessController.trainingMessageKeys[code];
        GlobalUI.instance.toast(key ? GlobalI18n.instance.t(key) : GlobalErrorUtils.messageOf(error));
    }
}
