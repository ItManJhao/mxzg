/** 英雄设置入口与本服模板评论。写入和补读共用串行门闩，换号清空未决请求。 */
import { GlobalConfig } from "../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../game/config/ProjectConfigStore";
import { Protocol, type ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalErrorUtils } from "../../kernel/core/GlobalErrorUtils";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountModel } from "../account/AccountModel";
import type { AccountOperations } from "../account/AccountOperations";
import { BusyRetryUtils } from "../account/utils/BusyRetryUtils";
import type { HeroCommentArgs, HeroCommentReceipt, HeroCommentState } from "./data/HeroCommentData";
import { HeroCommentModel } from "./HeroCommentModel";
import { HeroRosterModel } from "./HeroRosterModel";
import { HeroCommentEvent } from "./utils/HeroCommentEvent";
import { HeroCommentUtils } from "./utils/HeroCommentUtils";

const writes = [Protocol.HERO_COMMENT_LIKE_HERO, Protocol.HERO_COMMENT_POST, Protocol.HERO_COMMENT_VOTE] as const;

interface Command {
    name: typeof writes[number];
    owner: HeroCommentArgs;
    body: { requestId: string; templateId: number; content?: string; commentId?: string; vote?: number };
}

export class HeroCommentController extends BaseController {
    public static readonly instance = new HeroCommentController();
    private readonly model = HeroCommentModel.instance;
    private readonly gate = new SerialRequestGate<Command>();
    private operations: Pick<AccountOperations, "deliver"> | null = null;
    private account: AccountModel | null = null;
    private active: HeroCommentArgs | null = null;
    private paused = false;
    private attempt = 0;

    /** 绑定当前场景的认证通道与等级快照。 */
    public configure(operations: Pick<AccountOperations, "deliver">, account: AccountModel): void {
        this.operations = operations;
        this.account = account;
    }

    public get state(): HeroCommentState | null { return this.model.state; }
    public get busy(): boolean { return this.paused || this.gate.busy; }
    public get writable(): boolean { return !!this.state && this.level >= this.state.requiredWriteLevel; }
    private get level(): number { return this.account?.snapshot.role?.level ?? 0; }

