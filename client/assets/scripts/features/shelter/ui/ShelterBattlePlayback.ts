/** 主窗持有一次已结算的庇护所单挑。跳过、播完及播放资源失败都交付同一份冻结战报。 */
import type { Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleReplayPreview } from "../../battle/ui/BattleReplayPreview";
import { BattleReplayUtils } from "../../battle/utils/BattleReplayUtils";
import type { ShelterActionReceipt } from "../data/ShelterData";
import { ShelterModel } from "../ShelterModel";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterResultView } from "./ShelterResultView";

interface Duel {
    readonly roleId: string;
    readonly roundId: number;
    readonly floor: number;
    settling: boolean;
    stop?: () => void;
}

export class ShelterBattlePlayback {
    private readonly unsubscribe: () => void;
    private readonly unwatch: () => void;
    private active: Duel | null = null;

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
    }

    /** 主窗退出时作废仍在加载的演出与战果窗，服务端已结算的状态继续留在 Model。 */
    public close(): void {
        this.unsubscribe();
        this.unwatch();
        this.finish(true);
    }

    /** 只比较场次归属，不从当前棋盘回填本场战斗的生命或上限。 */
    private checkRound(): void {
        const duel = this.active;
        const current = ShelterModel.instance.state;
        if (duel && (!current || current.roleId !== duel.roleId || current.roundId !== duel.roundId
            || current.currentFloor !== duel.floor)) {
            this.finish(true);
        }
    }

    /** 战报通过完整校验后才允许播放或打开统计，战斗输赢不依赖播放器返回值。 */
    private play(receipt: ShelterActionReceipt): void {
        if (receipt.operation !== "CHALLENGE" || !receipt.battleReport || !this.isDuelOpen() || this.active) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        let bytes: Uint8Array;
        try {
            bytes = BattleReplayUtils.encodeVerified(receipt.battleReport);
        } catch (error) {
            GlobalLog.shared.classified("MODULE", "warn", "ShelterBattlePlayback", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
            return;
        }
        const { roleId, roundId, currentFloor } = receipt.state;
        const duel: Duel = { roleId, roundId, floor: currentFloor, settling: false };
        this.active = duel;
        const stale = () => this.active !== duel;
        const settle = async () => {
            if (stale() || duel.settling) {
                return;
            }
            duel.settling = true;
            const { units, names, outcome } = BattleReplayUtils.parse(bytes);
            const won = outcome === "ATTACKER_WIN";
            const onClosed = () => {
                if (!stale()) {
                    this.finish(false);
                }
            };
            try {
                await GlobalUI.instance.openChild(this.page, ShelterResultView, { won, units, names, onClosed });
            } catch {
                if (!stale()) {
                    this.finish(false);
                    GlobalUI.instance.toast(GlobalI18n.instance.t(won ? "shelter.victory" : "shelter.defeat"));
                }
            }
        };
        if (receipt.skipReplay) {
            void settle();
            return;
        }
        const failed = (error: unknown) => {
            if (!stale() && !duel.settling) {
                GlobalLog.shared.classified("MODULE", "warn", "ShelterBattlePlayback", String(error));
                void settle();
            }
        };
        this.showBattle(true);
        const title = GlobalI18n.instance.t("shelter.title");
        void BattleReplayPreview.open(this.battleHost, bytes, false, undefined, undefined, title, true,
            settle, false, stale, undefined, undefined, GlobalI18n.instance.t("battle.replayLineup", title), failed)
            .then(stop => {
                if (stale()) {
                    stop();
                } else {
                    duel.stop = stop;
                }
            }, failed);
    }

    /** 先撤销演出身份，避免取消中的加载、关窗回调再次弹窗。 */
    private finish(cancel: boolean): void {
        const duel = this.active;
        if (!duel) {
            return;
        }
        this.active = null;
        if (cancel && duel.settling) {
            GlobalUI.instance.closeChildren(this.page);
        }
        duel.stop?.();
        this.showBattle(false);
    }

    private showBattle(visible: boolean): void {
        this.layout.active = !visible;
        this.battleBackground.active = visible;
        this.battleHost.active = visible;
    }
}
