/** 神装洗炼窗。锁定选择仅在当前弹窗暂存，已付费次数和候选均从登录或资产快照读取。 */
import { _decorator, Button, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroGodEquipmentController } from "../../hero/HeroGodEquipmentController";
import type { GodEquipmentItem, GodEquipmentModifier } from "../../hero/data/HeroUtilityData";
import { HeroGodEquipmentUtils } from "../../hero/utils/HeroGodEquipmentUtils";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { GodEquipmentImproveUtils } from "../../hero/utils/GodEquipmentImproveUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "bag-god-equipment-wash",
    prefab: "bundles/module/bag/prefabs/BagGodEquipmentWashView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BagGodEquipmentWashView")
export class BagGodEquipmentWashView extends BaseView<{ instanceId: string }> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Sprite) private frame!: Sprite;
    @property(Sprite) private icon!: Sprite;
    @property(I18nText) private itemName!: I18nText;
    @property(I18nText) private washCount!: I18nText;
    @property([Node]) private rows: Node[] = [];
    @property([Button]) private locks: Button[] = [];
    @property([Node]) private checks: Node[] = [];
    @property([I18nText]) private currentStats: I18nText[] = [];
    @property([I18nText]) private currentLevels: I18nText[] = [];
    @property([I18nText]) private newStats: I18nText[] = [];
    @property([I18nText]) private newLevels: I18nText[] = [];
    @property([I18nText]) private costs: I18nText[] = [];
    @property(I18nText) private hint!: I18nText;
    @property(Button) private washButton!: Button;
    @property(UIButton) private saveButton!: UIButton;

    private readonly locked = new Set<number>();
    private revision = -1;

    /** 先按实例绑定，再从快照恢复已锁槽和跨窗候选。 */
    public onOpen({ instanceId }: { instanceId: string }): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        const current = () => HeroRosterModel.instance.snapshot.godEquipment?.items.find(row => row.instanceId === instanceId);
        const refresh = () => {
            const item = current();
            if (!item) {
                this.close();
                return;
            }
            this.paint(item);
        };
        this.locks.forEach((button, index) => this.onClick(button, () => {
            const slot = index + 1;
            if (this.locked.has(slot)) {
                this.locked.delete(slot);
            } else {
                this.locked.add(slot);
            }
            refresh();
        }));
        this.onClick(this.washButton, () => {
            const item = current();
            if (item) {
                this.wash(item);
            }
        });
        this.onClick(this.saveButton.node, () => {
            const item = current();
            if (item?.washModifiers?.length) {
                this.save(item);
            }
        });
        this.onEvent(HeroRosterEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        refresh();
    }

    /** 只有候选版本改变才恢复服务端锁态，切换语种和无关资产推送不重置本次勾选。 */
    private paint(item: GodEquipmentItem): void {
        const revision = item.candidateRevision ?? 0;
        if (this.revision !== revision) {
            this.revision = revision;
            this.locked.clear();
            item.modifiers.forEach((modifier, index) => {
                if (modifier.locked) {
                    this.locked.add(index + 1);
                }
            });
        }
        const face = BagItemCatalog.godEquipmentFace(item);
        this.itemName.setKey("bag.god.name", face.title);
        this.washCount.setKey("bag.god.washCount", item.star, item.washNum ?? 0);
        GlobalRes.setSprite(this.frame.node, face.frame, () => this.node?.isValid);
        GlobalRes.setSprite(this.icon.node, [face.icon, face.fallback], () => this.node?.isValid);
        this.rows.forEach((row, index) => {
            const active = item.modifiers[index];
            row.active = !!active;
            if (!active) {
                return;
            }
            this.checks[index].active = this.locked.has(index + 1);
            this.showStat(item, active, this.currentStats[index], this.currentLevels[index]);
            this.showStat(item, item.washModifiers?.[index], this.newStats[index], this.newLevels[index]);
        });
        const prices = GodEquipmentImproveUtils.washCost(item, this.locked.size);
        [901814, 900001, 900002].forEach((id, index) => {
            this.costs[index].setKey("bag.god.amount", prices.find(row => row.itemId === id)?.quantity ?? 0);
        });
        const hasResult = !!item.washModifiers?.length;
        this.saveButton.setDisabled(!hasResult);
        this.hint.setKey(hasResult ? "bag.god.washReplace" : "bag.god.washHint");
    }

    /** 词条数值沿用详情页相同的语言、单位和模板配置。 */
    private showStat(item: GodEquipmentItem, modifier: GodEquipmentModifier | undefined, stat: I18nText, level: I18nText): void {
        level.node.active = !!modifier;
        if (!modifier) {
            stat.setKey("bag.god.empty");
            return;
        }
        const attributes = GodEquipmentImproveUtils.modifierAttributes(item, modifier);
        stat.setKey("bag.god.name", HeroGodEquipmentUtils.attributeText({ attributes }));
        level.setKey("bag.god.level", modifier.level);
    }

    /** 全锁时任一生效或候选词条封顶均先提示，不发送扣费请求。 */
    private wash(item: GodEquipmentItem): void {
        if (GodEquipmentImproveUtils.washCapped(item, this.locked.size)) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(i18n.text(72711) || i18n.t("heroGrowth.god.washCapped"));
            return;
        }
        HeroGodEquipmentController.instance.wash(item.instanceId, Array.from(this.locked).sort((a, b) => a - b));
    }

    /** 降级确认始终绑定预览当时的版本，不重新读取并覆盖随后到达的候选。 */
    private save(item: GodEquipmentItem): void {
        const revision = item.candidateRevision ?? 0;
        const submit = () => HeroGodEquipmentController.instance.saveWash(item.instanceId, revision);
        if (!GodEquipmentImproveUtils.downgrades(item)) {
            submit();
            return;
        }
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("bag.god.downTitle"),
            message: i18n.t("bag.god.downMessage"),
            confirmText: i18n.t("bag.god.save"),
            onConfirm: submit,
        }).catch(() => { /* 框架统一反馈打开失败。 */ });
    }

    /** 回收临时贴图和未提交的操作意图。 */
    public onClose(): void {
        this.locked.clear();
        this.revision = -1;
        GlobalRes.setSprite(this.frame.node, null);
        GlobalRes.setSprite(this.icon.node, null);
    }
}
