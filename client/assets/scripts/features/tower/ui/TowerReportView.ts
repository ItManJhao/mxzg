/** 楼层详情打开的通关战报窗。显示期读取当前层摘要，独立管理只读战场和回放取消。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import type { TowerReportSummary } from "../data/TowerModelData";
import { TowerController } from "../TowerController";
import { TowerModel } from "../TowerModel";
import { TowerEvent } from "../utils/TowerEvent";
import { TowerReportCell } from "./TowerReportCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "tower-report",
    prefab: "bundles/module/tower/prefabs/TowerReportView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TowerReportView")
export class TowerReportView extends BaseView<{ floor: number }> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private reports!: SuperScroll;
    @property(Label) private emptyLabel!: Label;
    @property(Node) private battleHost!: Node;

    private playback: SettledBattlePlayback | null = null;

    /** 每次打开都请求当前楼层。仅在服务端确认没有记录后展示空态。 */
    public onOpen(): void {
        if (this.playback) {
            this.playback.close();
        } else {
            this.bindActions();
        }
        this.showBattle(false);
        this.emptyLabel.node.active = false;
        this.reports.list.setData([]);
        TowerController.instance.loadReports(this.args!.floor);
    }

    /** 关窗同步取消当前层的网络交付和在途战场加载。 */
    public onClose(): void {
        TowerController.instance.closeReports();
        this.playback?.close();
        this.playback = null;
    }

    /** 同一弹窗切层时复用按钮和列表订阅，播放器按代次取消旧战场。 */
    private bindActions(): void {
        this.bindPanelScale(this.panel);
        this.onClick(this.closeButton, () => this.close());
        this.bindScroll(this.reports, this.renderRow);
        this.playback = new SettledBattlePlayback(this, this.battleHost, GlobalI18n.instance.t("tower.title"),
            () => this.showBattle(false));
        this.onEvent(TowerEvent.ReportsUpdated, () => this.render());
        this.onEvent(TowerEvent.ReportReady, () => {
            const bytes = TowerModel.instance.reportReplay;
            if (bytes && this.playback) {
                this.showBattle(true);
                this.playback.playReplay(bytes);
            }
        });
    }

    /** 查询失败时控制器已提示原因，退回详情供玩家重试。 */
    private render(): void {
        const reports = TowerModel.instance.reports;
        if (!reports) {
            this.close();
            return;
        }
        this.emptyLabel.node.active = reports.entries.length === 0;
        this.reports.list.setData(reports.entries);
    }

    /** 复用时替换该行的回放目标，不重排服务器槽位。 */
    private renderRow(node: Node, entry: TowerReportSummary): void {
        node.getComponent(TowerReportCell)!.render(entry, () => {
            if (this.playback && !this.playback.active) {
                TowerController.instance.replayReport(entry);
            }
        });
    }

    /** 战场覆盖弹窗，结束后原地恢复列表。 */
    private showBattle(playing: boolean): void {
        this.panel.node.active = !playing;
        this.battleHost.active = playing;
    }
}
