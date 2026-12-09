/**
 * 背包共用旧数量选择窗，支持精英碎片合成和随机箱使用，初始选择库存允许的最大次数。
 * BagView 持有窗口，静态面板保存在 Prefab，确认后由 BagController 处理请求和回执。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroPieceComposeArgs } from "../data/BagViewData";
import { _decorator, Button, EditBox, Label, Node } from "cc";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BagController } from "../BagController";
import { BagEvent } from "../utils/BagEvent";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { HeroPieceComposeUtils } from "../utils/HeroPieceComposeUtils";
import { BagRandomBoxUtils } from "../utils/BagRandomBoxUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-piece-compose",
    prefab: "bundles/module/bag/prefabs/HeroPieceComposeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroPieceComposeView")
export class HeroPieceComposeView extends BaseView<HeroPieceComposeArgs> {
    /** 当前碎片名称，读取现有物品语言，不按英雄模板改名。 */
    @property(Label) nameLabel: Label | null = null;
    /** 当前碎片内容图标，尺寸与布局由Prefab保存。 */
    @property(Node) itemIcon: Node | null = null;
    /** 物品品质底框，复用现有GlobalRes与资源池。 */
    @property(Node) itemFrame: Node | null = null;
    /** 原碎片格的五颗静态黄星，实际可见数来自物品配置，不显示库存进度。 */
    @property([Node]) shardStars: Node[] = [];
    /** 旧数量输入框，只表示合成次数，不是碎片消耗总量。 */
    @property(EditBox) quantityInput: EditBox | null = null;
    /** 每次减一，选到0时不可再减。 */
    @property(Button) subtractButton: Button | null = null;
    /** 每次加一，到当前库存可合成上限时不可再加。 */
    @property(Button) addButton: Button | null = null;
    /** 正数转交合成；0只关闭，不创建请求。 */
    @property(Button) confirmButton: Button | null = null;
    /** 按操作切换合成或使用文案。 */
    @property(Label) confirmLabel: Label | null = null;
    /** 仅关闭未发送选择，不取消应用持久请求。 */
    @property(Button) closeButton: Button | null = null;
    /** 当前未发送选择次数；打开先取最大值，关闭清零，不作为资产状态。 */
    private quantity = 0;
    /** 本轮当前上限，库存更新时重算；不按英雄容量裁减。 */
    private maximum = 0;
    /** 关闭或重新打开时递增，拒绝上轮图标迟到赋值。 */
    private paintVersion = 0;
    /** 防止同一次确认连点；关闭不取消已经交付应用的Promise。 */
    private submitted = false;

    /** 根节点桥接可见区域，面板定位、固定尺寸和比例由Prefab维护。 */
    public onCreate(): void {
        ViewportLayoutUtils.bindVisibleRefresh(this.node, () => ViewportLayoutUtils.fitVisibleRoot(this.node));
    }

    /** 绑定当前真实碎片及库存变化，初始按旧版选最大可合成次数，不发任何库存补查。 */
    public onOpen(args?: HeroPieceComposeArgs): void {
        if (!args) {
            throw new Error("背包数量窗口缺少物品 ID");
        }
        this.validateBindings();
        this.releaseListeners();
        this.args = args;
        this.submitted = false;
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refresh);
        if (args.randomBox) {
            GlobalEvent.instance.on(BagEvent.BoxUseChanged, this, this.renderQuantity);
        }
        this.confirmLabel!.string = GlobalI18n.instance.t(args.randomBox ? "bag.choiceUse" : "bag.combine");
        this.quantity = this.stock()?.maximum ?? 0;
        this.refresh();
    }

    /** 核对完整Prefab绑定；缺少真实控件时拒绝开窗，不运行时另造面板。 */
    private validateBindings(): void {
        for (const [field, value] of Object.entries({
            nameLabel: this.nameLabel, itemIcon: this.itemIcon, itemFrame: this.itemFrame,
            quantityInput: this.quantityInput, subtractButton: this.subtractButton,
            addButton: this.addButton, confirmButton: this.confirmButton, confirmLabel: this.confirmLabel, closeButton: this.closeButton,
        })) {
            if (!value) {
                throw new Error("HeroPieceComposeView.prefab缺少绑定：" + field);
            }
        }
        if (this.shardStars.length !== 5 || this.shardStars.some(star => !star)) {
            throw new Error("HeroPieceComposeView.prefab缺少五颗碎片星级绑定");
        }
    }

    /** 从当前库存读取本窗口的可选次数。 */
    private stock() {
        if (!this.args) {
            return null;
        }
        return this.args.randomBox ? BagRandomBoxUtils.stock(this.args.itemId) : HeroPieceComposeUtils.stock(this.args.itemId);
    }

    /** 库存变化后刷新可选次数，保留仍有效的输入。 */
    private readonly refresh = (): void => {
        const state = this.stock();
        const bag = BagController.instance;
        const available = this.args?.randomBox ? bag.canUseBox : bag.canComposeHeroPieces;
        if (!state?.maximum || !available) {
            this.close();
            return;
        }
        this.maximum = state.maximum;
        this.quantity = HeroPieceComposeUtils.normalize(this.quantity, this.maximum);
        const face = BagItemCatalog.face(state.itemId, state.owned);
        const version = ++this.paintVersion;
        const current = () => this.node.isValid && version === this.paintVersion;
        this.nameLabel!.string = face.title;
        this.shardStars.forEach((star, index) => { star.active = !!face.shard && index < face.shard.star; });
        GlobalRes.setSprite(this.itemIcon, [face.icon, face.fallback], current);
        GlobalRes.setSprite(this.itemFrame, face.frame, current);
        this.renderQuantity();
    };

    /** 仅刷新旧输入和加减按钮，不修改库存；确认0仍保持可点击以实现旧版关闭语义。 */
    private readonly renderQuantity = (): void => {
        const canEdit = !this.submitted && !(this.args?.randomBox && BagController.instance.boxBusy);
        this.quantityInput!.string = String(this.quantity);
        this.subtractButton!.interactable = canEdit && this.quantity > 0;
        this.addButton!.interactable = canEdit && this.quantity < this.maximum;
        this.confirmButton!.interactable = canEdit;
        this.quantityInput!.enabled = canEdit;
    };

    /** 数量框结束编辑后按旧规则取整和截上限；非法文本回0并统一提示。 */
    private readonly finishInput = (): void => {
        const text = this.quantityInput!.string;
        const value = Number(text.trim());
        this.quantity = HeroPieceComposeUtils.normalize(text, this.maximum);
        this.renderQuantity();
        if (text.trim() === "" || !Number.isFinite(value)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("bag.enterInteger"));
        }
    };

    /** 减少一次合成，允许选到0，不借此删除物品。 */
    private readonly subtract = (): void => {
        this.quantity = Math.max(0, this.quantity - 1);
        this.renderQuantity();
    };

    /** 增加一次合成，最多当前库存允许的次数。 */
    private readonly add = (): void => {
        this.quantity = Math.min(this.maximum, this.quantity + 1);
        this.renderQuantity();
    };

    /** 零次数直接关闭；正数交背包控制器发包，受理后关闭数量窗。 */
    private readonly confirm = (): void => {
        if (this.submitted || !this.args) {
            return;
        }
        this.finishInput();
        if (this.quantity === 0) {
            this.close();
            return;
        }
        const bag = BagController.instance;
        if (this.args.randomBox) {
            if (!bag.useRandomBox(this.args.itemId, this.quantity)) {
                return;
            }
        } else {
            bag.composeHeroPieces(this.args.itemId, this.quantity);
        }
        this.submitted = true;
        this.close();
    };

    /** 实例首次绑定数量与确认按钮，重复更新参数仍只保留一份监听。 */
    public onBind(): void {
        this.onClick(this.subtractButton!, this.subtract);
        this.onClick(this.addButton!, this.add);
        this.onClick(this.confirmButton!, this.confirm);
        this.onClick(this.closeButton!, this.close);
        const input = this.quantityInput!.node;
        input.on(EditBox.EventType.EDITING_DID_ENDED, this.finishInput);
        this.ownListener(() => {
            if (input.isValid) {
                input.off(EditBox.EventType.EDITING_DID_ENDED, this.finishInput);
            }
        });
    }

    /** 刷新本次打开参数前或关窗时解除库存监听。 */
    private releaseListeners(): void {
        GlobalEvent.instance.offTarget(this);
    }

    /** 关闭不取消已发送动作，清空选择与图片拥有者，账号重置后旧参数不能重开。 */
    public onClose(): void {
        this.paintVersion++;
        this.releaseListeners();
        GlobalRes.setSprite(this.itemIcon, null);
        GlobalRes.setSprite(this.itemFrame, null);
        this.args = undefined;
        this.quantity = 0;
        this.maximum = 0;
    }
}
