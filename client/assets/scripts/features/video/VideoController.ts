/** 录像馆与本服分享认证通道。列表分签读取，分享点击逐次验权，四种写操作串行并在重连后续发原单。 */
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import type { BaseView } from "../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import { BusyRetryUtils } from "../account/utils/BusyRetryUtils";
import type { AccountOperations } from "../account/AccountOperations";
import { ChatShareUtils } from "../chat/utils/ChatShareUtils";
import { BattleReplayUtils } from "../battle/utils/BattleReplayUtils";
import type { HeroShareDetailState } from "./data/HeroShareData";
import type { VideoHallState, VideoPersonalState, VideoReplayState, VideoShareArgs, VideoShareReceipt, VideoSummary } from "./data/VideoData";
import { VideoModel } from "./VideoModel";
import { VideoEvent } from "./utils/VideoEvent";

const writes = [Protocol.VIDEO_KEEP, Protocol.VIDEO_UNKEEP, Protocol.VIDEO_SHARE, Protocol.HERO_SHARE] as const;
interface Command {
    readonly name: typeof writes[number];
    readonly body: VideoShareArgs & { requestId: string; channel?: 2 | 3 };
    readonly guildName?: string;
    readonly row?: VideoSummary;
    readonly invalid?: () => void;
    readonly finish?: (ok: boolean) => void;
}

interface VerdictReader {
    show(won: boolean): void;
    active?(): boolean;
}

interface Preview {
    readonly owner: BaseView;
    readonly senderName: string;
    release(): void;
}

export class VideoController extends BaseController {
    public static readonly instance = new VideoController();
    public readonly model = VideoModel.instance;
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private readonly gate = new SerialRequestGate<Command>();
    private readonly lists = new Map<string, number>();
    private serial = 0;
    private attempt = 0;
    private paused = false;
    private preview: Preview | null = null;
    private readonly waiting = new Map<string, VerdictReader[]>();
    private collecting: string | null = null;

    /** 注入与登录角色关联的认证通道。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get busy(): boolean { return this.paused || this.gate.busy; }
    public get inGuild(): boolean { return !!this.account?.snapshot.role?.guildName; }

    /** 公共分类以服务端开放清单为准。 */
    public refreshHall(videoType: number, visible?: () => boolean): void {
        this.list(Protocol.VIDEO_HALL, videoType, visible);
    }

    /** 个人对战记录和收藏可并发读取。 */
    public refreshPersonal(kind: number, visible?: () => boolean): void {
        this.list(Protocol.VIDEO_PERSONAL, kind, visible);
    }

    /** 跨入口按战报去重，收藏本身使用列表条目标识。 */
    public keep(row: VideoSummary): void {
        if (this.model.isFavorite(row.replayId)) {
            this.toast("video.already");
            return;
        }
        this.send({ name: Protocol.VIDEO_KEEP, row, body: { entryId: row.entryId!, requestId: RequestIdUtils.create() } });
    }

    /** 取消的是收藏条目，不影响原录像。 */
    public unkeep(entryId: string): void {
        this.send({ name: Protocol.VIDEO_UNKEEP, body: { entryId, requestId: RequestIdUtils.create() } });
    }

    /** 选择窗和发送前共用实时权限，断线续发仍用原单号向服务端确认。 */
    public canShare(source: VideoShareArgs, channel: 2 | 3): boolean {
        if (channel === 3 && !this.inGuild) {
            return false;
        }
        const level = this.account?.snapshot.role?.level ?? 0;
        return "heroId" in source ? ChatShareUtils.heroOpen(channel, level) : ChatShareUtils.videoOpen(level);
    }

    /** 未收到确认前不关闭频道选择窗。 */
    public share(source: VideoShareArgs, channel: 2 | 3, invalid?: () => void): Promise<boolean> {
        if (!this.canShare(source, channel)) {
            this.toast(channel === 3 && !this.inGuild ? "video.requireGuild" : "video.locked");
            return Promise.resolve(false);
        }
        return new Promise(finish => this.send({
            name: "heroId" in source ? Protocol.HERO_SHARE : Protocol.VIDEO_SHARE,
            guildName: channel === 3 ? this.account?.snapshot.role?.guildName : undefined,
            body: { ...source, channel, requestId: RequestIdUtils.create() }, finish, invalid,
        }));
    }

    /** 按原列表条目拉取战报。 */
    public playEntry(entryId: string, owner: BaseView): void {
        this.open(owner, Protocol.VIDEO_REPLAY, { entryId });
    }

    /** 点击分享卡须重新校验聊天可见性。 */
    public playShared(shareId: string, owner: BaseView): void {
        this.open(owner, Protocol.VIDEO_REPLAY, { shareId });
    }

    /** 昵称来自同一条聊天消息，英雄数据仅取发送时冻结的镜像。 */
    public heroDetail(shareId: string, senderName: string, owner: BaseView): void {
        this.open(owner, Protocol.HERO_SHARE_DETAIL, { shareId }, senderName);
    }

