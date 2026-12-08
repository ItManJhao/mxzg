/** 自选英雄格，负责真实头像、阵营纹章、双语名称与选中框；点击由 SuperContent 派发。 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HERO_FACE_FALLBACK } from "../../hero/ui/HeroListPresentation";
import type { BagChoiceOptionData } from "../data/BagChoiceData";

const { ccclass, property } = _decorator;

@ccclass("BagChoiceCellView")
export class BagChoiceCellView extends Component {
    @property(Button) button: Button | null = null;
    @property(Node) portrait: Node | null = null;
    @property(Sprite) element: Sprite | null = null;
    @property([SpriteFrame]) elementFrames: SpriteFrame[] = [];
    @property(Label) nameLabel: Label | null = null;
    @property(Node) selectMark: Node | null = null;

    private revision = 0;
    private paintedIcon: string | null = null;

    /** 复用时换成当前选项，旧头像请求只能绘制其原来的这一轮显示。 */
    public show(option: BagChoiceOptionData, selected: boolean): void {
        this.nameLabel!.string = option.name;
        this.element!.spriteFrame = this.elementFrames[option.element - 1];
        this.selectMark!.active = selected;
        if (this.paintedIcon !== option.icon) {
            const revision = ++this.revision;
            this.paintedIcon = option.icon;
            this.portrait!.getComponent(Sprite)!.spriteFrame = null;
            GlobalRes.setSprite(this.portrait, [option.icon, HERO_FACE_FALLBACK], () => this.isValid && revision === this.revision);
        }
    }

    /** 格子销毁时令已派发的贴图请求失效。 */
    public onDestroy(): void {
        this.revision++;
    }
}
