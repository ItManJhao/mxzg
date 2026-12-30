/**
 * 跨页面的战报播放时钟。各玩法持有独立战报与结算负载，只有前台租用渲染器。
 * 后台不保留页面引用，不请求结算。账号会话结束由 FeatureSessions 统一释放。
 */
import type { DailyDungeonKind, DreamlandStateData, RainbowSettlement, TrialBattle } from "../../game/protocol/Protocol";
import type { DailyDungeonBattleData } from "../dungeon/data/DungeonModelData";
import type { FloatingIslandsChallengeReceipt } from "../floating/data/FloatingIslandsData";
import type { TimeTowerChallengeReceipt } from "../timetower/data/TimeTowerData";
import type { GuildDungeonPlaybackData } from "../guild/data/GuildModelData";
import type { HadesChallengeReceipt } from "../hades/data/HadesData";
import type { RuinsChallengeReceipt } from "../ruins/data/RuinsData";
import type { ShelterActionReceipt } from "../shelter/data/ShelterData";
import type { MainChapterReplayData } from "./data/BattleModelData";
import type { ParsedBattleReplayData } from "./data/BattleUtilityData";
import type { SettledBattleData } from "./data/BattleViewData";
import { ComicBattleTimelineUtils, type ComicTimeline } from "./utils/ComicBattleTimelineUtils";
import { BattleReplayUtils } from "./utils/BattleReplayUtils";

/** 保留各玩法原有的冻结数据，绝不在恢复时重发挑战或从当前阵容反推战果。 */
interface Payloads {
    main: MainChapterReplayData;
    "gold-dungeon": DailyDungeonBattleData & { kind: DailyDungeonKind };
    dreamland: DreamlandStateData;
    trial: TrialBattle;
    rainbow: RainbowSettlement;
    shelter: ShelterActionReceipt;
    ruins: RuinsChallengeReceipt;
    hades: HadesChallengeReceipt;
    floating: FloatingIslandsChallengeReceipt;
    timetower: TimeTowerChallengeReceipt;
    arena: SettledBattleData;
    tower: SettledBattleData;
    "guild-dungeon": GuildDungeonPlaybackData;
    "guild-world-boss": SettledBattleData & { guildId: string; boss: boolean };
    "guild-war": { guildId: string };
}

export type BattleChannel = keyof Payloads;

export interface BattleSession<C extends BattleChannel = BattleChannel> {
    readonly channel: C;
    readonly generation: number;
    title: string;
    bytes: Uint8Array;
    report: ParsedBattleReplayData;
    nextWave?: { title: string; bytes: Uint8Array; report: ParsedBattleReplayData; timeline: ComicTimeline };
    readonly payload: Payloads[C];
    /** 下一步尚未提交的战报索引。elapsedMs 为累计实际播放毫秒，余量按倍速折算。 */
    stepIndex: number;
    elapsedMs: number;
    speed: number;
    finished: boolean;
    updatedAt: number;
    timeline: ComicTimeline;
    logicalMs: number;
}

/** 前台只保留当前一次挂载的取消口，切页后立即断开。 */
interface Foreground {
    session: BattleSession;
    release: () => void;
}

export class BattleSessionManager {
    public static readonly instance = new BattleSessionManager();
    private readonly sessions = new Map<BattleChannel, BattleSession>();
    /** 主动跳过后不再是播放通道，只保留尚未确认的权威结果供关页重开。 */
    private readonly pending = new Map<BattleChannel, BattleSession>();
    private foreground: Foreground | null = null;
    private timer: ReturnType<typeof setInterval> | null = null;
    private generation = 0;

    /** 时钟注入只影响播放进度，不参与游戏结算时间。 */
    public constructor(private readonly now: () => number = Date.now) {}

    /** 登记新战报。先完整解析，失败时不能覆盖任何已确认会话。 */
    public start<C extends BattleChannel>(channel: C, bytes: Uint8Array, title: string, payload: Payloads[C],
        skip = false): BattleSession<C> {
        const report = BattleReplayUtils.parse(bytes);
        const previous = this.get(channel);
        if (previous) {
            this.clear(previous);
        }
        const session: BattleSession<C> = {
            channel, generation: ++this.generation, title, bytes, report, payload,
            stepIndex: skip ? report.steps.length : 0, elapsedMs: 0, speed: 1,
            finished: skip, updatedAt: this.now(), timeline: ComicBattleTimelineUtils.plan(report), logicalMs: 0,
        };
        this.sessions.set(channel, session);
        this.syncTimer();
        return session;
    }

