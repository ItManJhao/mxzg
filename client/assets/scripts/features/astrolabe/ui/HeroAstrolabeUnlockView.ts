/** 五系抽取与元素回看。只在发起操作的窗口播放结算表现，关窗中断动画。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroAstrolabeController } from "../HeroAstrolabeController";
import { HeroAstrolabeEvent } from "../utils/HeroAstrolabeEvent";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroAstrolabeDisplayUtils as Display } from "../utils/HeroAstrolabeDisplayUtils";
import { ASTROLABE } from "../data/HeroAstrolabeTable";
import { BagModel } from "../../bag/BagModel";
import type { HeroAstrolabeReceipt } from "../data/HeroAstrolabeData";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "heroAstrolabeUnlock",
    prefab: "bundles/module/astrolabe/prefabs/HeroAstrolabeUnlockView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAstrolabeUnlockView")
export class HeroAstrolabeUnlockView extends BaseView<{ onActivated?: () => void }> {
    @property(UITransform) private panel!: UITransform;
    @property(I18nText) private strategy!: I18nText;
    @property(Button) private backButton!: Button;
    @property(Button) private rulesButton!: Button;
    @property([Node]) private elements: Node[] = [];
    @property([Node]) private lines: Node[] = [];
    @property(Node) private chords!: Node;
    @property([Node]) private frames: Node[] = [];
    @property(Button) private actionButton!: Button;
    @property(I18nText) private actionText!: I18nText;
    @property(Node) private cost!: Node;
    @property(Label) private amount!: Label;
    @property(I18nText) private bonusText!: I18nText;

    private readonly controller = HeroAstrolabeController.instance;
    private submitted?: string;
    private selected = 1;
    private animating = false;

    /** 回看与首次开盘共用一张星阵，回看不显示操作区。 */
    public onBind(): void {
        this.bindPanelScale(this.panel, 0.94, 0.94);
        this.onClick(this.backButton, this.close);
        this.onClick(this.rulesButton, () => Display.openRules(this));
        this.elements.forEach((entry, i) => this.onClick(entry, () => {
            if (!this.animating) {
                this.select(i + 1);
            }
        }));
        this.onClick(this.actionButton, this.submit);
        this.onEvent(HeroAstrolabeEvent.Updated, this.render);
        this.onEvent(HeroAstrolabeEvent.Settled, this.play);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.ownListener(() => this.unscheduleAllCallbacks());
    }

    public onOpen(): void {
        this.selected = this.controller.model.state?.activeElements[0] ?? 1;
        this.render();
        this.controller.refresh();
    }

    private submit(): void {
        const state = this.controller.model.state;
        if (this.controller.busy || this.animating || !state) {
            return;
        }
        if (state.canActivate) {
            this.submitted = this.controller.activate();
        } else if (state.canDrawElement) {
            this.submitted = this.controller.drawElement();
        } else {
            GlobalUI.instance.toast(GlobalI18n.instance.t("astrolabe.lack", GlobalI18n.instance.t("708001")));
        }
    }

    /** 断线补读已开盘时直接进入主盘，不重播动画。 */
    private render(): void {
        const state = this.controller.model.state;
        if (!state) {
            this.close();
            return;
        }
        if (this.animating) {
            return;
        }
        const enter = this.args?.onActivated;
        if (state.active && enter) {
            this.close();
            enter();
            return;
        }
        const lit = (index: number) => state.activeElements.includes(index);
        this.elements.forEach((n, i) => {
            n.getChildByName("Icon")!.getComponent(Sprite)!.grayscale = !lit(i + 1);
            n.getChildByName("Border")!.getComponent(Sprite)!.grayscale = !lit(i + 1);
        });
        const path = [4, 5, 2, 1, 3, 4];
        this.lines.forEach((line, i) => line.active = lit(path[i]) && lit(path[i + 1]));
        this.strategy.setKey(state.active ? "astrolabe.overview" : "astrolabe.unlock");
        this.chords.active = !state.active;
        this.actionButton.node.active = !state.active;
        this.actionButton.node.getChildByName("RedDot")!.active = state.canDrawElement || state.canActivate;
        this.actionText.setKey(state.canActivate ? "astrolabe.activate" : "astrolabe.draw");
        this.cost.active = !state.active && !state.canActivate;
        const { itemId, quantity } = ASTROLABE.drawCost;
        this.amount.string = `${BagModel.instance.quantity(itemId)} / ${quantity}`;
        this.select(this.selected);
    }

    private select(element: number): void {
        this.selected = element;
        this.elements.forEach((n, i) => n.getChildByName("Selection")!.active = element === i + 1);
        const state = this.controller.model.state!;
        const lang = GlobalI18n.instance;
        const base = ASTROLABE.elements[element - 1].attributes.map(a => Display.attribute(a.type, a.value));
        const lines = [lang.t(`astrolabe.element${element}`) + "  " + base.join("  ")];
        if (!state.activeElements.includes(element)) {
            lines.push(lang.t("astrolabe.inactive"));
        }
        const skills = Display.summary(state, element);
        const common = Display.summary(state, 0);
        if (skills) {
            lines.push(skills);
        }
        if (common) {
            lines.push(lang.t("astrolabe.all", common));
        }
        this.bonusText.setKey("astrolabe.bonus", lines.join("\n"));
    }

    /** 转到回执指定的元素，开盘时按图集顺序连线。 */
    private play(receipt: HeroAstrolabeReceipt): void {
        if (receipt.requestId !== this.submitted) {
            return;
        }
        if (receipt.operation === "DRAW_ELEMENT") {
            const order = [1, 3, 4, 5, 2];
            const last = 15 + order.indexOf(receipt.drawnElement);
            this.animate(last + 1, 0.12, i => this.select(order[i % 5]));
        } else if (receipt.operation === "ACTIVATE") {
            this.chords.active = false;
            this.animate(this.frames.length, 0.12, i => {
                if (i > 0) {
                    this.frames[i - 1].active = false;
                }
                this.frames[i].active = true;
            });
        }
    }

    private animate(count: number, interval: number, show: (index: number) => void): void {
        this.animating = true;
        this.actionButton.node.getChildByName("RedDot")!.active = false;
        let index = 0;
        show(index++);
        this.schedule(() => {
            if (index < count) {
                show(index++);
            } else {
                this.animating = false;
                this.render();
            }
        }, interval, count - 1);
    }
}
