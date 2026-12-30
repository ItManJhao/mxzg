/** 时空魔塔窗口共用原生母版与显示期订阅。关窗后 BaseView 负责解除绑定。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { TimeTowerController } from "../TimeTowerController";
import { TimeTowerEvent } from "../utils/TimeTowerEvent";

const { ccclass, property } = _decorator;

@ccclass("TimeTowerDialog")
export abstract class TimeTowerDialog<T> extends BaseView<T> {
    @property(UITransform) protected panel!: UITransform;
    @property(Button) private closeButton!: Button;

    protected readonly controller = TimeTowerController.instance;

    /** 首页给主城顶底栏留位，弹窗使用完整可见区域。 */
    protected showPanel(render?: () => void, close = this.close,
        resize?: (size: { width: number; height: number }) => void): void {
        this.bindPanelScale(this.panel, 0.96, resize ? 0.79 : 0.91, resize);
        this.onClick(this.closeButton, close);
        if (render) {
            this.onEvent(TimeTowerEvent.Updated, render);
            render();
        }
    }
}