    /** 挑战回执和战报场次必须一致。只用冻结战报，不读当前阵容或当日时间。 */
    public startFloating(receipt: FloatingIslandsChallengeReceipt, title: string): BattleSession<"floating"> {
        if (receipt.battleReport.scenario !== "floating:" + receipt.sessionDay) {
            throw new Error("浮空岛战报与挑战日期不符");
        }
        return this.start("floating", BattleReplayUtils.encodeVerified(receipt.battleReport), title, receipt);
    }

    /** 时空魔塔仅播放实战关的冻结战报，跳过的楼层保留在结算明细。 */
    public startTimeTower(receipt: TimeTowerChallengeReceipt, title: string): BattleSession<"timetower"> {
        const { mission, won, battleReport } = receipt;
        if (battleReport.scenario !== "timetower:" + mission || won !== (battleReport.outcome === "ATTACKER_WIN")) {
            throw new Error("时空魔塔战报与挑战层或胜负不符");
        }
        return this.start("timetower", BattleReplayUtils.encodeVerified(battleReport), title, receipt);
    }

    /** 冥域两域共用一个独立通道，回执与战报必须指向同层、同一结果。 */
    public startHades(receipt: HadesChallengeReceipt, title: string): BattleSession<"hades"> {
        const { domain, floor, won, battleReport } = receipt;
        if (battleReport.scenario !== `hades:${domain}:${floor}` || won !== (battleReport.outcome === "ATTACKER_WIN")) {
            throw new Error("冥域战报与挑战层或胜负不符");
        }
        return this.start("hades", BattleReplayUtils.encodeVerified(battleReport), title, receipt);
    }

    /** 先验完整场战报再发布。两波共用一个播放通道、倍速和最终权威回执。 */
    public startRuins(receipt: RuinsChallengeReceipt, title: (wave: number) => string): BattleSession<"ruins"> {
        const [first, second] = receipt.battleReports.map((report, index) => {
            if (report.scenario !== `ruins:${receipt.missionId}:${index + 1}`) {
                throw new Error("遗迹战报与请求关卡或波次不符");
            }
            return BattleReplayUtils.encodeVerified(report);
        });
        const report = second && BattleReplayUtils.parse(second);
        const session = this.start("ruins", first, title(1), receipt);
        if (report) {
            session.nextWave = { bytes: second, report, title: title(2), timeline: ComicBattleTimelineUtils.plan(report) };
        }
        return session;
    }

    /** 返回前补算最后一个定时器刻度后的真实间隔，包含浏览器节流时间。 */
    public get<C extends BattleChannel>(channel: C): BattleSession<C> | undefined {
        const session = (this.sessions.get(channel) ?? this.pending.get(channel)) as BattleSession<C> | undefined;
        if (session) {
            this.advance(session, this.now());
        }
        return session;
    }

    /** 新前景先撤下旧场，永远只有一个可输出声音或报告进度的绑定。 */
    public attach(session: BattleSession, release: () => void): void {
        if (this.get(session.channel) !== session) {
            throw new Error("战斗会话已失效");
        }
        if (this.foreground) {
            this.detach(this.foreground.session);
        }
        this.advance(session, this.now());
        this.foreground = { session, release };
        this.syncTimer();
    }

    /** 切走只释放渲染和音频，底层战报及尚未展示的结果仍归所属通道。 */
    public detach(session: BattleSession): void {
        const active = this.foreground;
        if (active?.session !== session) {
            return;
        }
        this.advance(session, this.now());
        this.foreground = null;
        active.release();
        this.syncTimer();
    }

