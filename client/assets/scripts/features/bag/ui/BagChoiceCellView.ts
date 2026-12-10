/** 自选奖励格，显示英雄阵营与星级或道具数量，以及名称和选中框；点击由 SuperContent 派发。 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BagChoiceOptionData } from "../data/BagChoiceData";

const { ccclass, property } = _decorator;

@ccclass("BagChoiceCellView")
export class BagChoiceCellView extends Component {
    @property(Button) button: Button | null = null;
    @property(Node) portrait: Node | null = null;
    @property(Node) frame: Node | null = null;
    @property(Sprite) element: Sprite | null = null;
    @property([SpriteFrame]) elementFrames: SpriteFrame[] = [];
    @property([Node]) stars: Node[] = [];
    @property(Label) quantityLabel: Label | null = null;
    @property(Label) nameLabel: Label | null = null;
    @property(Node) selectMark: Node | null = null;

    private revision = 0;
    private paintedIcon: string | null = null;

    /** 复用时换成当前选项，旧头像请求只能绘制其原来的这一轮显示。 */
    public show(option: BagChoiceOptionData, selected: boolean): void {
        this.nameLabel!.string = option.name;
        const element = option.element;
        this.element!.node.active = element !== undefined;
        if (element !== undefined) {
            this.element!.spriteFrame = this.elementFrames[element - 1];
        }
        const starCount = option.star ?? 0;
        this.stars.forEach((star, index) => { star.active = index < starCount; });
        this.quantityLabel!.node.active = option.star === undefined;
        this.quantityLabel!.string = "×" + option.quantity;
        this.selectMark!.active = selected;
        GlobalRes.setSprite(this.frame, option.frame);
        if (this.paintedIcon !== option.icon) {
            const revision = ++this.revision;
            this.paintedIcon = option.icon;
            this.portrait!.getComponent(Sprite)!.spriteFrame = null;
            GlobalRes.setSprite(this.portrait, [option.icon, option.fallback], () => this.isValid && revision === this.revision);
        }
    }

    /** 格子销毁时令已派发的贴图请求失效。 */
    public onDestroy(): void {
        this.revision++;
    }
}
