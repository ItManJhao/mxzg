/** 英雄推荐仅持有本次开窗查询的主阵快照，空数组表示尚未布阵。 */
import type { AdviceHeroData } from "./data/HeroAdviceData";

export class HeroAdviceModel {
    public static readonly instance = new HeroAdviceModel();
    public heroes: readonly AdviceHeroData[] | null = null;
}
