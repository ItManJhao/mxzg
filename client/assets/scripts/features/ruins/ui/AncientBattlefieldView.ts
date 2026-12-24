/** 远古战场入口。两张固定玩法卡共用主城的解锁、红点与导航，卡内产物只打开说明。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsItemSlot } from "./RuinsItemSlot";
import { RuinsSurface } from "./RuinsSurface";

const { ccclass, property } = _decorator;

/** gamerewardshow.game_type=3 的两个已开放条目，按 game_id 1、2 排列。 */
const products = [20005000, 901401, 900202, 901812, 900002, 901814];

@UIRegistry.view({
    id: "ancient-battlefield",
    prefab: "bundles/module/ruins/prefabs/AncientBattlefieldView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("AncientBattlefieldView")
export class AncientBattlefieldView extends RuinsSurface<{ backToHome: () => void }> {
    @property([Button]) private cards: Button[] = [];
    @property([Node]) private dots: Node[] = [];
    @property([I18nText]) private gates: I18nText[] = [];
    @property([RuinsItemSlot]) private prizes: RuinsItemSlot[] = [];
    @property([Sprite]) private frames: Sprite[] = [];
    @property([Sprite]) private marks: Sprite[] = [];

    /** 锁定的入口仍接受点击，由统一导航给出解锁要求。 */
    public onOpen(): void {
        this.showPage(this.args!.backToHome, () => this.render());
        this.onClick(this.cards[0], () => this.controller.openShelter());
        this.onClick(this.cards[1], () => this.controller.openRuins());
        this.prizes.forEach(slot => this.onClick(slot.node, () => slot.inspect(this)));
    }

    private render(): void {
        const { level, shelterDot, hasDot } = this.controller;
        this.gates.forEach((gate, index) => {
            const required = index ? 70 : 50;
            const locked = level < required;
            gate.setKey(locked ? "ruins.locked" : "ruins.enter", required);
            this.dots[index].active = !locked && (index ? hasDot : shelterDot);
            this.frames[index * 2].grayscale = locked;
            this.frames[index * 2 + 1].grayscale = locked;
            this.marks[index].grayscale = locked;
            for (let k = index * 3; k < index * 3 + 3; k++) {
                this.prizes[k].show({ itemId: products[k], quantity: 0 }, locked);
            }
        });
        this.marks[2].grayscale = level < 70;
    }
}
