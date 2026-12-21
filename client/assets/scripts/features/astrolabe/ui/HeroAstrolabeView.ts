/** 星盘两页复用十五颗星和十四条连线，按已点亮快照绘制，材料返还由全局奖励窗处理。 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from "cc";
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
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroAstrolabeNodeView } from "./HeroAstrolabeNodeView";
import { HeroAstrolabeSkillView } from "./HeroAstrolabeSkillView";
import { HeroAstrolabeUnlockView } from "./HeroAstrolabeUnlockView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "heroAstrolabe",
    prefab: "bundles/module/astrolabe/prefabs/HeroAstrolabeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAstrolabeView")
export class HeroAstrolabeView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(Sprite) private background!: Sprite;
    @property([SpriteFrame]) private backgrounds: SpriteFrame[] = [];
    @property([SpriteFrame]) private skillIcons: SpriteFrame[] = [];
    @property(Button) private backButton!: Button;
    @property(Button) private rulesButton!: Button;
    @property(Button) private overviewButton!: Button;
    @property(Button) private resetButton!: Button;
    @property(Button) private leftButton!: Button;
    @property(Button) private rightButton!: Button;
    @property(Button) private lightButton!: Button;
    @property(I18nText) private peakText!: I18nText;
    @property(I18nText) private currentText!: I18nText;
    @property([Node]) private stars: Node[] = [];
    @property([Node]) private lines: Node[] = [];

    private readonly controller = HeroAstrolabeController.instance;
    private page = 1;
    private submitted?: string;
    private freeOnly = false;

    public onBind(): void {
        this.bindPanelScale(this.panel, 0.94, 0.94);
        this.onClick(this.backButton, this.close);
        this.onClick(this.rulesButton, () => Display.openRules(this));
        this.onClick(this.overviewButton, () => {
            void GlobalUI.instance.openChild(this, HeroAstrolabeUnlockView, {}).catch(() => {});
        });
        this.onClick(this.resetButton, this.confirmReset);
        this.onClick(this.leftButton, () => this.showPage(1));
        this.onClick(this.rightButton, () => this.showPage(2));
        this.stars.forEach((star, i) => this.onClick(star, () => this.openPoint(Display.nodeIndex(this.page, i + 1))));
        this.onClick(this.lightButton, () => this.openPoint(this.controller.model.state!.litNodes.length + 1));
        this.onEvent(HeroAstrolabeEvent.Updated, this.render);
        this.onEvent(HeroAstrolabeEvent.Settled, receipt => {
            if (receipt.operation === "RESET" && receipt.requestId === this.submitted) {
                this.page = 1;
                if (this.freeOnly) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("astrolabe.done"));
                }
            }
        });
        this.ownListener(() => this.unscheduleAllCallbacks());
    }

    public onOpen(): void {
        this.showPage((this.controller.model.state?.litNodes.length ?? 0) >= 15 ? 2 : 1);
        this.controller.refresh();
    }

    private showPage(page: number): void {
        this.page = page;
        this.render();
    }

    private openPoint(nodeIndex: number): void {
        const view = ASTROLABE.nodes[nodeIndex - 1].cost ? HeroAstrolabeSkillView : HeroAstrolabeNodeView;
        void GlobalUI.instance.openChild(this, view, { nodeIndex }).catch(() => {});
    }

    /** 普通点重置无退料，记录提交前的技能消耗，用于区分无奖窗的成功提示。 */
    private confirmReset(): void {
        const state = this.controller.model.state!;
        const lang = GlobalI18n.instance;
        if (!state.litNodes.length) {
            GlobalUI.instance.toast(lang.t("astrolabe.none"));
            return;
        }
        const { itemId, quantity } = ASTROLABE.resetCost;
        const owned = BagModel.instance.quantity(itemId);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: lang.t("astrolabe.reset"),
            message: lang.t("astrolabe.confirm", lang.t("708004"), quantity, owned),
            onConfirm: () => {
                this.freeOnly = !state.litNodes.some(node => node.skillId > 0);
                this.submitted = this.controller.resetNodes();
            },
        }).catch(() => {});
    }

    /** 当前总星只供对照。翻页提示与待点星都跟随服务端 canLight。 */
    private render(): void {
        const state = this.controller.model.state;
        if (!state?.active) {
            this.close();
            return;
        }
        this.unscheduleAllCallbacks();
        this.background.spriteFrame = this.backgrounds[this.page - 1];
        this.peakText.setKey("astrolabe.peak", state.maxStar);
        this.currentText.setKey("astrolabe.current", state.currentMainStar);
        this.leftButton.node.active = this.page === 2;
        this.rightButton.node.active = this.page === 1;
        this.leftButton.node.getChildByName("RedDot")!.active = Display.pageHint(state, 1);
        this.rightButton.node.getChildByName("RedDot")!.active = Display.pageHint(state, 2);
        const next = state.litNodes.length + 1;
        this.lightButton.node.active = this.page === Math.ceil(next / 15);
        this.lightButton.node.getChildByName("RedDot")!.active = state.canLight;
        this.lines.forEach((line, i) => line.active = Display.nodeIndex(this.page, i + 2) < next);
        this.stars.forEach((star, i) => {
            const index = Display.nodeIndex(this.page, i + 1);
            const point = ASTROLABE.nodes[index - 1];
            const lit = state.litNodes[index - 1];
            if (point.cost) {
                const skill = star.getChildByName("Skill")!;
                const icon = skill.getComponent(Sprite)!;
                icon.spriteFrame = this.skillIcons[(lit?.skillId ?? point.skillIds[0]) - 1];
                icon.grayscale = !lit;
                skill.getChildByName("Border")!.getComponent(Sprite)!.grayscale = !lit;
            } else {
                star.getChildByName("Star")!.getComponent(Sprite)!.grayscale = !lit;
            }
            star.getChildByName("Threshold")!.getComponent(Label)!.string = `${point.requiredStar}★`;
            star.getChildByName("RedDot")!.active = index === next && state.canLight;
            this.pulse(star, index === next, point.cost ? 1.32 : 0.72);
        });
    }

    /** 只为待点亮的星位保留一组定时器，两道光圈交替扩散。 */
    private pulse(star: Node, active: boolean, size: number): void {
        const rings = [star.getChildByName("PulseA")!, star.getChildByName("PulseB")!];
        rings.forEach(node => node.active = active);
        if (!active) {
            return;
        }
        const fades = rings.map(node => node.getComponent(UIOpacity)!);
        let time = 0;
        const update = (dt: number) => {
            time += dt;
            rings.forEach((node, i) => {
                const phase = ((time + i) % 2) / 2;
                const radius = size * (0.75 + 0.7 * phase);
                node.setScale(radius, radius, 1);
                fades[i].opacity = Math.round(210 * (1 - phase));
            });
        };
        update(0);
        this.schedule(update, 1 / 30);
    }
}
