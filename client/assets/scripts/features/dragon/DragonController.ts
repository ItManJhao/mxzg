/** 圣龙认证通道与红点。原单重放只补读一次，完成鉴定的物品统一由通用推送展示。 */
import { EntryGateUtils } from "../../game/config/EntryGateUtils";
import { GlobalConfig } from "../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../game/config/ProjectConfigStore";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalRedDot } from "../../kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BagModel } from "../bag/BagModel";
import { GameRedDotKey } from "../common/utils/GameRedDotKey";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { DragonReceipt, DragonState } from "./data/DragonData";
import { DragonModel } from "./DragonModel";
import { DragonEvent } from "./utils/DragonEvent";
import { DragonRulesUtils } from "./utils/DragonRulesUtils";

const writes = [Protocol.DRAGON_SHOP_BUY, Protocol.DRAGON_LEVEL_UP, Protocol.DRAGON_ROOM_UPGRADE,
    Protocol.DRAGON_IDENTIFY_START, Protocol.DRAGON_IDENTIFY_SPEED, Protocol.DRAGON_IDENTIFY_FINISH,
    Protocol.DRAGON_RELIC_EQUIP, Protocol.DRAGON_RELIC_SWAP, Protocol.DRAGON_RELIC_UPGRADE,
    Protocol.DRAGON_RELIC_DISMANTLE] as const;

interface Command {
    name: typeof writes[number];
    body: { requestId: string };
}

export class DragonController extends BaseController {
    public static readonly instance = new DragonController();
    public readonly model = DragonModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private enabled = false;
    private paused = false;
    private attempt = 0;
    private retryAt = 0;
    private reload = false;
    private due = false;

