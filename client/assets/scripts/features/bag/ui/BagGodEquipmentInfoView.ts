/**
 * 神装详情展示主属性、套装和实际随机词条，背包传实例 ID，铁匠铺传结算结果或只读产物预览。
 * 背包和已穿神装均可查看洗炼，只有背包实例可出售。铁匠铺预览不绑定操作。
 */
import { _decorator, Button, Label, Layout, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroGodEquipmentController } from "../../hero/HeroGodEquipmentController";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import type { GodEquipmentAttribute } from "../../hero/data/HeroUtilityData";
import { HeroGodEquipmentCatalogUtils } from "../../hero/utils/HeroGodEquipmentCatalogUtils";
import { HeroGodEquipmentUtils } from "../../hero/utils/HeroGodEquipmentUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import type { BagGodEquipmentInfoArgs } from "../data/BagViewData";
import { BagGodEquipmentRecycleView } from "./BagGodEquipmentRecycleView";
import { BagGodEquipmentWashView } from "./BagGodEquipmentWashView";
import { BagItemCatalog } from "../utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "bag-god-equipment-info",
    prefab: "bundles/module/bag/prefabs/BagGodEquipmentInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BagGodEquipmentInfoView")
export class BagGodEquipmentInfoView extends BaseView<BagGodEquipmentInfoArgs> {
    @property(UITransform) panel: UITransform | null = null;
    @property(Sprite) frame: Sprite | null = null;
    @property(Sprite) icon: Sprite | null = null;
    @property(Label) itemName: Label | null = null;
    @property(Label) stars: Label | null = null;
    @property(Label) mainAttributes: Label | null = null;
    @property(Label) setBonuses: Label | null = null;
    @property(Label) modifierAttributes: Label | null = null;
    @property(Node) actionArea: Node | null = null;
    @property(Button) equipButton: Button | null = null;
    @property(Button) upgradeButton: Button | null = null;
    @property(Node) improveArea!: Node;
    @property(Button) washButton!: Button;
    @property(Sprite) washBackground!: Sprite;
    @property(Button) sellButton!: Button;
    @property(Button) replaceButton!: Button;
    @property(Button) closeButton: Button | null = null;

    /** 显示代次负责忽略已经切换或关窗的旧图片。 */
    private paintVersion = 0;

    /** 库存模式只读重新同步的实例，预览和回执模式不绑定操作。 */
    public onOpen(args?: BagGodEquipmentInfoArgs): void {
        if (!args) {
            throw new Error("神装详情缺少实例或预览");
        }
        this.args = args;
        this.refresh();
    }

