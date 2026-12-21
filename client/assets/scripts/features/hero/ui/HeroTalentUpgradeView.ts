/** 英雄已学天赋的升级和遗忘窗口。等级与消耗以当前名册和天赋表为准，奖励交给全局发奖流程。 */
import { _decorator, Button, Color, Label, Node, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { HeroTalentArgs, HeroTalentData } from "../data/HeroTalentData";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroTalentController } from "../HeroTalentController";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroTalentEvent } from "../utils/HeroTalentEvent";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";

const { ccclass, property } = _decorator;
const ENOUGH = new Color(255, 236, 193);
const SHORT = new Color(255, 147, 104);

@UIRegistry.view({
    id: "hero-talent-upgrade",
    prefab: "bundles/module/hero/prefabs/HeroTalentUpgradeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroTalentUpgradeView")
export class HeroTalentUpgradeView extends BaseView<HeroTalentArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([Node]) private skillIcons: Node[] = [];
    @property([I18nText]) private skillNames: I18nText[] = [];
    @property([Label]) private descriptions: Label[] = [];
    @property(Node) private preview!: Node;
    @property(Node) private maximum!: Node;
    @property([Button]) private materialButtons: Button[] = [];
    @property([Node]) private materialIcons: Node[] = [];
    @property([Label]) private materialNames: Label[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property(Button) private upgradeButton!: Button;
    @property(Button) private forgetButton!: Button;
    @property(Node) private redDot!: Node;

    /** 名册和背包提交同一批数据后再刷新，遗忘回执或清槽推送均可关闭当前窗口。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.upgradeButton, this.upgrade);
        this.onClick(this.forgetButton, this.confirmForget);
        this.materialButtons.forEach((button, index) => this.onClick(button, () => this.showMaterial(index)));
        const refresh = this.createRefreshListener(this.refresh);
        this.onEvent(HeroRosterEvent.Updated, refresh);
        this.onEvent(BagEvent.BagUpdate, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.onEvent(HeroTalentEvent.Completed, result => {
            if (result.heroId === this.args!.heroId && result.slot === this.args!.slot && result.operation === "FORGET") {
                this.close();
            }
        });
        this.refresh();
    }

    private current(): HeroTalentData | undefined {
        const { heroId, slot } = this.args!;
        const hero = HeroRosterModel.instance.snapshot.heroes.find(item => item.id === heroId);
        const learned = hero && HeroTalentUtils.slot(hero, slot);
        return learned && HeroTalentUtils.get(learned.skillType, learned.level);
    }

    /** 只向天赋表查下一级，满级保留当前效果和居中的遗忘按钮。 */
    private refresh(): void {
        const row = this.current();
        if (!row) {
            this.close();
            return;
        }
        this.renderSkill(0, row);
        const next = HeroTalentUtils.get(row.skillType, row.level + 1);
        this.preview.active = !!next;
        this.maximum.active = !next;
        this.upgradeButton.node.active = !!next;
        this.redDot.active = !!next && HeroTalentUtils.canUpgrade(next);
        if (next) {
            this.renderSkill(1, next);
            this.renderMaterial(0, next.stoneItemId, next.stoneCount);
            this.renderMaterial(1, HeroTalentUtils.MANA, next.manaCost);
        }
    }

    private renderSkill(index: number, row: HeroTalentData): void {
        GlobalRes.setSprite(this.skillIcons[index], GameAssetPathUtils.skill(row.skillType + row.level - 1));
        this.skillNames[index].setKey("heroTalent.dialog.skill", HeroTalentUtils.skillName(row), row.level);
        this.descriptions[index].string = HeroTalentUtils.description(row);
    }

    private renderMaterial(index: number, itemId: number, required: number): void {
        const owned = BagModel.instance.quantity(itemId);
        GlobalRes.setSprite(this.materialIcons[index], GameAssetPathUtils.item(itemId));
        this.materialNames[index].string = BagItemCatalog.face(itemId, 1).title;
        this.amounts[index].setKey("heroTalent.dialog.amount", owned, required);
        this.amounts[index].getComponent(Label)!.color = owned >= required ? ENOUGH : SHORT;
    }

    private showMaterial(index: number): void {
        const itemId = index === 0 ? this.current()!.stoneItemId : HeroTalentUtils.MANA;
        const face = BagItemCatalog.face(itemId, 1);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 由 GlobalUI 统一提示。 */ });
    }

    private upgrade(): void {
        const row = this.current();
        const next = row && HeroTalentUtils.get(row.skillType, row.level + 1);
        const controller = HeroTalentController.instance;
        if (controller.busy || !next) {
            return;
        }
        if (!HeroTalentUtils.canUpgrade(next)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroTalent.dialog.lack"));
            return;
        }
        controller.upgrade(this.args!.heroId, this.args!.slot);
    }

    /** 确认期间若槽位或等级变动，旧报价失效，不按旧消耗发起遗忘。 */
    private confirmForget(): void {
        const row = this.current();
        const controller = HeroTalentController.instance;
        if (controller.busy || !row) {
            return;
        }
        const { heroId, slot } = this.args!;
        const lang = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: lang.t("heroTalent.dialog.forgetTitle"),
            confirmText: lang.t("heroTalent.dialog.forget"),
            message: lang.t("heroTalent.dialog.confirmForget", row.diamondCost,
                HeroTalentUtils.skillName(row), row.manaRefund.toLocaleString("en-US")),
            onConfirm: () => {
                const current = this.current();
                if (!controller.busy && current?.skillType === row.skillType && current.level === row.level) {
                    controller.forget(heroId, slot);
                }
            },
        }).catch(() => { /* 由 GlobalUI 统一提示。 */ });
    }
}
