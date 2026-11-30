/**
 * 公会副本状态，保存服务端首领进度、当日次数及该玩法的独立阵容。
 * 控制器一次提交校验后的回包，页面读取状态并接收一次战报展示指令。
 */
import { BaseModel } from "../../framework/BaseModel";
import type { GuildDungeonDamageRanking, GuildDungeonFormationSaved, GuildDungeonReceipt, GuildDungeonState } from "../../platform/Protocol";

/** 已校验的原战报与实际结算，可在关闭前被页面领取一次。 */
export interface GuildDungeonPlayback {
    /** 当次挑战的原结算及实际奖品。 */
    readonly receipt: GuildDungeonReceipt;
    /** 通过战斗回放校验的序列化数据。 */
    readonly bytes: Uint8Array;
}

export class GuildDungeonModel extends BaseModel {
    /** 当前应用唯一的公会副本状态。 */
    public static readonly instance = new GuildDungeonModel();

    /** 最近一份已校验的进度，换号时清空。 */
    private current: GuildDungeonState | null = null;

    /** 当前首领的详细伤害榜，首领推进及换号后不再展示旧榜。 */
    private currentRanking: GuildDungeonDamageRanking | null = null;

    /** 正式挑战或手动打开记录后的单次展示指令。 */
    private nextPlayback: GuildDungeonPlayback | null = null;

    /** 供当前页读取权威进度。 */
    public get state(): GuildDungeonState | null {
        return this.current;
    }

    /** 只提供已经和当前公会及首领匹配的详细排行。 */
    public get ranking(): GuildDungeonDamageRanking | null {
        return this.currentRanking;
    }

    /** 同公会内只接纳当前自然日和进度版本，防止原回执覆盖较新的共享首领进度。 */
    public commit(state: GuildDungeonState): void {
        const before = this.current;
        if (before?.guildId === state.guildId
            && (state.resetAtSeconds < before.resetAtSeconds || state.version < before.version)) {
            return;
        }
        this.current = before && before.formation.version > state.formation.version
            ? { ...state, formation: before.formation }
            : state;
        if (this.currentRanking?.guildId !== state.guildId || this.currentRanking.bossId !== state.boss.id) {
            this.currentRanking = null;
        }
        this.incrementVersion();
    }

    /** 忽略从先前公会或上个首领迟到的排行。 */
    public commitRanking(ranking: GuildDungeonDamageRanking): void {
        if (this.current?.guildId === ranking.guildId && this.current.boss.id === ranking.bossId) {
            this.currentRanking = ranking;
            this.incrementVersion();
        }
    }

    /** 用保存回包更新独立阵容，保留已读到的首领血量和次数。 */
    public commitFormation(formation: GuildDungeonFormationSaved["formation"]): void {
        if (this.current && formation.version >= this.current.formation.version) {
            this.current = { ...this.current, formation };
            this.incrementVersion();
        }
    }

    /** 准备展示已经确认的冻结战报，页面关闭时丢弃未消费展示。 */
    public showPlayback(playback: GuildDungeonPlayback): void {
        this.nextPlayback = playback;
    }

    /** 取出本次指令，避免同一回包经重复页面渲染自动播放。 */
    public takePlayback(): GuildDungeonPlayback | null {
        const playback = this.nextPlayback;
        this.nextPlayback = null;
        return playback;
    }

    /** 更换角色时清空副本状态及尚未展示的结果。 */
    protected onReset(): void {
        this.current = null;
        this.currentRanking = null;
        this.nextPlayback = null;
    }
}
