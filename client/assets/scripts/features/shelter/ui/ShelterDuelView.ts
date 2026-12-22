/** 单挑准备。存储的只有当前角色的跳过偏好，战斗输入始终来自锁定槽。 */
import { _decorator, Button, Node, Sprite, sys, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterMedicineView } from "./ShelterMedicineView";
import { ShelterPortrait } from "./ShelterPortrait";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { ShelterFighter } from "../data/ShelterData";

interface DuelArgs {
    readonly bossIndex: number;
    readonly onClose: () => void;
}
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-duel",
    prefab: "bundles/module/shelter/prefabs/ShelterDuelView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterDuelView")
export class ShelterDuelView extends ShelterDialog<DuelArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([Node]) private faces: Node[] = [];
    @property([Node]) private actors: Node[] = [];
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private powers: I18nText[] = [];
    @property([I18nText]) private rates: I18nText[] = [];
    @property([Sprite]) private bars: Sprite[] = [];
    @property([I18nText]) private slotPower: I18nText[] = [];
    @property([ShelterPortrait]) private slots: ShelterPortrait[] = [];
    @property(Button) private skip!: Button;
    @property(Node) private check!: Node;
    @property(UIButton) private fight!: UIButton;
    @property(UIButton) private dispel!: UIButton;
    @property(I18nText) private prompt!: I18nText;

    private slot = 0;
    private readonly stagedIds: number[] = [];

    /** 默认选择首个存活槽。阵亡后仍允许驱散。 */
    public onOpen(): void {
        this.slot = this.state.team.find(hero => hero.hp > 0)?.slot ?? 0;
        const key = "shelter.skip." + this.state.roleId;
        this.check.active = sys.localStorage.getItem(key) === "1";
        this.onClick(this.skip, () => {
            this.check.active = !this.check.active;
            sys.localStorage.setItem(key, this.check.active ? "1" : "0");
        });
        this.slots.forEach((cell, i) => this.onClick(cell.node, () => {
            if (this.state.team[i]?.hp && !this.controller.busy) {
                this.slot = i + 1;
                this.render();
            }
        }));
        this.onClick(this.fight.node, () =>
            this.controller.challenge(this.slot, this.args!.bossIndex, this.check.active));
        this.onClick(this.dispel.node, () => {
            void GlobalUI.instance.openChild(this, ShelterMedicineView,
                { itemId: 901603, bossIndex: this.args!.bossIndex }).catch(() => {});
        });
        this.onEvent(ShelterEvent.Settled, receipt => {
            if (receipt.operation === "USE_ITEM") {
                this.close();
            }
        });
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    /** 仅在换人时替换形象，攻击者朝右，守军朝左。 */
    private stage(index: number, unit: ShelterFighter): void {
        const host = this.actors[index];
        if (this.stagedIds[index] !== unit.templateId) {
            host.destroyAllChildren();
            GlobalRes.setSprite(this.faces[index], HeroCatalog.find(unit.templateId)?.icon);
            this.stagedIds[index] = unit.templateId;
            BattleSpineService.instance.mountBattleSpine(host, String(unit.templateId), () => {}, {
                face: index === 0 ? 1 : -1, seatY: 0, scale: 0.43,
            });
        }
        this.names[index].setKey("shelter.unit", HeroCatalog.find(unit.templateId)?.name ?? "", unit.star, unit.level);
        this.powers[index].setKey(index ? "shelter.recommended" : "shelter.power", LocalizedNumberUtils.formatCompact(unit.power));
        this.rates[index].setKey("shelter.hp", unit.hp, unit.maxHp, Display.percent(unit.hpRate));
        this.bars[index].fillRange = unit.hpRate / 10000;
    }

    private render(): void {
        const boss = this.state.bosses[this.args!.bossIndex - 1];
        if (!boss.hp && !this.controller.busy) {
            this.close();
            return;
        }
        if (!this.state.team[this.slot - 1]?.hp) {
            this.slot = this.state.team.find(unit => unit.hp > 0)?.slot ?? 0;
        }
        const hero = this.state.team[this.slot - 1];
        this.faces[0].active = this.actors[0].active = !!hero;
        this.powers[0].node.active = this.rates[0].node.active = !!hero;
        if (hero) {
            this.stage(0, hero);
        } else {
            this.names[0].setKey("shelter.dead");
            this.bars[0].fillRange = 0;
        }
        this.stage(1, boss);
        this.slots.forEach((cell, index) => {
            const unit = this.state.team[index];
            cell.node.active = this.slotPower[index].node.active = !!unit;
            if (unit) {
                this.slotPower[index].setKey("shelter.power", LocalizedNumberUtils.formatCompact(unit.power));
                cell.show(unit, unit.slot === this.slot, !unit.hp);
            }
        });
        this.prompt.setKey(hero?.hp ? "shelter.pick" : "shelter.allDead");
        this.fight.setDisabled(!hero?.hp || !boss.hp || this.controller.busy);
        this.dispel.setDisabled(!boss.hp || this.controller.busy);
    }

    public onClose(): void {
        this.args?.onClose();
    }
}
