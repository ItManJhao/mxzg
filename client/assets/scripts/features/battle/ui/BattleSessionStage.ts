/** 玩法显示期与渲染器的唯一连接。页面结束时解绑，关闭结算时再清掉本场战报。 */
import type { Node } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BattleSessionManager, type BattleSession } from "../BattleSessionManager";
import { ComicBattleStage } from "./ComicBattleStage";

export class BattleSessionStage {
    private readonly manager = BattleSessionManager.instance;
    private current: BattleSession | null = null;
    private serial = 0;

    /** 已完成的后台战斗不创建渲染节点。加载中切走也会同步停止已创建的声音及演出。 */
    public async attach(session: BattleSession, host: Node, complete: (won: boolean) => void | Promise<void>,
        formation?: string, mute?: () => void, defenderKey?: number): Promise<void> {
        this.detach();
        const serial = ++this.serial;
        let stop: (() => void) | undefined;
        let delivered = false;
        const stale = () => serial !== this.serial;
        const silence = () => {
            stop?.();
            stop = undefined;
            mute?.();
            mute = undefined;
        };
        this.manager.attach(session, () => {
            this.serial++;
            this.current = null;
            silence();
        });
        this.current = session;
        const finish = async (skip = false) => {
            if (stale() || delivered) {
                return;
            }
            delivered = true;
            this.manager.finish(session, skip);
            if (!session.finished) {
                // 首波自然结束，同一通道切到下一份已校验战报；跳过则始终直达最终结算。
                await this.attach(session, host, complete, formation, mute, defenderKey);
                return;
            }
            if (skip) {
                silence();
            }
            await complete(session.report.outcome === "ATTACKER_WIN");
        };
        if (session.finished) {
            // 允许宿主先完成自身挂载，随后才登记结果子窗。
            await Promise.resolve();
            await finish();
            return;
        }
        const fail = (error: unknown) => {
            if (!stale() && !delivered) {
                GlobalLog.shared.classified("MODULE", "warn", "BattleSessionStage",
                    session.channel + " 演出失败，沿用原战报结算：" + String(error));
                void finish();
            }
        };
        try {
            const release = await ComicBattleStage.open(host, session.bytes, {
                title: session.title, defenderKey, complete: () => finish(), stale, formation, fail,
                playback: {
                    timeline: session.timeline, startMs: session.logicalMs, channel: session.channel,
                    report: session.report, speed: session.speed, startStepIndex: session.stepIndex,
                    onStepIndex: (index, logicalMs?: number) => {
                        if (!stale() && !delivered) {
                            this.manager.progress(session, index, logicalMs);
                        }
                    },
                    onSpeed: speed => {
                        if (!stale() && !delivered) {
                            this.manager.setSpeed(session, speed);
                        }
                    },
                    onSkip: () => { void finish(true); },
                    onDetachReady: detach => {
                        if (stale()) {
                            detach();
                        } else {
                            stop = detach;
                        }
                    },
                },
            });
            if (stale() || delivered) {
                release();
            } else {
                stop = release;
            }
        } catch (error) {
            fail(error);
        }
    }

    /** 主动离场保留游标，旧页稍后关闭时不会影响已经恢复的新绑定。 */
    public detach(): void {
        if (this.current) {
            this.manager.detach(this.current);
        }
    }

    /** 只确认本次显示所关联的结算，防止迟到回调清除同一玩法的下一场。 */
    public confirm(): void {
        if (this.current) {
            this.manager.clear(this.current);
        }
    }
}
