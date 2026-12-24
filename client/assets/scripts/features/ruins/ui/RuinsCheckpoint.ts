/** 地图固定关卡标记。星数取服务器单次最佳记录，高亮框仅表示当前选中关。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";

const { ccclass, property } = _decorator;

@ccclass("RuinsCheckpoint")
export class RuinsCheckpoint extends Component {
    @property(Sprite) private marker!: Sprite;
    @property(Node) private chosen!: Node;
    @property(I18nText) private index!: I18nText;
    @property([Sprite]) private stars: Sprite[] = [];

    /** 翻章后复用节点，重置焦点和未通关的星标。 */
    public show(level: number, stars: number, locked: boolean, chosen: boolean): void {
        this.index.setKey("ruins.value", level);
        this.marker.grayscale = locked;
        this.chosen.active = chosen;
        this.stars.forEach((star, i) => star.grayscale = i >= stars);
    }
}
