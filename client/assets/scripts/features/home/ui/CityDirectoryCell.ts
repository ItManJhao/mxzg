/** 玩法目录复用格。仅展示当前玩法的门槛与提示，选择事件由 SuperContent 交给目录窗。 */
import { _decorator, Component, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import type { CityDirectoryUtils } from "../utils/CityDirectoryUtils";

const { ccclass, property } = _decorator;

@ccclass("CityDirectoryCell")
export class CityDirectoryCell extends Component {
    @property(Sprite) private backdrop!: Sprite;
    @property(Sprite) private icon!: Sprite;
    @property(Label) private title!: Label;
    @property(Label) private status!: Label;
    @property(Node) private lock!: Node;
    @property(Node) private redDotAnchor!: Node;
    private dot?: RedDotBinding;

    /** 图标按预制格内区域保持原比例；锁定后仅切换外观，保留点击提示。 */
    public show(frame: SpriteFrame, access: ReturnType<typeof CityDirectoryUtils.access>, redDot?: string): void {
        const box = this.icon.node.getComponent(UITransform)!;
        const { width, height } = frame.originalSize;
        const fit = Math.min(box.width / width, box.height / height);
        this.icon.spriteFrame = frame;
        this.icon.node.setScale(width * fit / box.width, height * fit / box.height, 1);
        this.icon.grayscale = !access.open;
        this.backdrop.grayscale = !access.open;
        this.title.string = access.title;
        this.status.string = access.status;
        this.lock.active = !access.open;
        this.dot ??= RedDotBinding.atAnchor(this.redDotAnchor);
        this.dot.bindPath(access.open && redDot ? redDot : null);
    }

    /** 格子回收时立即解除旧玩法的订阅。 */
    protected onDisable(): void {
        this.dot?.bindPath(null);
    }

    /** 销毁窗口后拒绝迟到的红点加载。 */
    protected onDestroy(): void {
        this.dot?.dispose();
    }
}
