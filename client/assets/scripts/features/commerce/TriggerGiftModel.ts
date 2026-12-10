/** 单角色限时货架；只保存服务端投影和尚未展示的星级提示。 */
import type { TriggerGiftOffer, TriggerGiftState } from "./data/TriggerGiftData";

export class TriggerGiftModel {
    public static readonly instance = new TriggerGiftModel();

    private state?: TriggerGiftState;
    private readonly notified = new Set<string>();
    private readonly candidates = new Set<string>();

    public get loaded(): boolean {
        return this.state !== undefined;
    }

    public offersAt(nowMs: number): readonly TriggerGiftOffer[] {
        return this.state?.unlocked ? this.state.offers.filter(offer => offer.expiresAtMs > nowMs && offer.remaining > 0) : [];
    }

    public nextExpiry(nowMs: number): number | undefined {
        return this.offersAt(nowMs).reduce<number | undefined>((min, offer) =>
            Math.min(min ?? offer.expiresAtMs, offer.expiresAtMs), undefined);
    }

    /** 保留服务端排序。同一批提示只消费一个有效报价，随后不再重复弹窗。 */
    public replace(state: TriggerGiftState, newIds: readonly string[] = []): void {
        this.state = state;
        for (const id of newIds) {
            if (!this.notified.has(id) && state.offers.some(offer => offer.offerId === id && offer.kind === 4)) {
                this.candidates.add(id);
                this.notified.add(id);
            }
        }
    }

    public takePrompt(nowMs: number): TriggerGiftOffer | undefined {
        const found = this.offersAt(nowMs).find(offer => this.candidates.has(offer.offerId));
        this.candidates.clear();
        return found;
    }

    public reset(): void {
        this.state = undefined;
        this.candidates.clear();
        this.notified.clear();
    }
}
