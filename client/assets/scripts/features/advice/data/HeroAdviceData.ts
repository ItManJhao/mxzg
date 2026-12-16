/** 英雄推荐弹窗的跨页动作、主阵评分及四张策划表的展示字段。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export interface HeroAdviceViewArgs {
    readonly tab: 0 | 3;
    readonly navigate: (target: string) => void;
    readonly preview: (owner: BaseView, templateId: number) => void;
    readonly owns: (templateId: number) => boolean;
}

export interface HeroAdviceScoreData {
    readonly totalScore: number;
    readonly levelScore: number;
    readonly equipScore: number;
    readonly starScore: number;
    readonly gradeScore: number;
    readonly goddessScore: number;
    readonly guildTechScore: number;
    readonly spiritScore: number;
}

export interface AdviceHeroData {
    readonly heroId: string;
    readonly templateId: number;
    readonly level: number;
    readonly star: number;
    readonly currentScore: HeroAdviceScoreData;
    readonly hasServerPeak: boolean;
    readonly serverPeakScore?: HeroAdviceScoreData;
}

export interface AdviceTextData {
    readonly title_lang: number;
    readonly description_lang: number;
}

export interface AdviceJumpData extends AdviceTextData {
    readonly jump_info: { readonly event_arg: string };
}

export interface AdviceDimensionData extends AdviceJumpData {
    readonly idx: number;
    readonly icon: string;
}

export interface AdviceResourceData extends AdviceTextData {
    readonly item: number;
    readonly source: readonly number[];
}

export interface AdviceSourceData {
    readonly rows: readonly AdviceResourceData[];
    readonly itemsource: Readonly<Record<number, AdviceJumpData>>;
}

export interface AdviceCardData {
    readonly hero_type: number;
    readonly level: number;
    readonly is_precious: number;
}

export interface AdviceRowData {
    readonly heading: string;
    readonly cards: readonly AdviceCardData[];
}

export interface AdviceLineupData {
    readonly name_lang: number;
    readonly description_lang: number;
    readonly line_up: string;
}
