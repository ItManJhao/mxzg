/** 诸神遗迹请求、断线重放与玩法红点。战报随权威回执建会话，页面只负责挂载。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalRedDot } from "../../kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BattleSessionManager } from "../battle/BattleSessionManager";
import { GameRedDotKey } from "../common/utils/GameRedDotKey";
import { HeroRosterModel } from "../hero/HeroRosterModel";
import type { RuinsChallengeReceipt, RuinsRankState, RuinsReceipt, RuinsState } from "./data/RuinsData";
import { RuinsModel } from "./RuinsModel";
import { RuinsEvent } from "./utils/RuinsEvent";
import { RuinsRulesUtils } from "./utils/RuinsRulesUtils";

const writes = [Protocol.RUINS_CHALLENGE, Protocol.RUINS_CLAIM_STAR_REWARD,
    Protocol.RUINS_BUY_COUNT, Protocol.RUINS_SWEEP] as const;

interface Command {
    name: typeof writes[number];
    body: { requestId: string; missionId?: number; rewardId?: number };
}

export class RuinsController extends BaseController {
    public static readonly instance = new RuinsController();
    private readonly model = RuinsModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private enabled = false;
    private paused = false;
    private attempt = 0;
    private rankAttempt = 0;
    private rankPending = false;
    private retryAt = 0;

    /** 应用装配时登记认证通道和角色快照。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get state(): RuinsState | null { return this.model.state; }
    public get rank(): RuinsRankState | null { return this.model.rank; }
    public get level(): number { return this.account?.snapshot.role?.level ?? 0; }
    public get busy(): boolean { return this.gate.busy || this.paused; }
    public get hasDot(): boolean { return GlobalRedDot.instance.isVisible(GameRedDotKey.RUINS); }
    public get shelterDot(): boolean { return GlobalRedDot.instance.isVisible(GameRedDotKey.SHELTER); }

    /** 登录、升级与重连时同步进度，神装的世界等级与角色门槛均来自服务端。 */
    public sync(homeReady: boolean, authenticated = false): void {
        const equipment = HeroRosterModel.instance.snapshot.godEquipment;
        const enabled = homeReady && !!equipment && this.level >= equipment.requiredRoleLevel
            && equipment.worldLevel >= equipment.requiredWorldLevel;
        if (authenticated) {
            this.paused = false;
        }
        if (enabled && (!this.enabled || authenticated)) {
            this.enabled = true;
            this.refresh();
            if (this.rankPending) {
                this.loadRank();
            }
        } else {
            this.enabled = enabled;
        }
        this.update();
    }

    /** 主城公共时钟只负责触发补读，次数不在本地重置。 */
    public tick(): void {
        const next = this.retryAt || this.state?.resetAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        if (this.enabled && !this.gate.inFlight && next && now !== null && now >= next) {
            this.refresh();
        }
    }

    /** 认证失效时保留原单号，旧连接迟到的响应和榜单一并作废。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.rankAttempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.update();
    }

    public refresh(): void {
        this.send();
    }

    /** 榜单独立读，重连只补尚无响应的一笔。 */
    public loadRank(): void {
        if (!this.enabled || !this.operations) {
            return;
        }
        this.rankPending = true;
        if (this.paused) {
            return;
        }
        const attempt = ++this.rankAttempt;
        void this.operations.deliver(Protocol.RUINS_RANK, {}, frame => {
            if (attempt === this.rankAttempt) {
                this.rankPending = false;
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (attempt !== this.rankAttempt) {
                return;
            }
            if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
                this.pause();
                return;
            }
            this.rankPending = false;
            GlobalUI.instance.toast(GlobalErrorUtils.messageOf(error));
        });
    }

    public challenge(missionId: number): void {
        if (!BattleSessionManager.instance.get("ruins")) {
            this.submit(Protocol.RUINS_CHALLENGE, { missionId });
        }
    }

    public sweep(missionId: number): void {
        this.submit(Protocol.RUINS_SWEEP, { missionId });
    }

    public buy(): void {
        this.submit(Protocol.RUINS_BUY_COUNT, {});
    }

    public claim(rewardId: number): void {
        this.submit(Protocol.RUINS_CLAIM_STAR_REWARD, { rewardId });
    }

    public openAncient(): void { this.emit(RuinsEvent.Navigate, "ancient-battlefield"); }
    public openRuins(): void { this.emit(RuinsEvent.Navigate, "ruins"); }
    public openShelter(): void { this.emit(RuinsEvent.Navigate, "ancient-shelter"); }
    public openShortcut(kind: "draw" | "shop" | "catalog"): void { this.emit(RuinsEvent.Shortcut, kind); }

    /** 仅在原单确认后创建一次播放。重放回执之后仍需补读当前进度。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        if (name === Protocol.RUINS_RANK) {
            this.model.commitRank(payload as RuinsRankState);
        } else if (name === Protocol.RUINS_STATE) {
            this.gate.complete();
            this.model.commit(payload as RuinsState);
        } else {
            const receipt = payload as RuinsReceipt;
            const command = this.gate.pending;
            if (!command || name !== command.name || receipt.requestId !== command.body.requestId) {
                return;
            }
            const replay = this.gate.complete();
            if (this.model.commit(receipt.state)) {
                if (name === Protocol.RUINS_CHALLENGE) {
                    this.settle(payload as RuinsChallengeReceipt);
                } else if (name === Protocol.RUINS_BUY_COUNT) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.bought"));
                }
            }
            if (replay) {
                this.refresh();
            }
        }
        this.update();
    }

    /** 将整场演出交给会话管家，离开遗迹后收到回包仍可后台播放。 */
    private settle(receipt: RuinsChallengeReceipt): void {
        const mission = RuinsRulesUtils.mission(receipt.missionId);
        try {
            BattleSessionManager.instance.startRuins(receipt, wave =>
                GlobalI18n.instance.t("ruins.battle", mission.chapter, mission.level, wave));
            this.emit(RuinsEvent.Challenge, undefined);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "RuinsController", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
        }
    }

    /** 注册六个真实业务协议；庇护所的支线变化也会刷新远古战场。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.RUINS_STATE, Protocol.RUINS_RANK, ...writes]));
        this.ownListener(GlobalRedDot.instance.watch(GameRedDotKey.SHELTER, () => this.update()));
    }

    /** 换号不重发上一角色的请求。战斗管家由应用统一清场。 */
    protected onResetSession(): void {
        this.enabled = this.paused = this.rankPending = false;
        this.attempt++;
        this.rankAttempt++;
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
        const visible = this.enabled && !!this.state && RuinsRulesUtils.hasReminder(this.state);
        GlobalRedDot.instance.setMany({
            [GameRedDotKey.RUINS]: visible,
            [GameRedDotKey.ANCIENT]: this.shelterDot || visible,
        });
        this.emit(RuinsEvent.Updated, undefined);
    }

    /** 原单未决期间不生成可覆盖的第二个命令。 */
    private submit(name: Command["name"], target: { missionId?: number; rewardId?: number }): void {
        if (this.state && !this.busy) {
            this.send({ name, body: { requestId: RequestIdUtils.create(), ...target } });
        }
    }

    private send(command?: Command): void {
        if (!this.operations || !this.enabled || this.paused || !this.gate.begin(command)) {
            return;
        }
        this.retryAt = 0;
        const attempt = ++this.attempt;
        const pending = this.gate.pending;
        this.update();
        void this.operations.deliver(pending?.name ?? Protocol.RUINS_STATE, pending?.body ?? {}, frame => {
            if (attempt !== this.attempt || !this.gate.inFlight) {
                return;
            }
            if (pending && (frame.body as RuinsReceipt).requestId !== pending.body.requestId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
            }
            ProtocolRouter.instance.dispatch(this, frame);
        }, error => {
            if (attempt === this.attempt && this.gate.inFlight) {
                this.failed(error);
            }
        });
    }

    /** 网络中断等鉴权，服务繁忙保留原命令，业务拒绝后只补读一次。 */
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
            const code = failure?.code;
            const localized = code?.startsWith("GOD_RELIC_") || code === "NOT_ENOUGH_DIAMONDS";
            const message = localized ? GlobalI18n.instance.t("ruins.failure." + code) : GlobalErrorUtils.messageOf(error);
            GlobalUI.instance.toast(message);
        }
        if (writing && !busy) {
            this.refresh();
        } else {
            this.retryAt = (GlobalClock.instance.nowSeconds() ?? 0) + (busy ? 1 : 10);
            this.update();
        }
    }
}
