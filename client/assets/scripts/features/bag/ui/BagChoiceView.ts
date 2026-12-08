/** 背包自选箱弹窗，持有本次英雄选择草稿；兑换和奖励由 BagController 交付。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagController } from "../BagController";
import { BagModel } from "../BagModel";
import type { BagChoiceArgs, BagChoiceOptionData } from "../data/BagChoiceData";
import { BagChoiceUtils } from "../utils/BagChoiceUtils";
import { BagEvent } from "../utils/BagEvent";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { BagChoiceCellView } from "./BagChoiceCellView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "bag-choice",
    prefab: "bundles/module/bag/prefabs/BagChoiceView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("BagChoiceView")
export class BagChoiceView extends BaseView<BagChoiceArgs> {
    @property(UITransform) panel: UITransform | null = null;
    @property(SuperScroll) heroScroll: SuperScroll | null = null;
    @property(Button) btnConfirm: Button | null = null;
    @property(Button) btnClose: Button | null = null;
    @property(Label) itemName: Label | null = null;
    @property(Label) selectedName: Label | null = null;

    private selected: BagChoiceOptionData | null = null;
    private submittedId: string | null = null;

    /** 只使用当前登录库存打开，监听本窗口的点击、兑换交付和快照变化。 */
    public onOpen(args?: BagChoiceArgs): void {
        const options = args ? BagChoiceUtils.options(args.itemId) : [];
        if (!args || !options.length) {
            throw new Error("自选箱缺少可选英雄");
        }
        this.args = args;
        this.selected = null;
        this.submittedId = null;
        this.itemName!.string = BagItemCatalog.face(args.itemId, 1).title;
        this.bindPanelScale(this.panel!);
        this.onClick(this.btnClose!, () => this.close());
        this.onClick(this.btnConfirm!, this.confirm);
        this.onEvent(BagEvent.BagUpdate, this.refreshStock);
        this.onEvent(BagEvent.ChoiceChanged, this.onChoiceChanged);
        const scroll = this.heroScroll!;
        this.bindScroll(scroll, this.renderCell, this.select);
        scroll.list.setData(options);
        scroll.toStart();
        this.refreshStock();
    }

    /** 关窗清空本次草稿和选项格；已送达的兑换仍由应用接收。 */
    public onClose(): void {
        this.selected = null;
        this.submittedId = null;
        this.heroScroll?.list.clear();
    }

    private readonly renderCell = (node: Node, option: BagChoiceOptionData): void => {
        node.getComponent(BagChoiceCellView)!.show(option, this.selected?.optionIndex === option.optionIndex);
    };

    /** 再点同一格取消选择，不改变滚动位置。 */
    private readonly select = (option: BagChoiceOptionData): void => {
        if (BagController.instance.choiceBusy) {
            return;
        }
        this.selected = this.selected?.optionIndex === option.optionIndex ? null : option;
        this.renderSelection();
        this.heroScroll!.list.refresh();
    };

    /** 提交旧表选项编号，明确失败保留本次选择，成功后由回执事件关窗。 */
    private readonly confirm = (): void => {
        if (this.args && this.selected && !BagController.instance.choiceBusy) {
            this.submittedId = BagController.instance.useHeroChoice(this.args.itemId, this.selected.optionIndex);
        }
    };

    /** 只关闭实际发起成功兑换的窗口；关闭重开后的草稿可继续操作。 */
    private readonly onChoiceChanged = (requestId: string | undefined): void => {
        if (requestId && requestId === this.submittedId) {
            this.close();
            return;
        }
        this.renderSelection();
    };

    /** 换号或物品用尽时关窗，库存数量不在页面预扣。 */
    private readonly refreshStock = (): void => {
        if (this.args && BagModel.instance.quantity(this.args.itemId) > 0) {
            this.renderSelection();
        } else {
            this.close();
        }
    };

    /** 统一刷新确认按钮和当前选中名称；请求进度可跨界面重开。 */
    private renderSelection(): void {
        const controller = BagController.instance;
        this.selectedName!.string = controller.choiceBusy ? GlobalI18n.instance.t("bag.choiceBusy")
            : this.selected?.name ?? GlobalI18n.instance.t("bag.choiceSelectHero");
        this.btnConfirm!.interactable = !!this.selected && controller.canUseHeroChoice && !controller.choiceBusy;
    }
}
