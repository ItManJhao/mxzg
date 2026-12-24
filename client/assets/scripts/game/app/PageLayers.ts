/**
 * 场景页面分层。MainApp 在已有 PageHost 下按绘制顺序创建一次，
 * 正常应用和独立演示共用相同挂点，生命周期跟随场景。
 */
import { Node, UITransform } from "cc";
import { ViewportLayoutUtils } from "../../kernel/framework/ui/ViewportLayoutUtils";

export class PageLayers {
    public readonly page: Node;
    public readonly chrome: Node;
    public readonly window: Node;
    public readonly overlay: Node;

    /** 先创建全部透明挂点，再按会话切换公共导航；登录时隐藏顶底栏。 */
    public constructor(host: Node) {
        this.page = PageLayers.stretchLayer(host, "PageLayer");
        this.chrome = PageLayers.stretchLayer(host, "ChromeLayer");
        this.window = PageLayers.stretchLayer(host, "WindowLayer");
        this.overlay = PageLayers.stretchLayer(host, "OverlayLayer");
        this.chrome.active = false;
    }

    /** 继承场景可见层，四边贴住父节点，保持渲染顺序且不拦截输入。 */
    private static stretchLayer(host: Node, name: string): Node {
        const layer = new Node(name);
        layer.layer = host.layer;
        layer.addComponent(UITransform);
        layer.parent = host;
        ViewportLayoutUtils.stretchToParent(layer);
        return layer;
    }
}
