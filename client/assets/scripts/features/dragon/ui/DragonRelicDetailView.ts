/** 圣物详情。图鉴只读，背包可选数分解或升星，在槽位上则按原位升星、更换及卸下。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { DRAGON_RULES } from "../../../game/config/DragonRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { DragonDialog } from "./DragonDialog";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { DragonDetailArgs } from "../data/DragonData";
import { DragonEvent } from "../utils/DragonEvent";
import { DragonRelicUtils } from "../utils/DragonRelicUtils";
import { DragonRulesUtils } from "../utils/DragonRulesUtils";
import { DragonRelicView } from "./DragonRelicView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dragon-relic-detail",
    prefab: "bundles/module/dragon/prefabs/DragonRelicDetailView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DragonRelicDetailView")
export class DragonRelicDetailView extends DragonDialog<DragonDetailArgs> {
    @property(Sprite) private frame!: Sprite;
    @property(Sprite) private icon!: Sprite;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private stars!: I18nText;
    @property([I18nText]) private stats: I18nText[] = [];
    @property(Sprite) private skillIcon!: Sprite;
    @property(I18nText) private skillName!: I18nText;
    @property(I18nText) private feature!: I18nText;
    @property(I18nText) private description!: I18nText;
    @property(I18nText) private cost!: I18nText;
    @property(I18nText) private status!: I18nText;
    @property(UIButton) private upgrade!: UIButton;
    @property(Node) private inventory!: Node;
    @property(Button) private minus!: Button;
    @property(Button) private plus!: Button;
    @property(Button) private max!: Button;
    @property(I18nText) private quantity!: I18nText;
    @property(I18nText) private refund!: I18nText;
    @property(Button) private dismantle!: Button;
    @property(Button) private go!: Button;
    @property(Node) private worn!: Node;
    @property(I18nText) private rounds!: I18nText;
    @property(Button) private replace!: Button;
    @property(Button) private remove!: Button;
    @property(Node) private gallery!: Node;
    @property(I18nText) private discovery!: I18nText;
    @property([UIButton]) private levels: UIButton[] = [];

    private amount = 1;

    /** 按钮只发送意图，关窗不清理控制器所持回执。 */
    public onBind(): void {
        this.onClick(this.minus, () => this.updateAmount(this.amount - 1));
        this.onClick(this.plus, () => this.updateAmount(this.amount + 1));
        this.onClick(this.max, () => this.updateAmount(this.controller.count(this.args!.relicId)));
        this.onClick(this.dismantle, this.confirm);
        this.onClick(this.upgrade.node, () => this.commit(this.controller.upgrade(this.args!.slot, this.args!.relicId)));
        this.onClick(this.go, () => {
            this.close();
            GlobalEvent.instance.emit(DragonEvent.OPEN, { tab: "info" });
        });
        this.onClick(this.replace, () => {
            void GlobalUI.instance.openChild(this, DragonRelicView, { slot: this.args!.slot })
                .catch(() => { /* 框架统一提示开窗失败。 */ });
        });
        this.onClick(this.remove, () => this.commit(this.controller.equip(this.args!.slot, 0)));
        this.levels.forEach((button, index) => this.onClick(button.node, () => this.preview(index + 1)));
    }

    /** 每次打开重置分解数量。 */
    public onOpen(): void {
        this.amount = 1;
        if (this.visible) {
            this.refresh();
        } else {
            this.show(() => this.refresh());
        }
    }

    /** 图鉴内可切换同种不同星级，不改变选中背包格。 */
    private preview(star: number): void {
        const kind = DRAGON_RULES.relics[this.args!.relicId].kind;
        const rule = Object.values(DRAGON_RULES.relics).find(row => row.kind === kind && row.star === star)!;
        this.args = { relicId: rule.id, slot: 0, preview: true };
        this.refresh();
    }

    /** 现有槽被替换、卸下或背包数量清零时，不再保留旧物操作。 */
    private refresh(): void {
        if (!this.args) {
            return;
        }
        const { slot, relicId, preview } = this.args;
        const state = this.controller.state;
        if (!preview && (slot ? state?.relicIds[slot - 1] !== relicId : !this.controller.count(relicId))) {
            this.close();
            return;
        }
        const i18n = GlobalI18n.instance;
        const rule = DRAGON_RULES.relics[relicId];
        const face = BagItemCatalog.face(relicId, 1);
        GlobalRes.setSprite(this.frame.node, face.frame);
        GlobalRes.setSprite(this.icon.node, face.icon);
        this.title.setKey("dragon.relic.value", face.title);
        this.stars.setKey("dragon.relic.value", "★".repeat(rule.star));
        this.stats.forEach((text, index) => {
            const id = [220, 224, 223, 101][index];
            text.setKey("dragon.relic.stat", i18n.text(2150000 + id) ?? "", rule.ability[id]);
        });
        const skill = DragonRelicUtils.skill(relicId);
        GlobalRes.setSprite(this.skillIcon.node, skill.icon);
        this.skillName.setKey("dragon.relic.skill", skill.name, rule.star);
        this.feature.setKey("dragon.relic.value", i18n.text(rule.featureKey) ?? "");
        this.description.setKey("dragon.relic.value", skill.description);
        this.renderCosts();
        this.gallery.active = !!preview;
        this.inventory.active = !preview && !slot && this.controller.open;
        this.worn.active = !!slot;
        if (preview) {
            this.discovery.setKey(state?.collection.includes(relicId) ? "dragon.relic.discovered" : "dragon.relic.unknown");
            this.levels.forEach((button, index) => button.setDisabled(index + 1 === rule.star));
        } else if (slot) {
            this.rounds.setKey("dragon.relic.worn", slot, DragonRelicUtils.rounds(slot));
        } else {
            this.updateAmount(this.amount);
        }
    }

    /** 背包升星除材料外消耗展示的本体；一星升二星须在同一堆中预留一件。 */
    private renderCosts(): void {
        const { relicId, slot, preview } = this.args!;
        const rule = DRAGON_RULES.relics[relicId];
        const canAct = !preview && this.controller.open;
        this.upgrade.node.active = canAct && !!rule.next;
        this.status.node.active = !this.upgrade.node.active;
        this.status.setKey(!preview && !this.controller.open ? "dragon.relic.levelGate"
            : rule.next ? "dragon.relic.readOnly" : "dragon.relic.maxStar");
        if (!rule.next) {
            this.cost.setKey("dragon.relic.value", "★".repeat(rule.star));
            return;
        }
        const { count } = this.controller;
        const base = rule.iconId;
        const available = count(base) - (!preview && !slot && base === relicId ? 1 : 0);
        this.cost.setKey(!preview && !slot ? "dragon.relic.bagCost" : "dragon.relic.cost",
            available, rule.costs[base], count(902001), rule.costs[902001]);
        this.upgrade.setDisabled(!DragonRulesUtils.canUpgrade(relicId, !!slot, count));
    }

    /** 数量与预览随库存刷新，不预扣或预发资产。 */
    private updateAmount(amount: number): void {
        const id = this.args!.relicId;
        const owned = this.controller.count(id);
        this.amount = Math.max(1, Math.min(owned, amount));
        this.quantity.setKey("dragon.relic.quantity", this.amount, owned);
        this.refund.setKey("dragon.relic.refund", DRAGON_RULES.relics[id].sell * this.amount);
    }

    /** 确认界面冻结选中的数量，确认前不发送分解请求。 */
    private confirm(): void {
        const { relicId } = this.args!;
        const amount = this.amount;
        const rule = DRAGON_RULES.relics[relicId];
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("dragon.relic.dismantle"),
            message: i18n.t("dragon.relic.confirm", rule.star, DragonRelicUtils.title(relicId), amount, amount * rule.sell),
            confirmText: i18n.t("dragon.relic.dismantle"),
            onConfirm: () => this.commit(this.controller.dismantle(relicId, amount)),
        }).catch(() => { /* 框架统一提示开窗失败。 */ });
    }

    /** 成功才关闭当前详情，忽略重开后的迟到操作。 */
    private async commit(result: Promise<boolean>): Promise<void> {
        const intent = this.args;
        if (await result && this.visible && intent === this.args) {
            this.close();
        }
    }
}
