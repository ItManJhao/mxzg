/** 圣龙鉴定投料与加速。数量、自动购买和二次确认只属于当前窗口。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { DRAGON_RULES as rules } from "../../../game/config/DragonRules.generated";
import { DragonDialog } from "./DragonDialog";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { DragonRulesUtils as Rules } from "../utils/DragonRulesUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dragon-supply",
    prefab: "bundles/module/dragon/prefabs/DragonSupplyView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DragonSupplyView")
export class DragonSupplyView extends DragonDialog<{ slot: number; speed: boolean }> {
    @property([Button]) private rows: Button[] = [];
    @property([Node]) private icons: Node[] = [];
    @property([Node]) private marks: Node[] = [];
    @property(Node) private checked!: Node;
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private details: I18nText[] = [];
    @property([I18nText]) private hints: I18nText[] = [];
    @property(I18nText) private heading!: I18nText;
    @property(I18nText) private note!: I18nText;
    @property(I18nText) private amount!: I18nText;
    @property(I18nText) private submitLabel!: I18nText;
    @property(I18nText) private buyLabel!: I18nText;
    @property(Button) private automatic!: Button;
    @property(Button) private minus!: Button;
    @property(Button) private plus!: Button;
    @property(Button) private buy!: Button;
    @property(Button) private submit!: Button;

    private index = 0;
    private number = 1;
    private autoBuy = false;

    public onOpen(): void {
        this.rows.forEach((row, index) => this.onClick(row, () => {
            this.index = index;
            this.number = 1;
            this.render();
        }));
        this.onClick(this.plus, () => this.adjust(1));
        this.onClick(this.minus, () => this.adjust(-1));
        this.onClick(this.automatic, () => {
            this.autoBuy = !this.autoBuy;
            this.render();
        });
        this.onClick(this.buy, () => {
            if (this.args!.speed) {
                this.number = this.limit;
                this.render();
            } else if (this.controller.count(900001) >= this.controller.state!.shopPrice * this.number) {
                void this.controller.buy(this.number);
            } else {
                this.warn("dragon.insufficient");
            }
        });
        this.onClick(this.submit, () => this.apply());
        this.show(() => this.render(), () => this.render());
    }

    private get row() { return rules.remains[(this.args!.speed ? 902011 : 902021) + this.index]; }

    /** 批量日购只出售破损遗物。加速包最后一包可溢出，但不能多扣整包。 */
    private get limit(): number {
        const state = this.controller.state!;
        if (!this.args!.speed) {
            return state.shopLimit - state.shopPurchased;
        }
        const slot = state.slots.find(row => row.slot === this.args!.slot);
        if (!slot) {
            return 0;
        }
        const elapsed = Math.max(0, this.controller.now - slot.startedAtSeconds);
        return Math.max(0, Math.ceil((slot.targetPoints - slot.speedPoints - elapsed * state.roomSpeed) / this.row.points));
    }

    private adjust(delta: number): void {
        this.number += delta;
        this.render();
    }

    private render(): void {
        const state = this.controller.state;
        if (!state?.open || !this.visible) {
            return;
        }
        const { speed, slot } = this.args!;
        const limit = this.limit;
        if (speed && !limit) {
            this.close();
            return;
        }
        this.number = Math.min(limit, Math.max(1, this.number));
        const count = this.controller.count;
        const pack = this.row;
        const running = state.slots.find(row => row.slot === slot);
        if (speed && running) {
            this.heading.setKey("dragon.remaining", Rules.duration(Rules.remaining(running, state.roomSpeed, this.controller.now)));
        } else {
            this.heading.setKey("dragon.daily", state.shopPurchased, state.shopLimit);
        }
        this.rows.forEach((_, index) => {
            const row = rules.remains[(speed ? 902011 : 902021) + index];
            this.marks[index].active = this.index === index;
            GlobalRes.setSprite(this.icons[index], GameAssetPathUtils.item(row.itemId));
            this.names[index].setKey("dragon.owned", BagItemCatalog.face(row.itemId, 1).title, count(row.itemId));
            this.details[index].setKey(speed ? "dragon.saveTime" : "dragon.needTime",
                Rules.duration(Math.ceil(row.points / state.roomSpeed)));
            if (speed) {
                this.hints[index].setKey("dragon.points", row.points, row.price);
            } else {
                const pity = rules.chances[row.tier].find(chance => chance.max)!;
                this.hints[index].setKey("dragon.pity", state.pity[index], pity.max);
            }
        });
        this.automatic.node.active = speed;
        this.checked.active = this.autoBuy;
        if (speed) {
            this.note.setKey("dragon.autoBuy", Rules.quote(pack.itemId, this.number, count(pack.itemId)));
        } else {
            this.note.setKey("dragon.price", state.shopPrice);
        }
        this.amount.setKey("dragon.amount", this.number);
        this.minus.interactable = this.number > 1;
        this.plus.interactable = this.number < limit;
        this.buy.interactable = limit > 0;
        this.buyLabel.setKey(speed ? "dragon.maxCount" : "dragon.buy", this.number * state.shopPrice);
        this.submit.interactable = !!slot && (speed || slot === 1 || state.privilegeEndsAtSeconds > this.controller.now);
        this.submitLabel.setKey(speed ? "dragon.speedUp" : slot ? "dragon.start" : "dragon.return");
        if (!slot) {
            this.submit.interactable = true;
        }
    }

    /** 报价和勾选状态在确认时冻结，后端再次核验。 */
    private apply(): void {
        const { slot, speed } = this.args!;
        const { itemId } = this.row;
        const owned = this.controller.count(itemId);
        if (!slot) {
            this.close();
        } else if (!speed) {
            if (owned) {
                void this.commit(this.controller.start(slot, itemId));
            } else {
                this.warn("dragon.noItem");
            }
        } else if (this.limit > 0) {
            const quantity = this.number;
            const auto = this.autoBuy;
            const price = Rules.quote(itemId, quantity, owned);
            const act = () => {
                if (this.visible && this.limit >= quantity) {
                    void this.commit(this.controller.speed(slot, itemId, quantity, auto, price));
                }
            };
            if (!price) {
                act();
            } else if (!auto) {
                this.warn("dragon.noPack");
            } else if (price > this.controller.count(900002)) {
                this.warn("dragon.insufficient");
            } else {
                const i18n = GlobalI18n.instance;
                void GlobalUI.instance.openChild(this, ConfirmView, {
                    title: i18n.t("dragon.speedUp"),
                    message: i18n.t("dragon.pay", price, quantity - owned),
                    confirmText: i18n.t("dragon.speedUp"),
                    onConfirm: act,
                }).catch(() => {});
            }
        }
    }

    private async commit(result: Promise<boolean>): Promise<void> {
        if (await result && this.visible) {
            this.close();
        }
    }

    private warn(key: string): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