    public clearDetail(): void {
        this.model.setDetail(null);
    }

    /** 聊天摘要不含胜负。只为可见行排队补读，合并相同请求，不保留战报正文。 */
    public verdict(shareId: string, show: (won: boolean) => void, active?: () => boolean): void {
        const won = this.model.verdict(shareId);
        if (won !== undefined) {
            show(won);
        } else if (!this.paused && this.operations) {
            const callbacks = this.waiting.get(shareId);
            if (callbacks) {
                callbacks.push({ show, active });
                return;
            }
            this.waiting.set(shareId, [{ show, active }]);
            if (this.waiting.size === 1) {
                this.nextVerdict();
            }
        }
    }

    /** 换会、退会或等级门槛变化时立即回收冻结镜像及在途分享读取，避免旧权限延续。 */
    public accessChanged(): void {
        this.discardUnauthorizedShare();
        this.clearShares();
        this.changed();
    }

    /** 断线作废所有读操作，保留唯一未决的请求号。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.lists.clear();
        this.gate.fail(!!this.gate.pending, true);
        this.clearShares();
        this.changed();
    }

    /** 登录恢复后优先重放原单，再由仍打开的列表各自补读。 */
    public resume(): void {
        this.paused = false;
        this.discardUnauthorizedShare();
        if (this.gate.pending && !this.gate.inFlight) {
            this.send();
        }
        this.emit(VideoEvent.RECONNECTED, undefined);
        this.changed();
    }

