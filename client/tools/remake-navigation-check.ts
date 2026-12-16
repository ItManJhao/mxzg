/** 应用导航回归：检查替换、缓存复用、注销清空及异步取消，不连接游戏服务器。 */
import type { IHomeActions } from "../assets/scripts/features/home/data/HomeViewData";
import { strict as assert } from "node:assert";
import { Node, Prefab } from "cc";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
import { UILayer } from "../assets/scripts/kernel/framework/ui/UILayer";
import { MainNavigation } from "../assets/scripts/game/app/MainNavigation";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { HomePageBinding } from "../assets/scripts/features/home/ui/HomePageBinding";
import { FirstSummonView } from "../assets/scripts/features/hero/ui/FirstSummonView";
import { readFileSync } from "node:fs";
import { join } from "node:path";

class LoginFixture extends BaseView {}
class HomeFixture extends BaseView {}
class FailedFixture extends BaseView {}
class SlowFixture extends BaseView {}
class ThrowingFixture extends BaseView {
  /** 模拟主城开始异步加载后，绑定同步刷新时抛错。 */
  onOpen(): void { this.beginOpen(); }

  /** 模拟旧主城在关闭时拒绝尚未交给调用方的就绪等待。 */
  onClose(): void { this.failOpen(new Error("页面已关")); }
}
class ResidentFixture extends BaseView {}
class FeatureFixture extends BaseView {}
class AlternateFeatureFixture extends BaseView {}
class PreparedFixture extends BaseView {}
class PreparingFixture extends BaseView {}

/** 换号先关页的真实导航回归：功能页同步退订，缓存及迟到开窗不得保留旧页面。 */
async function checkIdentityCleanup(): Promise<void> {
  const ui = new GlobalUI();
  const root = new Node("IdentityCanvas");
  const content = new Node("HomeContent");
  let listening = false;
  class IdentityHome extends BaseView {}
  class IdentityFeature extends BaseView {
    /** 模拟页面已经订阅Model，关闭必须在下一次数据重置前解除。 */
    onOpen(): void { listening = true; }
    /** 用可观察的订阅状态验证同步关页，不检查框架内部实现。 */
    onClose(): void { listening = false; }
  }
  class IdentityPopup extends BaseView {}
  const nav = new MainNavigation(ui, root, {
    parent: id => id === "identity-feature" ? root : null,
    changed: id => { content.active = id === null; },
  });
  ui.install(nav, { showToast: () => {} });
  const prefab = (ctor: new () => BaseView) => Object.assign(new Prefab(), {
    _instantiate: () => { const node = new Node("IdentityPage"); node.addComponent(ctor); return node; },
  });
  const unregister = [
    UIRegistry.registerView(IdentityHome, { id: "identity-home", prefab: "test", layer: UILayer.Page,
      cache: false, allowMultiple: false, load: async () => prefab(IdentityHome) }),
    UIRegistry.registerView(IdentityFeature, { id: "identity-feature", prefab: "test", layer: UILayer.Page,
      cache: true, allowMultiple: false, load: async () => prefab(IdentityFeature) }),
  ];
  // 切到新号时取名窗可能比新主城更早到达同一宿主。
  const dialog = new Node("RoleDialog");
  dialog.parent = root;
  const home = await ui.open(IdentityHome);
  assert(home.node.parent!.getSiblingIndex() < dialog.getSiblingIndex(), "换号后主城根页必须位于已有弹窗之下");
  dialog.destroy();
  const feature = await ui.open(IdentityFeature);
  assert.equal(listening, true);
  assert.equal(content.active, false, "功能页挂载完成时主城内容已隐藏");
  ui.invalidatePending();
  assert.equal(nav.back(), true);
  assert.equal(listening, false, "Model清空之前页面已经退订");
  assert.equal(content.active, true, "立即返回恢复主城内容");
  ui.clearCached();
  assert.equal(feature.node.isValid, false, "旧身份闲置实例同步销毁");
  let finishPopup!: (value: Prefab) => void;
  ui.setResidentHost("identity-modal", () => root);
  unregister.push(UIRegistry.registerView(IdentityPopup, { id: "identity-popup", prefab: "test", layer: UILayer.Popup,
    hostId: "identity-modal", cache: false, allowMultiple: false,
    load: () => new Promise(resolve => { finishPopup = resolve; }) }));
  const opening = ui.open(IdentityPopup);
  const openingCancelled = assert.rejects(opening, GlobalUI.isOpenCancelled);
  // 弹窗任务先登记再进入加载；等真实加载口被调用，才模拟旧身份在准备期间退出。
  for (let turn = 0; turn < 20 && !finishPopup; turn++) {
    await Promise.resolve();
  }
  assert.equal(typeof finishPopup, "function");
  ui.closeById("identity-popup");
  finishPopup(prefab(IdentityPopup));
  await openingCancelled;
  assert.equal(ui.snapshot().residents, 0, "迟到的旧身份弹窗不得重新出现");
  nav.dispose();
  for (const stop of unregister) stop();
  content.destroy();
  root.destroy();
}

