/** 主城共鸣魔方。展示供奉、共享等级和服务器槽位，不在页面推演培养属性或资产扣费。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { MAGIC_CUBE_RULES as rules } from "../../../game/config/MagicCubeRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { MagicCubeController } from "../MagicCubeController";
import { MagicCubeEvent } from "../utils/MagicCubeEvent";
import { MagicCubeUtils } from "../utils/MagicCubeUtils";
import { MagicCubeCell } from "./MagicCubeCell";
import { MagicCubePortrait } from "./MagicCubePortrait";
import { MagicCubeSelectView } from "./MagicCubeSelectView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "magic-cube",
    prefab: "bundles/module/magiccube/prefabs/MagicCubeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("MagicCubeView")
export class MagicCubeView extends BaseView<void> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private rulesButton!: Button;
    @property(Button) private stallButton!: Button;
    @property(SuperScroll) private board!: SuperScroll;
    @property(Node) private stage!: Node;
    @property(Node) private sixth!: Node;
    @property([MagicCubePortrait]) private guardians: MagicCubePortrait[] = [];
    @property(I18nText) private anchor!: I18nText;
    @property(I18nText) private guide!: I18nText;
    @property(I18nText) private count!: I18nText;
    @property(Label) private crystals!: Label;
    @property(Label) private diamonds!: Label;
    private readonly controller = MagicCubeController.instance;
    private readonly positions = Array.from({ length: rules.maxSlots }, (_, i) => i + 1);

    /** 独立宿主随非缓存主窗销毁，异步加载的骨骼由节点资源池释放。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.93);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.stallButton, this.market);
        this.onClick(this.rulesButton, this.showRules);
        this.bindScroll<number>(this.board, (node, index) => {
            const state = this.controller.model.state;
            if (state) {
                const slot = state.slots[index - 1];
                const hero = slot?.heroId ? HeroRosterModel.instance.snapshot.heroes.find(row => row.id === slot.heroId) : undefined;
                node.getComponent(MagicCubeCell)!.showSlot(slot, hero, index === state.openSlots + 1);
            }
        }, this.select);
        this.onEvent(MagicCubeEvent.UPDATED, this.render);
        this.ownListener(() => {
            this.unschedule(this.tick);
            this.controller.setVisible(false);
        });
        BattleSpineService.instance.mountNamedSpine(this.stage, "mofang", "stand");
        this.controller.setVisible(true);
        this.render();
    }

    /** 未满六人的空槽沿用规则窗，避免浮动提示遮住主窗上的同一条引导。 */
    private showRules(): void {
        const i18n = GlobalI18n.instance;
        const state = this.controller.model.state;
        const rulesText = i18n.t("magicCube.ruleBody");
        const message = state && !MagicCubeUtils.active(state)
            ? i18n.t("magicCube.under") + "\n" + rulesText : rulesText;
        void GlobalUI.instance.openChild(this, RulesView, { title: i18n.t("magicCube.rules"), message }).catch(() => {});
    }

    private market(): void {
        this.close();
        GlobalEvent.instance.emit(MagicCubeEvent.STALL, undefined);
    }

    /** 统一资产已套用后再绘制，避免旧槽位和新余额拼接。 */
    private render(): void {
        const state = this.controller.model.state;
        this.unschedule(this.tick);
        if (!state) {
            return;
        }
        const active = MagicCubeUtils.active(state);
        const heroes = HeroRosterModel.instance.snapshot.heroes;
        this.guardians.forEach((portrait, i) => portrait.show(heroes.find(row => row.id === state.guardians[i])));
        this.sixth.active = active;
        this.anchor.setKey(active ? "magicCube.anchor" : "magicCube.inactive", state.anchorLevel);
        this.guide.setKey(active ? "magicCube.guide" : "magicCube.under");
        this.count.setKey("magicCube.count", state.openSlots, rules.maxSlots);
        this.crystals.string = BagModel.instance.quantity(rules.crystalItemId).toLocaleString("en-US");
        this.diamonds.string = this.controller.diamonds.toLocaleString("en-US");
        this.board.list.setData(this.positions);
        if (state.slots.some(slot => slot.cooldownUntilSeconds > GlobalClock.instance.nowSeconds())) {
            this.schedule(this.tick, 1);
        }
    }

    /** 只刷新曾有冷却的格子，过期秒切回加号，最后一格到期后停止计时。 */
    private tick(): void {
        const state = this.controller.model.state;
        const now = GlobalClock.instance.nowSeconds();
        let cooling = false;
        for (const slot of state?.slots ?? []) {
            if (slot.cooldownUntilSeconds) {
                this.board.list.refresh(slot.slotIndex - 1);
                cooling ||= now < slot.cooldownUntilSeconds;
            }
        }
        if (!cooling) {
            this.unschedule(this.tick);
        }
    }

    private select(index: number): void {
        const state = this.controller.model.state;
        if (!state || this.controller.busy) {
            return;
        }
        const slot = state.slots[index - 1];
        const i18n = GlobalI18n.instance;
        switch (MagicCubeUtils.kind(slot, GlobalClock.instance.nowSeconds())) {
            case "occupied":
                this.confirm("remove", i18n.t("magicCube.removeBody"), () => {
                    if (this.controller.model.state?.slots[index - 1]?.heroId === slot.heroId) {
                        this.controller.remove(index);
                    }
                });
                break;
            case "cooldown":
                this.confirm("clear", i18n.t("magicCube.clearBody", rules.clearCost), () => {
                    const current = this.controller.model.state?.slots[index - 1];
                    if (current?.cooldownUntilSeconds === slot.cooldownUntilSeconds
                        && MagicCubeUtils.remaining(slot, GlobalClock.instance.nowSeconds()) > 0) {
                        this.controller.clearCooldown(index);
                    }
                });
                break;
            case "locked":
                this.expand(state.openSlots);
                break;
            case "empty":
                if (MagicCubeUtils.active(state)) {
                    void GlobalUI.instance.openChild(this, MagicCubeSelectView, { slotIndex: index }).catch(() => {});
                } else {
                    this.showRules();
                }
                break;
        }
    }

    /** 所有后续锁格都只报价下一格，确认时传原始已开数量。 */
    private expand(openSlots: number): void {
        const cost = rules.unlockCosts[openSlots];
        const amount = BagModel.instance.quantity(rules.crystalItemId);
        const i18n = GlobalI18n.instance;
        if (amount < cost) {
            this.confirm("toMarket", i18n.t("magicCube.lack", cost, amount), () => this.market());
        } else {
            this.confirm("unlock", i18n.t("magicCube.unlockBody", cost, openSlots + 1, amount),
                () => this.controller.unlock(openSlots));
        }
    }

    private confirm(key: string, message: string, onConfirm: () => void): void {
        const title = GlobalI18n.instance.t("magicCube." + key);
        void GlobalUI.instance.openChild(this, ConfirmView, { title, message, confirmText: title, onConfirm }).catch(() => {});
    }
}
