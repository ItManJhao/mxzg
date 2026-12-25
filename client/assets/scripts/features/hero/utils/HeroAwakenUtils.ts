/** 觉醒页的选择草稿和按钮状态。全程保留服务端表下标，绝不修改已同步的名册。 */
import type { HeroAwakenState } from "../data/HeroSnapshotData";

export class HeroAwakenUtils {
    private constructor() {}

    /** 空方案用 -1 区分未选和第一项，只有可提交的草稿才会发给服务器。 */
    public static draft(saved?: HeroAwakenState): HeroAwakenState {
        return saved ?? { baseIndex: -1, specialIndices: [] };
    }

    /** 先取消再改选，第三个勾选不会挤掉玩家已选的两个属性。 */
    public static toggle(draft: HeroAwakenState, index: number): HeroAwakenState {
        const selected = draft.specialIndices;
        if (selected.includes(index)) {
            return { ...draft, specialIndices: selected.filter(key => key !== index) };
        }
        if (selected.length === 2) {
            return draft;
        }
        return { ...draft, specialIndices: [...selected, index].sort((a, b) => a - b) };
    }

    /** 不因其他资产推送抹掉同一英雄尚未提交的草稿。 */
    public static same(left?: HeroAwakenState, right?: HeroAwakenState): boolean {
        return left === right || (!!left && !!right && left.baseIndex === right.baseIndex
            && left.specialIndices.length === right.specialIndices.length
            && left.specialIndices.every(index => right.specialIndices.includes(index)));
    }

    /** 未选齐或仅调整特殊属性顺序均保持按钮禁用。 */
    public static changed(draft: HeroAwakenState, saved?: HeroAwakenState): boolean {
        return draft.baseIndex >= 0 && draft.specialIndices.length === 2 && !this.same(draft, saved);
    }
}
