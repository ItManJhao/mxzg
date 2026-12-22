/** 药水选择窗。显示本轮余量、可选对象和实际可回复的生命值，确认后由服务端扣除。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import { ShelterEvent } from "../utils/ShelterEvent";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { ShelterPortrait } from "./ShelterPortrait";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { ShelterFighter } from "../data/ShelterData";

interface MedicineArgs {
    readonly itemId: number;
    readonly heroSlot?: number;
    readonly bossIndex?: number;
}
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-medicine",
    prefab: "bundles/module/shelter/prefabs/ShelterMedicineView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterMedicineView")
export class ShelterMedicineView extends ShelterDialog<MedicineArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([ShelterPortrait]) private slots: ShelterPortrait[] = [];
    @property(I18nText) private item!: I18nText;
    @property(I18nText) private stock!: I18nText;
    @property(I18nText) private result!: I18nText;
    @property(I18nText) private hint!: I18nText;
    @property(UIButton) private use!: UIButton;
    @property(Node) private centerLock!: Node;
    private choice = 0;

    private get healing(): boolean {
        return this.args!.itemId === 901602;
    }

    private get targets(): readonly ShelterFighter[] {
        return this.healing || !this.args!.itemId ? this.state.team : this.state.bosses;
    }

    public onOpen(): void {
        this.choice = this.args!.heroSlot ?? this.args!.bossIndex ?? this.targets.find(unit => this.available(unit))?.slot ?? 0;
        this.slots.forEach((cell, i) => this.onClick(cell.node, () => {
            const unit = this.targets[i];
            if (!this.args!.itemId || this.available(unit)) {
                this.choice = unit.slot;
                this.render();
            } else {
                GlobalUI.instance.toast(GlobalI18n.instance.t(!unit.hp ? "shelter.dead" :
                    this.healing ? "shelter.fullHp" : "shelter.center"));
            }
        }));
        this.onClick(this.use.node, () => {
            if (this.healing) {
                this.controller.useItem(901602, this.choice);
            } else {
                this.controller.useItem(901603, 0, this.choice);
            }
        });
        this.onEvent(ShelterEvent.Settled, receipt => {
            if (receipt.operation === "USE_ITEM" && !this.args!.bossIndex) {
                this.close();
            }
        });
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    private available(unit: ShelterFighter): boolean {
        return this.healing ? Display.healing(unit) > 0
            : unit.hp > 0 && (unit.slot !== 5 || !Display.centerLocked(this.state));
    }

    /** 锁队后查看各槽实时状态，查看模式不提供消耗入口。 */
    private showSquad(): void {
        this.use.node.active = false;
        this.item.setKey("shelter.squad");
        this.slots.forEach((cell, i) => {
            const unit = this.targets[i];
            cell.node.active = !!unit;
            if (unit) {
                cell.show(unit, unit.slot === this.choice, !unit.hp);
            }
        });
        const unit = this.targets[this.choice - 1];
        this.stock.setKey("shelter.unit", HeroCatalog.find(unit.templateId)?.name ?? "", unit.star, unit.level);
        this.result.setKey("shelter.squadHp", unit.hp, unit.maxHp, unit.power);
        this.hint.setKey("shelter.teamNote");
    }

    /** 中心未解锁仍展示锁定提示，不隐藏该守军。 */
    private render(): void {
        this.centerLock.active = this.args!.itemId === 901603 && Display.centerLocked(this.state);
        if (!this.args!.itemId) {
            this.showSquad();
            return;
        }
        const item = this.state.inventory.find(row => row.itemId === this.args!.itemId)!;
        const count = 5 - item.usedInRound;
        this.item.setKey(this.healing ? "shelter.heal" : "shelter.dispel");
        this.stock.setKey("shelter.stock", item.quantity, count);
        this.hint.setKey(this.healing ? "shelter.healNote" : Display.centerLocked(this.state)
            ? "shelter.center" : "shelter.dispelNote");
        this.slots.forEach((cell, i) => {
            const target = this.targets[i];
            cell.node.active = !!target;
            if (target) {
                cell.show(target, target.slot === this.choice, !this.available(target));
            }
        });
        const target = this.targets[this.choice - 1];
        if (!item.quantity || !count) {
            this.result.setKey(count ? "shelter.none" : "shelter.limit");
        } else if (!target || !this.available(target)) {
            this.result.setKey("shelter.noTarget");
        } else if (this.healing) {
            this.result.setKey("shelter.restore", this.choice, Display.healing(target));
        } else {
            this.result.setKey("shelter.remove", this.choice);
        }
        this.use.setDisabled(this.controller.busy || !item.quantity || !count || !target || !this.available(target));
    }
}
