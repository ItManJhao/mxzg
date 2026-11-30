/**
 * 保存公会世界首领的区服赛程、个人快照、当前双榜和窗口资料。
 * 请求由控制器管理，已核验的战报由当前可见页面领取一次。
 */
import { BaseModel } from "../../framework/BaseModel";
import type {
    GuildWorldBossFormationSaved, GuildWorldBossHistory, GuildWorldBossOpponents,
    GuildWorldBossRanking, GuildWorldBossReceipt, GuildWorldBossSchedule, GuildWorldBossState,
} from "../../platform/Protocol";

export interface GuildWorldBossPlayback {
    /** 已核验的战报，客户端播放时不再结算。 */
    readonly bytes: Uint8Array;
    /** 当次发起或主动读取最近战报时才携带结算值。 */
    readonly receipt?: GuildWorldBossReceipt;
}

export class GuildWorldBossModel extends BaseModel {
    /** 应用内唯一玩法状态，换号时由控制器清除。 */
    public static readonly instance = new GuildWorldBossModel();

    /** 当前会话的区服赛程，恢复鉴权或换号时清空。 */
    public schedule: GuildWorldBossSchedule | null = null;
    /** 最新一份服务端活动状态，按公会与赛程识别。 */
    public state: GuildWorldBossState | null = null;
    /** 当前赛程的双榜，进入新赛程或换公会后清空。 */
    public readonly rankings = new Map<GuildWorldBossRanking["kind"], GuildWorldBossRanking>();
    /** 仅供已打开的掠夺窗口显示的候选列表。 */
    public opponents: GuildWorldBossOpponents | null = null;
    /** 仅供已打开的战报记录窗口使用。 */
    public history: GuildWorldBossHistory | null = null;
    /** 当前窗口尚未消费的播放指令，关页后立即丢弃。 */
    private playback: GuildWorldBossPlayback | null = null;

    /** 提交已经校验的区服赛程，传入空值表示等待重连后补读。 */
    public commitSchedule(schedule: GuildWorldBossSchedule | null): void {
        this.schedule = schedule;
        this.incrementVersion();
    }

    /** 提交服务端赛程状态。赛程变化时清除前一期的榜单和列表。 */
    public commit(state: GuildWorldBossState): void {
        const previous = this.state;
        if (previous?.guildId === state.guildId && previous.roundStartSeconds > state.roundStartSeconds) {
            return;
        }
        if (previous?.guildId !== state.guildId || previous.roundStartSeconds !== state.roundStartSeconds) {
            this.rankings.clear();
            this.history = null;
            this.opponents = null;
        }
        this.state = previous?.guildId === state.guildId && previous.formation.version > state.formation.version
            ? { ...state, formation: previous.formation }
            : state;
        this.incrementVersion();
    }

    /** 用确认后的独立阵容更新状态，保留当期活动数据和积分。 */
    public commitFormation(formation: GuildWorldBossFormationSaved["formation"]): void {
        if (this.state && this.state.formation.version <= formation.version) {
            this.state = { ...this.state, formation };
            this.incrementVersion();
        }
    }

    /** 只显示与当前公会和赛程匹配的排行榜。 */
    public commitRanking(ranking: GuildWorldBossRanking): void {
        if (ranking.guildId === this.state?.guildId && ranking.roundStartSeconds === this.state.roundStartSeconds) {
            this.rankings.set(ranking.kind, ranking);
            this.incrementVersion();
        }
    }

    /** 发布一次已验证的战报，空指令用于页面关闭。 */
    public showPlayback(playback: GuildWorldBossPlayback | null): void {
        this.playback = playback;
    }

    /** 领取并清除一次战报，避免同一个结果在定时重绘时再次播放。 */
    public takePlayback(): GuildWorldBossPlayback | null {
        const playback = this.playback;
        this.playback = null;
        return playback;
    }

    /** 换号后清理区服赛程、当前场次、列表和播放指令。 */
    protected onReset(): void {
        this.schedule = null;
        this.state = null;
        this.rankings.clear();
        this.opponents = null;
        this.history = null;
        this.playback = null;
    }
}
