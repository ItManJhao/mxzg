/** 主窗持有一次已结算的庇护所单挑。跳过、播完及播放资源失败都交付同一份冻结战报。 */
import type { Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { BattleReplayUtils } from "../../battle/utils/BattleReplayUtils";
import type { ShelterActionReceipt } from "../data/ShelterData";
import { ShelterModel } from "../ShelterModel";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterResultView } from "./ShelterResultView";

export class ShelterBattlePlayback {
    private readonly unsubscribe: () => void;
    private readonly unwatch: () => void;
    private readonly stage = new BattleSessionStage();
    private active: BattleSession<"shelter"> | null = null;

    /** 地图背景与播放挂点由主窗预制体提供，准备窗提前关闭时只更新棋盘。 */
    public constructor(
        private readonly page: BaseView,
        private readonly layout: Node,
        private readonly battleBackground: Node,
        private readonly battleHost: Node,
        private readonly isDuelOpen: () => boolean,
    ) {
        this.unsubscribe = GlobalEvent.instance.on(ShelterEvent.Settled, this, this.play);
        this.unwatch = GlobalEvent.instance.on(ShelterEvent.Updated, this, this.checkRound);
        const session = BattleSessionManager.instance.get("shelter");
        if (session) {
            if (this.sameRound(session)) {
                this.attach(session);
            } else {
                BattleSessionManager.instance.clear(session);
            }
        }
    }

    /** 离场只撤下前台，随父页关闭的战果窗不算主动确认。 */
    public close(): void {
        this.unsubscribe();
        this.unwatch();
        this.active = null;
        this.stage.detach();
        this.showBattle(false);
    }

    /** 仅同角色、同轮、同层可恢复单挑，冻结生命和上限始终从战报读取。 */
    private sameRound(session: BattleSession<"shelter">): boolean {
        const { roleId, roundId, currentFloor } = session.payload.state;
        const current = ShelterModel.instance.state;
        return current?.roleId === roleId && current.roundId === roundId && current.currentFloor === currentFloor;
    }

    /** 更新棋盘后，过期单挑不能再弹出上一层的结果。 */
    private checkRound(): void {
        if (this.active && !this.sameRound(this.active)) {
            const settling = this.active.finished;
            this.finish();
            if (settling) {
                GlobalUI.instance.closeChildren(this.page);
            }
        }
    }

    /** 新挑战只接收仍打开的准备窗对应的已结算回执；重进地图则恢复已登记的会话。 */
    private play(receipt: ShelterActionReceipt): void {
        if (receipt.operation !== "CHALLENGE" || !receipt.battleReport || !this.isDuelOpen() || this.active) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        try {
            const bytes = BattleReplayUtils.encodeVerified(receipt.battleReport);
            this.attach(BattleSessionManager.instance.start("shelter", bytes,
                GlobalI18n.instance.t("shelter.title"), receipt, receipt.skipReplay));
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "ShelterBattlePlayback", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
        }
    }

    /** 战果与统计使用同一份已校验的冻结名册，跳过或后台播完直接交付。 */
    private attach(session: BattleSession<"shelter">): void {
        this.active = session;
        this.showBattle(!session.finished);
        const onClosed = () => {
            if (this.active === session && BattleSessionManager.instance.get("shelter") === session) {
                this.finish();
            }
        };
        void this.stage.attach(session, this.battleHost, async won => {
            const { units, names } = session.report;
            try {
                await GlobalUI.instance.openChild(this.page, ShelterResultView, { won, units, names, onClosed });
            } catch {
                if (this.active === session && BattleSessionManager.instance.get("shelter") === session) {
                    this.finish();
                    GlobalUI.instance.toast(GlobalI18n.instance.t(won ? "shelter.victory" : "shelter.defeat"));
                }
            }
        }, GlobalI18n.instance.t("battle.replayLineup", session.title));
    }

    /** 主动确认或换轮时撤销本场，迟到的关闭回调不影响新战场。 */
    private finish(): void {
        this.active = null;
        this.stage.confirm();
        this.showBattle(false);
    }

    private showBattle(visible: boolean): void {
        this.layout.active = !visible;
        this.battleBackground.active = visible;
        this.battleHost.active = visible;
    }
}
