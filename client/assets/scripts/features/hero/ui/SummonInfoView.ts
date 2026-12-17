/** 召唤法阵的只读概率公示。祈愿页签与独立交互窗共用同源三系权重。 */
import type { SummonReferenceRow } from "../data/HeroUtilityData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { HeroPrayerUtils } from "../utils/HeroPrayerUtils";
import { SummonReferenceUtils } from "../utils/SummonReferenceUtils";

const { ccclass, property } = _decorator;
/** 前四个页签直接使用召唤池标识，最后一个展示三系祈愿概率。 */
const pools = ["NORMAL", "FRIENDSHIP", "ADVANCED", "POINTS", "prayer"] as const;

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
export class SummonInfoView extends BaseView {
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
    public static openFor(owner: BaseView): void {
        void GlobalUI.instance.openChild(owner, SummonInfoView)
            .catch(() => { /* 开窗失败由 GlobalUI 统一报告。 */ });
    }

    /** 注册当前列表节点和页签，公示默认展示高级召唤。 */
    public onOpen(): void {
        if (!this.panel || !this.closeButton || !this.titleLabel || !this.list
            || this.tabs.length !== pools.length || !this.tabGroup) {
            throw new Error("召唤说明预制体绑定不完整");
        }
        this.bindScroll(this.list, this.renderRow);
        this.onClick(this.closeButton, () => this.close());
        this.bindPanelScale(this.panel!, 0.94, 0.88);
        this.tabGroup.select("ADVANCED", false);
        this.ownListener(this.tabGroup.onChange(() => this.refreshContent()));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refreshContent()));
        this.refreshContent();
    }

    /** 五签均展示只读概率，购买与兑换只在祈愿主窗进行。 */
    private refreshContent(): void {
        this.titleLabel!.string = GlobalI18n.instance.t("heroSummon.rates");
        const pool = pools.find(key => key === this.tabGroup!.selectedKey) ?? "ADVANCED";
        const rows = pool === "prayer" ? HeroPrayerUtils.rows() : SummonReferenceUtils.rates(pool);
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