    /** 同类详情连续选中时让现有监听读取最新参数，避免多次绑定。 */
    public onBind(): void {
        this.bindPanelScale(this.panel!, 0.95, 0.95);
        this.onClick(this.closeButton!, () => this.close());
        this.onClick(this.equipButton!, () => this.navigate("onEquip"));
        this.onClick(this.upgradeButton!, () => this.navigate("onUpgrade"));
        this.onClick(this.washButton, this.wash);
        this.onClick(this.sellButton, this.sell);
        this.onClick(this.replaceButton, () => {
            const args = this.args;
            if (args && "instanceId" in args && args.onReplace) {
                this.close();
                args.onReplace();
            }
        });
        this.onEvent(HeroRosterEvent.Updated, () => {
            if (this.args && "instanceId" in this.args) {
                this.refresh();
            }
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
    }

    /** 快照变化时拒绝将原背包实例误作已穿装备或相反。 */
    private current() {
        const args = this.args;
        return args && "instanceId" in args
            ? HeroRosterModel.instance.snapshot.godEquipment?.items.find(row =>
                row.instanceId === args.instanceId && row.heroId === args.heroId)
            : undefined;
    }

    /** 普通品质保留可点击的灰态说明，穿戴与背包都从同一实例进入洗炼。 */
    private wash(): void {
        const item = this.current();
        if (!item) {
            return;
        }
        const gate = HeroGodEquipmentController.instance.gate();
        if (gate || !item.modifiers.length) {
            GlobalUI.instance.toast(gate || GlobalI18n.instance.t("heroGrowth.god.washUnavailable"));
            return;
        }
        void GlobalUI.instance.openChild(this, BagGodEquipmentWashView, { instanceId: item.instanceId })
            .catch(() => { /* 框架统一反馈打开失败。 */ });
    }

    /** 单件出售允许 5 星，已穿戴装备没有出售入口。 */
    private sell(): void {
        const item = this.current();
        if (item && !item.heroId) {
            void GlobalUI.instance.openChild(this, BagGodEquipmentRecycleView, { items: [item], batch: false })
                .catch(() => { /* 框架统一反馈打开失败。 */ });
        }
    }

    /** 目标页接纳打开请求后关闭详情。 */
    private navigate(action: "onEquip" | "onUpgrade"): void {
        const args = this.args;
        if (args && "instanceId" in args && args[action]?.()) {
            this.close();
        }
    }

    /** 基础属性与正式词条按同模板配置分开显示，避免把服务端汇总属性重复算入。 */
    private refresh(): void {
        const args = this.args;
        if (!args) {
            return;
        }
        const preview = "preview" in args ? args.preview : undefined;
        const item = "instanceId" in args
            ? this.current()
            : "result" in args ? args.result : undefined;
        const shown = preview ?? item;
        if (!shown) {
            this.close();
            return;
        }
        const catalog = HeroGodEquipmentCatalogUtils.read()?.upgrade;
        const definition = catalog?.definitions.find(row => row.templateId === shown.templateId);
        const baseAttributes = preview?.attributes ?? definition?.attributes ?? shown.attributes;
        const modifiers = preview ? this.attributeLines(preview.modifierAttributes)
            : item?.modifiers.map(ref => {
                const rule = catalog?.modifiers.find(row => row.slot === item.slot && row.star === item.star
                    && row.type === ref.type && row.level === ref.level);
                return rule ? this.attributeLines(rule.attributes) : "—";
            }).join("\n") ?? "";
        const i18n = GlobalI18n.instance;
        const face = BagItemCatalog.godEquipmentFace(shown);
        const version = ++this.paintVersion;
        const current = () => version === this.paintVersion && !!this.node?.isValid;
        this.itemName!.string = face.title;
        this.stars!.string = i18n.t("hero.growth.stars", shown.star);
        this.mainAttributes!.string = this.attributeLines(baseAttributes);
        this.setBonuses!.string = definition
            ? HeroGodEquipmentCatalogUtils.describe({ ...definition, attributes: [] }) : "—";
        this.modifierAttributes!.string = modifiers || i18n.t("bag.god.noModifiers");
        this.equipButton!.node.active = "instanceId" in args && !!args.onEquip;
        this.upgradeButton!.node.active = "instanceId" in args && !!args.onUpgrade && !!definition?.combineTarget;
        this.actionArea!.active = this.equipButton!.node.active || this.upgradeButton!.node.active;
        this.improveArea.active = "instanceId" in args;
        this.washBackground.grayscale = !item?.modifiers.length;
        this.sellButton.node.active = !item?.heroId;
        this.replaceButton.node.active = "instanceId" in args && !!args.onReplace;
        this.panel!.node.getComponent(Layout)!.updateLayout();
        this.fitPanelScale(this.panel!, 0.95, 0.95);
        GlobalRes.setSprite(this.frame!.node, face.frame, current);
        GlobalRes.setSprite(this.icon!.node, [face.icon, face.fallback], current);
    }

    /** 每条真实属性用与英雄页相同的语言名、数值和单位。 */
    private attributeLines(attributes: readonly GodEquipmentAttribute[]): string {
        return attributes.map(attribute => HeroGodEquipmentUtils.attributeText({ attributes: [attribute] })).join("\n");
    }

    /** 关闭详情后撤回旧图片。 */
    public onClose(): void {
        this.paintVersion++;
        GlobalRes.setSprite(this.frame?.node ?? null, null);
        GlobalRes.setSprite(this.icon?.node ?? null, null);
        this.args = undefined;
    }
}
