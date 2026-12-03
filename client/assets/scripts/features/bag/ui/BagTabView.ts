/** 背包分类页签：由 BagView 传入标题键与选中状态，Prefab 保存外观。 */
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";

const { ccclass, property } = _decorator;

/** BagTabButton。标题和按钮在预制上，选中只换图。 */
@ccclass("BagTabView")
export class BagTabView extends Component {
    /** 未选中图片直接由预制体绑定，随预制体准备，无须手列预加载路径。 */
    @property(SpriteFrame)
    normalFrame: SpriteFrame | null = null;

    /** 选中图片直接由预制体绑定，切换页签时同步替换。 */
    @property(SpriteFrame)
    selectedFrame: SpriteFrame | null = null;
    /** 页签标题标签，由 Prefab 绑定。 */
    @property(Label)
    title: Label | null = null;

    /** Prefab 绑定的点击按钮，未绑定时为 null。 */
    @property(Button)
    button: Button | null = null;

    /** 碎片分类绑定公共红点的位置，其他分类只保留空挂点。 */
    @property(Node)
    pieceDotAnchor: Node | null = null;

    /** 页签底图状态，点击与选中事件由父页 UITabGroup 持有。 */
    private selected = false;

    /** 绑定分类语言键，刷新时由 I18nText 随语言同步。 */
    public setTitle(key: string): void {
        if (this.title) {
            const text = this.title.node.getComponent(I18nText);
            if (text) {
                text.langKey = key;
            }
            this.title.string = GlobalI18n.instance.t(key);
        }
    }

    /** 同步切换预制体绑定的图片，不在点击页签时发起图片加载。 */
    setSelected(on: boolean): void {
        this.selected = on;
        if (this.button) {
            this.button.transition = Button.Transition.NONE;
        }
        const sprite = this.node.getComponent(Sprite);
        const frame = on ? this.selectedFrame : this.normalFrame;
        if (!sprite || !frame) {
            throw new Error("BagTabView 缺少 Sprite 或页签图片绑定");
        }
        sprite.spriteFrame = frame;
    }

    /** 返回当前页签的选中状态。 */
    isSelected(): boolean {
        return this.selected;
    }

}
