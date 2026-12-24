/**
 * 新版页面按自身设计尺寸适配。交互内容完整居中，独立背景等比覆盖。
 * 组件挂在页面根上，只在启用期监听视口，不更改全局设计分辨率。
 */
import { _decorator, Component, Node } from "cc";
import { ViewportLayoutUtils } from "./ViewportLayoutUtils";

const { ccclass, property } = _decorator;

@ccclass("SafeAreaViewport")
export class SafeAreaViewport extends Component {
    @property(Node) contentRoot: Node | null = null;
    @property(Node) backgroundRoot: Node | null = null;
    @property({ min: 1 }) designWidth = 750;
    @property({ min: 1 }) designHeight = 1334;
    @property({ min: 1 }) backgroundWidth = 750;
    @property({ min: 1 }) backgroundHeight = 1720;

    private unbind: (() => void) | null = null;

    /** 重开时读取当前可见区域，转屏和首帧变化由公共监听器统一处理。 */
    public onEnable(): void {
        const content = this.contentRoot;
        const background = this.backgroundRoot;
        if (!content || content.parent !== this.node || background === content
            || (background && background.parent !== this.node)) {
            throw new Error("内容与可选背景应分别绑定页面根的直接子节点");
        }
        this.unbind = ViewportLayoutUtils.bindVisibleRefresh(this.node, () => {
            const { width, height } = ViewportLayoutUtils.fitVisibleRoot(this.node);
            this.center(content, Math.min(width / this.designWidth, height / this.designHeight));
            if (background) {
                this.center(background, Math.max(width / this.backgroundWidth, height / this.backgroundHeight));
            }
        });
    }

    /** 保留设计稿的局部尺寸和子节点坐标，仅缩放容器。 */
    private center(root: Node, scale: number): void {
        root.setPosition(0, 0, 0);
        root.setScale(scale, scale, 1);
    }

    /** 进入隐藏缓存时取消监听和延迟补帧。 */
    public onDisable(): void {
        this.unbind?.();
        this.unbind = null;
    }

    /** 直接销毁也会解除本次启用期的监听。 */
    public onDestroy(): void {
        this.onDisable();
    }
}
