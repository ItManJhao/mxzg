/** 背包第五签选择未穿戴神装的星级和品质。当前筛选仅随弹窗存活，复核快照后才进入出售确认。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagGodEquipmentRecycleView } from "./BagGodEquipmentRecycleView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { GodEquipmentImproveUtils } from "../../hero/utils/GodEquipmentImproveUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "bag-god-equipment-filter",
    prefab: "bundles/module/bag/prefabs/BagGodEquipmentFilterView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BagGodEquipmentFilterView")
export class BagGodEquipmentFilterView extends BaseView<void> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([Button]) private stars: Button[] = [];
    @property([I18nText]) private starLabels: I18nText[] = [];
    @property([Button]) private qualities: Button[] = [];
    @property([Node]) private selected: Node[] = [];
    @property(I18nText) private count!: I18nText;
    @property(Button) private previewButton!: Button;

    private star = 1;
    private quality = 2;

    /** 选择单个星级和品质，重连或出售后自动重算可售件数。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.starLabels.forEach((label, index) => label.setKey("bag.god.starFilter", index + 1));
        this.stars.forEach((button, index) => this.onClick(button, () => {
            this.star = index + 1;
            this.refresh();
        }));
        this.qualities.forEach((button, index) => this.onClick(button, () => {
            this.quality = index + 2;
            this.refresh();
        }));
        this.onClick(this.previewButton, this.preview);
        this.onEvent(HeroRosterEvent.Updated, this.refresh);
        this.refresh();
    }

    /** 只取当前名册，保留全部命中数以明确告知单批上限。 */
    private matches() {
        const equipment = HeroRosterModel.instance.snapshot.godEquipment;
        return GodEquipmentImproveUtils.batch(equipment?.items ?? [], this.star, this.quality);
    }

    /** 两组互斥选中态由同一轮筛选更新。 */
    private refresh(): void {
        this.selected.forEach((node, index) => {
            node.active = index === this.star - 1 || index === this.stars.length + this.quality - 2;
        });
        const size = this.matches().length;
        const limit = GodEquipmentImproveUtils.recycleLimit;
        if (size > limit) {
            this.count.setKey("bag.god.limited", size, limit);
        } else {
            this.count.setKey("bag.god.matches", size);
        }
    }

    /** 本次只提交玩家看过的实例，新增物品不会偷偷并入该批。 */
    private preview(): void {
        const items = this.matches().slice(0, GodEquipmentImproveUtils.recycleLimit);
        if (!items.length) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(i18n.text(72756) || i18n.t("bag.god.noMatches"));
            return;
        }
        void GlobalUI.instance.openChild(this, BagGodEquipmentRecycleView, {
            items, batch: true,
        }).catch(() => { /* 框架统一反馈打开失败。 */ });
    }
}
