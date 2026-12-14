/** 置换名册按本机已知的阵容与派遣标记占用。实时冲突以置换服务的角色锁检查为准。 */
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import type { AltarCandidateData } from "../../altar/data/AltarData";
import { AltarPreviewUtils } from "../../altar/utils/AltarPreviewUtils";
import { ArenaModel } from "../../arena/ArenaModel";
import { DreamlandModel } from "../../dreamland/DreamlandModel";
import { GuildDungeonModel } from "../../guild/GuildDungeonModel";
import { GuildWarModel } from "../../guild/GuildWarModel";
import { GuildWorldBossModel } from "../../guild/GuildWorldBossModel";
import { RainbowModel } from "../../rainbow/RainbowModel";
import { TrialModel } from "../../trial/TrialModel";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { TavernDispatchModel } from "../../tavern/TavernDispatchModel";
import { TowerModel } from "../../tower/TowerModel";

export class ProphetTreeUtils {
    private constructor() {}

    /** 打开名册时只在最近一次派遣结束或跨日时重算占用。 */
    public static nextRelease(): number {
        const now = GlobalClock.instance.nowSeconds() ?? 0;
        const trial = TrialModel.instance;
        const times = [trial.resetAtSeconds, trial.assistance?.resetAtSeconds ?? 0,
            DreamlandModel.instance.assistance?.resetAtSeconds ?? 0,
            ...(TavernDispatchModel.instance.snapshot?.tasks ?? []).map(task => task.endsAt)];
        return Math.min(...times.filter(time => time > now));
    }

    /** 保留锁定与占用格供玩家辨认，全部筛选也只列出火、水、木三系。 */
    public static candidates(element: number): AltarCandidateData[] {
        const roster = HeroRosterModel.instance.snapshot;
        const trial = TrialModel.instance;
        const dreamland = DreamlandModel.instance;
        const occupied = [
            ...(roster.mainFormation?.slots ?? []),
            ...(ArenaModel.instance.defense?.slots ?? []),
            ...(TowerModel.instance.state?.slots ?? []),
            ...(RainbowModel.instance.state?.lineup.slots ?? []),
            ...(GuildDungeonModel.instance.state?.formation.slots ?? []),
            ...(GuildWorldBossModel.instance.state?.formation.slots ?? []),
            ...(GuildWarModel.instance.snapshot?.lineup?.slots ?? []),
            ...(dreamland.snapshot?.state.slots ?? []),
            ...(trial.snapshot?.state.slots ?? []),
            ...(trial.snapshot?.state.heroHealth ?? []),
            ...(trial.assistance?.dispatched ?? []),
        ].map(slot => slot.heroId);
        const now = GlobalClock.instance.nowSeconds() ?? 0;
        const support = dreamland.assistance;
        if (support?.dispatched && support.resetAtSeconds > now) {
            occupied.push(support.dispatched.heroId);
        }
        for (const task of TavernDispatchModel.instance.snapshot?.tasks ?? []) {
            if (task.endsAt > now) {
                occupied.push(...task.heroIds);
            }
        }
        return AltarPreviewUtils.candidates(roster.heroes, occupied, element)
            .filter(row => row.element >= 1 && row.element <= 3 && (row.hero.star === 4 || row.hero.star === 5))
            .sort((a, b) => Number(a.blocked) - Number(b.blocked)
                || a.hero.star - b.hero.star || a.hero.templateId - b.hero.templateId);
    }
}
