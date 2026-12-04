/** 召唤法阵的概率公示、推荐阵容及祈愿说明，使用同一个只读滚动窗口。 */
import type { SummonReferenceRow } from "../data/HeroUtilityData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BagModel } from "../../bag/BagModel";
import { FirstSummonUtils } from "../utils/FirstSummonUtils";
import type { SummonDetails } from "../data/FirstSummonData";
import { SummonReferenceUtils } from "../utils/SummonReferenceUtils";

const { ccclass, property } = _decorator;
/** 前四个页签直接使用召唤池标识，最后一个展示祈愿条件。 */
const pools = ["NORMAL", "FRIENDSHIP", "ADVANCED", "POINTS", "prayer"] as const;
const titles = { rates: "heroSummon.rates", lineups: "heroSummon.lineups", prayer: "heroSummon.prayer" } as const;

/** 公示、推荐及祈愿使用不同数据，共享面板布局。 */
type SummonInfoKind = "rates" | "lineups" | "prayer";
interface SummonInfoArgs {
    /** 本次打开的说明类型。 */
    readonly kind: SummonInfoKind;
    /** 打开时的祈愿资格，由当前快照提供。 */
    readonly state?: SummonDetails | null;
}

@UIRegistry.view({
    id: "summon-info",
    prefab: "bundles/module/hero/prefabs/SummonInfoView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SummonInfoView")
export class SummonInfoView extends BaseView<SummonInfoArgs> {
    /** 固定内容区宽高，窄屏时整体缩小。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 关闭说明并返回召唤。 */
    @property(Button) closeButton: Button | null = null;
    /** 当前说明的标题。 */
    @property(Label) titleLabel: Label | null = null;
    /** 基础、友情、高级、积分、祈愿五个公示页签。 */
    @property([Button]) tabs: Button[] = [];
    /** 公示页签负责选中态和唯一点击监听。 */
    @property(UITabGroup) tabGroup: UITabGroup | null = null;
    /** 虚拟列表，按视口渲染文字和头像。 */
    @property(SuperScroll) list: SuperScroll | null = null;

    /** 打开任一说明，召唤页面关闭时一并回收窗口。 */
    public static openFor(owner: BaseView<unknown>, kind: SummonInfoKind, state?: SummonDetails | null): void {
        void GlobalUI.instance.openChild(owner, SummonInfoView, { kind, state })
            .catch(() => { /* 开窗失败由 GlobalUI 统一报告。 */ });
    }

    /** 注册当前列表节点和页签，公示默认展示高级召唤。 */
    public onOpen(args?: SummonInfoArgs): void {
        if (!args || !this.panel || !this.closeButton || !this.titleLabel || !this.list
            || this.tabs.length !== pools.length || !this.tabGroup) {
            throw new Error("召唤说明预制体绑定不完整");
        }
        this.bindScroll(this.list, this.renderRow);
        this.onClick(this.closeButton, () => this.close());
        this.tabs.forEach(button => { button.node.active = args.kind === "rates"; });
        this.bindPanelScale(this.panel!, 0.94, 0.88);
        this.tabGroup.select("ADVANCED", false);
        this.ownListener(this.tabGroup.onChange(() => this.refreshContent()));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refreshContent()));
        this.refreshContent();
    }

    /** 按窗口类型及当前页签更新标题和说明。 */
    private refreshContent(): void {
        const args = this.args!;
        this.titleLabel!.string = GlobalI18n.instance.t(titles[args.kind]);
        if (args.kind === "rates") {
            const pool = pools.find(key => key === this.tabGroup!.selectedKey) ?? "ADVANCED";
            this.showRows(pool === "prayer" ? this.prayerRows(args.state) : SummonReferenceUtils.rates(pool));
        } else if (args.kind === "lineups") {
            this.showRows(SummonReferenceUtils.lineups());
        } else {
            this.showRows(this.prayerRows(args.state));
        }
    }

    /** 当前角色的祈愿积分和正式解锁方式，支付入口开放后才能购买资格。 */
    private prayerRows(state?: SummonDetails | null): SummonReferenceRow[] {
        const required = Number(FirstSummonUtils.system("adv_summon_wish_time"));
        const duration = Number(FirstSummonUtils.system("hero_prayer_duration"));
        const points = BagModel.instance.quantity(900303);
        const i18n = GlobalI18n.instance;
        return [
            { text: i18n.t("heroSummon.prayerPoints", points, required), icon: GameAssetPathUtils.ui("hero", "summon-hero-prayer_btn-prayer-1") },
            { text: i18n.t("heroSummon.prayerEarn") },
            { text: i18n.t("heroSummon.prayerUnlock", duration) },
            { text: i18n.t("heroSummon.prayerElements") },
            { text: i18n.t((state?.prayerEndsAtSeconds ?? 0) > (GlobalClock.instance.nowSeconds() ?? 0)
                ? "heroSummon.prayerCurrent" : "heroSummon.prayerPayment") },
        ];
    }

    /** 更新当前说明的虚拟列表并回到第一条。 */
    private showRows(rows: readonly SummonReferenceRow[]): void {
        this.list!.list.setData(rows);
        this.list!.toStart();
    }

    /** 复用虚拟行，切换话题时清理上一行头像。 */
    private renderRow(node: Node, row: SummonReferenceRow): void {
        const label = node.getChildByName("Text")?.getComponent(Label);
        const icon = node.getChildByName("Icon");
        if (!label || !icon) {
            throw new Error("召唤说明条目缺少文字或图标");
        }
        label.string = row.text;
        icon.active = !!row.icon;
        GlobalRes.setSprite(icon, row.icon ?? null);
    }
}
