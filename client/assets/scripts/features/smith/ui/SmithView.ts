/**
 * 主城铁匠铺全屏页，按正式服组织装备、精灵、宝石和神装的选择及合成界面。
 * 静态构图和滚动位置放在预制体，服务器与统一资产提供实际报价、金币和背包；页面只保存选择草稿。
 */
import type { GodEquipmentAttribute, HeroJewelDefinition } from "../../hero/data/HeroUtilityData";
import type { SmithEquipmentRecipeData } from "../data/SmithUtilityData";
import type { SmithGodEquipmentAffixChoice, SmithOpenArgs, SmithTab } from "../data/SmithViewData";
import type { SmithGodEquipmentUpgradeReceipt, SmithSpiritCombineReceipt } from "../data/SmithModelData";
import { _decorator, Button, Color, EditBox, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BagGodEquipmentInfoView } from "../../bag/ui/BagGodEquipmentInfoView";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { EquipmentDetailUtils } from "../../bag/utils/EquipmentDetailUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { SpiritInfoView } from "../../bag/ui/SpiritInfoView";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { RulesView } from "../../common/ui/RulesView";
import { HeroGodEquipmentController } from "../../hero/HeroGodEquipmentController";
import { HeroJewelController } from "../../hero/HeroJewelController";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroGodEquipmentCatalogView } from "../../hero/ui/HeroGodEquipmentCatalogView";
import { HeroGodEquipmentCatalogUtils } from "../../hero/utils/HeroGodEquipmentCatalogUtils";
import { HeroGodEquipmentUtils } from "../../hero/utils/HeroGodEquipmentUtils";
import { HeroJewelUtils } from "../../hero/utils/HeroJewelUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { SmithController } from "../SmithController";
import { SmithModel } from "../SmithModel";
import { SmithEquipmentUtils } from "../utils/SmithEquipmentUtils";
import { SmithJewelUtils } from "../utils/SmithJewelUtils";
import { SmithUpgradeUtils } from "../utils/SmithUpgradeUtils";
import { SmithComposeView } from "./SmithComposeView";
import { SmithForgeEffect } from "./SmithForgeEffect";
import { SmithItemCell } from "./SmithItemCell";
import { SmithPickerView } from "./SmithPickerView";
import { SmithSpiritSkillView } from "./SmithSpiritSkillView";
import { HeroEvent } from "../../hero/utils/HeroEvent";
import { SmithEvent } from "../utils/SmithEvent";

export type { SmithOpenArgs, SmithTab } from "../data/SmithViewData";

/** 顶部页签顺序与预制体保持一致，配置使用 1 开始的部位或宝石属性编号。 */
const tabs: readonly SmithTab[] = ["equipment", "spirit", "jewel", "god"];
const shortageColor = new Color(255, 105, 76);
const selectedAffixColor = new Color(255, 220, 119);
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "smith",
    prefab: "bundles/module/smith/prefabs/SmithView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("SmithView")