    /** 前台进度由渲染器提交，异步回调不能将游标回退。 */
    public progress(session: BattleSession, index: number, logicalMs?: number): void {
        if (this.foreground?.session === session && !session.finished && index >= session.stepIndex) {
            this.advance(session, this.now());
            session.stepIndex = index;
            session.logicalMs = Math.max(session.logicalMs, logicalMs ?? session.timeline.times[index - 1] ?? 0);
        }
    }

    /** 先以旧档结清已过时间，再切换倍速。 */
    public setSpeed(session: BattleSession, speed: number): void {
        if (this.sessions.get(session.channel) === session && speed > 0) {
            this.advance(session, this.now());
            session.speed = speed;
        }
    }

    /** 自然完成或跳过只结束播放，业务确认结果后再移除会话。 */
    public finish(session: BattleSession, skip = false): void {
        this.advance(session, this.now());
        if (!skip && session.nextWave) {
            this.switchWave(session, 0);
            return;
        }
        session.nextWave = undefined;
        session.stepIndex = session.report.steps.length;
        session.finished = true;
        if (skip && this.sessions.get(session.channel) === session) {
            this.sessions.delete(session.channel);
            this.pending.set(session.channel, session);
        }
        this.syncTimer();
    }

    /** 同通道新战报到达后，旧结果窗的迟到关闭不会清除新战斗。 */
    public clear(session: BattleSession): void {
        if (this.get(session.channel) !== session) {
            return;
        }
        this.sessions.delete(session.channel);
        this.pending.delete(session.channel);
        this.detach(session);
        this.syncTimer();
    }

    /** 身份或场景结束时一次性撤销全部通道，代次只增不复用。 */
    public resetSession(): void {
        const active = this.foreground;
        this.foreground = null;
        this.sessions.clear();
        this.pending.clear();
        this.syncTimer();
        active?.release();
    }

    public get hasTimer(): boolean {
        return this.timer !== null;
    }

    /** 不暴露战报、名册或角色标识的诊断快照。 */
    public snapshot() {
        return Array.from(this.sessions.values(), session => {
            this.advance(session, this.now());
            const { channel, generation, stepIndex, elapsedMs, speed, finished, report } = session;
            const round = report.steps[Math.max(0, stepIndex - 1)]?.round ?? 0;
            return { channel, generation, stepIndex, steps: report.steps.length, round, elapsedMs, speed, finished,
                attached: this.foreground?.session === session };
        });
    }

    /** 不换会话代次。后台跨波时把第 1 波结束后的剩余逻辑时间转交给第 2 波。 */
    private switchWave(session: BattleSession, carryMs: number): void {
        const wave = session.nextWave!;
        session.nextWave = undefined;
        session.bytes = wave.bytes;
        session.title = wave.title;
        session.report = wave.report;
        session.timeline = wave.timeline;
        session.logicalMs = carryMs;
        session.stepIndex = 0;
    }

    /** 后台仅模拟表现停顿。每个步骤最多遍历一次，状态均从不可变战报还原。 */
    private advance(session: BattleSession, now: number): void {
        if (session.finished || now <= session.updatedAt) {
            return;
        }
        const elapsed = now - session.updatedAt;
        session.updatedAt = now;
        session.elapsedMs += elapsed;
        if (this.foreground?.session === session) {
            return;
        }
        session.logicalMs += elapsed * session.speed;
        if (session.nextWave && session.logicalMs >= session.timeline.duration) {
            this.switchWave(session, session.logicalMs - session.timeline.duration);
        }
        const { times, duration } = session.timeline;
        while (session.stepIndex < times.length && times[session.stepIndex] <= session.logicalMs) {
            session.stepIndex++;
        }
        if (session.logicalMs >= duration) {
            session.finished = true;
            this.syncTimer();
        }
    }

    /** 所有静默通道共用一个轻量计时器，最后一个结束即停。 */
    private syncTimer(): void {
        const needed = Array.from(this.sessions.values()).some(row =>
            !row.finished && row !== this.foreground?.session);
        if (needed && this.timer === null) {
            this.timer = setInterval(() => {
                const now = this.now();
                for (const row of this.sessions.values()) {
                    if (row !== this.foreground?.session) {
                        this.advance(row, now);
                    }
                }
            }, 120);
        } else if (!needed && this.timer !== null) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
}
