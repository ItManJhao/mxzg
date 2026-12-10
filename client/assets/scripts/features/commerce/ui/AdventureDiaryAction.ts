/** 冒险日记共用操作钮。预制体提供按钮皮肤，调用方决定操作资格和点击行为。 */
import { _decorator, Button, Color, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";

const { ccclass, property } = _decorator;
type ActionState = "claim" | "go" | "goRecharge" | "locked" | "claimed";

@ccclass("AdventureDiaryAction")
export class AdventureDiaryAction extends Component {
    @property(Button) private button!: Button;
    @property(Sprite) private background!: Sprite;
    @property(SpriteFrame) private claimFrame!: SpriteFrame;
    @property(SpriteFrame) private goFrame!: SpriteFrame;
    @property(SpriteFrame) private mutedFrame!: SpriteFrame;
    @property(Label) private caption!: Label;
    @property(Color) private claimOutline = new Color();
    @property(Color) private goOutline = new Color();
    @property(Color) private mutedText = new Color();
    @property(Node) private claimDot: Node | null = null;

    /** 在虚拟格重新绑定时一次覆盖图形、文案、红点和触摸状态。 */
    public show(state: ActionState, busy: boolean): void {
        const claim = state === "claim";
        const go = state === "go";
        this.background.spriteFrame = claim ? this.claimFrame : go ? this.goFrame : this.mutedFrame;
        this.caption.getComponent(I18nText)!.setKey(`commerce.adventureDiary.${state}`);
        this.caption.color = claim || go ? Color.WHITE : this.mutedText;
        this.caption.enableOutline = claim || go;
        this.caption.outlineColor = claim ? this.claimOutline : this.goOutline;
        this.button.interactable = go || state === "goRecharge" || (claim && !busy);
        if (this.claimDot) {
            this.claimDot.active = claim;
        }
    }
}
