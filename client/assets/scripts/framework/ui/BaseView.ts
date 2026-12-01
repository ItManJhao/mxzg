/**
 * 页面生命周期基类：由 UIManager 调用创建、绑定、打开、关闭和释放钩子。
 * 关闭及异常退出时清理本页监听；业务 Model 和模块请求不随窗口释放。
 */
import { _decorator, Button, Component, Node, UITransform } from "cc";
import { GameLog } from "../../core/GameLog";
import { ViewCloseUtils } from "./ViewCloseUtils";
import type { ViewBinding } from "./UIRegistry";
import { EventScope } from "../EventScope";
import { EventDispatcher, type EventPayloads } from "../EventDispatcher";
import { SuperContent } from "./SuperContent";
import type { SuperScroll } from "./SuperScroll";
import { ViewportLayoutUtils } from "./ViewportLayoutUtils";
import type { VisibleBox } from "./ChromeLayoutUtils";

const { ccclass } = _decorator;

/**
 * 正式界面的基类。节点引用用子类上的 @property，不在这里搜整棵树。
 * 打开和关闭走 UIManager。生命周期由 run* 包一层，避免重复调用。
 * onCreate / onBind 一份实例只走一次。onOpen 每次显示一次。
 * onClose 每次关掉一次。onUnbind / dispose 卸掉时各一次。
 */
@ccclass("BaseView")
export class BaseView<TArgs = unknown> extends Component {
  protected args: TArgs | undefined;
  private ready: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((err: Error) => void) | null = null;
  private readySettled = false;
  private created = false;
  private bound = false;
  private shown = false;
  private unbound = false;
  private disposed = false;
  /** 由当前页面实例持有，打开时绑定交互，关闭时解绑，实例销毁时释放。 */
  private binding: ViewBinding | null = null;
  private readonly eventScope = new EventScope(this.constructor.name);

  /** 登记当前显示期的解除函数，关窗只清理本页拥有的监听。 */
  protected ownListener(stop: () => void): void { this.eventScope.add(stop); }

  /** 监听按钮点击，关窗时只从仍有效的节点解除本页回调。 */
  protected onClick(target: Button | Node, action: () => void): void {
    const node = target instanceof Node ? target : target.node;
    node.on(Button.EventType.CLICK, action, this);
    this.ownListener(() => {
      if (node.isValid) {
        node.off(Button.EventType.CLICK, action, this);
      }
    });
  }

  /** 登记当前显示期的全局事件，由窗口生命周期统一退订。 */
  protected onEvent<K extends keyof EventPayloads>(event: K, listener: (payload: EventPayloads[K]) => void): void {
    this.ownListener(EventDispatcher.instance.on(event, this, listener));
  }

