/** 冥域窗口共用母版缩放与显示期订阅，关闭窗口时由 BaseView 释放。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { HadesController } from "../HadesController";
import { HadesEvent } from "../utils/HadesEvent";
import type { HadesItemSlot } from "./HadesItemSlot";

const { ccclass, property } = _decorator;

@ccclass("HadesDialog")
export abstract class HadesDialog<T> extends BaseView<T> {
    @property(UITransform) protected panel!: UITransform;
    @property(Button) private closeButton!: Button;

    protected readonly controller = HadesController.instance;

    /** 主窗留出主城顶底栏空间，弹窗占用可见区域。 */
    protected showPanel(render?: () => void, close = this.close,
        resize?: (size: { width: number; height: number }) => void): void {
        this.bindPanelScale(this.panel, 0.96, resize ? 0.79 : 0.91, resize);
        this.onClick(this.closeButton, close);
        if (render) {
            this.onEvent(HadesEvent.Updated, render);
            render();
        }
    }

    /** 固定奖格只在打开时绑定，切换预览层后读取格内最新奖品。 */
    protected bindRewards(slots: HadesItemSlot[]): void {
        slots.forEach(slot => this.onClick(slot.node, () => slot.inspect(this)));
    }
}
