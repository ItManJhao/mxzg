/**
 * 英雄培养共用的选择窗，用于素材、宝石和神装。
 * 固定行与虚拟列表由 Prefab 提供，每次刷新由调用方投影当前名册、库存和已选草稿。
 */
import type { HeroGrowthChoice } from "../data/HeroViewData";
import { _decorator, Button, Label, Node, UITransform, Widget } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { BagEvent } from "../../bag/utils/BagEvent";
import { PriceButton } from "../../common/ui/PriceButton";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";

/** 业务操作仍交给拥有此次选择的英雄详情子面板。 */
interface PickerArgs {
    readonly title: string;
    readonly empty: string;
    readonly choices: () => readonly HeroGrowthChoice[];
    readonly current?: () => HeroGrowthChoice | undefined;
    /** 返回 true 时关闭，其余情况刷新草稿并保留列表位置。 */
    readonly choose: (key: string) => boolean;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-growth-picker",
    prefab: "bundles/module/hero/prefabs/HeroGrowthPickerView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroGrowthPickerView")
export class HeroGrowthPickerView extends BaseView<PickerArgs> {
    /** 缩放后的对话框尺寸由预制体宽高决定。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 当前素材行或装备部位标题。 */
    @property(Label) titleLabel: Label | null = null;
    /** 返回英雄详情的按钮。 */
    @property(Button) closeButton: Button | null = null;
    /** 可选英雄或资产复用同一虚拟行。 */
    @property(SuperScroll) list: SuperScroll | null = null;
    /** 镶嵌或穿戴已占槽时显示原资产和卸下操作。 */
    @property(Node) equippedRow: Node | null = null;
    /** 没有可选对象时显示对应玩法的提示。 */
    @property(Label) emptyLabel: Label | null = null;

    /** 绑定预制体及资产监听，关窗随 BaseView 释放。 */
    public onOpen(args: PickerArgs): void {
        if (!this.panel || !this.titleLabel || !this.closeButton || !this.list || !this.equippedRow || !this.emptyLabel) {
            throw new Error("培养选择窗预制体绑定缺失");
        }
        this.titleLabel.string = args.title;
        const close = this.closeButton.node;
        const remove = this.equippedRow.getChildByName("ActionButton")!;
        this.bindScroll(this.list, this.paint, this.onChoice);
        this.onClick(close, this.close);
        this.onClick(remove, this.onCurrent);
        this.onEvent(BagEvent.BagUpdate, this.refresh);
        this.onEvent(HeroRosterEvent.Updated, this.refresh);
        this.bindPanelScale(this.panel!, 0.94, 0.9);
        this.refresh();
        this.list.toStart();
    }

    /** 按当前名册和库存刷新窗口，固定行和虚拟列表不会相叠。 */
    private refresh(): void {
        const args = this.args;
        if (!args) {
            return;
        }
        const current = args.current?.();
        this.panel!.node.getComponent(UIStateSwitch)!.setState(current ? "equipped" : "empty");
        if (current) {
            this.paint(this.equippedRow!, current);
        }
        const viewInset = this.list!.node.getComponent(Widget);
        if (viewInset) {
            viewInset.top = current ? 164 : 12;
            viewInset.updateAlignment();
            this.list!.content?.parent?.getComponent(Widget)?.updateAlignment();
        }
        const choices = args.choices();
        this.list!.list.setData(choices);
        this.emptyLabel!.node.active = choices.length === 0;
        this.emptyLabel!.string = args.empty;
    }

    /** 读取同一行模板的图标、说明和操作按钮，不创建额外布局。 */
    private paint(node: Node, choice: HeroGrowthChoice): void {
        node.getChildByName("Name")!.getComponent(Label)!.string = choice.title;
        const caption = node.getChildByName("Score")!;
        caption.getComponent(Label)!.string = choice.caption;
        const price = node.getComponent(PriceButton);
        if (price) {
            const section = node.getChildByName("PriceCaption")!;
            section.active = choice.price !== undefined;
            caption.active = !section.active;
            if (choice.price) {
                // 价格只绘制状态，点击仍由 SuperContent 交付当前行的数据。
                price.configure(choice.price);
            }
            price.enabled = section.active;
        }
        node.getChildByName("Attributes")!.getComponent(Label)!.string = choice.details ?? "";
        node.getChildByName("Stars")!.getComponent(Label)!.string = "";
        node.getChildByName("ActionButton")!.getChildByName("Label")!.getComponent(Label)!.string = choice.action;
        GlobalRes.setSprite(node.getChildByName("Icon"), choice.icon);
        GlobalRes.setSprite(node.getChildByName("Frame"), GameAssetPathUtils.qualityFrame(choice.quality ?? 0));
    }

    /** 候选行点击只交回真实实例或配置键。 */
    private onChoice(choice: HeroGrowthChoice): void {
        if (this.args?.choose(choice.key)) {
            this.close();
        } else {
            this.refresh();
        }
    }

    /** 已占槽行用最新快照上的实例键处理卸下。 */
    private onCurrent(): void {
        const current = this.args?.current?.();
        if (current) {
            this.onChoice(current);
        }
    }
}