    /** 请求关联与当前角色归属已由认证层校验，这里只提交当前签、当前预览和未决操作。 */
    public onNotify(name: ProtocolName, payload: unknown): void {
        if (name === Protocol.VIDEO_HALL) {
            this.model.commitHall(payload as VideoHallState);
        } else if (name === Protocol.VIDEO_PERSONAL) {
            this.model.commitPersonal(payload as VideoPersonalState);
        } else if (name === Protocol.VIDEO_REPLAY) {
            const state = payload as VideoReplayState;
            if (this.collecting) {
                const id = this.collecting;
                this.model.rememberVerdict(id, state.summary.won);
                this.waiting.get(id)?.forEach(reader => {
                    if (!reader.active || reader.active()) {
                        reader.show(state.summary.won);
                    }
                });
            } else if (this.preview) {
                const { owner } = this.preview;
                this.cancelPreview();
                let bytes: Uint8Array;
                try {
                    bytes = BattleReplayUtils.encodeVerified(state.battleReport);
                } catch {
                    this.toast("battle.replayFailed");
                    return;
                }
                this.emit(VideoEvent.REPLAY, { owner, bytes, videoType: state.summary.videoType });
            }
            return;
        } else if (name === Protocol.HERO_SHARE_DETAIL) {
            if (this.preview) {
                const { owner, senderName } = this.preview;
                this.cancelPreview();
                this.model.setDetail({ ...payload as HeroShareDetailState, senderName });
                this.emit(VideoEvent.DETAIL, owner);
            }
            return;
        } else {
            const command = this.gate.pending;
            const receipt = payload as VideoShareReceipt;
            if (!command || command.name !== name || command.body.requestId !== receipt.requestId) {
                return;
            }
            const replayed = this.gate.complete();
            if (name === Protocol.VIDEO_KEEP || name === Protocol.VIDEO_UNKEEP) {
                if (!replayed) {
                    this.model.confirmFavorite(receipt.entryId!, command.row);
                }
                this.refreshPersonal(2);
                this.toast(name === Protocol.VIDEO_KEEP ? "video.saved" : "video.removed");
            } else {
                this.emit(VideoEvent.SHARED, undefined);
                this.toast("video.sent");
            }
            command.finish?.(true);
        }
        this.changed();
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.VIDEO_HALL, Protocol.VIDEO_PERSONAL, Protocol.VIDEO_REPLAY, Protocol.HERO_SHARE_DETAIL, ...writes,
        ]));
    }

    /** 退出角色后不允许旧列表、预览、回执影响下一角色。 */
    protected onResetSession(): void {
        this.pause();
        this.gate.pending?.finish?.(false);
        this.gate.reset();
        this.model.reset();
        this.paused = false;
        this.changed();
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 仅覆盖同一页签的早期请求，不让收藏补读与公共页互相取消。 */
    private list(name: typeof Protocol.VIDEO_HALL | typeof Protocol.VIDEO_PERSONAL, index: number,
        visible?: () => boolean): void {
        if (!this.operations || this.paused) {
            return;
        }
        const key = name + index;
        const token = ++this.serial;
        this.lists.set(key, token);
        const body = name === Protocol.VIDEO_HALL ? { videoType: index } : { kind: index };
        BusyRetryUtils.deliver(this.operations, name, body,
            () => this.lists.get(key) === token && (!visible || visible()),
            frame => ProtocolRouter.instance.dispatch(this, frame), error => this.failure(error));
    }

    /** 新点击或发起页关闭即撤回旧预览，只显示最后一次有效请求。 */
    private open(owner: BaseView, name: typeof Protocol.VIDEO_REPLAY | typeof Protocol.HERO_SHARE_DETAIL,
        body: { entryId: string } | { shareId: string }, senderName = ""): void {
        if (this.paused || !this.operations) {
            return;
        }
        this.cancelPreview();
        const intent: Preview = { owner, senderName, release: () => {} };
        this.preview = intent;
        intent.release = owner.onViewClose(() => { this.preview = null; });
        BusyRetryUtils.deliver(this.operations, name, body, () => this.preview === intent,
            frame => ProtocolRouter.instance.dispatch(this, frame), error => {
                this.cancelPreview();
                this.failure(error);
            });
    }

    private cancelPreview(): void {
        this.preview?.release();
        this.preview = null;
    }

    /** 同时最多补读一份战报。静默失败不弹窗，用户实际点击时再给失效原因。 */
    private nextVerdict(): void {
        const id = this.waiting.keys().next().value;
        if (!id || !this.operations) {
            return;
        }
        const callbacks = this.waiting.get(id)!;
        const current = () => this.waiting.get(id) === callbacks;
        BusyRetryUtils.deliver(this.operations, Protocol.VIDEO_REPLAY, { shareId: id },
            () => current() && callbacks.some(reader => !reader.active || reader.active()), frame => {
                this.collecting = id;
                try {
                    ProtocolRouter.instance.dispatch(this, frame);
                } finally {
                    this.collecting = null;
                }
            }, () => {}, () => {
                if (current()) {
                    this.waiting.delete(id);
                    this.nextVerdict();
                }
            });
    }

    /** 原请求对象随断线保留，迟到或其他会话的回执不得收掉新操作。 */
    private send(command?: Command): void {
        if (this.paused || !this.operations || !this.gate.begin(command)) {
            command?.finish?.(false);
            return;
        }
        const pending = this.gate.pending!;
        const { name, body } = pending;
        const attempt = ++this.attempt;
        this.changed();
        BusyRetryUtils.deliver(this.operations, name, body, () => attempt === this.attempt && this.gate.inFlight,
            frame => {
                if ((frame.body as VideoShareReceipt).requestId !== body.requestId) {
                    throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
                }
                ProtocolRouter.instance.dispatch(this, frame);
            }, error => {
                if (error instanceof SocketFailure && (error.interrupted || error.unauthorized)) {
                    this.pause();
                    return;
                }
                this.gate.reset();
                pending.finish?.(false);
                this.failure(error, pending);
            });
    }

    /** 认证快照仅提供公会名。发单后换会或失权时作废重试和迟到回执，不能向新公会转发旧单。 */
    private discardUnauthorizedShare(): void {
        const pending = this.gate.pending;
        const channel = pending?.body.channel;
        if (!pending || !channel) {
            return;
        }
        const changedGuild = channel === 3 && pending.guildName !== this.account?.snapshot.role?.guildName;
        if (!changedGuild && this.canShare(pending.body, channel)) {
            return;
        }
        this.attempt++;
        this.gate.reset();
        pending.finish?.(false);
        pending.invalid?.();
    }

    private clearShares(): void {
        this.cancelPreview();
        this.waiting.clear();
        if (this.model.detail) {
            this.emit(VideoEvent.INVALID, undefined);
        }
        this.model.forgetShares();
    }

    /** 区分分享限频与失权，允许玩家在原频道窗等待后再试。 */
    private failure(error: unknown, command?: Command): void {
        const code = error instanceof SocketFailure ? error.code : "";
        const keys: Record<string, string> = {
            SHARE_COOLDOWN: command?.name === Protocol.HERO_SHARE ? "video.coolHero" : "video.coolBattle",
            SHARE_NOT_VISIBLE: "video.expired", VIDEO_ENTRY_NOT_FOUND: "video.gone",
            VIDEO_REPORT_TOO_LARGE: "video.tooLarge", VIDEO_REPORT_CORRUPT: "battle.replayFailed",
            SHARE_CHANNEL_UNAVAILABLE: "video.requireGuild", VIDEO_LOCKED: "video.locked",
            HERO_NOT_FOUND: "video.heroGone",
        };
        if (["SHARE_NOT_VISIBLE", "VIDEO_ENTRY_NOT_FOUND", "VIDEO_REPORT_TOO_LARGE", "HERO_NOT_FOUND",
            "VIDEO_LOCKED", "SHARE_CHANNEL_UNAVAILABLE"].includes(code)) {
            if (command) {
                command.invalid?.();
            } else {
                this.clearShares();
            }
        }
        this.toast(keys[code] ?? "video.retry");
        this.changed();
    }

    private changed(): void {
        this.emit(VideoEvent.CHANGED, undefined);
    }

    private toast(key: string): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