export class SmithView extends BaseView<SmithOpenArgs> {
    /** 页面设计构图和可见区适配挂点。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 顶层页签及对应的四块展示区域。 */
    @property(UITabGroup) private workshopTabs!: UITabGroup;
    @property(UIStateSwitch) private workshopState!: UIStateSwitch;
    /** 退出铁匠铺并返回来源主城。 */
    @property(Button) private backButton: Button | null = null;
    /** 当前页签的说明按钮。 */
    @property(Button) private helpButton: Button | null = null;
    /** 顶部装备配方的需求装备格。 */
    @property(SmithItemCell) private equipmentMaterial: SmithItemCell | null = null;
    /** 顶部装备配方的目标装备格。 */
    @property(SmithItemCell) private equipmentResult: SmithItemCell | null = null;
    /** 所选配方总金币及不足颜色。 */
    @property(Label) private goldCost: Label | null = null;
    /** 单份消耗的持有数与所需数量。 */
    @property(Label) private equipmentMaterialCount: Label | null = null;
    /** 金币约束和材料约束都限制该数量输入。 */
    @property(EditBox) private equipmentInput: EditBox | null = null;
    /** 装备数量减一按钮。 */
    @property(Button) private equipmentMinus: Button | null = null;
    /** 装备数量加一按钮，达到库存或金币上限时停用。 */
    @property(Button) private equipmentPlus: Button | null = null;
    /** 按当前配方和所选数量合成。 */
    @property(Button) private equipmentForge: Button | null = null;
    /** 请求当前装备部位的一键合成预览。 */
    @property(Button) private equipmentBulk: Button | null = null;
    /** 普通装备单次合成时，播放材料到产物的三段原图动画。 */
    @property(SmithForgeEffect) private forgeEffect: SmithForgeEffect | null = null;
    /** 按策划部位切换装备配方。 */
    @property(UITabGroup) private equipmentTabs!: UITabGroup;
    /** 对应部位有材料且有金币时显示的红点。 */
    @property([Node]) private equipmentReminders: Node[] = [];
    /** 普通装备配方虚拟网格。 */
    @property(SuperScroll) private equipmentList: SuperScroll | null = null;
    /** 宝石三枚素材的原版独立格子。 */
    @property([SmithItemCell]) private jewelMaterials: SmithItemCell[] = [];
    /** 各材料槽中已持有枚数与单份消耗。 */
    @property([Label]) private jewelMaterialCounts: Label[] = [];
    /** 当前宝石合成目标。 */
    @property(SmithItemCell) private jewelResult: SmithItemCell | null = null;
    /** 宝石合成数量输入框。 */
    @property(EditBox) private jewelInput: EditBox | null = null;
    /** 宝石数量减一按钮。 */
    @property(Button) private jewelMinus: Button | null = null;
    /** 宝石数量加一按钮，达到当前库存上限时停用。 */
    @property(Button) private jewelPlus: Button | null = null;
    /** 按原来源跳转到黑市道具栏。 */
    @property(Button) private jewelSource: Button | null = null;
    /** 按当前宝石配方和所选数量合成。 */
    @property(Button) private jewelForge: Button | null = null;
    /** 预览当前宝石属性的连续合成。 */
    @property(Button) private jewelBulk: Button | null = null;
    /** 按攻击、生命、速度筛选宝石配方。 */
    @property(UITabGroup) private jewelTabs!: UITabGroup;
    /** 当前库存可合成对应属性时显示的红点。 */
    @property([Node]) private jewelReminders: Node[] = [];
    /** 宝石配方虚拟网格。 */
    @property(SuperScroll) private jewelList: SuperScroll | null = null;
    /** 本体与产物预览的两个圆形入口。 */
    @property([Button]) private spiritPick: Button[] = [];
    /** 显示已选择精灵真实图标的两个静态格子。 */
    @property([SmithItemCell]) private spiritCells: SmithItemCell[] = [];
    /** 使用背包实例的精灵网格。 */
    @property(SuperScroll) private spiritList: SuperScroll | null = null;
    /** 实际精灵库存为空时显示。 */
    @property(UIStateSwitch) private spiritStockState!: UIStateSwitch;
    @property(I18nText) private spiritEmptyText: I18nText | null = null;
    /** 显示已选素材点数与配方需求。 */
    @property(Label) private spiritSelection: Label | null = null;
    /** 显示当前配方金币，余额不足时标红。 */
    @property(Label) private spiritGoldCost: Label | null = null;
    /** 点数溢出时显示按配方预计返还的道具及数量。 */
    @property(Label) private spiritRefund: Label | null = null;
    /** 精灵素材预览进度填充，随当前草稿更新。 */
    @property(Sprite) private spiritProgress: Sprite | null = null;
    /** 精灵页右上角的玩法说明。 */
    @property(Button) private spiritGuide: Button | null = null;
    /** 保留手选，按库存快速补足素材点数。 */
    @property(Button) private spiritAuto: Button | null = null;
    /** 提交当前本体和素材的精灵升阶请求。 */
    @property(Button) private spiritForge: Button | null = null;
    /** 神装三个素材入口贴住同一个选择窗，保留 1 至 3 件真库存。 */
    @property([Button]) private godPick: Button[] = [];
    /** 三件神装素材的显示格，依次对应三个添加入口。 */
    @property([SmithItemCell]) private godCells: SmithItemCell[] = [];
    /** 选齐三件同模板素材后出现的目标星级。 */
    @property(SmithItemCell) private godResult: SmithItemCell | null = null;
    /** 两项升星耗材的图标和当前持有/需求。 */
    @property([Node]) private godCostSlots: Node[] = [];
    @property([SmithItemCell]) private godCostCells: SmithItemCell[] = [];
    @property([Label]) private godCostCounts: Label[] = [];
    /** 按原版两列排列，每件素材最多展示两条属性。 */
    @property([Button]) private godAffixButtons: Button[] = [];
    @property([Label]) private godAffixLabels: Label[] = [];
    /** 当前继承配额或普通品质说明。 */
    @property(Label) private godAttributes: Label | null = null;
    /** 未挑选材料时显示原版神装属性空态。 */
    @property(UIStateSwitch) private godSelectionState!: UIStateSwitch;
    /** 打开英雄模块现有的神装图鉴。 */
    @property(Button) private godCatalog: Button | null = null;
    /** 一键预选完整素材组，随后由玩家确认词条并提交。 */
    @property(Button) private godAuto: Button | null = null;
    @property(Button) private godForge: Button | null = null;

    /** 玩家当前的顶层页签，关页重新初始化。 */
    private tab = 0;
    /** 当前普通装备的策划部位，在此窗口期间保留。 */
    private equipmentSlot = 1;
    /** 当前宝石策划属性，在此窗口期间保留。 */
    private jewelSlot = 1;
    /** 当前普通装备配方，切换部位后取第一条。 */
    private equipment: SmithEquipmentRecipeData | undefined;
    /** 当前宝石配方，切换属性后取第一条。 */
    private jewel: HeroJewelDefinition | undefined;
    /** 当前普通装备的合成次数，切换配方使用新上限。 */
    private equipmentCount = 1;
    /** 当前宝石的合成次数，切换配方使用新上限。 */
    private jewelCount = 1;
    /** 等待某一个部位的服务端一键预览；切页或打开弹窗后清空。 */
    private previewSlot = 0;
    /** 预演目标的真实精灵实例，换页保留，关闭重置。 */
    private spiritTarget: string | null = null;
    /** 尚未消耗的精灵材料实例，随库存失效或目标变化清除。 */
    private spiritMaterials: readonly string[] = [];
    /** 神装选择窗交回的实际素材实例 ID。 */
    private godIds: readonly string[] = [];
    /** 选中词条的真实位置及顺序，改选素材时清除。 */
    private godAffixes: readonly SmithGodEquipmentAffixChoice[] = [];
    /** 保留当前页的正式导航能力，重复打开只应用新页签参数。 */
    private routeArgs?: SmithOpenArgs;
    private roleId?: string;
    private readonly refreshFromAssets = this.createRefreshListener(this.refresh);

