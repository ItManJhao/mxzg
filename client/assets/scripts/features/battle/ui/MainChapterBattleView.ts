/** 主线页内战场：由GlobalUI挂载到MainChapterView的BattleHost，保留共享导航并隐藏挂机面板，播放完成后转交主线控制器结算，资产仍由服务端统一同步。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MainChapterReceipt, MainChapterReplayData } from "../data/BattleModelData";
import { _decorator } from "cc";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { MainChapterController } from "../MainChapterController";
import { MainChapterSession } from "../MainChapterSession";
import { MainChapterModel } from "../MainChapterModel";
import { ChapterEndView } from "./ChapterEndView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BattleSessionManager } from "../BattleSessionManager";
import { BattleSessionStage } from "./BattleSessionStage";
import { BattleStatisticsUtils } from "../utils/BattleStatisticsUtils";
import { BattleReplayUtils } from "../utils/BattleReplayUtils";
import { ChapterMilestoneUtils } from "../utils/ChapterMilestoneUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { MainChapterEvent } from "../utils/MainChapterEvent";
const { ccclass } = _decorator;
/** 已校验战报及调用页面的展示清理通知，不能修改服务器资产。 */
interface MainChapterBattleArgs {
    /** 服务端冻结战报，恢复确认时也保留原双方统计与外观。 */
    report: MainChapterReplayData;
    /** true仅恢复本应用已结束战斗的结算，不重新播放或生成新挑战。 */
    settlementOnly?: boolean;
    /** 调用页面清理显示占用，收到关卡号时同步准备首通收益提示。 */
    onClosed(firstClearStage?: number): void;
}
@UIRegistry.view({
    id: "main-chapter-battle",
    prefab: "bundles/module/battle/prefabs/MainChapterBattleView",
    layer: UILayer.Battle,
    cache: false,
    allowMultiple: false,
    hostId: "main-chapter-field",
})
@ccclass("MainChapterBattleView")
export class MainChapterBattleView extends BaseView<MainChapterBattleArgs> {
    /** 本窗口播放器清理口，关闭立即释放动画、资源和结算弹层。 */
    private readonly playback = new BattleSessionStage();
    /** 关闭后阻止迟到资源挂回，和账号网络隔离无关。 */
    private closed = false;
    /** null尚未播完；设置后合并同帧多次结束回调，重连不再重播演出。 */
    private finishedWon: boolean | null = null;
    /** true仅等待本窗口原战斗的双确认，历史回放与失败不订阅结果展示。 */
    private awaitingSettlement = false;
    /** 本窗口已开始打开结果页，阻止重复快照或回执重复开窗；关闭时取消该打开。 */
    private resultOpening = false;
    /** 实际展示的本次首通关卡，只在胜利结算关闭时设置，转交通知后随战场结束。 */
    private firstClearStage: number | undefined;

