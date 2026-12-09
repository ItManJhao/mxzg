/** 保存同一会话的权威周期和领取结果，只由认证控制器更新。 */
import type { DailyPurchaseState, PackPeriodData, PackPeriodType, PacksState } from "./data/CommercePacksData";

export class CommercePacksModel {
    public static readonly instance = new CommercePacksModel();

    public daily?: DailyPurchaseState;
    public packs?: PacksState;

    public get entryVisible(): boolean {
        return this.daily?.unlocked === true && !this.daily.completed;
    }

    public get nextTransitionMs(): number {
        return Math.min(this.daily?.periodEndsAtMs ?? Infinity,
            ...(this.packs?.periods.map(period => period.periodEndsAtMs) ?? []));
    }

    public period(periodType: PackPeriodType): PackPeriodData | undefined {
        return this.packs?.periods.find(period => period.periodType === periodType);
    }

    /** 跨日后迟到的已领回执不覆盖已知新周期。 */
    public replaceDaily(state: DailyPurchaseState): void {
        if (!this.daily || state.periodEndsAtMs >= this.daily.periodEndsAtMs) {
            this.daily = state;
        }
    }

    public replacePacks(state: PacksState): void {
        const current = this.period("DAILY");
        const updated = state.periods.find(period => period.periodType === "DAILY");
        if (!current || (updated && updated.periodEndsAtMs >= current.periodEndsAtMs)) {
            this.packs = state;
        }
    }

    public reset(): void {
        this.daily = undefined;
        this.packs = undefined;
    }
}
