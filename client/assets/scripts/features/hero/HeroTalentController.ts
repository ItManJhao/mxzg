/** 英雄天赋共用一条写通道。断线保留原命令，名册、库存与奖励统一由服务端快照和推送交付。 */
import { Protocol } from "../../game/protocol/Protocol";
import type { ProtocolName } from "../../game/protocol/Protocol";
import { ProtocolRouter } from "../../game/protocol/ProtocolRouter";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { RequestIdUtils } from "../../kernel/core/RequestIdUtils";
import { BaseController } from "../../kernel/framework/BaseController";
import { SerialRequestGate } from "../../kernel/framework/SerialRequestGate";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { AccountOperations } from "../account/AccountOperations";
import type { HeroTalentReceipt } from "./data/HeroTalentData";
import { HeroTalentEvent } from "./utils/HeroTalentEvent";

type TalentCommand = {
    name: typeof Protocol.HERO_TALENT_LEARN | typeof Protocol.HERO_TALENT_UPGRADE | typeof Protocol.HERO_TALENT_FORGET;
    body: { heroId: string; slot: number; skillType?: number; requestId: string };
};

export class HeroTalentController extends BaseController {
    public static readonly instance = new HeroTalentController();
    private readonly gate = new SerialRequestGate<TalentCommand>();
    private operations!: Pick<AccountOperations, "deliver" | "refreshSnapshot">;
    private readRevision!: () => number;
    private awaiting: HeroTalentReceipt | null = null;
    private recovery?: ReturnType<typeof setTimeout>;

    public get busy(): boolean {
        return this.gate.busy;
    }

    public configure(operations: Pick<AccountOperations, "deliver" | "refreshSnapshot">, readRevision: () => number): void {
        this.readRevision = readRevision;
        this.operations = operations;
    }

    protected onInitialize(): void {
        this.ownListener(ProtocolRouter.instance.register(this, [
            Protocol.HERO_TALENT_LEARN, Protocol.HERO_TALENT_UPGRADE, Protocol.HERO_TALENT_FORGET,
        ]));
    }

    public learn(heroId: string, slot: number, skillType: number): void {
        this.enqueue(Protocol.HERO_TALENT_LEARN, { heroId, slot, skillType });
    }

    public upgrade(heroId: string, slot: number): void {
        this.enqueue(Protocol.HERO_TALENT_UPGRADE, { heroId, slot });
    }

    public forget(heroId: string, slot: number): void {
        this.enqueue(Protocol.HERO_TALENT_FORGET, { heroId, slot });
    }

    private enqueue(name: TalentCommand["name"], body: Omit<TalentCommand["body"], "requestId">): void {
        if (this.gate.enqueue({ name, body: { ...body, requestId: RequestIdUtils.create() } })) {
            this.resume();
        }
    }

    /** 认证恢复时只重放未决命令；换号已清空的旧回调不能结束新命令。 */
    public resume(): void {
        const command = this.gate.pending;
        if (!command || !this.gate.begin()) {
            return;
        }
        clearTimeout(this.recovery);
        void this.operations.deliver(command.name, command.body, frame => {
            if (this.gate.pending === command) {
                ProtocolRouter.instance.dispatch(this, frame);
            }
        }, error => {
            if (this.gate.pending !== command) {
                return;
            }
            if (error instanceof SocketFailure && error.code === "BUSY" && this.gate.reloadAfterReplay) {
                this.gate.fail(true, true);
                this.recovery = setTimeout(() => this.resume(), 350);
                return;
            }
            const interrupted = error instanceof SocketFailure && (error.interrupted || error.unauthorized);
            this.gate.fail(true, interrupted);
            if (!interrupted) {
                GlobalUI.instance.toast(error instanceof Error ? error.message : GlobalI18n.instance.t("commerce.feedback.requestFailed"));
            }
        });
    }

    /** 写回执可能早于英雄快照。旧报价仍在屏幕上时不能用新请求号重复升级。 */
    public onNotify(protocol: ProtocolName, body: unknown): void {
        const command = this.gate.pending;
        const result = body as HeroTalentReceipt;
        if (!command || protocol !== command.name || result.requestId !== command.body.requestId) {
            throw new SocketFailure("INVALID_MESSAGE");
        }
        this.awaiting = result;
        if (this.readRevision() >= result.assetRevision) {
            this.finish(result);
            return;
        }
        this.recovery = setTimeout(() => {
            void this.operations.refreshSnapshot().catch(error => {
                if (this.awaiting === result && !(error instanceof SocketFailure && error.interrupted)) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.feedback.requestFailed"));
                }
            });
        }, 1200);
    }

    public observeAssets(revision: number): void {
        if (this.awaiting && revision >= this.awaiting.assetRevision) {
            this.finish(this.awaiting);
        }
    }

    private finish(result: HeroTalentReceipt): void {
        this.clearPending();
        this.emit(HeroTalentEvent.Completed, result);
    }

    private clearPending(): void {
        clearTimeout(this.recovery);
        this.awaiting = null;
        this.gate.reset();
    }

    protected onResetSession(): void {
        this.clearPending();
    }
}
