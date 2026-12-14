/** 放大镜碎片格，虚拟列表复用时刷新道具、概率与说明入口。 */
import { _decorator, Component, Label, Node } from "cc";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { ProphetPreviewEntry } from "../data/ProphetPreviewData";
import { ProphetPreviewUtils } from "../utils/ProphetPreviewUtils";

const { ccclass, property } = _decorator;

@ccclass("ProphetPreviewCell")
export class ProphetPreviewCell extends Component {
    @property(Node) private itemNode!: Node;
    @property(Label) private chance!: Label;
    private describe?: () => void;
    private stop?: () => void;

    /** 监听嵌套物品格实际按钮，点击只预览详情。 */
    protected onLoad(): void {
        this.stop = UIButton.bind(this.itemNode, () => this.describe?.());
    }

    /** 复用时只替换当前项，不累加按钮监听。 */
    public render(entry: ProphetPreviewEntry, totalWeight: number, describe: () => void): void {
        this.describe = describe;
        this.itemNode.getComponent(BagItemView)!.show(entry, false, BagItemCatalog.face(entry.itemId, entry.quantity));
        this.chance.string = ProphetPreviewUtils.percent(entry.weight, totalWeight);
    }

    protected onDestroy(): void {
        this.stop?.();
    }
}
