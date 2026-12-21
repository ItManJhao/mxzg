/** 天赋详情、领悟和红点共用同一份三档展示表。持有量均取自背包快照。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { BagModel } from "../../bag/BagModel";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import type { HeroTalentCandidate, HeroTalentData, HeroTalentSlot } from "../data/HeroTalentData";
import { HeroTalentTable } from "../data/HeroTalentTable";

export class HeroTalentUtils {
    public static readonly MANA = 901401;
    public static readonly unlockStars = [6, 11] as const;

    private constructor() {}

    public static get(skillType: number, level: number): HeroTalentData | undefined {
        return HeroTalentTable.find(row => row.skillType === skillType && row.level === level);
    }

    public static catalog(level: number): readonly HeroTalentData[] {
        return HeroTalentTable.filter(row => row.level === level);
    }

    public static skillName(row: HeroTalentData): string {
        return ProjectConfigStore.instance.requireConfig(GlobalConfig.Language, row.nameKey).value;
    }

    public static description(row: HeroTalentData): string {
        return ProjectConfigStore.instance.requireConfig(GlobalConfig.Language, row.descriptionKey).value;
    }

    public static slot(hero: OwnedHeroData, slot: number): HeroTalentSlot | undefined {
        return hero.talents?.slots.find(value => value.slot === slot && value.skillType > 0);
    }

    /** 展示表按 idx 生成，稳定排序保留同优先级的表序。 */
    public static candidates(hero: OwnedHeroData, bag = BagModel.instance): HeroTalentCandidate[] {
        const template = ProjectConfigStore.instance.requireConfig(GlobalConfig.HeroType, hero.templateId);
        const picks: number[] = JSON.parse(template.talent_recommend ?? "[]");
        return this.catalog(1).map(row => ({
            ...row,
            owned: bag.quantity(row.stoneItemId),
            recommended: picks.includes(row.skillType),
            learned: hero.talents?.slots.some(value => value.skillType === row.skillType) ?? false,
        })).sort((a, b) => Number(b.owned > 0) - Number(a.owned > 0) || Number(b.recommended) - Number(a.recommended));
    }

    public static canUpgrade(next: HeroTalentData, bag = BagModel.instance): boolean {
        return bag.quantity(next.stoneItemId) >= next.stoneCount && bag.quantity(this.MANA) >= next.manaCost;
    }

    /** 空槽排除同英雄已学技能；已学槽只按下一有效档的实际费用提醒。 */
    public static reminderSlots(hero: OwnedHeroData, bag = BagModel.instance): number[] {
        const result: number[] = [];
        for (let index = 0; index < this.unlockStars.length; index++) {
            const star = this.unlockStars[index];
            if (hero.star < star) {
                break;
            }
            const slot = index + 1;
            const learned = this.slot(hero, slot);
            if (learned) {
                const next = this.get(learned.skillType, learned.level + 1);
                if (next && this.canUpgrade(next, bag)) {
                    result.push(slot);
                }
            } else if (HeroTalentTable.some(row => row.level === 1 && bag.quantity(row.stoneItemId) > 0
                && !hero.talents?.slots.some(value => value.skillType === row.skillType))) {
                result.push(slot);
            }
        }
        return result;
    }
}
