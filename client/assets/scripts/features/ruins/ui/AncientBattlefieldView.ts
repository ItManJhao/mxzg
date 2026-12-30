/** 远古战场入口。五张固定玩法卡共用主城的解锁、红点与导航，卡内产物只打开说明。 */
import { _decorator, Button, Node, Sprite } from "cc";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RuinsItemSlot } from "./RuinsItemSlot";
import { RuinsSurface } from "./RuinsSurface";

const { ccclass, property } = _decorator;

/** gamerewardshow.game_type=3 按入口 1、2、5、4、3 排列。时空魔塔第二格按实际关卡奖励展示铸魂神石。 */
const products = [
    [20005000, 901401, 900202],
    [901812, 900002, 901814],
    [901904, 950004, 901817, 906201],
    [902034, 900002, 900001],
    [902035, 901811, 1011003, 1021003],
];

interface AncientBattlefieldArgs {
    backToHome(): void;
    openHades(): void;
    hadesGate(): string;
    openFloating(): void;
    floatingGate(): string;
    openTimeTower(): void;
    timeTowerGate(): string;
}

@UIRegistry.view({
    id: "ancient-battlefield",
    prefab: "bundles/module/ruins/prefabs/AncientBattlefieldView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("AncientBattlefieldView")
export class AncientBattlefieldView extends RuinsSurface<AncientBattlefieldArgs> {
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
        this.onClick(this.cards[2], this.args!.openHades);
        this.onClick(this.cards[3], this.args!.openFloating);
        this.onClick(this.cards[4], this.args!.openTimeTower);
        for (const key of [GameRedDotKey.HADES, GameRedDotKey.FLOATING, GameRedDotKey.TIME_TOWER]) {
            this.ownListener(GlobalRedDot.instance.watch(key, () => this.render()));
        }
        this.prizes.forEach(slot => this.onClick(slot.node, () => slot.inspect(this)));
    }

    private render(): void {
        const { level, shelterDot, hasDot } = this.controller;
        const hades = this.args!.hadesGate();
        const floating = this.args!.floatingGate();
        const timeTower = this.args!.timeTowerGate();
        const errors = [level < 50 && "ruins.locked", level < 70 && "ruins.locked",
            hades && "hades.failure." + hades, floating && "floating.failure." + floating,
            timeTower && "timetower.failure." + timeTower];
        const reminders = [shelterDot, hasDot, GlobalRedDot.instance.isVisible(GameRedDotKey.HADES),
            GlobalRedDot.instance.isVisible(GameRedDotKey.FLOATING), GlobalRedDot.instance.isVisible(GameRedDotKey.TIME_TOWER)];
        let slot = 0;
        let frame = 0;
        this.gates.forEach((gate, index) => {
            const locked = !!errors[index];
            if (index < 2 && locked) {
                gate.setKey("ruins.locked", index === 0 ? 50 : 70);
            } else {
                gate.setKey(errors[index] || "ruins.enter");
            }
            this.dots[index].active = !locked && reminders[index];
            // 每张卡的底板、标题栏与进入按钮一起切换锁态。
            for (let i = 0; i < 3; i++) {
                this.frames[frame++].grayscale = locked;
            }
            this.marks[index >= 2 ? index + 1 : index].grayscale = locked;
            for (const itemId of products[index]) {
                this.prizes[slot++].show({ itemId, quantity: 0 }, locked);
            }
        });
        this.marks[2].grayscale = level < 70;
    }
}
