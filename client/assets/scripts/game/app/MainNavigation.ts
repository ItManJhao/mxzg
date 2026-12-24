/**
 * 应用页面导航：保留主城根页并切换功能页，根页替换时清理上一会话的闲置界面。
 * 功能页是否保留由 GlobalUI 的页面注册决定；不拥有业务 Model 或资源池。
 */
import type { Node } from "cc";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import type { IPageNav } from "../../kernel/framework/ui/GlobalUI";

/** 应用判定功能页并同步选中状态，所有页面只使用同一个页面层。 */
export interface IFeatureNavigation {
    /** 功能页保留根页，其他页面替换会话根。 */
    isFeature(id: string): boolean;

    /** 同步更新功能选中与主城内容显隐；null表示恢复主城内容。 */
    changed(id: string | null): void;
}

/** 登录根页互相替换；功能页保留主城根和共用顶底栏，准备成功后直接切换显示。 */
export class MainNavigation implements IPageNav {
    /** 当前已经挂载的页面ID；初始化前和销毁后为null，不表示尚在准备的意图。 */
    current: string | null = null;
    /** 功能页打开期间保留的根页标识；实例及资源统一由 GlobalUI 持有。 */
    private root: string | null = null;

    /**
     * 保存统一页面管理器、页面层与可选业务路由。
     * @param ui 应用已装配的页面管理器，负责生命周期和实例缓存。
     * @param parent 登录、主城与所有功能页的平级挂点。
     * @param features 功能页判定与显隐通知；未提供时所有页面按根页面替换。
     */
    constructor(
        private readonly ui: GlobalUI,
        private readonly parent: Node,
        private readonly features?: IFeatureNavigation,
    ) {
    }

    /** 将准备好的页面挂入导航；更换登录/主城根时清空旧页面缓存。 */
    openChild(id: string): void {
        const next = this.ui.createPageHost(id);
        if (!next) {
            throw new Error("页面未准备好：" + id);
        }
        const previous = this.current;
        next.parent = this.parent;
        this.current = id;
        if (previous && this.features?.isFeature(id)) {
            const replacing = this.root !== null;
            this.root ??= previous;
            this.features.changed(id);
            if (replacing) {
                this.ui.noteClosed(previous);
            }
            return;
        }
        if (previous) {
            this.ui.noteClosed(previous);
        }
        if (this.root) {
            this.ui.noteClosed(this.root);
            this.root = null;
        }
        this.ui.clearCached();
        this.features?.changed(null);
    }

    /** 同步返回主城并关闭功能页；返回false表示已在根页，身份重置可在关页完成后清空Model。 */
    back(): boolean {
        const root = this.root;
        if (!root) {
            return false;
        }
        this.ui.keepOnly(root);
        const previousId = this.current!;
        this.current = root;
        this.root = null;
        this.features?.changed(null);
        this.ui.noteClosed(previousId);
        return true;
    }

    /** 应用退出时取消准备任务并释放当前页和保留根；不延迟关闭或继续保存旧会话宿主。 */
    dispose(): void {
        this.ui.invalidatePending();
        if (this.current) {
            this.ui.noteClosed(this.current);
        }
        if (this.root) {
            this.ui.noteClosed(this.root);
            this.root = null;
        }
        this.current = null;
        this.ui.uninstall(this);
    }
}