    /** 模板入口独立于实例、分享与聊天。低等级角色停留在设置窗。 */
    public open(templateId: number): boolean {
        const rule = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, "hero_comments")!;
        const world = HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
        if (this.level < rule.level || world < (rule.world_level ?? 0)) {
            this.toast("HERO_COMMENT_READ_LOCKED");
            return false;
        }
        this.emit(HeroCommentEvent.Open, { templateId });
        return true;
    }

    /** 每次打开都获取新列表，上一窗的未决写入先等确认。 */
    public enter(templateId: number): void {
        if (this.active) {
            this.leave(this.active.templateId);
        }
        this.active = { templateId };
        this.send();
    }

    /** 关窗撤回读请求，已提交的写入由控制器继续确认。 */
    public leave(templateId: number): void {
        if (this.active?.templateId !== templateId) {
            return;
        }
        this.active = null;
        this.model.reset();
        if (!this.gate.pending) {
            this.attempt++;
            this.gate.reset();
        }
    }

    /** 断线作废旧连接回包，保留未决写入的完整参数和请求号。 */
    public pause(): void {
        this.paused = true;
        this.attempt++;
        this.gate.fail(!!this.gate.pending, true);
        this.update();
    }

    /** 同角色重新认证后优先重放原请求，只对仍打开的窗口补读。 */
    public resume(): void {
        this.paused = false;
        this.send();
    }

    /** 提交英雄点赞，已点赞状态来自模板池。 */
    public likeHero(): void {
        this.submit(Protocol.HERO_COMMENT_LIKE_HERO, {}, this.state?.heroLiked ? "HERO_COMMENT_ALREADY_LIKED" : "");
    }

    /** 票数与热评次序由后续列表给出。 */
    public vote(commentId: string, vote: 1 | 2): void {
        const voted = this.state?.entries.find(row => row.commentId === commentId)?.myVote;
        this.submit(Protocol.HERO_COMMENT_VOTE, { commentId, vote }, voted ? "HERO_COMMENT_ALREADY_VOTED" : "");
    }

    /** 本地仅提示可预知的输入问题，敏感词和频率由服务端判定。 */
    public post(text: string): void {
        const content = HeroCommentUtils.clean(text);
        const length = HeroCommentUtils.showLength(content);
        const full = this.state && this.state.myPostCount >= this.state.maxPostCount;
        const hint = full ? "HERO_COMMENT_QUOTA" : !content ? "HERO_COMMENT_EMPTY"
            : length > HeroCommentUtils.MAX_LENGTH ? "HERO_COMMENT_TOO_LONG" : "";
        this.submit(Protocol.HERO_COMMENT_POST, { content }, hint);
    }

    /** 只由实时查询回包更新列表，避免幂等重放带回旧排名和旧库存。 */
    public onNotify(name: ProtocolName, data: unknown): void {
        const command = this.gate.pending;
        this.gate.complete();
        if (name === Protocol.HERO_COMMENT_LIST) {
            this.model.commit(data as HeroCommentState);
            this.update();
            return;
        }
        if (name === Protocol.HERO_COMMENT_POST && command && command.owner === this.active) {
            this.emit(HeroCommentEvent.Posted, command.owner.templateId);
        }
        this.send();
    }

    /** 注册列表和三项互动协议。 */
    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [Protocol.HERO_COMMENT_LIST, ...writes]));
    }

    /** 旧角色写入和读取均不可在下一角色恢复。 */
    protected onResetSession(): void {
        this.attempt++;
        this.paused = false;
        this.active = null;
        this.gate.reset();
        this.model.reset();
        this.update();
    }

    protected onDispose(): void {
        this.operations = null;
        this.account = null;
    }

    /** 只有通过只读与输入提示后才为本次点击生成请求号。 */
    private submit(name: Command["name"], fields: object, hint: string): void {
        if (this.busy || !this.active || !this.state) {
            return;
        }
        if (!this.writable || hint) {
            this.toast(this.writable ? hint : "HERO_COMMENT_WRITE_LOCKED");
            return;
        }
        this.send({ name, owner: this.active, body: { ...this.active, ...fields, requestId: RequestIdUtils.create() } });
    }

    /** 原单优先，重连时复用公共满载退让，关闭或断线后旧回调不再生效。 */
    private send(command?: Command): void {
        const target = this.gate.pending?.body ?? this.active;
        if (!this.operations || !target || this.paused || !this.gate.begin(command)) {
            return;
        }
        const pending = this.gate.pending;
        const attempt = ++this.attempt;
        this.update();
        BusyRetryUtils.deliver(this.operations, pending?.name ?? Protocol.HERO_COMMENT_LIST, pending?.body ?? target,
            () => attempt === this.attempt && this.gate.inFlight, frame => {
                const receipt = frame.body as HeroCommentReceipt;
                if (receipt.templateId !== target.templateId || (pending && receipt.requestId !== pending.body.requestId)) {
                    throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.INVALID_MESSAGE"));
                }
                ProtocolRouter.instance.dispatch(this, frame);
            }, error => this.failed(error));
    }

    /** 业务拒绝解除等待；写入失败仍为当前窗口补读，切窗后不弹旧提示。 */
    private failed(error: unknown): void {
        const failure = error instanceof SocketFailure ? error : null;
        if (failure?.interrupted || failure?.unauthorized) {
            this.pause();
            return;
        }
        const pending = this.gate.pending;
        this.gate.reset();
        if (!pending || pending.owner === this.active) {
            const code = failure?.code;
            GlobalUI.instance.toast(code?.startsWith("HERO_COMMENT_")
                ? HeroCommentUtils.failure(code) : GlobalErrorUtils.messageOf(error));
        }
        if (pending) {
            this.send();
        } else {
            this.update();
        }
    }

    private toast(code: string): void {
        GlobalUI.instance.toast(HeroCommentUtils.failure(code));
    }

    private update(): void {
        this.emit(HeroCommentEvent.Updated, undefined);
    }
}
