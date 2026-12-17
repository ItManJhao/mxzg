/** 女神详情打开的羁绊铸魂窗。只保留本次选择，进度与余额分别由女神和背包快照提供。 */
import { _decorator, Button, Color, Label, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessEvent } from "../utils/GoddessEvent";

const { ccclass, property } = _decorator;

const ink = new Color(79, 42, 26);
const warning = new Color(176, 42, 28);

@UIRegistry.view({
    id: "goddess-soul",
    prefab: "bundles/module/goddess/prefabs/GoddessSoulView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessSoulView")
export class GoddessSoulView extends BaseView<number> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Sprite) private progressFill!: Sprite;
    @property(Label) private progressLabel!: Label;
    @property(Label) private hpPerPoint!: Label;
    @property(Label) private attackPerPoint!: Label;
    @property(Label) private totalHp!: Label;
    @property(Label) private totalAttack!: Label;
    @property(Label) private ownedLabel!: Label;
    @property(Label) private costLabel!: Label;
    @property(Label) private quantityLabel!: Label;
    @property(Label) private status!: Label;
    @property(UIButton) private minusButton!: UIButton;
    @property(UIButton) private plusButton!: UIButton;
    @property(UIButton) private maxButton!: UIButton;
    @property(UIButton) private confirmButton!: UIButton;

    private opened = false;
    private quantity = 1;
    private maxQty = 0;

    /** 默认选一次，关闭时由 BaseView 释放按钮、快照和语言监听。 */
    public onOpen(type: number): void {
        super.onOpen(type);
        if (this.opened) {
            this.select(1);
            return;
        }
        this.opened = true;
        this.bindPanelScale(this.panel, 0.97, 0.91);
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.minusButton.node, () => this.select(this.quantity - 1));
        this.onClick(this.plusButton.node, () => this.select(this.quantity + 1));
        this.onClick(this.maxButton.node, () => this.select(this.maxQty));
        this.onClick(this.confirmButton.node, () => GoddessController.instance.train(this.args!, "SOUL", this.quantity));
        const refresh = this.createRefreshListener(this.render);
        this.onEvent(GoddessEvent.Updated, refresh);
        this.onEvent(BagEvent.BagUpdate, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.select(1);
    }

    public onClose(): void {
        this.opened = false;
    }

    private select(quantity: number): void {
        this.quantity = quantity;
        this.render();
    }

    /** 每次消耗一枚铸魂神石。按当前额度和库存收缩选择，缺料时仍预览一次的消耗。 */
    private render(): void {
        const state = GoddessModel.instance.snapshot;
        const offer = state?.training.find(row => row.operation === "SOUL");
        if (!state || !offer || !state.goddesses.some(row => row.type === this.args && row.unlocked)) {
            this.close();
            return;
        }

        const owned = BagModel.instance.quantity(901811);
        const remaining = state.soulLimit - state.soulCount;
        const full = remaining === 0;
        this.maxQty = Math.min(remaining, owned);
        this.quantity = full ? 0 : Math.max(1, Math.min(this.quantity, this.maxQty));

        this.progressFill.fillRange = state.soulCount / state.soulLimit;
        this.progressLabel.string = `${state.soulCount} / ${state.soulLimit}`;
        this.hpPerPoint.string = "+" + state.soulHpPerPoint;
        this.attackPerPoint.string = "+" + state.soulAttackPerPoint;
        this.totalHp.string = "+" + state.soulHpPerPoint * state.soulCount;
        this.totalAttack.string = "+" + state.soulAttackPerPoint * state.soulCount;
        this.quantityLabel.string = String(this.quantity);
        this.ownedLabel.string = String(owned);
        this.costLabel.string = String(this.quantity);
        this.ownedLabel.color = owned < this.quantity ? warning : ink;

        const i18n = GlobalI18n.instance;
        this.status.color = owned < this.quantity ? warning : ink;
        if (offer.blocked === "VIP") {
            this.status.string = i18n.t("goddess.trainingVip", state.requiredTrainingVip);
        } else if (full) {
            this.status.string = i18n.t("goddess.soul.full");
        } else if (!owned) {
            this.status.string = i18n.t("goddess.soul.insufficient");
        } else {
            this.status.string = i18n.t("goddess.soul.available", this.maxQty);
        }

        const disabled = !!offer.blocked || !this.maxQty || GoddessController.instance.busy;
        this.minusButton.setDisabled(disabled || this.quantity <= 1);
        this.plusButton.setDisabled(disabled || this.quantity >= this.maxQty);
        this.maxButton.setDisabled(disabled || this.quantity >= this.maxQty);
        this.confirmButton.setDisabled(disabled);
    }
}
