/** 铁匠铺的精灵和神装选取窗。只选择真实库存实例，确认后将字符串 ID 交回原页的选择草稿。 */
import type { SmithPickerChoice } from "../data/SmithViewData";
import { _decorator, Button, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperContent } from "../../../kernel/framework/ui/SuperContent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagEvent } from "../../bag/utils/BagEvent";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { SmithCategoryCell } from "./SmithCategoryCell";
import { SmithItemCell } from "./SmithItemCell";

/** 页面提供实时库存投影与确认入口，列表不修改背包或名册。 */
interface SmithPickerArgs {
    readonly limit: 1 | 3;
    readonly selected: readonly string[];
    readonly candidates: () => readonly SmithPickerChoice[];
    readonly categories?: readonly {group: number; title: string}[];
    /** 神装升星要求同一配置的三件独立实例。 */
    readonly sameTemplate?: boolean;
    readonly confirm: (ids: readonly string[]) => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "smith-inventory-picker",
    prefab: "bundles/module/smith/prefabs/SmithPickerView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SmithPickerView")
export class SmithPickerView extends BaseView<SmithPickerArgs> {
    /** 按精灵、神装排列的原尺寸面板，只激活本次使用的面板。 */
    @property([UITransform]) private panels: UITransform[] = [];
    /** 控制当前打开的独立选择面板。 */
    @property(UIStateSwitch) private pickerState!: UIStateSwitch;
    /** 神装面板内的横向套装列表。 */
    @property(SuperScroll) private categoryBar: SuperScroll | null = null;
    /** 按精灵、神装排列的独立实例列表。 */
    @property([SuperScroll]) private itemLists: SuperScroll[] = [];
    /** 按精灵、神装排列的右侧已选计数。 */
    @property([Label]) private counts: Label[] = [];
    /** 按精灵、神装排列的底部确认按钮。 */
    @property([Button]) private accepts: Button[] = [];
    /** 按精灵、神装排列的右上关闭按钮。 */
    @property([Button]) private cancels: Button[] = [];
    /** 窗口打开时从调用参数确定的面板下标，0 为精灵，1 为带套装分类的神装。 */
    private activePanel = 0;
    /** 当前选择，随库存刷新删除失效实例，关窗后不持有。 */
    private ids = new Set<string>();
    /** 当前套装过滤，0 表示全部类别。 */
    private group = 0;

    /** 背包和名册共用的刷新入口；批次交付完毕后从最新库存投影更新候选和选中项。 */
    private readonly refreshFromAssets = this.createRefreshListener(this.refresh);

    /** 立即显示精灵或神装的选择面板，绑定按钮及本次显示期的合并刷新。 */
    public onOpen(args?: SmithPickerArgs): void {
        const groups = [this.panels, this.itemLists, this.counts, this.accepts, this.cancels];
        if (!args || !this.categoryBar || groups.some(group => group.length !== 2 || !group[0] || !group[1])) {
            throw new Error("铁匠铺库存选择缺少参数或预制体绑定");
        }
        super.onOpen(args);
        this.ids = new Set(args.selected);
        this.group = 0;
        this.activePanel = args.categories?.length ? 1 : 0;
        this.pickerState.setState(this.activePanel === 1 ? "god" : "spirit");
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        if (this.activePanel === 1) {
            const categoryList = this.categoryBar.list.node;
            categoryList.on(SuperContent.SELECT_ITEM, this.selectGroup, this);
            this.ownListener(() => {
                if (categoryList.isValid) {
                    categoryList.off(SuperContent.SELECT_ITEM, this.selectGroup, this);
                }
            });
        }
        this.onClick(this.accepts[this.activePanel], this.confirm);
        this.onClick(this.cancels[this.activePanel], this.close);
        this.onEvent(BagEvent.BagUpdate, this.refreshFromAssets);
        this.onEvent(HeroRosterEvent.Updated, this.refreshFromAssets);
        this.bindPanelScale(this.panels[this.activePanel], 0.96, 0.9);
        this.refresh();
        this.itemLists[this.activePanel].toStart();
    }

    /** 根据当前组返回到列表起始处。 */
    private selectGroup(row: { group: number }): void {
        this.group = row.group;
        this.refresh();
        this.itemLists[this.activePanel].toStart();
    }

    /** 清理已失效实例并重绘当前类别，切换筛选保留合法已选择。 */
    private refresh(): void {
        const args = this.args!;
        const options = args.candidates();
        const allowed = new Set(options.filter(row => !row.blockedKey).map(row => row.instanceId));
        this.ids = new Set(Array.from(this.ids).filter(id => allowed.has(id)));
        const selectedTemplate = args.sameTemplate ? options.find(row => this.ids.has(row.instanceId))?.itemId : undefined;
        const visible = options.filter(row => (!this.group || row.group === this.group)
            && (selectedTemplate === undefined || row.itemId === selectedTemplate));
        if (this.activePanel === 1) {
            this.categoryBar!.list.setData(args.categories ?? [], (node, row) => {
                node.getComponent(SmithCategoryCell)!.show(row.group === 0 ? GlobalI18n.instance.t("smith.all") : row.title,
                    row.group === this.group);
            });
        }
        this.counts[this.activePanel].string = GlobalI18n.instance.t("smith.selectedCount", this.ids.size, args.limit);
        this.itemLists[this.activePanel].list.setData(visible, (node, item) => {
            node.getComponent(SmithItemCell)!.show({ ...item, selected: this.ids.has(item.instanceId) },
                () => this.select(item));
        });
    }

    /** 单选替换已选项，多选在角色持有的有效实例中限制上限。 */
    private select(item: SmithPickerChoice): void {
        if (item.blockedKey) {
            GlobalUI.instance.toast(GlobalI18n.instance.t(item.blockedKey));
            return;
        }
        const id = item.instanceId;
        if (!this.ids.delete(id)) {
            if (this.args!.limit === 1) {
                this.ids.clear();
            }
            if (this.ids.size < this.args!.limit) {
                this.ids.add(id);
            }
        }
        this.refresh();
    }

    /** 提交复制后的选择，关闭窗口释放自己的临时列表。 */
    private confirm(): void {
        const submit = this.args!.confirm;
        const chosen = Array.from(this.ids);
        this.close();
        submit(chosen);
    }
}