    /** 使用既有BattlePage，清空前次展示状态，退出时撤销适配监听及异步打开。 */
    public onOpen(args?: MainChapterBattleArgs): void {
        super.onOpen(args);
        if (!args?.report) {
            throw new Error("主线战报窗口参数缺失");
        }
        this.closed = false;
        this.finishedWon = null;
        this.awaitingSettlement = false;
        this.resultOpening = false;
        this.firstClearStage = undefined;
        this.ownListener(GlobalEvent.instance.on(MainChapterEvent.Updated, this, this.showConfirmedSettlement));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fitViewport()));
        this.beginOpen();
        if (args.settlementOnly) {
            this.fitViewport();
            this.finishOpen();
            void this.completeBattle(true);
            return;
        }
        const manager = BattleSessionManager.instance;
        const current = manager.get("main");
        const session = current?.payload.battleId === args.report.battleId ? current
            : manager.start("main", args.report.bytes, GlobalI18n.instance.t("battle.mainStage", args.report.mission), args.report);
        // 后台已到终步时先完成窗口登记，否则立即结算找不到所属战场。
        const direct = session.finished;
        if (direct) {
            this.fitViewport();
            this.finishOpen();
        }
        void this.playback.attach(session, this.node, won => this.completeBattle(won)).then(() => {
            if (this.closed || direct) {
                return;
            }
            this.fitViewport();
            this.finishOpen();
        }).catch(error => {
            if (!this.closed) {
                this.failOpen(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }

    /** 演出只提交一次原战斗意图；待确认时保留当前页，重连事件再交付结果，不开假成功页。 */
    private async completeBattle(won: boolean): Promise<void> {
        if (this.closed || !this.args || this.finishedWon !== null) {
            return;
        }
        this.finishedWon = won;
        const battleId = this.args.report.battleId;
        const model = MainChapterModel.instance;
        const receipt = model.receipt;
        const settlement = model.settlement;
        if (settlement?.battleId === battleId && settlement.presentation === "reward") {
            this.playback.confirm();
            this.close();
            return;
        }
        const current = model.state?.pendingBattleId === battleId
            || (receipt?.battleId === battleId && receipt.action === "BATTLE")
            || (settlement?.battleId === battleId && !settlement.presented);
        if (won && current) {
            this.awaitingSettlement = true;
            try {
                await MainChapterController.instance.claim(battleId);
            } catch (error) {
                GlobalLog.shared.classified("MODULE", "warn", "MainChapterBattleView", "主线结算确认失败：" + String(error));
            }
            this.showConfirmedSettlement();
            return;
        }
        await this.showResult(null, won ? GlobalI18n.instance.t("battle.alreadySettled") : "");
    }

    /** 模块更新后只消费原编号且已双确认的回执；关闭和历史回放均不因事件迟到开窗。 */
    private showConfirmedSettlement = (): void => {
        if (this.closed || !this.awaitingSettlement || !this.args || this.resultOpening) {
            return;
        }
        const controller = MainChapterController.instance;
        const receipt = controller.confirmedSettlement(this.args.report.battleId);
        if (receipt && MainChapterModel.instance.settlement?.presentation === "battle"
            && !MainChapterModel.instance.settlement.presented) {
            void this.showResult(receipt, GlobalI18n.instance.t("battle.obtained"));
        }
    };

    /** 从战报读取结果页名册与名称，实际打开后才能在正常关闭时通知首通。 */
    private async showResult(receipt: MainChapterReceipt | null, notice: string): Promise<void> {
        if (this.closed || !this.args || this.resultOpening) {
            return;
        }
        this.resultOpening = true;
        try {
            const { units, names } = BattleReplayUtils.parse(this.args.report.bytes);
            const result = await GlobalUI.instance.openChild(this, ChapterEndView, {
                won: this.finishedWon === true, persistentChapter: true, rewards: receipt?.rewards || [], notice,
                roleAppearance: MainChapterSession.current?.currentRole?.basics ?? null,
                units,
                names: { ...names, defender: BattleStatisticsUtils.chapterOpponent(this.args.report.mission, names.defender) },
                experience: receipt?.experience,
                nextTarget: this.finishedWon === true ? ChapterMilestoneUtils.hint(
                    MainChapterModel.instance.state,
                    () => ProjectConfigStore.instance.getConfig(GlobalConfig.ChapterExtraReward),
                    id => ProjectConfigStore.instance.getConfig(GlobalConfig.Language, id)?.value,
                ) : undefined,
                onClosed: () => this.finishResult(receipt),
            });
            if (!this.closed && receipt && GlobalUI.instance.ownsChild(this, result)) {
                MainChapterController.instance.markSettlementPresented(receipt.battleId);
            }
        } catch (error) {
            if (!this.closed && !GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("battle.settlementOpenFailed"));
                GlobalLog.shared.classified("MODULE", "warn", "MainChapterBattleView", String(error));
            }
            if (!this.closed) {
                this.close();
            }
        }
    }

    /** 匹配双确认且实际展示的这场首通，关闭战场后由主线页播放收益变化。 */
    private finishResult(receipt: MainChapterReceipt | null): void {
        this.playback.confirm();
        if (receipt) {
            const settlement = MainChapterModel.instance.settlement;
            const mission = this.args?.report.mission;
            if (!this.closed && this.finishedWon && mission === receipt.state.maxCleared
                && settlement?.battleId === receipt.battleId && settlement.presented) {
                this.firstClearStage = mission;
            }
            MainChapterController.instance.afterBattleResultClosed(receipt.battleId);
        }
        if (!this.closed) {
            this.close();
        }
    }

    /** 根节点随视口变化，背景统一由主线主页持有，不再另造全屏背景。 */
    private fitViewport(): void {
        if (!this.closed) {
            ViewportLayoutUtils.fitVisibleRoot(this.node);
        }
    }

    /** 关闭播放器并通知父页本次正常完成的关卡；模块结算意图不随界面关闭。 */
    public onClose(): void {
        if (this.closed) {
            return;
        }
        this.closed = true;
        GlobalEvent.instance.offTarget(this);
        this.failOpen(new Error("主线战报窗口已关闭"));
        this.playback.detach();
        this.args?.onClosed(this.firstClearStage);
    }
}