    /** 应用路由及资源就绪后绑定所有交互，按当前库存渲染每个页签。 */
    public onOpen(args?: SmithOpenArgs): void {
        if (this.routeArgs) {
            this.routeArgs = { ...this.routeArgs, ...args };
            super.onOpen(this.routeArgs);
            if (args?.tab) {
                this.showTab(tabs.indexOf(args.tab));
            }
            return;
        }
        this.routeArgs = args ?? {};
        super.onOpen(args);
        this.verifyBindings();
        this.roleId = args?.account?.snapshot.role?.id;
        this.tab = 0;
        this.equipmentSlot = 1;
        this.jewelSlot = 1;
        this.previewSlot = 0;
        this.clearUpgradeDrafts();
        this.onClick(this.backButton!, () => this.args?.backToCity ? this.args.backToCity() : this.close());
        this.onClick(this.helpButton!, this.showHelp);
        this.bindTabs(this.workshopTabs, key => this.showTab(tabs.indexOf(key as SmithTab)));
        this.bindTabs(this.equipmentTabs, key => this.chooseEquipmentSlot(Number(key)));
        this.bindTabs(this.jewelTabs, key => this.chooseJewelSlot(Number(key)));
        this.onClick(this.equipmentMinus!, () => this.setEquipmentCount(this.equipmentCount - 1));
        this.onClick(this.equipmentPlus!, () => this.setEquipmentCount(this.equipmentCount + 1));
        this.onClick(this.equipmentForge!, this.forgeEquipment);
        this.onClick(this.equipmentBulk!, this.requestBulkEquipment);
        this.onClick(this.jewelMinus!, () => this.setJewelCount(this.jewelCount - 1));
        this.onClick(this.jewelPlus!, () => this.setJewelCount(this.jewelCount + 1));
        this.onClick(this.jewelForge!, this.forgeJewel);
        this.onClick(this.jewelBulk!, this.previewJewelBulk);
        this.onClick(this.jewelSource!, this.openJewelSource);
        this.onClick(this.spiritPick[0], this.chooseSpirit);
        this.onClick(this.spiritPick[1], this.describeSpiritResult);
        this.onClick(this.spiritAuto!, this.addSpiritMaterials);
        this.onClick(this.spiritGuide!, () => void GlobalUI.instance.openChild(this, SmithSpiritSkillView).catch(() => {}));
        this.onClick(this.spiritForge!, this.combineSpirit);
        this.godPick.forEach(button => this.onClick(button, this.chooseGodEquipment));
        this.godAffixButtons.forEach((button, index) => this.onClick(button, () => this.toggleGodAffix(index)));
        this.onClick(this.godAuto!, this.autoGodEquipment);
        this.onClick(this.godForge!, this.upgradeGodEquipment);
        this.onClick(this.godCatalog!, () => void GlobalUI.instance.openChild(this, HeroGodEquipmentCatalogView).catch(() => {}));
        this.listenInput(this.equipmentInput!, () => this.setEquipmentCount(this.inputValue(this.equipmentInput!)));
        this.listenInput(this.jewelInput!, () => this.setJewelCount(this.inputValue(this.jewelInput!)));
        this.onEvent(BagEvent.BagUpdate, this.refreshFromAssets);
        this.onEvent(HeroRosterEvent.Updated, this.refreshFromAssets);
        this.onEvent(HeroEvent.JewelUpdated, this.refreshFromAssets);
        this.onEvent(SmithEvent.Updated, this.onSmithUpdated);
        this.onEvent(SmithEvent.SpiritCombined, this.onSpiritCombined);
        this.onEvent(SmithEvent.GodEquipmentUpgraded, this.onGodEquipmentUpgraded);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        if (args?.account) {
            this.ownListener(args.account.subscribe(state => {
                if (this.roleId !== state.role?.id) {
                    this.clearUpgradeDrafts();
                    this.roleId = state.role?.id;
                    if (this.tab === 2) {
                        this.showTab(0);
                        return;
                    }
                }
                this.refreshFromAssets();
            }));
        }
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, this.fitFullScreenPanel.bind(this)));
        this.chooseEquipmentSlot(1);
        this.chooseJewelSlot(1);
        this.showTab(args?.tab ? tabs.indexOf(args.tab) : 0);
    }

    /** 同页重复点击保留原刷新行为，关页解除选中和重复点击监听。 */
    private bindTabs(group: UITabGroup, onSelect: (key: string) => void): void {
        this.ownListener(group.onChange(onSelect));
        group.onReselect = onSelect;
        this.ownListener(() => { group.onReselect = undefined; });
    }

    /** 离页取消未提交的装备演出并丢弃界面草稿。 */
    public onClose(): void {
        this.forgeEffect?.cancel();
        this.routeArgs = undefined;
        this.roleId = undefined;
        this.clearUpgradeDrafts();
    }

    /** 身份变化、关窗和首次进页都从空升阶草稿开始。 */
    private clearUpgradeDrafts(): void {
        this.spiritTarget = null;
        this.spiritMaterials = [];
        this.godIds = [];
        this.godAffixes = [];
    }

    /** 对齐根节点并按设计宽高等比缩放页面。 */
    private fitFullScreenPanel(): void {
        const area = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(area.width / panel.width, area.height / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** Prefab 缺项时在开页处报告具体失效字段。 */
    private verifyBindings(): void {
        const required = { panel: this.panel, backButton: this.backButton, helpButton: this.helpButton,
            workshopTabs: this.workshopTabs, workshopState: this.workshopState, equipmentMaterial: this.equipmentMaterial,
            equipmentResult: this.equipmentResult, goldCost: this.goldCost, equipmentMaterialCount: this.equipmentMaterialCount,
            equipmentInput: this.equipmentInput, equipmentMinus: this.equipmentMinus, equipmentPlus: this.equipmentPlus,
            equipmentForge: this.equipmentForge, equipmentBulk: this.equipmentBulk, equipmentList: this.equipmentList,
            forgeEffect: this.forgeEffect,
            jewelResult: this.jewelResult, jewelInput: this.jewelInput, jewelMinus: this.jewelMinus, jewelPlus: this.jewelPlus,
            jewelSource: this.jewelSource, jewelForge: this.jewelForge, jewelBulk: this.jewelBulk, jewelList: this.jewelList,
            equipmentTabs: this.equipmentTabs, jewelTabs: this.jewelTabs,
            spiritList: this.spiritList, spiritStockState: this.spiritStockState, spiritEmptyText: this.spiritEmptyText, spiritSelection: this.spiritSelection,
            spiritGuide: this.spiritGuide, spiritAuto: this.spiritAuto, spiritForge: this.spiritForge,
            spiritGoldCost: this.spiritGoldCost, spiritProgress: this.spiritProgress, spiritRefund: this.spiritRefund,
            godAttributes: this.godAttributes, godSelectionState: this.godSelectionState, godResult: this.godResult,
            godAuto: this.godAuto, godForge: this.godForge, godCatalog: this.godCatalog };
        const missing = Object.entries(required).find(([, reference]) => !reference);
        if (missing || this.jewelMaterials.length !== 3
            || this.spiritPick.length !== 2 || this.spiritCells.length !== 2 || this.godPick.length !== 3 || this.godCells.length !== 3
            || this.godCostSlots.length !== 2 || this.godCostCells.length !== 2 || this.godCostCounts.length !== 2
            || this.godAffixButtons.length !== 6 || this.godAffixLabels.length !== 6) {
            throw new Error(`SmithView.prefab 绑定缺失：${missing?.[0] ?? "tabs/materialSlots"}`);
        }
    }

    /** 结束输入后一次应用数量，防止输入半截数字时重绘键盘字段。 */
    private listenInput(field: EditBox, callback: () => void): void {
        const target = field.node;
        target.on(EditBox.EventType.EDITING_DID_ENDED, callback, this);
        this.ownListener(() => {
            if (target.isValid) {
                target.off(EditBox.EventType.EDITING_DID_ENDED, callback, this);
            }
        });
    }

    /** 接受正整数文本，其他值归到一次。 */
    private inputValue(field: EditBox): number {
        const text = field.string.trim();
        return /^\d+$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : 1;
    }

    /** 切签与重连后的快照刷新使用相同门槛。 */
    private tabGate(index: number): string | null {
        if (index === 2) {
            return SmithJewelUtils.combineGate(this.args?.account?.snapshot.role?.level ?? 0);
        }
        return index === 3 ? HeroGodEquipmentController.instance.gate() : null;
    }

    /** 被锁定时保持原页签和配方选择。 */
    private showTab(index: number): void {
        const gate = this.tabGate(index);
        if (gate) {
            this.workshopTabs.select(tabs[this.tab], false);
            this.refresh();
            GlobalUI.instance.toast(gate);
            return;
        }
        if (this.tab !== index) {
            if (this.tab === 2) {
                GlobalUI.instance.closeChildren(this);
            }
            this.previewSlot = 0;
        }
        this.tab = index;
        this.workshopTabs.select(tabs[index], false);
        this.workshopState.setState(tabs[index]);
        this.refresh();
    }

    /** 只重绘当前可见区域，资产事件和购买按钮共用同一状态投影。 */
    private refresh(): void {
        const gate = this.tabGate(this.tab);
        if (gate || (this.tab === 2 && this.roleId !== this.args?.account?.snapshot.role?.id)) {
            if (this.tab === 2 && gate && this.roleId === this.args?.account?.snapshot.role?.id) {
                GlobalUI.instance.toast(gate);
            }
            this.showTab(0);
            return;
        }
        switch (this.tab) {
            case 0: this.paintEquipment(); break;
            case 1: this.paintSpirits(); break;
            case 2: this.paintJewels(); break;
            case 3: this.paintGodEquipment(); break;
        }
    }

    /** 按职业装备部位选择首个配方，恢复初始滚动。 */
    private chooseEquipmentSlot(slot: number): void {
        if (this.forgeEffect!.playing) {
            this.equipmentTabs.select(String(this.equipmentSlot), false);
            return;
        }
        this.equipmentTabs.select(String(slot), false);
        this.equipmentSlot = slot;
        this.previewSlot = 0;
        this.selectEquipment(SmithEquipmentUtils.recipes(slot)[0]);
        this.equipmentList!.toStart();
    }

    /** 记录所选普通配方，初次选择显示现有资源允许的最大份数。 */
    private selectEquipment(recipe: SmithEquipmentRecipeData | undefined): void {
        if (this.forgeEffect!.playing) {
            return;
        }
        this.equipment = recipe;
        this.equipmentCount = Math.max(1, recipe ? this.equipmentMaximum(recipe) : 0);
        if (this.tab === 0) {
            this.paintEquipment();
        }
    }

    /** 以真实角色钱包、背包和请求状态重绘装备配方与全部部位的红点。 */
    private paintEquipment(): void {
        const selected = this.equipment;
        this.equipmentReminders.forEach((node, index) => {
            node.active = SmithEquipmentUtils.recipes(index + 1).some(row => this.equipmentMaximum(row) > 0);
        });
        this.equipmentList!.list.setData(SmithEquipmentUtils.recipes(this.equipmentSlot), (node, row) => {
            node.getComponent(SmithItemCell)!.show({ itemId: row.itemId, quantity: 0,
                selected: selected?.itemId === row.itemId, ready: this.equipmentMaximum(row) > 0 },
            () => this.selectEquipment(row));
        });
        this.equipmentMaterial!.show(selected ? {itemId: selected.materialId, quantity: 0} : null,
            selected ? () => this.describeItem(selected.materialId) : undefined);
        this.equipmentResult!.show(selected ? {itemId: selected.itemId, quantity: 0} : null,
            selected ? () => this.describeItem(selected.itemId) : undefined);
        const held = selected ? BagModel.instance.quantity(selected.materialId) : 0;
        this.equipmentMaterialCount!.string = selected ? `${held}/${selected.materialCount}` : "";
        this.equipmentMaterialCount!.color = selected && held < selected.materialCount ? new Color(255, 105, 76) : Color.WHITE;
        this.setEquipmentCount(this.equipmentCount);
        this.equipmentBulk!.interactable = !SmithController.instance.busy && !this.forgeEffect!.playing;
    }

    /** 显示最新余额限制、所选份数与总价，单次提交仍由服务器复核。 */
    private setEquipmentCount(count: number): void {
        const recipe = this.equipment;
        const maximum = recipe ? this.equipmentMaximum(recipe) : 0;
        this.equipmentCount = Math.max(1, Math.min(maximum, count));
        const gold = (recipe?.goldCost ?? 0) * this.equipmentCount;
        this.goldCost!.string = LocalizedNumberUtils.formatCompact(gold);
        this.goldCost!.color = gold > this.gold() ? new Color(255, 105, 76) : Color.WHITE;
        this.equipmentInput!.string = String(this.equipmentCount);
        const playing = this.forgeEffect!.playing;
        this.equipmentInput!.enabled = !playing;
        this.equipmentMinus!.interactable = !playing && this.equipmentCount > 1;
        this.equipmentPlus!.interactable = !playing && this.equipmentCount < maximum;
        this.equipmentForge!.interactable = !!recipe && !playing && !SmithController.instance.busy;
    }

    /** 从统一账号读取普通金币，失败或退出时界面额度为零。 */
    private gold(): number {
        return this.args?.account?.snapshot.role?.gold ?? 0;
    }

    /** 同一套数量计算供按钮、列表红点和输入框共用。 */
    private equipmentMaximum(recipe: SmithEquipmentRecipeData): number {
        return SmithEquipmentUtils.maximum(recipe, BagModel.instance.quantity(recipe.materialId), this.gold());
    }

    /** 冻结所见配方及数量，原版演出结束后才提交这次操作。 */
    private forgeEquipment(): void {
        if (this.forgeEffect!.playing || SmithController.instance.busy) {
            return;
        }
        const recipe = this.equipment;
        this.setEquipmentCount(this.inputValue(this.equipmentInput!));
        if (!recipe || this.equipmentMaximum(recipe) < this.equipmentCount) {
            const materials = recipe ? BagModel.instance.quantity(recipe.materialId) : 0;
            GlobalUI.instance.toast(GlobalI18n.instance.t(recipe && materials >= recipe.materialCount ? "smith.goldInsufficient" : "smith.materialsInsufficient"));
            return;
        }
        const count = this.equipmentCount;
        this.forgeEffect!.play(() => {
            SmithController.instance.forge(recipe.itemId, count);
            this.refresh();
        });
        this.refresh();
    }

    /** 仅向服务器请求当前部位的一键报价。 */
    private requestBulkEquipment(): void {
        this.previewSlot = this.equipmentSlot;
        SmithController.instance.previewAll(this.equipmentSlot);
    }

    /** 只为仍然选择的部位打开权威预览，按报价的资产版本提交。 */
    private onSmithUpdated(): void {
        this.refresh();
        const preview = SmithModel.instance.preview;
        if (!this.previewSlot || !preview || this.tab !== 0 || preview.slot !== this.previewSlot) {
            return;
        }
        this.previewSlot = 0;
        if (!preview.rewards.length) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.noEquipmentToForge"));
            return;
        }
        void GlobalUI.instance.openChild(this, SmithComposeView, {
            goldCost: preview.goldCost, rewards: preview.rewards,
            confirm: () => SmithController.instance.forgeAll(preview.slot, preview.assetRevision),
        }).catch(() => {});
    }

    /** 选择宝石属性，加载该类第一档配方。 */
    private chooseJewelSlot(slot: number): void {
        this.jewelTabs.select(String(slot), false);
        this.jewelSlot = slot;
        this.selectJewel(SmithJewelUtils.recipes(slot)[0]);
        this.jewelList!.toStart();
    }

    /** 选中宝石配方，新的配方默认使用库存容许的最大数量。 */
    private selectJewel(recipe: HeroJewelDefinition | undefined): void {
        this.jewel = recipe;
        this.jewelCount = Math.max(1, recipe ? this.jewelMaximum(recipe) : 0);
        if (this.tab === 2) {
            this.paintJewels();
        }
    }

    /** 法阵显示三枚素材和产物的裸图标，素材槽角标逐个分配当前库存。 */
    private paintJewels(): void {
        const selected = this.jewel;
        const materials = selected ? SmithJewelUtils.materials(selected, BagModel.instance.items) : [];
        this.jewelMaterials.forEach((cell, index) => {
            const material = materials[index];
            cell.show(material ? { itemId: material.itemId, quantity: 0, plainIcon: true } : null,
                material ? () => this.describeItem(material.itemId) : undefined);
            this.jewelMaterialCounts[index].string = material ? `${material.available}/${material.quantity}` : "";
            this.jewelMaterialCounts[index].color = material && material.available < material.quantity
                ? Color.RED : Color.WHITE;
        });
        this.jewelResult!.show(selected ? { itemId: selected.itemId, quantity: 0, plainIcon: true } : null,
            selected ? () => this.describeItem(selected.itemId) : undefined);
        this.jewelReminders.forEach((node, index) => {
            node.active = SmithJewelUtils.recipes(index + 1).some(row => this.jewelMaximum(row) > 0);
        });
        this.jewelList!.list.setData(SmithJewelUtils.recipes(this.jewelSlot), (node, row) => {
            node.getComponent(SmithItemCell)!.show({itemId: row.itemId, quantity: 0, stars: row.star,
                selected: row.itemId === selected?.itemId, ready: this.jewelMaximum(row) > 0 }, () => this.selectJewel(row));
        });
        this.setJewelCount(this.jewelCount);
    }

    /** 按英雄宝石模块的真实配方与同一背包快照限制所选次数。 */
    private jewelMaximum(recipe: HeroJewelDefinition): number {
        return HeroJewelUtils.combineLimit(recipe.itemId, BagModel.instance.items);
    }

    /** 应用宝石输入数，复用现有宝石控制器的请求中状态。 */
    private setJewelCount(count: number): void {
        const maximum = this.jewel ? this.jewelMaximum(this.jewel) : 0;
        this.jewelCount = Math.max(1, Math.min(maximum, count));
        this.jewelInput!.string = String(this.jewelCount);
        this.jewelMinus!.interactable = this.jewelCount > 1;
        this.jewelPlus!.interactable = this.jewelCount < maximum;
        this.jewelForge!.interactable = !!this.jewel && !HeroJewelController.instance.busy;
        this.jewelBulk!.interactable = !HeroJewelController.instance.busy;
    }

    /** 旧确认窗不能用新角色的材料提交。等级变化时提示并退回装备页。 */
    private canCombine(roleId = this.roleId): boolean {
        if (this.tab !== 2 || !roleId || roleId !== this.args?.account?.snapshot.role?.id) {
            return false;
        }
        const gate = this.tabGate(2);
        if (gate) {
            GlobalUI.instance.toast(gate);
            this.showTab(0);
            return false;
        }
        return true;
    }

    /** 合成宝石复用已具持久幂等和资产同步的模块。 */
    private forgeJewel(): void {
        if (!this.canCombine()) {
            return;
        }
        this.setJewelCount(this.inputValue(this.jewelInput!));
        if (!this.jewel || this.jewelMaximum(this.jewel) < this.jewelCount) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.materialsInsufficient"));
            return;
        }
        HeroJewelController.instance.combine(this.jewel.itemId, this.jewelCount);
    }

    /** 预览本属性的原版连锁净产物，确认时附带已同步的权威版本。 */
    private previewJewelBulk(): void {
        if (!this.canCombine()) {
            return;
        }
        const roleId = this.roleId;
        const slot = this.jewelSlot;
        const version = SmithController.instance.assetRevision;
        const rewards = SmithJewelUtils.preview(slot, BagModel.instance.items);
        if (!rewards.length) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.noJewelsToForge"));
            return;
        }
        void GlobalUI.instance.openChild(this, SmithComposeView, {
            rewards,
            confirm: () => {
                if (this.canCombine(roleId)) {
                    HeroJewelController.instance.combineAll(slot, version);
                }
            },
        }).catch(() => {});
    }

    /** 原版宝石来源指向黑市道具货架，沿现有主城业务入口进入。 */
    private openJewelSource(): void {
        this.args?.openFeature?.("main_black_market");
    }

    /** 从同一个背包快照投影材料和点数，提交时也重读本体的实时模板。 */
    private currentSpiritSelection() {
        return SmithUpgradeUtils.spiritSelection(BagModel.instance.snapshot.spiritItems,
            ProjectConfigStore.instance.getConfig(GlobalConfig.SpiritDisplay), this.spiritTarget, this.spiritMaterials);
    }

    /** 本体存在时只列出合格素材，空草稿时可直接从背包列表选择本体。 */
    private paintSpirits(): void {
        const selection = this.currentSpiritSelection();
        const { base, recipe, choices, materials, points } = selection;
        const i18n = GlobalI18n.instance;
        this.spiritTarget = base?.instanceId ?? null;
        this.spiritMaterials = materials.map(item => item.instanceId);
        const inventory = base ? choices : BagModel.instance.snapshot.spiritItems;
        const need = recipe?.combineNeedPoints ?? 0;
        const cost = recipe?.combineGoldCost ?? 0;
        const busy = SmithController.instance.busy;
        const previewIds = [base?.itemId, recipe?.combineTarget];
        this.spiritCells.forEach((cell, index) => {
            const itemId = previewIds[index];
            cell.node.active = !!itemId;
            cell.show(itemId ? { itemId, quantity: 0, plainIcon: true } : null,
                index === 0 ? () => this.chooseSpirit() : () => this.describeSpiritResult());
        });
        this.spiritEmptyText!.setKey(base ? "smith.materialsInsufficient" : "smith.noSpirits");
        this.spiritStockState.setState(inventory.length ? "available" : "empty");
        this.spiritSelection!.string = this.formatRatio(points, need);
        this.spiritProgress!.fillRange = need ? Math.min(points / need, 1) : 0;
        this.spiritGoldCost!.string = LocalizedNumberUtils.formatCompact(cost);
        this.spiritGoldCost!.color = cost > this.gold() ? shortageColor : Color.WHITE;
        const overflow = Math.max(0, points - need);
        const refundItemId = ProjectConfigStore.instance.getFile(GlobalConfig.SpiritDisplay).refundItemId;
        this.spiritRefund!.string = overflow ? i18n.t("smith.spiritRefundPreview", BagItemCatalog.face(refundItemId, 0).title,
            LocalizedNumberUtils.formatCompact(overflow)) : "";
        this.spiritAuto!.interactable = !busy;
        this.spiritForge!.interactable = !busy;
        const selected = new Set(this.spiritMaterials);
        this.spiritList!.list.setData(inventory, (node, item) => {
            node.getComponent(SmithItemCell)!.show({ itemId: item.itemId, quantity: 0,
                selected: selected.has(item.instanceId) }, () => {
                if (busy || SmithController.instance.busy) {
                    return;
                }
                if (base) {
                    this.toggleSpiritMaterial(item.instanceId);
                } else if (ProjectConfigStore.instance.getConfig(GlobalConfig.SpiritDisplay, item.itemId)?.combineTarget) {
                    this.setSpiritBase(item.instanceId);
                } else {
                    GlobalUI.instance.toast(i18n.t("smith.spiritMaxRank"));
                }
            });
        });
    }

    /** 最高阶仍显示在本体选取窗，点选时说明封顶原因。 */
    private chooseSpirit(): void {
        if (SmithController.instance.busy) {
            return;
        }
        void GlobalUI.instance.openChild(this, SmithPickerView, {
            limit: 1, selected: this.spiritTarget ? [this.spiritTarget] : [],
            candidates: () => BagModel.instance.snapshot.spiritItems.map(item => ({
                instanceId: item.instanceId, itemId: item.itemId, quantity: 0,
                blockedKey: ProjectConfigStore.instance.getConfig(GlobalConfig.SpiritDisplay, item.itemId)?.combineTarget
                    ? undefined : "smith.spiritMaxRank",
            })),
            confirm: ids => this.setSpiritBase(ids[0] ?? null),
        }).catch(() => {});
    }

    /** 换本体时清空原素材，重绘后列表只展示新配方素材。 */
    private setSpiritBase(id: string | null): void {
        if (this.spiritTarget !== id) {
            this.spiritTarget = id;
            this.spiritMaterials = [];
        }
        this.paintSpirits();
        this.spiritList!.toStart();
    }

    /** 预览目标阶可能出现的特性和值，技能数量按目标阶配置展示。 */
    private describeSpiritResult(): void {
        const config = ProjectConfigStore.instance;
        const next = config.getConfig(GlobalConfig.SpiritDisplay, this.currentSpiritSelection().recipe?.combineTarget ?? 0);
        if (!next) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const item = BagItemCatalog.face(next.idx, 1);
        const traits = next.abilities.map(ability => {
            const name = i18n.text(2150000 + ability.attributeId) ?? String(ability.attributeId);
            return name + " +" + String(ability.value);
        });
        const description = [i18n.t("smith.spiritTraitPreview"), ...traits,
            i18n.t("smith.spiritSkillSlots", next.skillMaximum), item.body].filter(Boolean).join("\n");
        void GlobalUI.instance.openChild(this, RulesView, { title: item.title, message: description }).catch(() => {});
    }

    /** 保留手选素材，自动补点时优先使用高点数素材。 */
    private addSpiritMaterials(): void {
        const selection = this.currentSpiritSelection();
        if (!selection.base || !selection.recipe?.combineTarget) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.selectSpiritFirst"));
            return;
        }
        this.spiritMaterials = SmithUpgradeUtils.addSpiritMaterials(selection);
        this.paintSpirits();
        if (this.currentSpiritSelection().points < selection.recipe.combineNeedPoints) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.spiritPointsShort"));
        }
    }

    /** 点击同一个候选可撤回，点数溢出在提交前显示返还预览。 */
    private toggleSpiritMaterial(instanceId: string): void {
        if (this.spiritMaterials.includes(instanceId)) {
            this.spiritMaterials = this.spiritMaterials.filter(id => id !== instanceId);
        } else {
            this.spiritMaterials = [...this.spiritMaterials, instanceId];
        }
        this.paintSpirits();
    }

    /** 确认时校验草稿并附带实时本体模板，服务器重算消耗和结果。 */
    private combineSpirit(): void {
        const { base, recipe, materials, points } = this.currentSpiritSelection();
        const i18n = GlobalI18n.instance;
        if (!base || !recipe?.combineTarget) {
            GlobalUI.instance.toast(i18n.t("smith.selectSpiritFirst"));
        } else if (points < recipe.combineNeedPoints) {
            GlobalUI.instance.toast(i18n.t("smith.spiritPointsShort"));
        } else if (this.gold() < recipe.combineGoldCost) {
            GlobalUI.instance.toast(i18n.t("smith.goldInsufficient"));
        } else {
            SmithController.instance.combineSpirit(base.instanceId, materials.map(item => item.instanceId), base.itemId);
        }
    }

    /** 只用成交回执展示实发技能和返还，清空本体避免误合成刚升阶的实例。 */
    private onSpiritCombined(receipt: SmithSpiritCombineReceipt): void {
        this.spiritTarget = null;
        this.spiritMaterials = [];
        this.refresh();
        for (const refund of receipt.refunded) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("smith.spiritRefunded", BagItemCatalog.face(refund.itemId, 0).title,
                LocalizedNumberUtils.formatCompact(refund.quantity)));
        }
        void GlobalUI.instance.openChild(this, SpiritInfoView, { result: receipt.result }).catch(() => {});
    }

    /** 选材、自动选材和确认共同排除已穿戴、五星及缺少合成目标的模板。 */
    private godCandidates() {
        return SmithUpgradeUtils.godCandidates(HeroRosterModel.instance.snapshot.godEquipment?.items ?? [],
            HeroGodEquipmentCatalogUtils.read()?.upgrade);
    }

    private godSelection() {
        return SmithUpgradeUtils.godSelection(this.godCandidates(), HeroGodEquipmentCatalogUtils.read()?.upgrade, this.godIds);
    }

    /** 投影真实素材、目标、两类消耗和可选词条，库存异步移除时同步丢弃对应草稿。 */
    private paintGodEquipment(): void {
        const { materials, recipe, next, quota, affixes } = this.godSelection();
        const i18n = GlobalI18n.instance;
        const busy = SmithController.instance.busy;
        this.godIds = materials.map(item => item.instanceId);
        this.godAffixes = this.godAffixes.filter(chosen => affixes.some(row => row.type === chosen.type
            && row.position === chosen.position && row.sourceInstanceId === chosen.sourceInstanceId));
        this.godCells.forEach((cell, index) => {
            const item = materials[index];
            cell.node.active = !!item;
            cell.show(item ? { itemId: item.templateId, quantity: 0, stars: item.star } : null, () => this.chooseGodEquipment());
        });
        const result = materials.length === 3 ? next : undefined;
        this.godResult!.node.active = !!result;
        this.godResult!.show(result ? { itemId: result.templateId, quantity: 0, stars: result.star } : null,
            () => this.describeGodEquipmentResult());
        this.godCostCells.forEach((cell, index) => {
            const cost = recipe?.upStarCost[index];
            const counter = this.godCostCounts[index];
            this.godCostSlots[index].active = !!cost;
            cell.show(cost ? { itemId: cost.itemId, quantity: 0, plainIcon: true } : null,
                cost ? () => this.describeItem(cost.itemId) : undefined);
            if (cost) {
                const held = BagModel.instance.quantity(cost.itemId);
                counter.string = this.formatRatio(held, cost.quantity);
                counter.color = held < cost.quantity ? shortageColor : Color.WHITE;
            }
        });
        this.godSelectionState.setState(materials.length ? "selected" : "empty");
        this.godAttributes!.string = quota > 0
            ? i18n.t("smith.godAffixCount", this.godAffixes.length, quota) : i18n.t("smith.godNoAffixes");
        this.godAffixButtons.forEach((button, index) => {
            const row = affixes[index];
            button.node.active = !!row;
            button.interactable = !busy;
            if (row) {
                const order = this.godAffixOrder(row);
                const before = HeroGodEquipmentUtils.attributeText({ attributes: row.before });
                const after = HeroGodEquipmentUtils.attributeText({ attributes: row.after });
                const marker = order > 0 ? "✓" + order + " " : "";
                this.godAffixLabels[index].string = marker + "#" + row.materialIndex + " " + before + " →\n" + after;
                this.godAffixLabels[index].color = order > 0 ? selectedAffixColor : Color.WHITE;
            }
        });
        this.godAuto!.interactable = this.godForge!.interactable = !busy;
    }

    /** 神装列表按原图鉴套装筛选，并只允许确认同模板的独立实例。 */
    private chooseGodEquipment(): void {
        if (SmithController.instance.busy) {
            return;
        }
        const definitions = HeroGodEquipmentCatalogUtils.read()?.upgrade.definitions ?? [];
        const groups = new Map(definitions.map(row => [row.templateId, row.setType]));
        const categories = [0, ...Array.from(new Set(groups.values()))].map(group => ({
            group, title: group === 0 ? "" : HeroGodEquipmentCatalogUtils.setName(group),
        }));
        void GlobalUI.instance.openChild(this, SmithPickerView, {
            limit: 3, selected: this.godIds, categories, sameTemplate: true,
            candidates: () => this.godCandidates().map(item => ({
                instanceId: item.instanceId, itemId: item.templateId, quantity: 0, stars: item.star,
                group: groups.get(item.templateId),
            })),
            confirm: ids => this.setGodMaterials(ids),
        }).catch(() => {});
    }

    /** 自动选材按原模板顺序选完整组，部分组保留并明确提示仍缺件。 */
    private autoGodEquipment(): void {
        const ids = SmithUpgradeUtils.autoGodMaterials(this.godCandidates());
        this.setGodMaterials(ids);
        const i18n = GlobalI18n.instance;
        if (!ids.length) {
            GlobalUI.instance.toast(i18n.t("smith.godNoMaterials"));
        } else if (ids.length < 3) {
            GlobalUI.instance.toast(i18n.t("smith.godAutoPartial", ids.length));
        }
    }

    /** 重选素材时清空原词条，确认原选择则保留草稿。 */
    private setGodMaterials(ids: readonly string[]): void {
        if (ids.length !== this.godIds.length || ids.some((id, index) => id !== this.godIds[index])) {
            this.godIds = ids;
            this.godAffixes = [];
        }
        this.paintGodEquipment();
    }

    /** 词条位置与来源共同定义同一个候选，继承顺序就是玩家的点选顺序。 */
    private godAffixOrder(row: SmithGodEquipmentAffixChoice): number {
        return this.godAffixes.findIndex(item => item.sourceInstanceId === row.sourceInstanceId
            && item.position === row.position) + 1;
    }

    /** 可取消已选词条，尚未选中的候选须满足类型唯一和品质配额。 */
    private toggleGodAffix(index: number): void {
        const { affixes, quota } = this.godSelection();
        const row = affixes[index];
        if (!row || SmithController.instance.busy) {
            return;
        }
        const order = this.godAffixOrder(row);
        const i18n = GlobalI18n.instance;
        if (order > 0) {
            this.godAffixes = this.godAffixes.filter((_, index) => index !== order - 1);
        } else if (this.godAffixes.some(item => item.type === row.type)) {
            GlobalUI.instance.toast(i18n.t("smith.godAffixDuplicate"));
        } else if (this.godAffixes.length >= quota) {
            GlobalUI.instance.toast(i18n.t("smith.godAffixRequired", quota));
        } else {
            this.godAffixes = [...this.godAffixes, row];
        }
        this.paintGodEquipment();
    }

    /** 仅选满三件时展示目标主属性和选中词条在目标星级的数值。 */
    private describeGodEquipmentResult(): void {
        const { materials, next } = this.godSelection();
        if (materials.length === 3 && next) {
            const modifierAttributes: GodEquipmentAttribute[] = [];
            for (const row of this.godAffixes) {
                modifierAttributes.push(...row.after);
            }
            void GlobalUI.instance.openChild(this, BagGodEquipmentInfoView, { preview: {
                templateId: next.templateId, star: next.star, quality: next.quality, attributes: next.attributes,
                modifierAttributes,
            } }).catch(() => {});
        }
    }

    /** 素材、门槛、配额和余额通过后提交，资产快照独立于结果弹窗。 */
    private upgradeGodEquipment(): void {
        const gate = HeroGodEquipmentController.instance.gate();
        if (gate) {
            GlobalUI.instance.toast(gate);
            return;
        }
        this.paintGodEquipment();
        const { materials, recipe, next, quota } = this.godSelection();
        const i18n = GlobalI18n.instance;
        if (!recipe || !next || materials.length !== 3) {
            GlobalUI.instance.toast(i18n.t("smith.godNeedThree"));
        } else if (this.godAffixes.length !== quota) {
            GlobalUI.instance.toast(i18n.t("smith.godAffixRequired", quota));
        } else if (recipe.upStarCost.some(cost => BagModel.instance.quantity(cost.itemId) < cost.quantity)) {
            GlobalUI.instance.toast(i18n.t("smith.godCostInsufficient"));
        } else {
            SmithController.instance.upgradeGodEquipment(this.godIds, this.godAffixes);
        }
    }

    /** 新神装仅从回执打开只读详情，清除本次选择。 */
    private onGodEquipmentUpgraded(receipt: SmithGodEquipmentUpgradeReceipt): void {
        this.godIds = [];
        this.godAffixes = [];
        this.refresh();
        void GlobalUI.instance.openChild(this, BagGodEquipmentInfoView, { result: receipt.result }).catch(() => {});
    }

    private formatRatio(held: number, required: number): string {
        return LocalizedNumberUtils.formatCompact(held) + "/" + LocalizedNumberUtils.formatCompact(required);
    }

    /** 道具说明沿用背包描述，普通装备附上原配置的属性和评分。 */
    private describeItem(itemId: number): void {
        const item = BagItemCatalog.face(itemId, BagModel.instance.quantity(itemId));
        const detail = ProjectConfigStore.instance.getConfig(GlobalConfig.EquipmentType, itemId) ? EquipmentDetailUtils.read(itemId) : null;
        if (detail) {
            const message = [GlobalI18n.instance.t("smith.score", detail.score), ...detail.attributes.map(attr => `${attr.name} ${attr.value}`),
                detail.description].filter(Boolean).join("\n");
            void GlobalUI.instance.openChild(this, RulesView, {title: item.title, message}).catch(() => {});
            return;
        }
        void GlobalUI.instance.openChild(this, BagInfoView, {source: "description", face: item}).catch(() => {});
    }

    /** 分页说明展示对应真实规则与当前可用范围。 */
    private showHelp(): void {
        const i18n = GlobalI18n.instance;
        const tab = tabs[this.tab];
        void GlobalUI.instance.openChild(this, RulesView, {
            title: i18n.t("smith." + tab + ".rulesTitle"),
            message: i18n.t("smith." + tab + ".rulesBody"),
        }).catch(() => {});
    }
}
