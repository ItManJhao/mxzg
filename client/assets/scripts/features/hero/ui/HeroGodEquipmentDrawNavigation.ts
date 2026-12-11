/**
 * 英雄神装页和背包详情共用的探宝入口。
 * 只读显示当前真实库存报价，确认后由神装控制器提交扣费。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BagModel } from "../../bag/BagModel";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GodEquipmentDrawPrice } from "../data/HeroUtilityData";
import type { HeroGrowthChoice } from "../data/HeroViewData";
import { HeroGodEquipmentController } from "../HeroGodEquipmentController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroGodEquipmentUtils } from "../utils/HeroGodEquipmentUtils";
import { HeroGrowthPickerView } from "./HeroGrowthPickerView";

const i18n = GlobalI18n.instance;

export class HeroGodEquipmentDrawNavigation {
    private constructor() {}

    /** 复用培养选择窗显示单次与十次的当前费用，点击后沿用原扣费确认。 */
    public static open(owner: BaseView, isCurrent = () => true): void {
        const gate = HeroGodEquipmentController.instance.gate();
        if (gate) {
            GlobalUI.instance.toast(gate);
            return;
        }
        void GlobalUI.instance.openChild(owner, HeroGrowthPickerView, {
            title: i18n.t("hero.detail.divineTreasure"),
            empty: i18n.t("hero.growth.godPriceSync"),
            choices: () => {
                const choices: HeroGrowthChoice[] = [];
                for (const count of [1, 10] as const) {
                    const price = this.divineDrawPrice(count);
                    if (price) {
                        choices.push({
                            key: String(count),
                            title: count === 1 ? i18n.t("hero.growth.godHuntOne") : i18n.t("hero.growth.godHuntTen"),
                            caption: this.divineDrawCostText(price),
                            price: this.divineDrawButton(price),
                            icon: BagItemCatalog.face(price.ticket, 1).icon,
                            action: i18n.t("hero.growth.godHunt"),
                        });
                    }
                }
                return choices;
            },
            choose: key => {
                this.drawDivine(owner, isCurrent, key === "10" ? 10 : 1);
                return true;
            },
        }).catch(() => { /* 框架统一处理开窗失败。 */ });
    }

    /** 探宝按真实免费次数或价格确认，钻石报价封顶由服务端复核。 */
    private static drawDivine(owner: BaseView, isCurrent: () => boolean, count: 1 | 10): void {
        if (!isCurrent()) {
            return;
        }
        const controller = HeroGodEquipmentController.instance;
        const gate = controller.gate();
        if (gate) {
            GlobalUI.instance.toast(gate);
            return;
        }
        if (controller.busy) {
            return;
        }
        const price = this.divineDrawPrice(count);
        if (!price) {
            GlobalUI.instance.toast(i18n.t("hero.growth.godPriceSync"));
            return;
        }
        if (price.quantity === 0 && price.diamonds === 0) {
            controller.draw(count, 0);
            return;
        }
        const cost = this.divineDrawCostText(price);
        void GlobalUI.instance.openChild(owner, ConfirmView, {
            title: i18n.t("hero.detail.divineTreasure"),
            message: i18n.t("hero.growth.godDrawConfirm", cost, count),
            onConfirm: () => {
                if (isCurrent()) {
                    controller.draw(count, price.diamonds);
                }
            },
        }).catch(() => { /* 框架统一处理开窗失败。 */ });
    }

    /** 从现有快照按实际库存计算当前报价。 */
    private static divineDrawPrice(count: 1 | 10): GodEquipmentDrawPrice | null {
        const state = HeroRosterModel.instance.snapshot.godEquipment;
        const offer = state && HeroGodEquipmentUtils.drawPrice(count, 0, state);
        return state && offer
            ? HeroGodEquipmentUtils.drawPrice(count, BagModel.instance.quantity(offer.ticket), state)
            : null;
    }

    /** 价签只投影显示状态，选中后仍按最新库存重新报价并确认实际扣费。 */
    private static divineDrawButton(price: GodEquipmentDrawPrice): NonNullable<HeroGrowthChoice["price"]> {
        const amount = price.diamonds || price.quantity;
        if (amount === 0) {
            return { kind: "free" };
        }
        const itemId = price.diamonds > 0 ? 900002 : price.ticket;
        return {
            kind: "currency", itemId, amount,
            amountText: LocalizedNumberUtils.formatCompact(amount),
            affordable: BagModel.instance.quantity(itemId) >= amount,
        };
    }

    /** 显示实际使用的免费次数、钻石或探宝券。 */
    private static divineDrawCostText(price: GodEquipmentDrawPrice): string {
        if (price.diamonds > 0) {
            return i18n.t("hero.growth.diamonds", LocalizedNumberUtils.formatCompact(price.diamonds));
        }
        return price.quantity > 0 ? `${BagItemCatalog.face(price.ticket, 1).title} ×${LocalizedNumberUtils.formatCompact(price.quantity)}` : i18n.t("commonUi.free");
    }
}
