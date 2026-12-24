/** 神装回收确认。仅展示本批实例的预计返还，实际到账由控制器根据服务端回执反馈。 */
import { _decorator, Button, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroGodEquipmentController } from "../../hero/HeroGodEquipmentController";
import type { GodEquipmentItem } from "../../hero/data/HeroUtilityData";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { GodEquipmentImproveUtils } from "../../hero/utils/GodEquipmentImproveUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";

const { ccclass, property } = _decorator;

interface RecycleArgs {
    readonly items: readonly GodEquipmentItem[];
    readonly batch: boolean;
}

@UIRegistry.view({
    id: "bag-god-equipment-recycle",
    prefab: "bundles/module/bag/prefabs/BagGodEquipmentRecycleView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BagGodEquipmentRecycleView")
export class BagGodEquipmentRecycleView extends BaseView<RecycleArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private summary!: I18nText;
    @property([Node]) private slots: Node[] = [];
    @property([Sprite]) private icons: Sprite[] = [];
    @property([I18nText]) private titles: I18nText[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property(Button) private cancelButton!: Button;
    @property(Button) private confirmButton!: Button;

    /** 持有预览当时的实例集合，审批期间不扩大范围、不沿用变动后的报价。 */
    public onOpen({ items, batch }: RecycleArgs): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.cancelButton, this.close);
        const current = () => {
            const live = new Map(HeroRosterModel.instance.snapshot.godEquipment?.items.map(row => [row.instanceId, row]));
            return items.every(item => {
                const row = live.get(item.instanceId);
                return row && !row.heroId && row.templateId === item.templateId && row.washNum === item.washNum;
            });
        };
        this.onEvent(HeroRosterEvent.Updated, () => {
            if (!current()) {
                this.close();
            }
        });
        this.onClick(this.confirmButton, () => {
            if (current()) {
                HeroGodEquipmentController.instance.recycle(items.map(row => row.instanceId));
            } else {
                this.close();
                GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.god.changed"));
            }
        });
        if (!current()) {
            this.close();
            return;
        }
        this.ownListener(GlobalI18n.instance.subscribe(() => this.preview(items, batch)));
        this.preview(items, batch);
    }

    /** 单件显示具体名称，批量显示筛选条件与件数。返还数量逐项显示完整整数。 */
    private preview(items: readonly GodEquipmentItem[], batch: boolean): void {
        const first = items[0];
        if (batch) {
            const quality = GlobalI18n.instance.t("bag.god.quality" + first.quality);
            this.summary.setKey("bag.god.sellMany", first.star, quality, items.length);
        } else {
            this.summary.setKey("bag.god.sellOne", BagItemCatalog.godEquipmentFace(first).title, first.star);
        }
        const rewards = GodEquipmentImproveUtils.recycleRewards(items);
        this.slots.forEach((node, index) => {
            const reward = rewards[index];
            node.active = !!reward;
            if (reward) {
                const face = BagItemCatalog.face(reward.itemId, reward.quantity);
                GlobalRes.setSprite(this.icons[index].node, [face.icon, face.fallback], () => this.node?.isValid);
                this.titles[index].setKey("bag.god.name", face.title);
                this.amounts[index].setKey("bag.god.amount", reward.quantity);
            }
        });
    }

    /** 退出或切换账号时释放返还图标。 */
    public onClose(): void {
        this.icons.forEach(icon => GlobalRes.setSprite(icon.node, null));
    }
}
