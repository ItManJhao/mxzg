/**
 * 四叶草商店商品格，显示固定报价、物品和已购标记。
 * 货位复用时替换详情与购买意图，实际货架和扣费由商店控制器处理。
 */
import type { BlessingShopProduct } from "../data/BlessingPoolData";
import type { BagFaceData } from "../../bag/data/BagItemData";
import { _decorator, Button, Component, Label, Node } from "cc";
import { BagItemView } from "../../bag/ui/BagItemView";

const { ccclass, property } = _decorator;

@ccclass("BlessingShopCell")
export class BlessingShopCell extends Component {
    @property(Node) itemNode: Node | null = null;
    @property(Label) title: Label | null = null;
    @property(Label) price: Label | null = null;
    @property(Button) purchase: Button | null = null;
    @property(Node) soldMark: Node | null = null;

    private itemButtonNode: Node | null = null;
    private describe: (() => void) | null = null;
    private buy: (() => void) | null = null;

    /** 静态按钮仅在货位的存活期监听一次。 */
    protected onLoad(): void {
        this.itemButtonNode = this.itemNode!.getComponent(BagItemView)!.button!.node;
        this.itemButtonNode.on(Button.EventType.CLICK, this.openDescription, this);
        this.purchase!.node.on(Button.EventType.CLICK, this.openPurchase, this);
    }

    /** 虚拟货位可在首次启用前绘制，购买按钮使用本次报价和真实限购状态。 */
    public render(row: BlessingShopProduct, face: BagFaceData, busy: boolean, describe: () => void, buy: () => void): void {
        this.describe = describe;
        this.buy = buy;
        const sold = row.bought >= row.limit;
        this.itemNode!.getComponent(BagItemView)!.show(row, false, face, true);
        this.title!.string = face.title;
        this.price!.string = String(row.price);
        this.purchase!.interactable = !busy && !sold;
        this.soldMark!.active = sold;
    }

    /** 查看当前货位。 */
    private openDescription(): void {
        this.describe?.();
    }

    /** 购买当前货位的一份商品。 */
    private openPurchase(): void {
        this.buy?.();
    }

    /** 子节点可能已被引擎销毁，只解绑仍有效的按钮节点。 */
    protected onDestroy(): void {
        if (this.itemButtonNode?.isValid) {
            this.itemButtonNode.targetOff(this);
        }
        const purchaseNode = this.purchase?.node;
        if (purchaseNode?.isValid) {
            purchaseNode.targetOff(this);
        }
        this.itemButtonNode = null;
        this.describe = null;
        this.buy = null;
    }
}