  /** 按可见区域等比缩放面板，关窗后停止转屏适配和补帧。 */
  protected bindPanelScale(panel: UITransform, widthRatio = 1, heightRatio = 1,
      afterFit?: (visible: VisibleBox) => void): void {
    this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => {
      const visible = this.fitPanelScale(panel, widthRatio, heightRatio);
      afterFit?.(visible);
    }));
  }

  /** 立即适配面板并返回本次尺寸，供同次排版复用。 */
  protected fitPanelScale(panel: UITransform, widthRatio = 1, heightRatio = 1): VisibleBox {
    const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
    const scale = Math.min(1, visible.width * widthRatio / panel.width, visible.height * heightRatio / panel.height);
    panel.node.setScale(scale, scale, 1);
    return visible;
  }

  /** 绑定列表的渲染和可选选择回调，关窗时从原内容节点退订。 */
  protected bindScroll<T>(scroll: SuperScroll, onRender: (node: Node, item: T, index: number) => void,
      onSelect?: (item: T, index: number) => void): void {
    const content = scroll.list.node;
    content.on(SuperContent.RENDER_ITEM, onRender, this);
    if (onSelect) {
      content.on(SuperContent.SELECT_ITEM, onSelect, this);
    }
    this.ownListener(() => {
      if (content.isValid) {
        content.off(SuperContent.RENDER_ITEM, onRender, this);
        if (onSelect) {
          content.off(SuperContent.SELECT_ITEM, onSelect, this);
        }
      }
    });
  }

  /**
   * 为同一绘制方法创建稳定的事件回调，供多个 Model 的更新监听共用。
   * 本批最后一次通知交付后才读取 Model；期间关页会取消本次绘制，重开可以再次登记。
   */
  protected createRefreshListener(refresh: () => void): () => void {
    let releaseCloseListener: (() => void) | null = null;
    const repaint = () => {
      if (releaseCloseListener) {
        releaseCloseListener();
        releaseCloseListener = null;
        refresh.call(this);
      }
    };
    return () => {
      if (this.shown && !releaseCloseListener) {
        releaseCloseListener = this.onViewClose(() => { releaseCloseListener = null; });
        EventDispatcher.afterNotifications(repaint);
      }
    };
  }

  /**
   * 登记当前显示期的关闭清理；已关闭或未显示的页面立即清理，阻止迟到子窗挂载。
   * 返回值只解除本项登记，不执行清理；子窗关闭或归属转移后可提前释放父页引用。
   */
  public onViewClose(cleanup: () => void): () => void {
    if (!this.shown || this.disposed || this.unbound) {
      cleanup();
      return () => {};
    }
    let active = true;
    const stop = this.eventScope.add(() => {
      if (active) {
        active = false;
        cleanup();
      }
    });
    return () => {
      active = false;
      stop();
    };
  }

  /** UIManager 在首次打开前为页面安装交互绑定，缓存重开复用同一绑定。 */
  attachBinding(binding: ViewBinding): void {
    if (this.created || this.disposed || this.binding) {
      throw new Error("页面交互只能在实例创建前绑定一次");
    }
    if (typeof binding.show !== "function" || typeof binding.close !== "function") {
      throw new Error("BaseView.attachBinding 只接受页面生命周期适配器；模块 BaseController 必须由应用管理");
    }
    this.binding = binding;
  }

  /** 实例第一次挂上时。 */
  onCreate(): void {}

  /** 数据和节点绑上时。卸掉之前只走一次。 */
  onBind(): void {}

  /** 每次显示。UIManager 在预制挂进层之后调用。 */
  onOpen(args?: TArgs): void {
    this.args = args;
  }

  /** 每次关掉。退订放这里。 */
  onClose(): void {}

  /** 和节点解开。缓存的页面关掉时不走这里。 */
  onUnbind(): void {}

  /** 实例不要了。只走一次。 */
  dispose(): void {}

  /** 关掉自己这一页。不是最上面一层时 UIManager 不会拆下面的页。 */
  close(): void {
    ViewCloseUtils.requestViewClose(this);
  }

  whenReady(): Promise<void> {
    return this.ready || Promise.resolve();
  }

  /** 开始等待页面就绪；同步开页失败早于 whenReady 时也处理拒绝，原等待结果仍可读取。 */
  protected beginOpen(): void {
    if (this.ready) return;
    this.readySettled = false;
    this.ready = new Promise((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    // runOpen 可能在调用方取得等待前同步抛错并关页，保留原 Promise 给正常的错误处理入口。
    void this.ready.catch(() => {});
  }

  protected finishOpen(): void {
    if (this.readySettled) return;
    this.readySettled = true;
    const resolve = this.resolveReady;
    this.resolveReady = null;
    this.rejectReady = null;
    if (resolve) resolve();
  }

  /** 异步挂载失败。whenReady 必须拒绝，不能再当成打开成功。 */
  protected failOpen(err: Error): void {
    if (this.readySettled) return;
    this.readySettled = true;
    const reject = this.rejectReady;
    this.resolveReady = null;
    this.rejectReady = null;
    if (reject) reject(err);
  }

  runCreate(): void {
    if (this.created || this.disposed) return;
    this.created = true;
    this.onCreate();
  }

  runBind(): void {
    if (this.bound || this.unbound || this.disposed) return;
    this.runCreate();
    this.bound = true;
    this.onBind();
  }

  /** 完成绑定后打开页面；绑定或开页失败时解除本页监听，再向调用方报告原始错误。 */
  runOpen(args?: TArgs): void {
    if (this.disposed || this.unbound) return;
    try {
      this.runBind();
      this.args = args;
      this.shown = true;
      this.onOpen(args);
      this.binding?.show();
    } catch (error) {
      try { this.runClose(); }
      finally {
        EventDispatcher.instance.offTarget(this);
        this.eventScope.clear();
        throw error;
      }
    }
  }

  /** 关闭一次当前页面；业务关闭钩子失败时仍清理全局目标事件和其他订阅。 */
  runClose(): void {
    if (!this.shown) return;
    this.shown = false;
    try { this.binding?.close(); }
    finally {
      try { this.onClose(); }
      finally {
        EventDispatcher.instance.offTarget(this);
        this.eventScope.clear();
      }
    }
  }

  runUnbind(): void {
    if (!this.bound || this.unbound) return;
    this.unbound = true;
    this.bound = false;
    this.onUnbind();
  }

  /** 释放界面；任一关闭钩子失败时仍执行后续解绑、销毁和监听清理。 */
  runDispose(): void {
    if (this.disposed) return;
    try {
      try { this.runClose(); }
      finally {
        try { this.runUnbind(); }
        finally {
          this.disposed = true;
          this.dispose();
        }
      }
    } finally {
      this.binding = null;
      EventDispatcher.instance.offTarget(this);
      this.eventScope.clear();
    }
  }

  /** 引擎直接销毁时仍释放页面。记录业务清理异常，让引擎继续销毁其他组件。 */
  onDestroy(): void {
    try {
      this.runDispose();
    } catch (error) {
      const detail = error instanceof Error ? error.stack || error.message : String(error);
      GameLog.shared.classified("FRAMEWORK", "error", "BaseView", this.constructor.name + " 销毁清理失败 " + detail);
    }
  }
}
