/** 召唤祈愿窗口。元素选择与倒计时只在窗口显示期间存在，支付交由应用装配。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { CommerceDisplayUtils } from "../../commerce/utils/CommerceDisplayUtils";
import { CommerceEvent } from "../../commerce/utils/CommerceEvent";
import { RulesView } from "../../common/ui/RulesView";
import type { HeroPrayerViewArgs } from "../data/HeroPrayerData";
import { HeroPrayerController } from "../HeroPrayerController";
import { HeroPrayerEvent } from "../utils/HeroPrayerEvent";
import { HeroPrayerUtils } from "../utils/HeroPrayerUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-prayer",
    prefab: "bundles/module/hero/prefabs/HeroPrayerView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroPrayerView")
export class HeroPrayerView extends BaseView<HeroPrayerViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private rulesButton!: Button;
    @property(Sprite) private pointsFill!: Sprite;
    @property(Label) private pointsLabel!: Label;
    @property(UITabGroup) private elements!: UITabGroup;
    @property(Button) private primaryButton!: Button;
    @property(I18nText) private primaryLabel!: I18nText;
    @property(Node) private exchangeFace!: Node;
    @property(I18nText) private countdown!: I18nText;

    private readonly controller = HeroPrayerController.instance;

    /** 首次打开默认火系，状态与目录分别由各自的认证通道校准。 */
    public onOpen(args: HeroPrayerViewArgs): void {
        this.bindPanelScale(this.panel, 0.95, 0.91);
        this.elements.select("1", false);
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.rulesButton, () => {
            void GlobalUI.instance.openChild(this, RulesView, {
                title: GlobalI18n.instance.t("heroPrayer.title"),
                message: HeroPrayerUtils.rules(),
            }).catch(() => {});
        });
        this.onClick(this.primaryButton, () => this.submit());
        this.onEvent(HeroPrayerEvent.Changed, this.render);
        this.onEvent(CommerceEvent.Updated, this.render);
        this.onEvent(CommerceEvent.SandboxReady, () => args.openSandbox(this));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.schedule(this.updateTime, 1);
        this.ownListener(() => this.unschedule(this.updateTime));
        this.controller.status();
        args.ensureQuote();
        args.openSandbox(this);
        this.render();
    }

    public onClose(): void {
        this.controller.closeWindow();
    }

    private submit(): void {
        const model = this.controller.model;
        const state = model.state;
        if (!state || this.controller.busy) {
            return;
        }
        if (!state.active) {
            this.args!.buy(state.orderPending);
        } else if (model.remaining < 0) {
            this.controller.status();
        } else if (!model.ready) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroPrayer.missing", state.cost - state.points));
        } else {
            this.controller.draw(Number(this.elements.selectedKey));
        }
    }

    /** 超出一档的点数照实展示，仅进度条封顶。 */
    private render(): void {
        const model = this.controller.model;
        const state = model.state;
        this.primaryButton.interactable = !!state && !this.controller.busy && (state.active || this.args!.canBuy());
        if (!state) {
            return;
        }
        this.pointsLabel.string = `${state.points}/${state.cost}`;
        this.pointsFill.fillRange = Math.min(1, state.points / state.cost);
        this.exchangeFace.active = state.active;
        if (state.active) {
            this.exchangeFace.getComponent(Sprite)!.grayscale = !model.ready;
            this.primaryLabel.setKey("heroPrayer.draw");
        } else {
            const price = CommerceDisplayUtils.formatPrice(state.currency, state.priceMinor, GlobalI18n.instance.locale);
            this.primaryLabel.setKey(state.orderPending ? "heroPrayer.resume" : "heroPrayer.buy", price);
        }
        this.updateTime();
    }

    private updateTime(): void {
        const remaining = this.controller.model.remaining;
        this.countdown.node.active = remaining >= 0;
        if (remaining >= 0) {
            this.countdown.setKey("heroPrayer.remaining", Math.floor(remaining / 86400),
                HeroPrayerUtils.countdown(remaining));
        }
    }
}
