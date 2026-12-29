/** 启动与取消、根页失败诊断、独立提示和资源结束后的行为检查；渲染由 Creator 验收。 */
import { installUiLocale } from "./LocalizedUiFixture";
import { strict as assert } from "node:assert";
import { mock } from "node:test";
import { readFileSync } from "node:fs";
import { createdNodes, director, Director, Node, Overflow, UIOpacity, UITransform } from "cc";
import { StartupFlowUtils, StartupCancelled } from "../assets/scripts/game/app/StartupFlowUtils";
import { MainApp } from "../assets/scripts/game/app/MainApp";
import { LoginEntry } from "../assets/scripts/game/app/LoginEntry";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { RankingController } from "../assets/scripts/features/ranking/RankingController";
import { BaseController } from "../assets/scripts/kernel/framework/BaseController";
import { MainChapterSession } from "../assets/scripts/features/battle/MainChapterSession";
import { GuildDungeonController } from "../assets/scripts/features/guild/GuildDungeonController";
import { GuildWorldBossController } from "../assets/scripts/features/guild/GuildWorldBossController";
import { GuildWarController } from "../assets/scripts/features/guild/GuildWarController";
import { GuildTechnologyController } from "../assets/scripts/features/guild/GuildTechnologyController";
import { ChatController } from "../assets/scripts/features/chat/ChatController";
import { MailController } from "../assets/scripts/features/mail/MailController";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { LogoSplashUtils, LOGO_BGM } from "../assets/scripts/game/app/LogoSplashUtils";
import { resources, AudioClip, AudioSource } from "cc";
import { GlobalToast } from "../assets/scripts/kernel/framework/ui/GlobalToast";
import { TrackedTimers } from "../assets/scripts/kernel/framework/TrackedTimers";
import { Label } from "cc";
import { PageLayers } from "../assets/scripts/game/app/PageLayers";
import { DevelopmentPreview } from "../assets/scripts/game/app/DevelopmentPreview";
import { BattleReplayPreview } from "../assets/scripts/features/battle/ui/BattleReplayPreview";
import { BootChrome } from "../assets/scripts/game/app/BootChrome";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { RedDotBinding } from "../assets/scripts/kernel/framework/ui/RedDotBinding";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { RedDotFixture } from "./RedDotFixture";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};

/** 观察原有启动与清理顺序不同的玩法，实际调用仍交给控制器，不改监听与协议行为。 */
function observeSessionOrder(): { started: string[]; reset: string[]; disposed: string[]; restore: () => void } {
  const recorded = new Map<BaseController, string>([
    [GuildDungeonController.instance, "公会副本"], [GuildWorldBossController.instance, "世界首领"],
    [GuildWarController.instance, "公会战"], [GuildTechnologyController.instance, "公会科技"],
    [ChatController.instance, "聊天"], [MailController.instance, "邮件"],
  ]);
  const started: string[] = [];
  const reset: string[] = [];
  const disposed: string[] = [];
  const methods = [["initialize", started], ["resetSession", reset], ["dispose", disposed]] as const;
  const observers = methods.map(([method, calls]) => {
    const original = BaseController.prototype[method];
    return mock.method(BaseController.prototype, method, function(this: BaseController) {
      const name = recorded.get(this);
      if (name) {
        calls.push(name);
      }
      original.call(this);
    });
  });
  const chapterReset = MainChapterSession.prototype.resetSession;
  const chapter = mock.method(MainChapterSession.prototype, "resetSession", function(this: MainChapterSession) {
    reset.push("主线宝箱");
    chapterReset.call(this);
  });
  return { started, reset, disposed, restore: () => {
    chapter.mock.restore();
    for (const observer of observers) {
      observer.mock.restore();
    }
  } };
}

