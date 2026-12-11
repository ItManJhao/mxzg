/**
 * 铁匠铺装备请求入口。使用当前会话预演一键合成，提交已确认的配方及原资产版本。
 * 断线时保留未确认的原请求号；货币、库存和奖励结果由应用统一交付。
 */
import type {
    SmithGodEquipmentAffixRef, SmithGodEquipmentUpgradeReceipt, SmithPreview, SmithReceipt, SmithSpiritCombineReceipt,
} from "./data/SmithModelData";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import type { AccountOperations } from "../account/AccountOperations";
import { SmithModel } from "./SmithModel";
import { SmithEvent } from "./utils/SmithEvent";

/** 同一个业务请求号和原字段在重连时原样重发。 */
type SmithCommand =
    | { readonly name: typeof Protocol.SMITH_FORGE; readonly body: { requestId: string; itemId: number; count: number } }
    | { readonly name: typeof Protocol.SMITH_FORGE_ALL; readonly body: { requestId: string; slot: number; expectedRevision: number } }
    | { readonly name: typeof Protocol.SMITH_SPIRIT_COMBINE; readonly body: {
        requestId: string; baseInstanceId: string; materialInstanceIds: readonly string[]; expectedBaseItemId: number;
    } }
    | { readonly name: typeof Protocol.SMITH_GOD_EQUIPMENT_UPGRADE; readonly body: {
        requestId: string; materialInstanceIds: readonly string[]; inheritances: readonly SmithGodEquipmentAffixRef[];
    } };

/** 预演可丢弃，成交需要确认最终回执。 */
type SmithOperation = SmithCommand
    | { readonly name: typeof Protocol.SMITH_PREVIEW; readonly body: { slot: number } };

export class SmithController extends BaseController {
    /** 主城铁匠铺已装配的共享入口。 */
    public static readonly instance = new SmithController();

    /** 应用注入的认证连接，应用销毁后释放。 */
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    /** 读取统一资产的真实持久版本，未完成初始化时为空。 */
    private readAssetRevision: (() => number) | null = null;
    /** 预演与成交共用一条请求轨，断线时只保留未确认的成交。 */
    private readonly request = new SerialRequestGate<SmithOperation>();

    /** 注入统一认证和当前已接纳的资产版本读口。 */
    public configure(operations: Pick<AccountOperations, "deliver">, readAssetRevision: () => number): void {
        this.operations = operations;
        this.readAssetRevision = readAssetRevision;
    }

    /** 返回应用已经接纳的服务端资产版本，供宝石预览确认时使用。 */
    public get assetRevision(): number {
        return this.readAssetRevision?.() ?? 0;
    }

    /** 有待交付的预演或结算时，等待原操作结束后才接受新的提交。 */
    public get busy(): boolean {
        return this.request.busy;
    }

    /** 请求服务端计算一次已有资产可完成的一键合成。 */
    public previewAll(slot: number): void {
        if (this.busy || !this.operations) {
            return;
        }
        this.start({ name: Protocol.SMITH_PREVIEW, body: { slot } });
    }

    /** 提交选中的目标配置及次数，材料和金币均由服务端按配方重算。 */
    public forge(itemId: number, count: number): void {
        if (this.busy || !this.operations) {
            return;
        }
        this.start({ name: Protocol.SMITH_FORGE, body: { requestId: RequestIdUtils.create(), itemId, count } });
    }

    /** 按当前确认窗口的原资产版本尝试结算，服务端再次检查时效。 */
    public forgeAll(slot: number, expectedRevision: number): void {
        if (this.busy || !this.operations) {
            return;
        }
        const preview = SmithModel.instance.preview;
        if (!preview || preview.slot !== slot || preview.assetRevision !== expectedRevision
                || preview.rewards.length === 0 || expectedRevision !== this.assetRevision) {
            SmithModel.instance.replacePreview(null);
            this.emit(SmithEvent.Updated, undefined);
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.stockChanged"));
            return;
        }
        this.start({
            name: Protocol.SMITH_FORGE_ALL,
            body: { requestId: RequestIdUtils.create(), slot, expectedRevision },
        });
    }

    /** 同一条请求轨保留本体、素材和原请求号，直到结算确认。 */
    public combineSpirit(baseInstanceId: string, materialInstanceIds: readonly string[], expectedBaseItemId: number): boolean {
        return this.start({
            name: Protocol.SMITH_SPIRIT_COMBINE,
            body: { requestId: RequestIdUtils.create(), baseInstanceId, materialInstanceIds: materialInstanceIds.slice(), expectedBaseItemId },
        });
    }

    /** 保留玩家选择的词条顺序，以原请求号恢复神装结算。 */
    public upgradeGodEquipment(materialInstanceIds: readonly string[], inheritances: readonly SmithGodEquipmentAffixRef[]): boolean {
        return this.start({
            name: Protocol.SMITH_GOD_EQUIPMENT_UPGRADE,
            body: { requestId: RequestIdUtils.create(), materialInstanceIds: materialInstanceIds.slice(),
                inheritances: inheritances.map(({ sourceInstanceId, position }) => ({ sourceInstanceId, position })) },
        });
    }