    /** 登录前注入统一认证通道，角色名册与背包继续由资产绑定层管理。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get state(): DragonState | null { return this.model.state; }
    public get busy(): boolean { return this.gate.busy || this.paused; }
    public get open(): boolean { return this.enabled && !!this.state?.open; }
    public get now(): number { return GlobalClock.instance.nowSeconds() ?? this.state?.serverTimeSeconds ?? 0; }

    public readonly count = (id: number): number => {
        const role = this.account?.snapshot.role;
        if (id === 900001) {
            return role?.gold ?? 0;
        }
        return id === 900002 ? role?.diamonds ?? 0 : BagModel.instance.quantity(id);
    };

    /** 门槛以下不请求，认证恢复时优先重放未决原单。 */
    public sync(homeReady: boolean, authenticated = false): void {
        const prior = this.enabled;
        const condition = homeReady && ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "main_dragon");
        this.enabled = !!condition && EntryGateUtils.isEntryOpen(condition, this.account?.snapshot.role?.level ?? 0, 0)
            && (HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0) >= 1;
        if (authenticated) {
            this.paused = false;
        }
        if (this.enabled && (!prior || authenticated)) {
            void this.refresh();
        }
        this.update();
    }

    /** 资产提交后重算材料，页面不自行查询库存。 */
    public observeAssets(): void {
        if (this.enabled) {
            this.update();
        }
    }

    /** 常驻时钟仅在完成边沿更新红点，在服务繁忙、过零点或特权过期时补读。 */
    public tick(): void {
        if (!this.enabled || this.paused || this.gate.inFlight) {
            return;
        }
        const state = this.state;
        const now = this.now;
        if (this.retryAt ? now >= this.retryAt : state?.open && (state.shopResetAtSeconds <= now
            || (state.secondSlotActive && state.privilegeEndsAtSeconds <= now))) {
            void this.refresh();
        } else if (state?.open && this.due !== DragonRulesUtils.ready(state, now)) {
            this.update();
        }
    }

    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.update();
    }

    public refresh(): Promise<boolean> {
        if (this.gate.inFlight) {
            this.reload = true;
            return Promise.resolve(false);
        }
        return this.send();
    }

    public buy(count: number) { return this.write(Protocol.DRAGON_SHOP_BUY, { count }); }
    public level() { return this.write(Protocol.DRAGON_LEVEL_UP, { expectedLevelIndex: this.state?.levelIndex }); }
    public room(heroIds: string[]) {
        return this.write(Protocol.DRAGON_ROOM_UPGRADE, { expectedRoomLevel: this.state?.roomLevel, heroIds });
    }
    public start(slot: number, remainsId: number) {
        return this.write(Protocol.DRAGON_IDENTIFY_START, { slot, remainsId });
    }
    public speed(slot: number, itemId: number, count: number, autoBuy: boolean, expectedCostDiamonds: number) {
        return this.write(Protocol.DRAGON_IDENTIFY_SPEED, { slot, itemId, count, autoBuy, expectedCostDiamonds });
    }
    public finish() { return this.write(Protocol.DRAGON_IDENTIFY_FINISH, {}); }
    public equip(slot: number, relicId: number) { return this.write(Protocol.DRAGON_RELIC_EQUIP, { slot, relicId }); }
    public swap(relicIds: number[]) { return this.write(Protocol.DRAGON_RELIC_SWAP, { relicIds }); }
    public upgrade(slot: number, relicId: number) { return this.write(Protocol.DRAGON_RELIC_UPGRADE, { slot, relicId }); }
    public dismantle(relicId: number, count: number) {
        return this.write(Protocol.DRAGON_RELIC_DISMANTLE, { relicId, count });
    }

    /** 写回执与只读查询共用会话校验，补发原单后再读最新进度。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        const command = this.gate.pending;
        const receipt = payload as DragonReceipt;
        const state = command ? receipt.state : payload as DragonState;
        if ((command && (name !== command.name || receipt.requestId !== command.body.requestId
            || receipt.roleId !== state.roleId)) || state.roleId !== this.account?.snapshot.role?.id) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
        }
        const replay = this.gate.complete();
        this.model.commit(state);
        this.update();
        if (replay || this.reload) {
            void this.refresh();
        }
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.DRAGON_STATUS, ...writes]));
    }

    protected onResetSession(): void {
        this.attempt++;
        this.enabled = this.paused = this.reload = false;
        this.retryAt = 0;
        this.gate.reset();
        this.model.reset();
        this.update();
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    private update(): void {
        const state = this.open ? this.state : null;
        this.due = !!state && DragonRulesUtils.ready(state, this.now);
        const dots = state && DragonRulesUtils.reminders(state, this.count);
        GlobalRedDot.instance.set(GameRedDotKey.HERO_DRAGON, this.due || !!(dots?.level || dots?.equip || dots?.upgrade));
        this.emit(DragonEvent.UPDATED, undefined);
    }

    private write(name: Command["name"], body: object): Promise<boolean> {
        return this.open && !this.busy
            ? this.send({ name, body: { requestId: RequestIdUtils.create(), ...body } })
            : Promise.resolve(false);
    }

    /** 只允许同一会话的本次交付完成当前命令，窗口可按结果关闭，发奖不经窗口。 */
    private async send(command?: Command): Promise<boolean> {
        if (!this.operations || !this.enabled || this.paused || !this.gate.begin(command)) {
            return false;
        }
        this.retryAt = 0;
        this.reload = false;
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        let success = false;
        await this.operations.deliver(pending?.name ?? Protocol.DRAGON_STATUS, pending?.body ?? {}, frame => {
            if (attempt === this.attempt && this.gate.inFlight) {
                ProtocolRouter.instance.dispatch(this, frame);
                success = true;
            }
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
        // 成功交付后可能已同步发起补读，不能用下一次查询的序号否定原回执。
        return success;
    }

    /** 中断保留请求号。业务拒绝撤销命令并补读，不循环重扣。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const writing = !!this.gate.pending;
        const busy = failure?.code === "BUSY";
        this.gate.fail(writing, busy);
        if (!busy) {
            GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        }
        if (writing && !busy) {
            void this.refresh();
        } else {
            this.retryAt = this.now + (busy ? 1 : 10);
            this.update();
        }
    }
}
