/** 英雄装备选择窗，显示当前部位已穿装备及背包中的候选。按钮只交付装备指令，库存由统一快照刷新。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { WearCandidate } from "../data/HeroUtilityData";
import { _decorator, Button, Label, Node, UITransform, Widget } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { EquipmentDetailUtils } from "../../bag/utils/EquipmentDetailUtils";
import { HeroEquipmentController } from "../HeroEquipmentController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroEquipmentUtils } from "../utils/HeroEquipmentUtils";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroEvent } from "../utils/HeroEvent";

/** 打开时只传当前英雄实例与部位，物品由窗口读取最新 Model。 */
interface PickerArgs {
    readonly heroId: string;
    readonly slot: number;
}

const { ccclass, property } = _decorator;
/** 普通四槽与装备配置部位编号一致。 */
const slotNames = ["heroGrowth.weapon", "heroGrowth.helmet", "heroGrowth.armor", "heroGrowth.boots"];

@UIRegistry.view({
    id: "hero-equipment-picker",
    prefab: "bundles/module/hero/prefabs/HeroEquipmentPickerView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroEquipmentPickerView")
export class HeroEquipmentPickerView extends BaseView<PickerArgs> {
    /** 对话框按当前可见尺寸等比缩放的主体。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 当前装备部位标题。 */
    @property(Label) titleLabel: Label | null = null;
    /** 关闭选择窗并返回英雄详情。 */
    @property(Button) closeButton: Button | null = null;
    /** 只显示当前部位库存的虚拟列表。 */
    @property(SuperScroll) list: SuperScroll | null = null;
    /** 已穿装备占固定一行，空槽时隐藏。 */
    @property(Node) equippedRow: Node | null = null;
    /** 没有可选库存时显示的说明。 */
    @property(Label) emptyLabel: Label | null = null;

    /** 背包和名册共用的刷新入口；当前资产批次完成后重新绘制一次候选列表。 */
    private readonly refreshFromAssets = this.createRefreshListener(this.refresh);

    /** 立即显示当前装备和库存，同批资产更新只重画一次，关窗解绑并取消待绘制列表。 */
    public onOpen(args: PickerArgs): void {
        if (!args?.heroId || !slotNames[args.slot - 1] || !this.panel || !this.titleLabel
            || !this.closeButton || !this.list || !this.equippedRow || !this.emptyLabel) {
            throw new Error("装备选择窗缺少参数或预制体绑定");
        }
        this.titleLabel.string = GlobalI18n.instance.t(slotNames[args.slot - 1]);
        const remove = this.equippedRow.getChildByName("ActionButton");
        if (!remove?.getComponent(Button)) {
            throw new Error("装备选择窗缺少已穿装备操作");
        }
        this.bindScroll(this.list, this.onRender, this.onSelect);
        this.onClick(this.closeButton, this.close);
        this.onClick(remove, this.unequip);
        this.bindPanelScale(this.panel!, 0.94, 0.9);
        this.onEvent(BagEvent.BagUpdate, this.refreshFromAssets);
        this.onEvent(HeroRosterEvent.Updated, this.refreshFromAssets);
        this.onEvent(HeroEvent.EquipmentUpdated, this.onEquipmentChanged);
        this.ownListener(GlobalI18n.instance.subscribe(() => {
            this.titleLabel!.string = GlobalI18n.instance.t(slotNames[args.slot - 1]);
            this.refresh();
        }));
        this.refresh();
        this.list.toStart();
    }

    /** 重新读取已穿项目与同部位库存，装备行按现有列表布局复用。 */
    private refresh(): void {
        const args = this.args;
        if (!args) {
            return;
        }
        const equipment = HeroRosterModel.instance.snapshot.heroes.find(hero => hero.id === args.heroId)?.equipment;
        if (!equipment) {
            this.close();
            return;
        }
        const worn = equipment.items.find(item => item.slot === args.slot);
        this.panel!.node.getComponent(UIStateSwitch)!.setState(worn ? "equipped" : "empty");
        if (worn) {
            this.paintRow(this.equippedRow!, worn.templateId, GlobalI18n.instance.t("heroGrowth.remove"));
        }
        const inset = this.list!.node.getComponent(Widget);
        if (inset) {
            inset.top = worn ? 164 : 12;
            inset.updateAlignment();
            this.list!.content?.parent?.getComponent(Widget)?.updateAlignment();
        }
        const items = HeroEquipmentUtils.candidates(BagModel.instance.items, args.slot, worn?.templateId);
        this.list!.list.setData(items);
        this.emptyLabel!.node.active = items.length === 0;
    }

    /** 将当前库存格交给同一行模板显示，数量仍由背包持有。 */
    private onRender(node: Node, item: WearCandidate): void {
        this.paintRow(node, item.itemId, GlobalI18n.instance.t("heroGrowth.equip"));
    }

    /** 使用原装备评分、配置属性、品质和星级渲染预制体的固定控件。 */
    private paintRow(node: Node, itemId: number, action: string): void {
        const detail = EquipmentDetailUtils.read(itemId);
        const icon = node.getChildByName("Icon");
        const frame = node.getChildByName("Frame");
        const name = node.getChildByName("Name")?.getComponent(Label);
        const score = node.getChildByName("Score")?.getComponent(Label);
        const attrs = node.getChildByName("Attributes")?.getComponent(Label);
        const buttonNode = node.getChildByName("ActionButton");
        const button = node.getComponent(Button) ?? buttonNode?.getComponent(Button);
        const label = buttonNode?.getChildByName("Label")?.getComponent(Label);
        if (!icon || !frame || !name || !score || !attrs || !button || !label) {
            throw new Error("装备选择行缺少图标、文字或操作绑定");
        }
        const stars = node.getChildByName("Stars")?.getComponent(Label);
        if (stars) {
            stars.string = detail ? (detail.star === 6 ? "◆" : "★".repeat(detail.star)) : "";
        }
        name.string = detail?.name ?? GlobalI18n.instance.t("heroGrowth.equipmentId", itemId);
        score.string = detail ? GlobalI18n.instance.t("heroGrowth.score", LocalizedNumberUtils.formatCompact(detail.score)) : GlobalI18n.instance.t("heroGrowth.scoreMissing");
        attrs.string = detail?.attributes.map(attr => `${attr.name} +${attr.value}`).join("  ") ?? "";
        button.interactable = !!detail && !HeroEquipmentController.instance.busy;
        label.string = action;
        GlobalRes.setSprite(icon, detail?.icon ?? null);
        GlobalRes.setSprite(frame, detail ? GameAssetPathUtils.qualityFrame(detail.rarity) : null);
    }

    /** 列表选择仅提交当前库存记录 ID，由服务端做实际穿戴。 */
    private onSelect(item: WearCandidate): void {
        if (this.args) {
            HeroEquipmentController.instance.equip(this.args.heroId, item.instanceId);
        }
    }

    /** 点击当前已穿行上的卸下按钮，读取真实部位并提交。 */
    private unequip(): void {
        const args = this.args;
        if (!args) {
            return;
        }
        const hero = HeroRosterModel.instance.snapshot.heroes.find(row => row.id === args.heroId);
        const item = hero?.equipment?.items.find(row => row.slot === args.slot);
        if (item) {
            HeroEquipmentController.instance.unequip(args.heroId, item);
        }
    }

    /** 本英雄的选装成功后返回详情，等待期间只更新控件状态。 */
    private onEquipmentChanged(receipt?: { heroId: string; changed: boolean }): void {
        if (receipt?.changed && receipt.heroId === this.args?.heroId) {
            this.close();
        } else {
            this.refresh();
        }
    }
}
