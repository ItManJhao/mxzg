/**
 * 精灵详情展示真实基础属性和全部技能，库存由背包持有，结算结果由铁匠铺传入。
 * Prefab 按可见技能槽和操作区自动排版；关窗后释放图片与订阅。
 */
import { _decorator, Button, Label, Layout, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../BagModel";
import type { SpiritInfoArgs } from "../data/BagViewData";
import { BagEvent } from "../utils/BagEvent";
import { BagItemCatalog } from "../utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "spirit-info",
    prefab: "bundles/module/bag/prefabs/SpiritInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SpiritInfoView")
export class SpiritInfoView extends BaseView<SpiritInfoArgs> {
    @property(Node) panel: Node | null = null;
    @property(Sprite) icon: Sprite | null = null;
    @property(Label) nameLabel: Label | null = null;
    @property(Label) attributeName: Label | null = null;
    @property(Label) attributeValue: Label | null = null;
    @property(Sprite) attributeIcon: Sprite | null = null;
    @property(Node) skillSection: Node | null = null;
    @property([Node]) skillRows: Node[] = [];
    @property([Label]) skillNames: Label[] = [];
    @property([Label]) skillDescriptions: Label[] = [];
    @property([Sprite]) skillIcons: Sprite[] = [];
    @property(Node) noSkills: Node | null = null;
    @property(Node) actionArea: Node | null = null;
    @property(Button) closeButton: Button | null = null;
    @property(Button) sourceButton: Button | null = null;
    @property(Button) combineButton: Button | null = null;
    @property(Button) rebirthButton: Button | null = null;
    @property(Button) decomposeButton: Button | null = null;
    @property(Button) equipButton: Button | null = null;

    /** 记录赋图代次，防止快速更新或关闭后出现旧图。 */
    private paintVersion = 0;

    /** 库存详情随背包快照更新；结算详情独立展示真实回执。 */
    public onOpen(args?: SpiritInfoArgs): void {
        if (!args) {
            throw new Error("精灵详情缺少实例或回执");
        }
        this.args = args;
        this.refresh();
    }

    /** 同一弹窗换实例时只替换参数，按钮和订阅每个实例只登记一次。 */
    public onBind(): void {
        this.onEvent(BagEvent.BagUpdate, () => {
            if (this.args && "key" in this.args) {
                this.refresh();
            }
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        this.bindPanelScale(this.panel!.getComponent(UITransform)!, 0.95, 0.95);
        const actions: [Button | null, () => void][] = [
            [this.closeButton, () => this.close()],
            [this.combineButton, () => {
                const args = this.args;
                if (args && "key" in args && args.onCombine?.()) {
                    this.close();
                }
            }],
            [this.sourceButton, () => this.showNotice("bag.noSpiritSource")],
            [this.rebirthButton, () => this.showNotice("bag.noSpiritRebirth")],
            [this.decomposeButton, () => this.showNotice("bag.noSpiritDismantle")],
            [this.equipButton, () => this.showNotice("bag.noSpiritEquip")],
        ];
        for (const [button, action] of actions) {
            if (button) {
                this.onClick(button, action);
            }
        }
    }

    /** 按实例重新读取特性和技能，完全隐藏不存在的技能槽并收缩详情面板。 */
    private refresh(): void {
        const args = this.args;
        const inventory = args && "key" in args;
        const spirit = inventory
            ? BagModel.instance.snapshot.spiritItems.find(row => "spirit:" + row.instanceId === args.key)
            : args && "result" in args ? args.result : undefined;
        if (!spirit) {
            this.close();
            return;
        }
        const detail = BagItemCatalog.spiritDetail(spirit);
        const version = ++this.paintVersion;
        const current = () => version === this.paintVersion && !!this.node?.isValid;
        this.nameLabel!.string = detail.face.title;
        this.attributeName!.string = detail.attributeName;
        this.attributeValue!.string = detail.attributeValue;
        this.noSkills!.active = detail.skills.length === 0;
        this.actionArea!.active = !!inventory;
        this.sourceButton!.node.active = !!inventory;
        this.combineButton!.node.active = !!(inventory && args.onCombine);
        this.combineButton!.interactable = detail.canCombine;
        for (const [index, row] of this.skillRows.entries()) {
            const skill = detail.skills[index];
            row.active = !!skill;
            this.skillNames[index].string = skill ? BagItemCatalog.spiritSkillTitle(skill) : "";
            this.skillDescriptions[index].string = skill?.description ?? "";
            GlobalRes.setSprite(this.skillIcons[index].node, skill?.icon ?? null, current);
        }
        this.skillSection!.getComponent(Layout)!.updateLayout();
        this.panel!.getComponent(Layout)!.updateLayout();
        this.fitPanelScale(this.panel!.getComponent(UITransform)!, 0.95, 0.95);
        GlobalRes.setSprite(this.icon?.node ?? null, [detail.face.icon, detail.face.fallback], current);
        GlobalRes.setSprite(this.attributeIcon?.node ?? null, detail.attributeIcon, current);
    }

    /** 现有未开放操作沿用当前语言的状态提示。 */
    private showNotice(key: string): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }

    /** 结束显示期后撤回在途图标，库存和结算数据留在各自所有者。 */
    public onClose(): void {
        this.paintVersion++;
        GlobalRes.setSprite(this.icon?.node ?? null, null);
        GlobalRes.setSprite(this.attributeIcon?.node ?? null, null);
        for (const icon of this.skillIcons ?? []) {
            GlobalRes.setSprite(icon?.node ?? null, null);
        }
        this.args = undefined;
    }
}
