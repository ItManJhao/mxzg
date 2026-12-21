/** 星点弹窗共用门槛与点亮交互。技能窗另持有本次五选一草稿。 */
import { _decorator, Button, Color, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroAstrolabeController } from "../HeroAstrolabeController";
import { HeroAstrolabeEvent } from "../utils/HeroAstrolabeEvent";
import { ASTROLABE } from "../data/HeroAstrolabeTable";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { HeroAstrolabeState } from "../data/HeroAstrolabeData";

const { ccclass, property } = _decorator;

@ccclass("BaseAstrolabePointView")
export abstract class BaseAstrolabePointView extends BaseView<{ nodeIndex: number }> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private indexText!: I18nText;
    @property(I18nText) private threshold!: I18nText;
    @property(I18nText) private hint!: I18nText;
    @property(UIButton) private actionButton!: UIButton;
    @property(I18nText) private actionText!: I18nText;

    private submitted?: string;
    protected readonly controller = HeroAstrolabeController.instance;
    protected skillId = 0;

    protected get point() {
        return ASTROLABE.nodes[this.args!.nodeIndex - 1];
    }

    public onBind(): void {
        this.bindPanelScale(this.panel, 0.95, 0.92);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.actionButton.node, () => {
            if (!this.controller.busy) {
                this.submitted = this.controller.light(this.point.nodeIndex, this.skillId);
            }
        });
        this.onEvent(HeroAstrolabeEvent.Updated, this.render);
        this.onEvent(HeroAstrolabeEvent.Settled, receipt => {
            if (receipt.requestId === this.submitted) {
                this.close();
            }
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
    }

    public onOpen(): void {
        this.skillId = this.point.skillIds[0] ?? 0;
        this.render();
    }

    /** 历史最高决定门槛颜色。当前阵容换成低星后，已获得的资格仍然保留。 */
    protected render(): void {
        const state = this.controller.model.state;
        if (!state?.active) {
            this.close();
            return;
        }
        const { nodeIndex, requiredStar, cost } = this.point;
        const lit = state.litNodes[nodeIndex - 1];
        const next = state.litNodes.length + 1 === nodeIndex;
        const gap = requiredStar - state.maxStar;
        this.indexText.setKey("astrolabe.index", nodeIndex);
        this.threshold.setKey("astrolabe.threshold", state.maxStar, requiredStar);
        this.threshold.getComponent(Label)!.color = gap > 0 ? new Color(174, 46, 32) : new Color(26, 105, 51);
        this.actionText.setKey(lit ? "astrolabe.lit" : cost ? "astrolabe.enable" : "astrolabe.free");
        this.actionButton.setDisabled(!next || !state.canLight || this.controller.busy);
        this.hint.node.active = !lit || !!cost;
        if (lit && cost) {
            this.skillId = lit.skillId;
            this.hint.setKey("astrolabe.locked");
        } else if (gap > 0) {
            this.hint.setKey("astrolabe.short", gap);
        } else if (!next) {
            this.hint.setKey("astrolabe.previous");
        } else if (cost && !state.canLight) {
            this.hint.setKey("astrolabe.lack", BagItemCatalog.face(cost.itemId, 1).title);
        } else {
            this.hint.node.active = false;
        }
        this.renderBenefit(state);
    }

    protected abstract renderBenefit(state: HeroAstrolabeState): void;
}