/** 连续装配两次场景，从登录首包和退出角色检查玩法启动、重置、销毁的顺序与连接回收。 */
async function checkModuleLifecycle(): Promise<void> {
  for (let launch = 0; launch < 2; launch++) {
    const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
    const preview = new DevelopmentPreview(null, null, () => true);
    const order = observeSessionOrder();
    const resetOrder = ["公会科技", "公会副本", "世界首领", "公会战", "邮件", "聊天"];
    const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
    try {
      assert.equal(typeof account.controller.onInitialized, "function");
      assert.equal(account.socket.onState, account.controller.onInitialized);
      assert.equal(typeof account.socket.onPush, "function");
      modules.setHomeReady(false);
      assert.deepEqual(order.started, ["公会副本", "世界首领", "公会战", "公会科技", "聊天", "邮件"]);
      const role = { id: "lifecycle", serverId: "local-1", nickname: "装配测试", level: 1, gold: 0, diamonds: 0 };
      account.model.replace({ busy: false, role, error: "" });
      account.controller.onInitialized!({ version: 1, kind: "response", name: "session.login", ok: true,
        body: { initial: { revision: 1, role, inventory: [], heroes: [] } } });
      order.reset.length = 0;
      account.model.replace({ busy: false, role: null, error: "" });
      assert.deepEqual(order.reset, ["主线宝箱", ...resetOrder]);
    } finally {
      preview.dispose();
      modules.dispose();
      account.controller.dispose();
      order.restore();
    }
    assert.deepEqual(order.disposed, resetOrder);
    assert.equal(account.socket.onState, null);
    assert.equal(account.socket.onPush, null);
    assert.equal(account.controller.onInitialized, null);
  }
}

/** 角色首次开圣龙会提交资产并再次通知主城就绪，不能重复消耗首秒请求额度。 */
async function checkHomePrefetch(): Promise<void> {
  const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
  const preview = new DevelopmentPreview(null, null, () => true);
  const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
  const expected = ["quest.list", "ranking.overview", "friend.state", "mail.list"];
  const sent: string[] = [];
  const requests = mock.method(AccountOperations.prototype, "deliver", async (name: string) => {
    if (expected.includes(name)) sent.push(name);
  });
  const conditions = mock.method(ProjectConfigStore.instance, "getConfig", () => undefined);
  const ranking = RankingController.instance;
  const setUnlocked = ranking.setUnlocked.bind(ranking);
  const access = mock.method(ranking, "setUnlocked", () => setUnlocked(!!account.model.snapshot.role));
  const login = (id: string) => {
    const role = { id, serverId: "local-1", nickname: id, level: 1, gold: 0, diamonds: 0 };
    account.model.replace({ busy: false, role, error: "" });
    account.controller.onInitialized!({ version: 1, kind: "response", name: "session.login", ok: true,
      body: { initial: { revision: 1, role, inventory: [], heroes: [] } } });
  };
  const enter = async () => {
    modules.setHomeReady(true);
    modules.setHomeReady(true);
    await new Promise<void>(resolve => setImmediate(resolve));
    modules.setHomeReady(true);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(sent.splice(0), expected, "在途与已回包两种时机均只预读一次");
  };
  try {
    login("entry-a");
    await enter();
    modules.setHomeReady(false);
    await enter();
    account.model.replace({ busy: false, role: null, error: "" });
    modules.setHomeReady(false);
    login("entry-b");
    await enter();
    account.controller.onInitialized!({ version: 1, kind: "response", name: "session.authenticate", ok: true,
      body: { initial: { revision: 1, role: account.model.snapshot.role, inventory: [], heroes: [] } } });
    modules.setHomeReady(true);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(sent.splice(0), expected, "重连成功仍须独立补读一次");
    // 真实 140 级重连帧的首批 5 条副本和 11 条商业同时占满长连接，四个入口必须等余量。
    const authenticate = () => account.controller.onInitialized!({
      version: 1, kind: "response", name: "session.authenticate", ok: true,
      body: { initial: { revision: 1, role: account.model.snapshot.role, inventory: [], heroes: [] } },
    });
    const pending = (account.socket as any).pending;
    const tick = () => (modules as any).resumeHomeReads();
    const fill = (size: number) => {
      pending.clear();
      for (let i = 0; i < size; i++) pending.set(String(i), {});
    };
    try {
      fill(16);
      authenticate();
      modules.setHomeReady(true);
      assert.deepEqual(sent, [], "满载重连不能向连接继续提交四项预读");
      tick();
      fill(11);
      tick();
      assert.deepEqual(sent, [], "给排行详情和好友搜索保留两席");
      fill(10);
      tick();
      await new Promise<void>(resolve => setImmediate(resolve));
      tick();
      assert.deepEqual(sent.splice(0), expected, "余量足够后四项各补查一次");
      fill(16);
      authenticate();
      account.socket.onDisconnected?.("retry");
      fill(0);
      tick();
      assert.deepEqual(sent, [], "已断开的会话不能继续预读");
      fill(16);
      authenticate();
      modules.setHomeReady(false);
      fill(0);
      tick();
      authenticate();
      assert.deepEqual(sent, [], "退出主城或角色仍未入城不得抢先补读");
      await enter();
      fill(16);
      authenticate();
      account.model.replace({ busy: false, role: null, error: "" });
      fill(0);
      tick();
      assert.deepEqual(sent, [], "旧角色预读不可跨会话");
    } finally {
      pending.clear();
    }
  } finally {
    conditions.mock.restore();
    access.mock.restore();
    requests.mock.restore();
    preview.dispose();
    modules.dispose();
    account.controller.dispose();
  }
}

