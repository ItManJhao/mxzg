/** 远古战场两页共用的可视区适配与显示期事件，战斗和玩法状态仍由控制器持有。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RuinsController } from "../RuinsController";
import { RuinsEvent } from "../utils/RuinsEvent";

const { ccclass, property } = _decorator;

@ccclass("RuinsSurface")
export abstract class RuinsSurface<T = unknown> extends BaseView<T> {
    @property(UITransform) private background!: UITransform;
    @property(UITransform) private panel!: UITransform;
    @property(Button) private back!: Button;

    protected readonly controller = RuinsController.instance;

    /** 背景整屏覆盖，保留顶底栏空间，前景只在窄屏缩小。 */
    protected showPage(back: () => void, paint: () => void,
        resize?: (width: number, height: number, cover: number) => void): void {
        this.bindPanelScale(this.panel, 1, 0.81, box => {
            const cover = Math.max(box.width, box.height / 2);
            this.background.setContentSize(cover, cover * 2);
            resize?.(box.width, box.height, cover);
        });
        this.onClick(this.back, back);
        this.onEvent(RuinsEvent.Updated, paint);
        paint();
    }
}
