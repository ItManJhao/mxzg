/** 梦境通关榜和发奖档位。窗口读取梦境权威排名，并显示服务器结算时间。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { DreamlandSocialRow } from "../data/DreamlandViewData";
import { _decorator, Button, Label, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { DreamlandRankEntryData } from "../../../game/protocol/Protocol";
import { DreamlandController } from "../DreamlandController";
import { DreamlandModel } from "../DreamlandModel";
import { DreamlandSocialCell } from "./DreamlandSocialCell";
import { DreamlandEvent } from "../utils/DreamlandEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dreamland-social",
    prefab: "bundles/module/dreamland/prefabs/DreamlandSocialView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DreamlandSocialView")
export class DreamlandSocialView extends BaseView {
    /** 安全区不足时整体等比收缩的窗框。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭本窗口并继续保留下方梦境大厅。 */
    @property(Button) private closeButton: Button | null = null;
    /** 切换通关排行和排行奖励。 */
    @property([Button]) private tabButtons: Button[] = [];
    /** 使用原页签选中和普通外观。 */
    @property([SpriteFrame]) private tabFrames: SpriteFrame[] = [];
    /** 管理排行和奖励的选中页签。 */
    @property(UITabGroup) private tabs!: UITabGroup;
    /** 当前页的排行榜或奖励档位。 */
    @property(SuperScroll) private rows: SuperScroll | null = null;
    /** 空列表时显示加载状态或明确的空列表原因。 */
    @property(Label) private empty: Label | null = null;
    /** 控制加载或空态提示的显隐。 */
    @property(UIStateSwitch) private listState!: UIStateSwitch;
    /** 显示真实个人名次。 */
    @property(Label) private status: Label | null = null;
    /** 显示发奖方式和下一次自然日结算。 */
    @property(Label) private hint: Label | null = null;
    /** 隐藏通用排行框中原有的操作按钮挂点。 */
    @property(Button) private clearButton: Button | null = null;
    /** 本窗已经主动补读过的零点边界，按服务器秒记录。 */
    private refreshedBoundary = 0;

    /** 装配列表及按钮，打开时读取权威排行。 */
    public onOpen(): void {
        super.onOpen();
        if (!this.panel || !this.rows || !this.status || !this.hint || !this.empty
            || !this.closeButton || !this.clearButton || this.tabButtons.length !== 2
            || this.tabFrames.length !== 2) {
            throw new Error("梦境社交窗口绑定不完整");
        }
        this.rows.validateBindings();
        this.onClick(this.closeButton, () => this.close());
        this.clearButton.node.active = false;
        this.tabs.select("ranking", false);
        this.ownListener(this.tabs.onChange(() => {
            this.paint();
            this.rows!.toStart();
        }));
        this.onEvent(DreamlandEvent.Updated, this.paint);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.paint()));
        this.bindPanelScale(this.panel!);
        this.schedule(this.tick, 1);
        this.paint();
        DreamlandController.instance.loadRanking();
    }

    /** 页面关闭时取消期次检查，保留控制器中的已提交请求。 */
    public onClose(): void {
        this.unschedule(this.tick);
    }

    /** 跟随服务器自然日更新倒计时并在零点补读一次。 */
    private readonly tick = (): void => {
        const boundary = DreamlandModel.instance.ranking?.resetAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        if (boundary && now !== null && now >= boundary && this.refreshedBoundary !== boundary) {
            this.refreshedBoundary = boundary;
            DreamlandController.instance.loadRanking();
        }
        this.updateHint();
    };

    /** 绘制当前页签标题、列表和固定底栏。 */
    private paint(): void {
        const first = this.tabs.selectedKey === "ranking";
        this.tabButtons.forEach((button, index) => {
            button.node.getComponent(Sprite)!.spriteFrame = this.tabFrames[(index === 0) === first ? 0 : 1];
        });
        const rows = this.rankingRows();
        this.listState.setState(rows.length ? "list" : "empty");
        this.rows!.list.setData(rows, (node, row) => node.getComponent(DreamlandSocialCell)!.paint(row));
        this.updateHint();
    }

    /** 排名行和奖档以原始服务器顺序显示；榜外仍显示自己的通关层数。 */
    private rankingRows(): readonly DreamlandSocialRow[] {
        const ranking = DreamlandModel.instance.ranking;
        this.empty!.string = ranking ? GlobalI18n.instance.t("dreamland.rankEmpty") : GlobalI18n.instance.t("dreamland.rankLoading");
        this.status!.string = ranking
            ? GlobalI18n.instance.t("dreamland.myRankFull", ranking.own.rank || GlobalI18n.instance.t("progressUi.unranked"), ranking.own.floor) : "";
        if (!ranking) {
            return [];
        }
        return this.tabs.selectedKey === "ranking" ? ranking.entries.map((row: DreamlandRankEntryData) => ({
            title: `${row.name} · Lv.${row.level}`,
            detail: GlobalI18n.instance.t("dreamland.rankDetail", row.floor, LocalizedNumberUtils.formatCompact(row.power)),
            portrait: row,
            marker: String(row.rank),
        })) : ranking.rewardTiers.map(tier => ({
            title: tier.minRank === tier.maxRank ? GlobalI18n.instance.t("dreamland.rankSingle", tier.minRank) : GlobalI18n.instance.t("dreamland.rankRange", tier.minRank, tier.maxRank),
            rewards: tier.rewards,
        }));
    }

    /** 使用服务器时间显示下次排行结算及奖励发送方式。 */
    private updateHint(): void {
        const model = DreamlandModel.instance;
        const now = GlobalClock.instance.nowSeconds();
        const end = model.ranking?.resetAtSeconds;
        if (!end || now === null) {
            this.hint!.string = GlobalI18n.instance.t("dreamland.rankMailDaily");
            return;
        }
        const seconds = Math.max(0, end - now);
        const countdown = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
            .map(value => String(value).padStart(2, "0")).join(":");
        this.hint!.string = GlobalI18n.instance.t("dreamland.rankCountdown", countdown);
    }
}