    /** 应用重新认证同一角色后，用原编号恢复尚未确定的成交。 */
    public resume(): void {
        this.send();
    }

    /** 分发已认证且已核对原请求的预演或回执。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        switch (protocol) {
            case Protocol.SMITH_PREVIEW:
                this.onPreview(body as SmithPreview);
                break;
            case Protocol.SMITH_FORGE:
            case Protocol.SMITH_FORGE_ALL:
                this.onSettled();
                break;
            case Protocol.SMITH_SPIRIT_COMBINE:
                this.onSettled();
                this.emit(SmithEvent.SpiritCombined, body as SmithSpiritCombineReceipt);
                break;
            case Protocol.SMITH_GOD_EQUIPMENT_UPGRADE:
                this.onSettled();
                this.emit(SmithEvent.GodEquipmentUpgraded, body as SmithGodEquipmentUpgradeReceipt);
                break;
        }
    }

    /** 初始化只注册协议，预览和结算由玩家操作驱动。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.SMITH_PREVIEW, Protocol.SMITH_FORGE, Protocol.SMITH_FORGE_ALL,
            Protocol.SMITH_SPIRIT_COMBINE, Protocol.SMITH_GOD_EQUIPMENT_UPGRADE,
        ]));
    }

    /** 换号时清理原角色的报价和未结算意图，连接层隔离迟到回包。 */
    protected onResetSession(): void {
        this.request.reset();
        SmithModel.instance.replacePreview(null);
    }

    /** 仅应用退出时撤销统一认证和版本读口。 */
    protected onDispose(): void {
        this.operations = null;
        this.readAssetRevision = null;
    }

    /** 开始新操作时撤回旧预演；原成交编号由守卫保留。 */
    private start(operation: SmithOperation): boolean {
        if (!this.operations || !this.request.enqueue(operation)) {
            return false;
        }
        SmithModel.instance.replacePreview(null);
        this.send();
        return true;
    }

    /** 发出当前操作，只接受仍属于该操作的预演或回执。 */
    private send(): void {
        const operation = this.request.pending;
        const operations = this.operations;
        if (!operation || !operations || !this.request.begin()) {
            return;
        }
        this.emit(SmithEvent.Updated, undefined);
        void operations.deliver(operation.name, operation.body, frame => {
            if (this.request.pending !== operation) {
                return;
            }
            this.validateReply(operation, frame.body);
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => this.onFailed(operation, error));
    }

    /** 预演核部位，结算核请求号及原配方或资产版本。 */
    private validateReply(operation: SmithOperation, body: unknown): void {
        if (operation.name === Protocol.SMITH_PREVIEW) {
            if ((body as SmithPreview).slot !== operation.body.slot) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("smith.previewMismatch"));
            }
            return;
        }
        const receipt = body as SmithReceipt;
        if (receipt.requestId !== operation.body.requestId
                || (operation.name === Protocol.SMITH_FORGE
                    && (receipt.itemId !== operation.body.itemId || receipt.count !== operation.body.count))
                || (operation.name === Protocol.SMITH_FORGE_ALL
                    && (receipt.slot !== operation.body.slot || receipt.assetRevision <= operation.body.expectedRevision))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("smith.receiptMismatch"));
        }
    }

    /** 存放当前服务端预演，通知界面选择是否打开确认窗口。 */
    private onPreview(preview: SmithPreview): void {
        this.request.complete();
        SmithModel.instance.replacePreview(preview);
        this.emit(SmithEvent.Updated, undefined);
    }

    /** 完成操作，资产快照和实际到账奖励由服务端在提交后统一交付。 */
    private onSettled(): void {
        this.request.complete();
        this.emit(SmithEvent.Updated, undefined);
    }

    /** 确定拒绝后释放原操作，断线导致结果未知时用原编号恢复。 */
    private onFailed(operation: SmithOperation, error: unknown): void {
        if (this.request.pending !== operation) {
            return;
        }
        const disconnected = error instanceof SocketFailure && error.interrupted;
        this.request.fail(operation.name !== Protocol.SMITH_PREVIEW, disconnected);
        this.emit(SmithEvent.Updated, undefined);
        const i18n = GlobalI18n.instance;
        if (disconnected) {
            GlobalUI.instance.toast(i18n.t(operation.name === Protocol.SMITH_PREVIEW ? "smith.forgeRequestFailed" : "smith.reconnecting"));
        } else if (error instanceof SocketFailure && error.code === "BUSY") {
            GlobalUI.instance.toast(i18n.t("smith.serviceBusy"));
        } else {
            GlobalUI.instance.toast(error instanceof Error ? error.message : i18n.t("smith.forgeRequestFailed"));
        }
    }
}
