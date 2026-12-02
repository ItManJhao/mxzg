/** 状态、快照和展示数据，供模块逻辑和装配入口共享。 */
import type { SummonDetails } from "./FirstSummonData";
import type { HeroIllustrationProgress, HeroRosterInfo, MainFormation, OwnedHeroData } from "./HeroSnapshotData";
import type { HeroArtifactState, HeroGodEquipmentState } from "./HeroUtilityData";

export interface FormationSaveState {
    /** 等待回包或服务端阵容推送时禁用确认。 */
    readonly busy: boolean;
    /** 服务端回包确认的阵容版本，发送新请求或失败时清空。 */
    readonly savedVersion: number | null;
}

export interface HeroRosterState {
    readonly status: "idle" | "loading" | "ready" | "error";
    readonly heroes: readonly OwnedHeroData[];
    readonly error: string;
    /** 同一快照下发的总容量；缺失时显示未同步，不使用本地默认上限。 */
    readonly rosterInfo?: HeroRosterInfo;
    /** 按模板累计的最高星级，同一资产快照提交，换号时与名册一起清空。 */
    readonly illustrations?: readonly HeroIllustrationProgress[];
    /** 同一统一快照的主线阵型；换号时一起清空。 */
    readonly mainFormation?: MainFormation;
    /** 服务端下发的下次普通免费召唤时间（Unix 秒），未同步时等待快照。 */
    readonly normalFreeAtSeconds?: number | null;
    /** 服务器提供的高级冷却、积分与祈愿资格。 */
    readonly summonDetails?: SummonDetails | null;
    /** 当前账号全部独立神装及解锁门槛，与钱包和名册同版本。 */
    readonly godEquipment?: HeroGodEquipmentState;
    /** 圣器持有实例、佩戴关系和已激活格位，与名册同版本。 */
    readonly artifacts?: HeroArtifactState;
}
