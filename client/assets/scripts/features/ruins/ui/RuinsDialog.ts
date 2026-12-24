/** 遗迹子窗复用原生母版的缩放、关闭与语言刷新，关窗统一释放绑定。 */
import { _decorator, Button, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RuinsController } from "../RuinsController";
import { RuinsEvent } from "../utils/RuinsEvent";

const { ccclass, property } = _decorator;

@ccclass("RuinsDialog")
export abstract class RuinsDialog<T = unknown> extends BaseView<T> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;

    protected readonly controller = RuinsController.instance;

    /** 战果由不可变回执驱动，其他弹窗同时响应重连后的状态变化。 */
    protected showPanel(render: () => void, dismiss?: () => void): void {
        this.bindPanelScale(this.panel, 0.96, 0.9);
        this.onClick(this.closeButton, dismiss ?? this.close);
        if (!dismiss) {
            this.onEvent(RuinsEvent.Updated, render);
        }
        this.ownListener(GlobalI18n.instance.subscribe(render));
        render();
    }
}
