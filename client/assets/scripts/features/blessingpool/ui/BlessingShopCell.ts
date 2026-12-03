/**
 * 四叶草商店商品格，显示固定报价、物品和已购标记。
 * 货位复用时替换详情与购买意图，实际货架和扣费由商店控制器处理。
 */
import { PriceButton } from "../../common/ui/PriceButton";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { BlessingShopProduct } from "../data/BlessingPoolData";
import type { BagFaceData } from "../../bag/data/BagItemData";
import { _decorator, Component, Label, Node } from "cc";
import { BagItemView } from "../../bag/ui/BagItemView";

const { ccclass, property } = _decorator;

@ccclass("BlessingShopCell")
export class BlessingShopCell extends Component {
    @property(Node) itemNode: Node | null = null;
    @property(Label) title: Label | null = null;
    @property(PriceButton) purchase: PriceButton | null = null;

    private stopDescription?: () => void;
    private describe: (() => void) | null = null;

    /** 静态按钮仅在货位的存活期监听一次。 */
    protected onLoad(): void {
        const button = this.itemNode!.getComponent(BagItemView)!.button!;
        this.stopDescription = UIButton.bind(button.node, () => this.describe?.());
    }

    /** 虚拟货位可在首次启用前绘制，购买按钮使用本次报价和真实限购状态。 */
    public render(row: BlessingShopProduct, face: BagFaceData, currencyItemId: number,
        affordable: boolean, busy: boolean, describe: () => void, buy: () => void): void {
        this.describe = describe;
        const sold = row.bought >= row.limit;
        this.itemNode!.getComponent(BagItemView)!.show(row, false, face, true);
        this.title!.string = face.title;
        this.purchase!.configure(sold ? { kind: "done" } : {
            kind: "currency", itemId: currencyItemId, amount: row.price, affordable, disabled: busy,
        }, buy);
    }

    /** 子节点可能已被引擎销毁，使用登记时返回的解除函数。 */
    protected onDestroy(): void {
        this.stopDescription?.();
        this.stopDescription = undefined;
        this.describe = null;
    }
}