/** 登录快照确认的召唤红点应跟随主城第一次绘制，过期路由不启动角色提醒。 */
async function checkFirstHomeRedDot(): Promise<void> {
  const app: any = new MainApp();
  app.alive = true;
  const host = new Node("HomeRedDotAnchor");
  const restore = RedDotFixture.stubLoad();
  const manager = GlobalRedDot.instance;
  const binding = RedDotBinding.atAnchor(host, GameRedDotKey.SUMMON);
  let ready = 0;
  app.modules = { prepareHomeRedDots: () => {
    ready++;
    manager.set(GameRedDotKey.SUMMON_ADVANCED, true);
  } };
  const paint = deferred();
  try {
    app.afterPaint = async () => {};
    await app.reveal(-1, true);
    assert.equal(ready, 0, "过期路由不得启动红点");
    app.afterPaint = () => paint.promise;
    const reveal = app.reveal(0, true);
    assert.equal(ready, 1, "当前主城在第一次等待绘制前提交提醒");
    await new Promise<void>(resolve => setImmediate(resolve));
    assert(host.getChildByName("RedDot")?.active, "主城第一次绘制前应已挂载首包确认的红点");
    paint.resolve();
    await reveal;
  } finally {
    paint.resolve();
    binding.dispose();
    manager.reset();
    restore();
    host.destroy();
    app.modules = null;
    app.onDestroy();
  }
}

/** 从主城打开失败路径检查日志保留原始错误和设备环境，用户仍能收到重试提示。 */
async function checkHomeFailureContext(): Promise<void> {
  await installUiLocale();
  const app: any = new MainApp();
  const entry = new LoginEntry();
  entry.confirm();
  const messages: string[] = [];
  const prompts: string[] = [];
  const stop = GlobalLog.shared.subscribe(line => {
    if (line.tag === "MainApp" && line.level === "error") {
      messages.push(GlobalLog.shared.format(line));
    }
  });
  try {
    app.initialize = async () => {};
    await app.start();
    app.alive = app.started = true;
    app.openRootPage = async () => { throw new Error("测试主城组件缺失"); };
    app.chrome = {
      show() {}, setStage() {}, setRatio() {},
      prompt: async (_message: string, button: string) => { prompts.push(button); return false; },
    };
    app.syncRootRoute({ snapshot: { busy: false, role: { level: 1 } } }, entry);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(messages.length, 1);
    assert.match(messages[0], /^\[mxzg\]\[APP\]\[error\]\[MainApp\]/);
    assert.match(messages[0], /remake-home.*测试主城组件缺失/);
    assert.match(messages[0], /"windowPixels":\{"width":720,"height":1280\}/);
    assert.deepEqual(prompts, ["重试"]);
  } finally {
    stop();
    app.chrome = null;
    app.onDestroy();
  }
}