/** 取消等待时无须业务发出就绪事件。旧页关闭钩子异常也不能带走新页面。 */
async function checkPageCleanup(): Promise<void> {
  const ui = new GlobalUI();
  const root = new Node("CleanupCanvas");
  const nav = new MainNavigation(ui, root);
  const notices: string[] = [];
  let opened!: () => void;
  const started = new Promise<void>(resolve => { opened = resolve; });
  let closed = 0;
  let disposed = 0;
  class ReadyPage extends BaseView {}
  class WaitingPage extends BaseView {
    /** 模拟长时间未就绪的界面，其关闭和释放必须独立于加载结束。 */
    onOpen(): void { this.beginOpen(); opened(); }

    /** 记录页面是否先退出显示期。 */
    onClose(): void { closed++; }

    /** 记录本次实例是否随取消释放。 */
    dispose(): void { disposed++; }
  }
  class FailingPage extends BaseView {
    /** 模拟业务关闭钩子在回收节点时抛错。 */
    onClose(): void { throw new Error("fixture cleanup failed"); }

    /** 记录异常发生后业务实例是否仍完成释放。 */
    dispose(): void { disposed++; }
  }
  const unregister = [ReadyPage, WaitingPage, FailingPage].map(ctor => UIRegistry.registerView(ctor, {
    id: ctor.name, prefab: "test", layer: UILayer.Page, cache: ctor === FailingPage, allowMultiple: false,
    load: async () => Object.assign(new Prefab(), {
      _instantiate: () => {
        const node = new Node(ctor.name);
        node.addComponent(ctor);
        return node;
      },
    }),
  }));
  ui.install(nav, { showToast: notice => { notices.push(notice); } });
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const initial = await ui.open(ReadyPage);
    const opening = ui.open(WaitingPage);
    const cancelled = assert.rejects(opening, GlobalUI.isOpenCancelled);
    const timeout = new Promise<never>((_resolve, reject) => {
      deadline = setTimeout(() => reject(new Error("未就绪的页面没有取消")), 1000);
    });
    await Promise.race([started, timeout]);
    ui.keepOnly(ReadyPage.name);
    await Promise.race([cancelled, timeout]);
    clearTimeout(deadline);
    assert.equal(closed, 1);
    assert.equal(disposed, 1);
    assert(initial.node.isValid);
    assert.equal(nav.current, ReadyPage.name);

    const failing = await ui.open(FailingPage);
    const next = await ui.open(ReadyPage);
    assert.equal(nav.current, ReadyPage.name);
    assert(next.node.isValid);
    assert.equal(failing.node.isValid, false);
    assert.equal(ui.snapshot().cached, 0, "关闭失败的实例不能再次使用");
    assert.equal(disposed, 2);
    assert.deepEqual(notices, [], "关页异常和正常取消均不报页面打开失败");

    const external = new Node("ExternalDestroy");
    const externalView = external.addComponent(FailingPage);
    externalView.runOpen();
    // 测试引擎替身不调用组件销毁钩子，在这里模拟 Creator 的生命周期入口。
    assert.doesNotThrow(() => externalView.onDestroy(), "异常不会逃出引擎的销毁回调");
    assert.equal(disposed, 3);
    external.destroy();
  } finally {
    clearTimeout(deadline);
    nav.dispose();
    for (const stop of unregister) stop();
    root.destroy();
  }
}

