/** 已结算玩法的共用展示。由玩法页面拥有战场与回收时机，播放不发送协议或授予奖励。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { Node } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { ComicBattleStage } from "./ComicBattleStage";
import type { BattleSession } from "../BattleSessionManager";
import { BattleSessionStage } from "./BattleSessionStage";
import { ChapterEndView } from "./ChapterEndView";

/** 页面关闭随时退出演出；播放错误仍能交付已确认的胜负。 */
type SettledSession = BattleSession<"arena" | "tower" | "guild-world-boss">;

export class SettledBattlePlayback {
    private readonly stage = new BattleSessionStage();
    /** 当前展示的取消函数，结束演出或关闭所属页面时调用。 */
    private stop: (() => void) | null = null;
    /** 每次启动和关闭递增，用于拒绝迟到的资源、结算窗和旧播放结果。 */
    private generation = 0;
    /** 从接受战报到结果窗关闭期间为 true。 */
    public active = false;

    /**
     * @param page 当前玩法页面，用于共同关闭结算子窗。
     * @param host 正式战报挂点，由玩法预制体提供。
     * @param title 玩法显示名，用于通用战斗的标题区域。
     * @param onShown 恢复玩法页的已有状态和操作。
     */
    public constructor(
        private readonly page: BaseView,
        private readonly host: Node,
        private readonly title: string,
        private readonly onShown: () => void,
    ) {}

    /** 使用真实战报打开播放或直接结算，两个入口共用统计窗口。 */
    public play(session: SettledSession, mute?: () => void): void {
        this.start(session.bytes, session, mute);
    }

    /** 历史战报仅播放，结束或失败直接返回所属页面，不展示结算或奖励。 */
    public playReplay(bytes: Uint8Array): void {
        this.start(bytes);
    }

    /** 复用同一战场与取消逻辑，只有本次结算持有打开结果窗的数据。 */
    private start(bytes: Uint8Array, session?: SettledSession, mute?: () => void): void {
        const battle = session?.payload;
        const generation = ++this.generation;
        this.active = true;
        let settling = false;
        const stale = () => generation !== this.generation;
        const settle = async () => {
            if (stale() || settling) {
                return;
            }
            settling = true;
            const finish = () => {
                if (!stale()) {
                    this.stage.confirm();
                    this.close();
                    this.onShown();
                }
            };
            if (!battle) {
                finish();
                return;
            }
            try {
                const { units, names } = session!.report;
                await GlobalUI.instance.openChild(this.page, ChapterEndView, {
                    won: battle.won, rewards: battle.rewards, notice: battle.notice, units, names,
                    settledBattle: true, onClosed: finish,
                });
            } catch {
                if (!stale()) {
                    // 窗口未展示，不能把加载失败记作用户确认。下次进场重新交付。
                    this.close();
                    this.page.close();
                }
            }
        };
        const lineup = GlobalI18n.instance.t("battle.replayLineup", this.title);
        if (session) {
            void this.stage.attach(session, this.host, settle, lineup, mute);
            return;
        }
        const failed = (error: unknown) => {
            if (!stale()) {
                GlobalLog.shared.classified("MODULE", "warn", "SettledBattlePlayback", `${this.title}战报播放失败：${String(error)}`);
                if (!battle) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
                }
                void settle();
            }
        };
        void ComicBattleStage.open(this.host, bytes, {
            title: this.title, complete: settle, stale, formation: lineup, fail: failed,
        }).then(stop => {
            if (stale()) {
                stop();
            } else {
                this.stop = stop;
            }
        }, failed);
    }

    /** 关页或结束结算时终止播放和迟到窗口，不改变已到账的奖励。 */
    public close(): void {
        this.generation++;
        this.stage.detach();
        this.stop?.();
        this.stop = null;
        this.active = false;
    }
}
