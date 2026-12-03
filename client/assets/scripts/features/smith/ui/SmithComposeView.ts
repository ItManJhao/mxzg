/** 铁匠铺一键合成确认窗。展示一次报价中的产物与总金币，玩家确认后把操作交回所属页。 */
import type { SmithItemFaceData } from "../data/SmithViewData";
import { _decorator, Button, Label, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { SmithItemCell } from "./SmithItemCell";

/** 本次预览的独立展示与确认，关闭后不保留报价回调。 */
interface SmithComposeArgs {
    readonly rewards: readonly SmithItemFaceData[];
    readonly goldCost?: number;
    /** 对应来源页校验当前资产版本或宝石方案，然后提交。 */
    readonly confirm: () => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "smith-compose-preview",
    prefab: "bundles/module/smith/prefabs/SmithComposeView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SmithComposeView")
export class SmithComposeView extends BaseView<SmithComposeArgs> {
    /** 小预览窗的设计宽高用于等比适配手机。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 普通装备预演的实际金币总额，宝石预览时隐藏。 */
    @property(Label) private cost: Label | null = null;
    @property(UIStateSwitch) private composeState!: UIStateSwitch;
    /** 以原装备和宝石图标展示本次净产物。 */
    @property(SuperScroll) private items: SuperScroll | null = null;
    /** 明确点击才提交的底部蓝色按钮。 */
    @property(Button) private confirmButton: Button | null = null;

    /** 应用报价快照，装备按原预览从高档到低档展示，关闭时释放当前点击监听。 */
    public onOpen(args?: SmithComposeArgs): void {
        if (!args?.rewards.length || !this.panel || !this.cost || !this.items || !this.confirmButton) {
            throw new Error("铁匠铺合成预览缺少报价或预制体绑定");
        }
        super.onOpen(args);
        const equipment = args.goldCost !== undefined;
        const rewards = equipment ? [...args.rewards].sort((left, right) => right.itemId - left.itemId) : args.rewards;
        this.composeState.setState(equipment ? "equipment" : "jewel");
        const goldCost = args.goldCost;
        if (goldCost !== undefined) {
            const renderCost = () => { this.cost!.string = GlobalI18n.instance.t("smith.goldCost", goldCost); };
            this.ownListener(GlobalI18n.instance.subscribe(renderCost));
            renderCost();
        }
        this.items.list.setData(rewards, (node, item) => node.getComponent(SmithItemCell)!.show(item));
        this.items.toStart();
        const target = this.confirmButton.node;
        this.onClick(target, this.confirm);
        this.bindPanelScale(this.panel!, 0.98, 0.9);
    }

    /** 先关闭确认窗，再提交固定报价，连续点击不会触发同一确认。 */
    private confirm(): void {
        const confirm = this.args?.confirm;
        this.close();
        confirm?.();
    }
}