/** 沿真实页面管理入口验证同步切换、缓存复用、取消和身份清理，不等待动画或连接服务器。 */
async function main() {
  await checkIdentityCleanup();
  await checkPageCleanup();
  const ui = new GlobalUI();
  const parent = new Node("Canvas");
  const nav = new MainNavigation(ui, parent);
  ui.install(nav, { showToast: () => {} });
  const counters = new Map<string, { created: number; shown: number; closed: number }>();
  const hosts = new Map<string, Node>();
  /** 返回生命周期计数；夹具只提供可实例化Prefab，挂载与拥有者保护走生产spawn路径。 */
  function register(ctor: new () => BaseView, id: string, load: () => Promise<Prefab> = async () => new Prefab(), throwOnShow = false, resident = false, cache = false,
    prepare?: () => Promise<void>) {
    const count = { created: 0, shown: 0, closed: 0 }; counters.set(id, count);
    /** 保留注入加载器的失败/取消时序，成功时由引擎替身实例化真实View节点。 */
    async function loadFixturePrefab(): Promise<Prefab> {
      const prefab = await load();
      return Object.assign(prefab, {
        _instantiate: () => {
          const node = new Node(id);
          node.addComponent(ctor);
          hosts.set(id, node);
          return node;
        },
      });
    }
    UIRegistry.registerView(ctor, { id, prefab: "prefabs/test/" + id, layer: resident ? UILayer.Popup : UILayer.Page,
      cache, allowMultiple: false, hostId: resident ? "popup" : undefined, load: loadFixturePrefab, prepare,
      createBinding: () => { count.created++; return {
        show: () => { count.shown++; if (throwOnShow) throw new Error("Controller initialization failed"); },
        close: () => { count.closed++; },
      }; },
    });
    return count;
  }
  const login = register(LoginFixture, "test-remake-login");
  const home = register(HomeFixture, "test-remake-home");
  await ui.open(LoginFixture);
  const originalLoginHost = hosts.get("test-remake-login")!;
  await ui.open(LoginFixture);
  assert.equal(login.created, 1, "repeated open does not create a second controller");
  await ui.open(HomeFixture);
  assert.equal(nav.current, "test-remake-home");
  assert.equal(login.closed, 1);
  assert.equal(originalLoginHost.isValid, false);
  assert.equal(parent.children.length, 1);
  const originalHomeHost = hosts.get("test-remake-home")!;

  register(FailedFixture, "test-remake-failed", async () => { throw new Error("Prefab load failed"); });
  await assert.rejects(ui.open(FailedFixture), /Prefab load failed/);
  assert.equal(nav.current, "test-remake-home");
  assert(originalHomeHost.isValid, "a failed next page preserves the existing visible page");

  let preparedLoads = 0;
  register(PreparedFixture, "test-config-failed", async () => { preparedLoads++; return new Prefab(); },
    false, false, false, async () => { throw new Error("page configuration failed"); });
  await assert.rejects(ui.open(PreparedFixture), /page configuration failed/);
  assert.equal(preparedLoads, 0, "页面配置失败不下载Prefab，不实例化Controller");
  assert.equal(counters.get("test-config-failed")!.created, 0);
  assert.equal(nav.current, "test-remake-home");
  assert(originalHomeHost.isValid, "配置失败保留当前页");

  let finishConfiguration!: () => void;
  register(PreparingFixture, "test-config-cancelled", async () => { preparedLoads++; return new Prefab(); },
    false, false, false, () => new Promise(resolve => { finishConfiguration = resolve; }));
  const preparing = ui.open(PreparingFixture);
  const cancelledPreparation = assert.rejects(preparing, GlobalUI.isOpenCancelled);
  ui.keepOnly("test-remake-home");
  finishConfiguration();
  await cancelledPreparation;
  assert.equal(preparedLoads, 0, "配置等待期间取消后不继续下载页面");
  assert.equal(counters.get("test-config-cancelled")!.created, 0);
  assert.equal(nav.current, "test-remake-home");

  let finish!: (prefab: Prefab) => void;
  register(SlowFixture, "test-remake-slow", () => new Promise(resolve => { finish = resolve; }));
  const pending = ui.open(SlowFixture);
  ui.keepOnly("test-remake-home");
  finish(new Prefab());
  await assert.rejects(pending, GlobalUI.isOpenCancelled);
  assert.equal(counters.get("test-remake-slow")!.created, 0, "取消后迟到的预制体不能创建页面");
  assert.equal(hosts.has("test-remake-slow"), false);
  assert.equal(nav.current, "test-remake-home");

  const broken = register(ThrowingFixture, "test-remake-throwing", undefined, true);
  const unexpectedRejections: unknown[] = [];
  const recordRejection = (error: unknown) => { unexpectedRejections.push(error); };
  process.on("unhandledRejection", recordRejection);
  try {
    await assert.rejects(ui.open(ThrowingFixture), /Controller initialization failed/);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(unexpectedRejections, [], "开页原错交由调用方，关页不再产生额外的未处理拒绝");
  } finally {
    process.off("unhandledRejection", recordRejection);
  }
  assert.equal(broken.closed, 1, "a show failure cleans up partially initialized controllers");
  assert.equal(hosts.get("test-remake-throwing")!.isValid, false);

  const popup = new Node("PopupHost");
  ui.setResidentHost("popup", () => popup);
  const resident = register(ResidentFixture, "test-remake-resident", undefined, false, true);
  await ui.open(ResidentFixture);
  ui.closeById("test-remake-resident");
  assert.equal(resident.created, 1); assert.equal(resident.closed, 1);
  assert.equal(nav.current, "test-remake-home");

  nav.dispose();
  assert.equal(home.closed, 1);
  assert.equal(parent.children.length, 0);
  await assert.rejects(ui.open(LoginFixture), /页面栈/);
  assert.throws(() => UIRegistry.registerView(LoginFixture, { id: "second-id", prefab: "unused", layer: UILayer.Page, cache: false, allowMultiple: false }), /多个页面/);
  const unregisterOld = UIRegistry.registerView(LoginFixture, { id: "test-remake-login", prefab: "old", layer: UILayer.Page, cache: false, allowMultiple: false });
  const unregisterCurrent = UIRegistry.registerView(LoginFixture, { id: "test-remake-login", prefab: "current", layer: UILayer.Page, cache: false, allowMultiple: false });
  unregisterOld(); assert.equal(UIRegistry.viewCtorById("test-remake-login"), LoginFixture, "old application cleanup must not unregister the new owner");
  unregisterCurrent(); assert.equal(UIRegistry.viewCtorById("test-remake-login"), null);

  let slot: Node | null = null;
  const changes: Array<string | null> = [];
  const featureNav = new MainNavigation(ui, parent, {
    parent: id => id === "test-remake-feature" || id === "test-remake-feature-alt" ? slot : null,
    changed: id => { changes.push(id); },
  });
  ui.install(featureNav, { showToast: () => {} });
  const keptHome = register(HomeFixture, "test-remake-home");
  const feature = register(FeatureFixture, "test-remake-feature", undefined, false, false, true);
  const alternateFeature = register(AlternateFeatureFixture, "test-remake-feature-alt");
  register(LoginFixture, "test-remake-login");
  await ui.open(HomeFixture);
  const keptHomeNode = hosts.get("test-remake-home")!;
  slot = new Node("MiddleContent"); slot.parent = keptHomeNode;
  await ui.open(FeatureFixture);
  assert.equal(hosts.get("test-remake-feature")!.parent!.parent, slot);
  assert(ui.isOpen("test-remake-home") && keptHomeNode.isValid);
  assert.equal(keptHome.closed, 0, "feature keeps the shared home and HUD controller alive");
  const cachedFeature = hosts.get("test-remake-feature")!;
  assert.equal(featureNav.back(), true);
  assert(cachedFeature.isValid, "实际导航不能销毁已缓存功能页");
  assert.equal(ui.snapshot().cached, 1);
  assert.equal(feature.closed, 1); assert.equal(keptHome.closed, 0);
  assert.equal(featureNav.current, "test-remake-home");
  assert.equal(featureNav.back(), false, "home cannot return to a previous session");
  await ui.open(FeatureFixture);
  assert.equal(hosts.get("test-remake-feature"), cachedFeature, "重新打开复用原实例");
  assert.equal(cachedFeature.parent!.active, true, "缓存宿主重开恢复激活");
  await ui.open(AlternateFeatureFixture);
  assert.equal(feature.closed, 2, "新功能页准备成功后立即关闭旧页监听，不等待动画计时");
  assert.equal(cachedFeature.parent!.active, false, "旧功能页立即隐藏并交回缓存");
  assert.equal(alternateFeature.closed, 0);
  const alternateHost = hosts.get("test-remake-feature-alt")!;
  await ui.open(FeatureFixture);
  assert.equal(alternateFeature.closed, 1, "再次切页同步关闭未缓存页面");
  assert.equal(alternateHost.isValid, false, "无缓存的旧页在切换完成前已释放");
  assert.equal(hosts.get("test-remake-feature"), cachedFeature, "连续切换仍使用原缓存实例");
  await ui.open(LoginFixture);
  assert.equal(ui.snapshot().cached, 0, "根页面替换清空旧会话缓存");
  assert.equal(cachedFeature.isValid, false);
  assert.equal(feature.closed, 3); assert.equal(keptHome.closed, 1, "logout disposes both feature and home");
  assert.equal(featureNav.current, "test-remake-login");
  assert.equal(parent.children.length, 1);
  assert(changes.includes("test-remake-feature") && changes[changes.length - 1] === null);
  await ui.open(HomeFixture);
  slot = new Node("NextMiddleContent"); slot.parent = hosts.get("test-remake-home")!;
  let finishFeature!: (prefab: Prefab) => void;
  const slowFeature = register(FeatureFixture, "test-remake-feature", () => new Promise(resolve => { finishFeature = resolve; }));
  const cancelledFeature = ui.open(FeatureFixture);
  ui.keepOnly("test-remake-home"); finishFeature(new Prefab());
  await assert.rejects(cancelledFeature, GlobalUI.isOpenCancelled);
  assert.equal(featureNav.current, "test-remake-home"); assert.equal(slowFeature.created, 0);
  register(FeatureFixture, "test-remake-feature");
  await ui.open(FeatureFixture); featureNav.dispose();
  assert.equal(parent.children.length, 0, "application disposal removes feature and root hosts");

  // 用维护入口的时间参数验证关闭实例的十分钟闲置期和六页容量。
  const cacheUi = new GlobalUI();
  const cacheRoot = new Node("CacheRoot");
  const cacheNav = new MainNavigation(cacheUi, cacheRoot, {
    parent: id => id.startsWith("cache-") ? cacheRoot : null,
    changed: () => {},
  });
  cacheUi.install(cacheNav, { showToast: () => {} });
  class CacheRootView extends BaseView {}
  UIRegistry.registerView(CacheRootView, { id: "cache-root", prefab: "test", layer: UILayer.Page,
    cache: false, allowMultiple: false,
    load: async () => Object.assign(new Prefab(), {
      _instantiate: () => {
        const node = new Node("Root");
        node.addComponent(CacheRootView);
        return node;
      },
    }),
  });
  await cacheUi.open(CacheRootView);
  const instances: BaseView[] = [];
  assert.equal(GlobalUI.maxCachedPages, 6);
  assert.equal(GlobalUI.cacheIdleMs, 600_000);
  const beforeFirstClose = GlobalLog.monoNow();
  for (let i = 0; i <= GlobalUI.maxCachedPages; i++) {
    class CachedView extends BaseView {}
    UIRegistry.registerView(CachedView, { id: "cache-" + i, prefab: "test", layer: UILayer.Page,
      cache: true, allowMultiple: false,
      load: async () => Object.assign(new Prefab(), {
        _instantiate: () => {
          const node = new Node("Cached");
          node.addComponent(CachedView);
          return node;
        },
      }),
    });
    const instance = await cacheUi.open(CachedView);
    instances.push(instance);
    if (i === 0) assert.equal(cacheUi.collectCached(GlobalLog.monoNow() + GlobalUI.cacheIdleMs), 0);
    assert(instance.node.isValid, "在屏幕上的实例不受闲置清理影响");
    cacheNav.back();
  }
  assert.equal(cacheUi.snapshot().cached, GlobalUI.maxCachedPages, "闲置页面不超过数量上限");
  assert(!instances[0].node.isValid, "超过上限先淘汰最早关闭的页面");
  assert(instances.slice(1).every(instance => instance.node.isValid), "后关闭的六个页面仍可重用");
  assert.equal(cacheUi.collectCached(beforeFirstClose + GlobalUI.cacheIdleMs - 1), 0);
  assert.equal(cacheUi.collectCached(GlobalLog.monoNow() + GlobalUI.cacheIdleMs), GlobalUI.maxCachedPages);
  assert.equal(cacheUi.snapshot().cached, 0);
  for (const instance of instances) assert(!instance.node.isValid, "过期界面节点被销毁");
  cacheNav.dispose();

  const model = new AccountModel();
  let renders = 0; let actions: IHomeActions | null = null;
  let notice = "";
  const controller = new HomePageBinding(model, { bind: callbacks => { actions = callbacks; return () => { actions = null; }; }, render: () => { renders++; }, showNotice: text => { notice = text; } });
  model.replace({ busy: false, role: { id: "one", nickname: "one", level: 1, gold: 0, diamonds: 0 }, error: "" });
  controller.show(); controller.show(); assert.equal(renders, 1);
  assert(actions);
  (actions as IHomeActions).openFeature("hero"); assert.equal(notice, "该模块暂停，待登录和背包完善后按原项目重做");
  (actions as IHomeActions).openFeature("city"); assert.equal(notice, "");
  controller.close(); const closedRenders = renders;
  model.replace({ busy: false, role: null, error: "later" }); assert.equal(renders, closedRenders);
  assert.equal(actions, null);

  const picked: string[] = [];
  const enabled = new HomePageBinding(model, { bind: callbacks => { actions = callbacks; return () => { actions = null; }; },
    render: () => {}, showNotice: text => { notice = text; } }, { tabs: ["bag", "hero"], open: id => {
      if (id !== "bag" && id !== "city" && id !== "hero") return false;
      picked.push(id); return true;
    } });
  enabled.show();
    assert.deepEqual((actions as IHomeActions).availableFeatures, ["bag", "hero"]);
  (actions as IHomeActions).openFeature("bag"); assert.deepEqual(picked, ["bag"]);
  (actions as IHomeActions).openFeature("hero"); assert.deepEqual(picked,["bag","hero"]);
  enabled.close();
  const summonPages: string[] = [];
  const navigation = new HomeFeatureNavigation({
    keepOnly: () => {},
    openById: async id => { summonPages.push(id); },
    back: () => false,
  }, {
    current: () => "remake-home",
    authorized: () => !!model.snapshot.role && !model.snapshot.busy,
    notice: () => {},
  });
  const map = new HomePageBinding(model, {
    bind: callbacks => { actions = callbacks; return () => { actions = null; }; },
    render: () => {},
    showNotice: () => {},
  }, { tabs: HomeFeatureNavigation.tabs, open: id => navigation.open(id) });
  map.show();
  const mapActions = actions as IHomeActions;
  try {
    mapActions.openFeature("main_summon");
    assert.deepEqual(summonPages, [], "缺少角色时点击召唤法阵不打开页面");
    const role = { id: "two", nickname: "two", level: 1, gold: 0, diamonds: 0 };
    model.replace({ busy: true, role, error: "" });
    mapActions.openFeature("main_summon");
    assert.deepEqual(summonPages, [], "角色尚在切换时等待同步");
    model.replace({ busy: false, role, error: "" });
    mapActions.openFeature("main_summon");
    assert.deepEqual(summonPages, ["first-summon"], "召唤法阵复用主城功能页导航");
    assert.equal(UIRegistry.viewSpecOf(FirstSummonView)?.layer, UILayer.Page);
    assert.equal(HomeFeatureNavigation.tabForPage("first-summon"), "summon");
    assert.deepEqual(HomeFeatureNavigation.tabs, ["hero", "bag", "battle", "dungeon", "clan", "fetter"],
      "召唤走主城地图入口，VIP 与已开放的其他功能使用底栏入口");
    map.close();
    mapActions.openFeature("main_summon");
    assert.deepEqual(summonPages, ["first-summon"], "主城关闭后，旧点击不再打开页面");
  } finally {
    navigation.dispose();
    map.close();
  }

  const assets = join(process.cwd(), "client/assets");
  const prefab = JSON.parse(readFileSync(join(assets, "bundles/module/home/prefabs/HomeView.prefab"), "utf8"));
  const view = prefab.find((row: Record<string, unknown>) => row.cityHost && row.chromeHost);
  assert.equal(view.noticeLabel, undefined, "主城操作反馈统一使用全局飘字");
  assert.equal(view.noticePanel, undefined, "主城不再保留独立提示面板");
  assert.equal(prefab[view.cityHost.__id__].__type__, "cc.Node");
  const scene = JSON.parse(readFileSync(join(assets, "scenes/MainScene.scene"), "utf8"));
  assert(scene.some((row: Record<string, unknown>) => row.loadingPrefab && row.socketUrl));
  console.log("remake-navigation-check passed: explicit registration, shared GlobalUI, controller cleanup, replacement, failure/cancellation, logout and Prefab bindings");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