/** 顺序运行启动、路由、资源和生命周期的行为检查。 */
async function main() {
  await checkModuleLifecycle();
  await checkHomePrefetch();
  await checkFirstHomeRedDot();
  await checkHomeFailureContext();
  const restore = deferred();
  const events: string[] = []; const ratios: number[] = [];
  let lateProgress!: (done: number, total: number) => void;
  const startup = StartupFlowUtils.runStartup([
    { label: "config", weight: 50, run: async progress => {
      events.push("config"); lateProgress = progress;
      progress(1, 2); progress(0, 2); progress(2, 2);
    } },
    { label: "restore", weight: 10, run: async () => { events.push("restore"); await restore.promise; } },
    { label: "page", weight: 40, run: async () => { events.push("page"); } },
  ], (_label, ratio) => ratios.push(ratio), () => true);
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(events, ["config", "restore"], "page cannot appear while restoring data");
  assert(ratios.every(ratio => ratio < 1), "do not report completion early");
  const count = ratios.length; lateProgress(1, 1);
  assert.equal(ratios.length, count, "ignore late callbacks from completed tasks");
  restore.resolve(); await startup;
  assert.equal(ratios.at(-1), 1);
  assert(ratios.every((ratio, i) => i === 0 || ratio >= ratios[i - 1]), "progress never moves backwards");

  let opened = false;
  await assert.rejects(StartupFlowUtils.runStartup([
    { label: "required-config", weight: 1, run: async () => { throw new Error("missing core config"); } },
    { label: "page", weight: 1, run: async () => { opened = true; } },
  ], () => {}, () => true), /missing core config/);
  assert.equal(opened, false);
  let alive = true;
  await assert.rejects(StartupFlowUtils.runStartup([
    { label: "config", weight: 1, run: async () => { alive = false; } },
    { label: "page", weight: 1, run: async () => { opened = true; } },
  ], () => {}, () => alive), StartupCancelled);
  assert.equal(opened, false, "destroyed startup cannot open a page");

  // Exercise cancellation of the reused visual transition, rather than sleeping
  // to simulate asset progress. Showing a new load must interrupt the old fade.
  const overlay = new Node("LoadingLayer");
  const chrome: any = new BootChrome(new Node("StartupHost"));
  chrome.root = overlay;
  const fading = chrome.fadeOut(10);
  chrome.show(); await fading;
  assert.equal(overlay.getComponent(UIOpacity)!.opacity, 255);
  chrome.destroy();

  const app: any = new MainApp(); app.alive = true;
  const fade = deferred(); let fades = 0; let hides = 0;
  app.chrome = { fadeOut: () => { fades++; return fade.promise; }, hide: () => { hides++; }, destroy: () => {} };
  const reveal = app.reveal(0, false);
  director.emit(Director.EVENT_AFTER_DRAW); await Promise.resolve();
  assert.equal(fades, 0, "wait for two actual paint events");
  director.emit(Director.EVENT_AFTER_DRAW); await Promise.resolve();
  assert.equal(fades, 1);
  app.routeEpoch++; fade.resolve(); await reveal;
  assert.equal(hides, 0, "a stale reveal must not hide the next load");
  const waiting = app.afterPaint(); app.onDestroy(); await waiting;
  assert.equal(app.paintWaiters.size, 0, "shutdown settles frame waiters");

  const ui = GlobalUI.instance;
  let delivered = "";
  const oldNotice = ui.bindNotice(() => { throw new Error("旧绑定应被替换"); });
  const newNotice = ui.bindNotice(text => { delivered = text; });
  oldNotice(); ui.toast("无导航也能提示");
  assert.equal(delivered, "无导航也能提示"); newNotice();
  const timerBaseline = TrackedTimers.snapshot();
/** 用明确的引擎测量结果夹具验证背景撑高，不用字符估算冒充实际换行。 */
  const makeToastSlot = (name: string) => {
    const node = new Node(name);
    const box = node.addComponent(UITransform);
    box.setContentSize(300, 36);
    const textNode = new Node("Notice");
    textNode.parent = node;
    const textBox = textNode.addComponent(UITransform);
    textBox.setContentSize(350, 22);
    const label = textNode.addComponent(Label);
    label.updateRenderData = (force = false) => {
      assert.equal(force, true);
      if (label.overflow === Overflow.RESIZE_HEIGHT) {
        assert.equal(textBox.contentSize.width, 350, "换行使用场景设定宽度");
        textBox.setContentSize(350, 75);
      } else {
        const wide = label.string.includes("\n");
        textBox.setContentSize(wide ? 500 : 150, wide ? 50 : 25);
      }
    };
    return { node, box, label };
  };
  const primary = makeToastSlot("ApplicationNotice");
  const slots = [primary, makeToastSlot("ApplicationNoticeSlot2"), makeToastSlot("ApplicationNoticeSlot3")];
  const { node: noticeNode, box: noticeBox, label: noticeLabel } = primary;
  const nodesBeforeToast = createdNodes.length;
  const notices = new GlobalToast(noticeNode, noticeLabel, slots.slice(1).map(slot => slot.label));
  const opacity = noticeNode.getComponent(UIOpacity)!;
  const visible = () => slots.filter(slot => slot.node.active).sort((a, b) => b.node.position.y - a.node.position.y);

  for (let cycle = 0; cycle < 20; cycle++) {
    notices.show("获得金币", 1000);
    notices.show("获得金币", 1000);
    notices.show("获得金币", 1000);
    assert.deepEqual(visible().map(slot => slot.label.string), ["获得金币", "获得金币", "获得金币"],
      "同文案的三次独立操作同时显示");
    assert.equal(opacity.opacity, 0, "首帧从透明开始淡入");
    assert.equal(visible()[2].node.position.y, 0, "最新反馈从画面中央出现");

    notices.show("跟随提示", 1000);
    notices.update(0.18);
    assert.equal(opacity.opacity, 255);
    const active = visible();
    assert(active[2].node.position.y > 0, "淡入结束后才向上浮动");
    assert(active[0].node.position.y - active[1].node.position.y > active[1].box.contentSize.height,
      "同时显示时旧提示向上排列，背景不重叠");
    notices.update(0.72);
    assert(opacity.opacity > 0 && opacity.opacity < 255, "结束前逐步淡出");
    notices.update(0.11);
    assert.deepEqual(visible().map(slot => slot.label.string), ["跟随提示"], "第四条等待第一批空位");
    notices.update(2);
    assert.equal(visible().length, 0);
    assert.equal(noticeNode.position.y, 0);
    assert.equal(TrackedTimers.snapshot(), timerBaseline, "只由 update 推进，无计时器");
  }
  notices.show("默认时长");
  notices.update(0.05);
  assert.equal(noticeNode.position.y, 0, "淡入期间位置保持在中央");
  assert(opacity.opacity >= 240 && opacity.opacity < 255, "指数淡入接近全亮");
  notices.update(2.55);
  assert.equal(opacity.opacity, 255, "0.1 秒淡入后保持 2.5 秒");
  assert(Math.abs(noticeNode.position.y - 25) < 0.01);
  notices.update(0.25);
  assert(Math.abs(opacity.opacity - 128) <= 1, "最后半秒内同步淡出");
  assert(Math.abs(noticeNode.position.y - 27.5) < 0.01);
  notices.update(0.26);
  assert.equal(visible().length, 0, "默认总长约 3.1 秒");

  for (let index = 0; index < 12; index++) {
    notices.show("连续结果" + index, 1000);
  }
  for (let index = 0; index < 12; index += 3) {
    assert.deepEqual(visible().map(slot => slot.label.string),
      [index, index + 1, index + 2].map(number => "连续结果" + number), "满槽按到达顺序播放所有反馈");
    notices.update(1);
  }

  const fullReason = "发放失败：精灵单次最多1000件。\n请减少数量后重试，原请求未写入任何实例。";
  notices.show(fullReason, 2000);
  notices.show("后到的短文案", 1000);
  assert.equal(noticeLabel.string, fullReason, "完整原因保留");
  assert.equal(noticeLabel.enableWrapText, true);
  assert.equal(noticeLabel.overflow, Overflow.RESIZE_HEIGHT);
  assert.equal(noticeBox.contentSize.width, 380, "背景宽度随文字宽度增加30");
  assert.equal(noticeBox.contentSize.height, 91, "多行背景高度随文字高度增加16");
  assert(visible()[0].node.position.y >= (91 + 41) / 2, "多行底板按实测尺寸避开其他提示");
  notices.update(1.01);
  assert.deepEqual(visible().map(slot => slot.label.string), [fullReason], "较晚出现的短提示可独立结束");
  notices.update(1);

  notices.show("常驻错误", 0);
  notices.update(100);
  assert.equal(noticeNode.active, true);
  assert.equal(noticeNode.position.y, 0, "常驻错误留在中央");
  notices.show("恢复成功", 1000);
  assert.equal(noticeLabel.string, "恢复成功", "新结果替换常驻错误");
  assert.equal(noticeBox.contentSize.width, 300, "短文字恢复场景最小宽度");
  assert.equal(noticeBox.contentSize.height, 41, "短文字仍有上下内边距");
  for (let index = 0; index < 4; index++) {
    notices.show("旧角色结果", 1000);
  }
  notices.clear();
  notices.update(10);
  assert.equal(visible().length, 0, "换号清空所有播放及等待内容");
  assert.equal(noticeLabel.string, "");
  assert.equal(noticeNode.position.y, 0);
  assert.equal(opacity.opacity, 255);
  notices.show("新角色提示", 1000);
  assert.equal(noticeLabel.string, "新角色提示", "clear 后下一角色仍可使用同一提示槽");
  notices.show("销毁前反馈", 1000);
  notices.dispose();
  notices.dispose();
  notices.update(100);
  notices.show("销毁后迟到结果");
  assert.equal(visible().length, 0);
  assert.equal(noticeLabel.string, "");
  assert.equal(noticeBox.contentSize.height, 36);
  assert.equal(TrackedTimers.snapshot(), timerBaseline);
  assert.equal(createdNodes.length, nodesBeforeToast, "全部提示仅用已有场景槽");
  slots.forEach(slot => slot.node.destroy());
  const destroyedNotice = new Node("DestroyedNotice");
  const destroyedToast = new GlobalToast(destroyedNotice, destroyedNotice.addComponent(Label));
  destroyedToast.show("宿主销毁前提示");
  destroyedNotice.destroy();
  assert.doesNotThrow(() => {
    destroyedToast.update(1);
    destroyedToast.dispose();
    destroyedToast.show("宿主销毁后迟到结果");
    assert.equal(TrackedTimers.snapshot(), timerBaseline);
  });

  const originalLoad = resources.load;
  const pendingAssets: Array<{ path: string; done: Function }> = [];
  resources.load = ((path: string, _type: unknown, done: Function) => pendingAssets.push({ path, done })) as typeof resources.load;
  const splashParent = new Node("SplashHost"), audioHost = new Node("AudioHost");
  const splash = LogoSplashUtils.playLogoSplash(splashParent, audioHost);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  splash.stopMusic(); splash.stop(); splash.stopMusic();
  const lateClip = new AudioClip();
  for (const row of pendingAssets) row.done(row.path === LOGO_BGM ? null : new Error("cancelled fixture"), row.path === LOGO_BGM ? lateClip : null);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(audioHost.getComponent(AudioSource), null, "停止音乐后迟到加载不能创建或启动音源");
  assert.equal(lateClip.refCount, 0, "迟到音频交还引擎");
  assert.equal(TrackedTimers.snapshot(), timerBaseline, "取消logo后没有遗留淡入/等待计时器");
  resources.load = originalLoad; splashParent.destroy(); audioHost.destroy();

  // 第一场取消后迟到失败，不能把已被第二场隐藏的主城再次显示；不模拟战斗渲染。
  const battleHost = new Node("BattleHost");
  const layers = new PageLayers(battleHost);
  const home = layers.page;
  const preview = new DevelopmentPreview(layers, null, () => true);
  const originalOpen = BattleReplayPreview.open;
  let rejectFirst!: (error: Error) => void;
  let attempts = 0, disposed = 0;
  BattleReplayPreview.open = async parent => {
    assert.equal(parent, layers.window, "试战与结算使用同一窗口层");
    assert(parent.activeInHierarchy);
    if (++attempts === 1) return await new Promise<() => void>((_, reject) => { rejectFirst = reject; });
    return () => { disposed++; };
  };
  try {
    const result = { mission: 1, assetRevision: 1, lineupVersion: 1, formationId: 1, pending: [], bytes: new Uint8Array() };
    const first = preview.openLineupBattle(result);
    assert.equal(home.active, false);
    preview.cancelReplay(); assert.equal(home.active, true);
    await preview.openLineupBattle(result); assert.equal(home.active, false);
    rejectFirst(new Error("first cancelled"));
    await assert.rejects(first, /first cancelled/);
    assert.equal(home.active, false, "迟到失败不得恢复第二场背后的主城");
    preview.cancelReplay(); preview.cancelReplay();
    assert.equal(home.active, true); assert.equal(disposed, 1);
  } finally { BattleReplayPreview.open = originalOpen; battleHost.destroy(); }

  const scene = JSON.parse(readFileSync("client/assets/scenes/MainScene.scene", "utf8"));
  for (const group of ["module", "resources"]) {
    const meta = JSON.parse(readFileSync("client/assets/bundles/" + group + ".meta", "utf8"));
    assert.equal(meta.userData.isBundle, false, "两个物理分组只组织源文件，不能新增Bundle：" + group);
  }
  const binding = scene.find((row: any) => row.loadingPrefab && row.socketUrl);
  assert(binding.pageHost && binding.startupHost && binding.loadingPrefab);
  assert(binding.noticePanel && binding.noticeLabel, "提示静态绑定在场景，不依赖主城");
  const noticeSceneNode = scene[binding.noticePanel.__id__];
  const noticeSprite = noticeSceneNode._components.map((ref: any) => scene[ref.__id__])
    .find((component: any) => component.__type__ === "cc.Sprite");
  const noticeAsset = JSON.parse(readFileSync("client/assets/bundles/module/bootstrap/images/win-bg_block-bg-messageview.png.meta", "utf8"));
  assert.deepEqual([noticeSceneNode._lpos.x, noticeSceneNode._lpos.y], [0, 0], "面板原点位于 Canvas 中央");
  assert.equal(noticeSprite._type, 1, "长提示使用九宫格背景");
  assert.equal(noticeSprite._spriteFrame.__uuid__, noticeAsset.subMetas.f9941.uuid, "登录前从本地资源取得原提示底板");
  assert.equal(binding.noticeStackLabels.length, 2, "共三个预置飘字槽");
  const host = scene[noticeSceneNode._parent.__id__];
  for (const ref of binding.noticeStackLabels) {
    const label = scene[ref.__id__];
    assert.equal(label.__type__, "cc.Label");
    const panel = scene[scene[label.node.__id__]._parent.__id__];
    assert.equal(panel._parent.__id__, noticeSceneNode._parent.__id__, "附加槽与首槽同层");
    assert(host._children.some((child: { __id__: number }) => scene[child.__id__] === panel));
    assert.equal(panel._active, false);
    assert(panel._components.some((component: { __id__: number }) =>
      scene[component.__id__]._spriteFrame?.__uuid__ === noticeSprite._spriteFrame.__uuid__));
  }
  const accountMeta = JSON.parse(readFileSync("client/assets/bundles/module/login/prefabs/AccountLoginView.prefab.meta", "utf8"));
  const cleanup = JSON.parse(readFileSync("docs/validation/current-resource-scope-cleanup-20261111.json", "utf8"));
  assert.equal(binding.loginPrefab, undefined, "启动场景不直接依赖远程登录页");
  assert(!cleanup.removed.prefabs.some((row: { uuid: string }) => row.uuid === accountMeta.uuid), "正式登录Prefab不能误列入旧兼容资源删除范围");
  assert.equal(binding.homePrefab, undefined, "scene must not eagerly reference the lazy home feature");
  const layer = JSON.parse(readFileSync("client/assets/bundles/module/bootstrap/prefabs/LoadingLayer.prefab.meta", "utf8"));
  assert.equal(binding.loadingPrefab.__uuid__, layer.uuid, "reuse existing LoadingLayer");
  const children = scene[scene[binding.pageHost.__id__]._parent.__id__]._children;
  assert(children.findIndex((ref: any) => ref.__id__ === binding.startupHost.__id__) > children.findIndex((ref: any) => ref.__id__ === binding.pageHost.__id__), "loading layer covers page host");
  console.log("startup-check passed: task/data gates, real progress, failure/cancel, reused loading/fade, paint readiness, stale transitions and shutdown cleanup");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
