/** 只读镜像的技能、数值和穿戴行。列表复用时同步替换图标、品质框及文字。 */
import { _decorator, Component, Node } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { HeroShareRow } from "../utils/HeroShareDisplayUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroShareCell")
export class HeroShareCell extends Component {
    @property(I18nText) private category!: I18nText;
    @property(Node) private frame!: Node;
    @property(Node) private icon!: Node;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private value!: I18nText;

    /** 缺图行清掉此前的图标和异步加载。 */
    public show(row: HeroShareRow): void {
        this.category.setKey("video.detail.text", row.category);
        this.title.setKey("video.detail.text", row.title);
        this.value.setKey("video.detail.text", row.value);
        GlobalRes.setSprite(this.frame, row.frame ?? null);
        GlobalRes.setSprite(this.icon, row.icon ?? null);
    }
}
