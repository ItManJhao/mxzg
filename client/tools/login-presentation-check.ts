/** 登录展示回归：核对首屏账号卡、语言与选服控件、画面边界及预制体引用；保留骨骼转换回归。 */
import { installUiLocale } from "./LocalizedUiFixture";
import { BootChrome } from "../assets/scripts/game/app/BootChrome";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { Button, EditBox, Label, Node, Sprite, SpriteFrame, UITransform, view as ccView } from "cc";
import { AccountLoginView } from "../assets/scripts/features/account/ui/AccountLoginView";
import { LoginArtwork } from "../assets/scripts/features/account/ui/LoginArtwork";
import { ServerCellView } from "../assets/scripts/features/account/ui/ServerCellView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SpineJsonUtils, SPINE_RUNTIME_VERSION } from "../assets/scripts/kernel/framework/assets/SpineJsonUtils";

const assets = join(process.cwd(), "client/assets");
const read = (path: string): any => JSON.parse(readFileSync(join(assets, path), "utf8"));
const prefab = read("bundles/module/login/prefabs/AccountLoginView.prefab") as any[];
const cleanup = JSON.parse(readFileSync("docs/validation/current-resource-scope-cleanup-20261111.json", "utf8"));
const artwork = cleanup.legacyLoginArtworkBaseline;
assert(!existsSync(join(assets, "bundles/legacy-login")), "未使用的旧登录兼容资源不再随项目保留");
/** Creator脚本类ID支持保留UUID前2位或前5位的压缩格式；两种均纳入绑定核对。 */
function scriptClassIds(uuid: string): string[] {
  const hex = uuid.replace(/-/g, "");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  return [2, 5].map(prefix => {
    let value = hex.slice(0, prefix);
    for (let offset = prefix; offset < hex.length; offset += 3) {
      const block = parseInt(hex.slice(offset, offset + 3), 16);
      value += alphabet[block >> 6] + alphabet[block & 63];
    }
    return value;
  });
}
const compatibleIds = scriptClassIds("2c34e9e9-f2b4-47bf-8e49-4470b984b6f9");
assert(!prefab.some(row => compatibleIds.includes(row.__type__)), "静态登录页不可遗留已删除动画组件绑定");
assert(!prefab.some(row => row._name === "LoginCast"), "移除旧人物节点，避免静态背景上重复叠加");
const node = (rows: any[], name: string) => {
  const found = rows.find(row => row.__type__ === "cc.Node" && row._name === name);
  assert(found, "missing node " + name);
  return found;
};
const component = (rows: any[], host: any, type: string) => {
  const found = host._components.map((ref: any) => rows[ref.__id__]).find((row: any) => row.__type__ === type);
  assert(found, "missing component " + type);
  return found;
};

// 四态共用无字底图，只有按下态改变，文字独立显示。
const start = component(prefab, node(prefab, "StartGame"), "cc.Button");
const serverCell = read("bundles/module/login/prefabs/ServerCellView.prefab");
const selectedMark = component(serverCell, node(serverCell, "spr_best"), "cc.Sprite");
assert.equal(selectedMark._spriteFrame.__uuid__,
  read("bundles/module/common/ui/chrome/setting_spr-check-1.png.meta").uuid + "@f9941", "所选区服以无字对勾标记");
const startSprite = (state: number) => read("bundles/module/common/ui/shared-controls/button_btn-yellow-big-" + state + ".png.meta").uuid + "@f9941";
assert.equal(start._transition, 2);
for (const key of ["_normalSprite", "_pressedSprite", "_hoverSprite", "_disabledSprite"]) {
  assert.equal(start[key].__uuid__, startSprite(key === "_pressedSprite" ? 2 : 1));
  assert.equal(component(prefab, node(prefab, "ServerBg"), "cc.Button")[key], null);
}
const caption = prefab[node(prefab, "StartGame")._children[0].__id__];
const captionLabel = component(prefab, caption, "cc.Label");
assert.equal(caption._active, true);
assert.equal(captionLabel._color.a, 255);
assert.equal(component(prefab, node(prefab, "StartGame"), "cc.Sprite")._spriteFrame.__uuid__, startSprite(1));
const translation = caption._components.map((c: any) => prefab[c.__id__]).find((c: any) => c.langKey);
assert.equal(translation.langKey, "login.account.start");
assert.equal(component(prefab, node(prefab, "ServerBg"), "cc.Sprite")._spriteFrame.__uuid__,
  artwork.serverFrame.__uuid__);
const background = component(prefab, node(prefab, "Background"), "cc.Sprite");
assert.equal(background._spriteFrame.__uuid__.split("@")[0], read("bundles/module/login/bg/jp-login-static.png.meta").uuid);

// 外层页签须始终可点击，切换展示列表不能一并停用页签控制器。
const choices = read("bundles/module/role/prefabs/RolePersonalChoiceView.prefab");
const choiceView = choices.find((row: any) => row.decorationGroup && row.sections);
const group = choices[choiceView.decorationGroup.__id__];
assert.equal(choices[group.node.__id__]._name, "DecorationTabScroll");
assert.deepEqual(group.tabs.map((tab: any) => tab.key), ["head", "border", "image", "honor", "title"]);
assert.deepEqual(choices[choiceView.imageGroup.__id__].tabs.map((tab: any) => tab.key), ["0", "1", "2", "3"]);
const states = choices[choiceView.sections.__id__];
for (const state of states.states) {
  assert(!state.nodes.some((ref: any) => ref.__id__ === group.node.__id__));
}
const rename = read("bundles/module/role/prefabs/RoleRenameView.prefab");
const renameView = rename.find((row: any) => row.priceHost);
assert.equal(renameView.pricePrefab.__uuid__, read("bundles/module/common/prefabs/PriceButton.prefab.meta").uuid);
const priceHost = rename[renameView.priceHost.__id__];
assert(!priceHost._components.some((ref: any) => rename[ref.__id__].__type__ === "cc.Button"),
  "只允许通用价格按钮提交改名");
const gift = read("bundles/module/login/prefabs/WelcomeGiftView.prefab");
const giftList = gift.find((row: any) => row.cellPrefab);
assert.equal(giftList.cellPrefab.__uuid__, read("bundles/module/common/prefabs/RewardStrip.prefab.meta").uuid);
assert(giftList.overrideCellSize && giftList.explicitCellSize.width >
  component(gift, node(gift, "view"), "cc.UITransform")._contentSize.width, "横向视口可滚动整行七笔奖励");

const edit = component(prefab, node(prefab, "AccountInput"), "cc.EditBox");
assert.equal(edit._string, "", "Prefab 不提供默认账号");
assert.equal(prefab[edit._textLabel.__id__]._string, "", "输入框的显示标签也从空字符串开始");
for (const key of ["_textLabel", "_placeholderLabel"]) {
  const label = prefab[edit[key].__id__];
  const transform = component(prefab, prefab[label.node.__id__], "cc.UITransform");
  assert.equal(transform._anchorPoint.x, 0, "EditBox positions text from top-left");
  assert.equal(transform._anchorPoint.y, 1);
  assert.equal(label._horizontalAlign, 0);
  assert.equal(label._enableWrapText, false);
}
const panel = node(prefab, "DeveloperPanel");
assert.equal(panel._active, true);
assert.equal(prefab[panel._parent.__id__], node(prefab, "LoginControls"));
assert(!prefab.some(row => ["Profile", "RestoreSession", "ClearSession"].includes(row._name)));
const frameUuid = (file: string) => {
  const group = file.startsWith("button_") ? "shared-controls" : "chrome";
  return read("bundles/module/common/ui/" + group + "/" + file + ".png.meta").subMetas.f9941.uuid;
};
const inputFrame = node(prefab, "AccountInputFrame");
for (const [host, art] of [[panel, "win-bg_cell-bg-6"], [inputFrame, "rename_spr-bg-2"]]) {
  const sprite = component(prefab, host, "cc.Sprite");
  assert.equal(sprite._spriteFrame.__uuid__, frameUuid(art));
  assert.equal(sprite._type, Sprite.Type.SLICED);
}
assert.equal(prefab[node(prefab, "AccountInput")._parent.__id__], inputFrame);
const random = node(prefab, "RandomAccountButton");
const randomButton = component(prefab, random, "cc.Button");
assert.equal(randomButton._normalSprite.__uuid__, frameUuid("button_btn-blue-4"));
assert.equal(randomButton._pressedSprite.__uuid__, frameUuid("button_btn-blue-5"));
const developerButton = node(prefab, "DeveloperButton");
const developerCaption = prefab[developerButton._children[0].__id__];
const shrinkOverflow = 2; // Creator Prefab 保存的 Label.Overflow.SHRINK 值。
assert.equal(component(prefab, developerCaption, "cc.Label")._overflow, shrinkOverflow);

const settings = read("bundles/module/role/prefabs/RoleSettingsView.prefab") as any[];
const settingsView = settings.find(row => row.logoutButton && row.serverName);
for (const [property, host] of [["audioTitle", "AudioSectionTitle"], ["noticeLabel", "NoticeCaption"],
  ["redeemCodeLabel", "RedeemCodeCaption"]]) {
  assert.equal(settings[settingsView[property].__id__], component(settings, node(settings, host), "cc.Label"));
}
const logoutButton = node(settings, "LogoutButton");
const logoutCaption = node(settings, "LogoutTitle");
assert.equal(component(settings, logoutCaption, "cc.Label")._overflow, shrinkOverflow);
assert((component(settings, logoutButton, "cc.UITransform")._contentSize.width
  - component(settings, logoutCaption, "cc.UITransform")._contentSize.width) / 2 >= 14);

const languages = read("bundles/module/login/prefabs/LanguagePickerView.prefab") as any[];
for (const choice of ["First", "Second", "Third", "Fourth"]) {
  const host = node(languages, choice + "LocaleButton");
  const button = component(languages, host, "cc.Button");
  assert.equal(button._transition, 2, "按钮使用 Creator 的精灵态替换");
  assert.notEqual(button._disabledSprite.__uuid__, button._normalSprite.__uuid__, "当前项显示独立的高亮底图");
  assert((component(languages, host, "cc.UITransform")._contentSize.width
    - component(languages, languages[host._children[0].__id__], "cc.UITransform")._contentSize.width) / 2 >= 14);
}
const view = prefab.find(row => row.accountInput && row.loginButton && row.statusLabel);
assert(view && view.developerPanel && view.developerButton && view.languageButton && view.serverButton);
assert.equal(prefab[view.loginButton.__id__], start);
assert.equal(prefab[view.randomAccountButton.__id__], randomButton);
assert.equal(prefab[view.developerPanel.__id__], panel);
assert(!view.restoreButton && !view.logoutButton && !view.profileLabel);

// Exercise the real old character data through the same converter used by both paths.
const character = read("bundles/resources/spine/jiemian.json");
const untouched = JSON.stringify(character);
const converted: any = SpineJsonUtils.upgradeSpine37Json(character);
assert.equal(JSON.stringify(character), untouched, "source animation remains unchanged");
assert.equal(converted.skeleton.spine, SPINE_RUNTIME_VERSION);
assert(Array.isArray(converted.skins));
assert(converted.skins.some((skin: any) => skin.name === "default"));
function withoutCurves(value: any): any {
  if (Array.isArray(value)) return value.map(withoutCurves);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["curve", "c2", "c3", "c4"].includes(key))
    .map(([key, child]) => [key, withoutCurves(child)]));
}
assert.deepEqual(withoutCurves(converted.animations.stand), withoutCurves(character.animations.stand), "preserve all animation content apart from the required curve encoding change");
assert.equal(SpineJsonUtils.upgradeSpine37Json(converted), converted, "conversion is idempotent");
assert(!prefab.some(row => row.source?.__uuid__ === read("bundles/resources/spine/jiemian.json.meta").uuid), "登录页不再依赖人物骨骼；加载页独立保留");
const png = readFileSync(join(assets, "bundles/module/login/bg/jp-login-static.png"));
assert.equal(png.readUInt32BE(16), 1080);
assert.equal(png.readUInt32BE(20), 2340);

// Catch broken references when moving existing Prefab subtrees between assets.
function validateRefs(value: any): void {
  if (!value || typeof value !== "object") return;
  if ("__id__" in value) assert(prefab[value.__id__], "invalid Prefab reference " + value.__id__);
  for (const child of Object.values(value)) validateRefs(child);
}
validateRefs(prefab);
for (const host of prefab.filter(row => row.__type__ === "cc.Node")) {
  for (const child of host._children) assert.equal(prefab[prefab[child.__id__]._parent.__id__], host);
}

/** 按预制体位置运行真实 LoginArtwork 适配，以登录原画的关键画面边界核对控制区。 */
function checkAccountCardGeometry(): void {
  const root = new Node("AccountLoginView");
  const place = (host: any, parent: Node) => {
    const child = new Node(host._name);
    child.parent = parent;
    child.setPosition(host._lpos.x, host._lpos.y, host._lpos.z);
    const transform = component(prefab, host, "cc.UITransform");
    const box = child.addComponent(UITransform);
    box.setContentSize(transform._contentSize.width, transform._contentSize.height);
    return box;
  };
  const backdrop = place(node(prefab, "Background"), root);
  const frame = new SpriteFrame();
  Object.assign(frame.originalSize, { width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
  backdrop.node.addComponent(Sprite).spriteFrame = frame;
  const controls = place(node(prefab, "LoginControls"), root).node;
  const tools = place(node(prefab, "DeveloperTools"), root).node;
  const card = place(panel, controls);
  const server = place(node(prefab, "ServerBg"), controls);
  const startGame = place(node(prefab, "StartGame"), controls);
  const toggle = place(developerButton, tools);
  const language = place(node(prefab, "LanguageButton"), tools);
  const accountArt = root.addComponent(LoginArtwork);
  Object.assign(accountArt, { backdrop, controls, developerTools: tools });
  const bounds = (box: UITransform, parent: Node) => {
    const x = parent.position.x + box.node.position.x * parent.scale.x;
    const y = parent.position.y + box.node.position.y * parent.scale.y;
    const halfWidth = box.width * parent.scale.x / 2;
    const halfHeight = box.height * parent.scale.y / 2;
    return { left: x - halfWidth, right: x + halfWidth, top: y + halfHeight, bottom: y - halfHeight };
  };
  const getVisible = ccView.getVisibleSize;
  const toggleLabelWidth = component(prefab, developerCaption, "cc.UITransform")._contentSize.width;
  try {
    for (const [width, height] of [[430, 932], [360, 800]]) {
      ccView.getVisibleSize = () => ({ width, height } as any);
      accountArt.onEnable();
      accountArt.onDisable();
      const cardBounds = bounds(card, controls);
      const serverBounds = bounds(server, controls);
      const startBounds = bounds(startGame, controls);
      const toggleBounds = bounds(toggle, tools);
      const languageBounds = bounds(language, tools);
      for (const box of [cardBounds, serverBounds, startBounds, toggleBounds, languageBounds]) {
        assert(box.left > -width / 2 && box.right < width / 2);
        assert(box.bottom > -height / 2 && box.top < height / 2);
      }
      assert(startBounds.top < serverBounds.bottom && serverBounds.top < cardBounds.bottom);
      assert(languageBounds.right < toggleBounds.left);
      assert((toggle.width - toggleLabelWidth) * tools.scale.x / 2 >= 14);
      const artworkTop = backdrop.node.position.y + backdrop.height / 2;
      assert(Math.min(toggleBounds.bottom, languageBounds.bottom) > artworkTop - backdrop.height * 0.046,
        "按钮在标题图上缘以上");
      assert(cardBounds.top < artworkTop - backdrop.height * 0.725, "账号卡上缘在人物面部区域以下");
    }
  } finally {
    ccView.getVisibleSize = getVisible;
    root.destroy();
  }
}

/** 读取选服预制体的实际文字区域，防止缩字组件挂在零尺寸或越出相邻控件的标签上。 */
async function checkServerPickerText(): Promise<void> {
  const picker = read("bundles/module/login/prefabs/ServerPickerView.prefab");
  const loginLabel = node(prefab, "ServerLabel");
  const loginStyle = component(prefab, loginLabel, "cc.Label");
  const loginBox = component(prefab, loginLabel, "cc.UITransform")._contentSize;
  const loginFrame = component(prefab, node(prefab, "ServerBg"), "cc.UITransform")._contentSize;
  const i18nId = translation.__type__;
  const titleNode = node(picker, "node_title");
  const title = node(picker, "lbl_title");
  assert.equal(picker[title._parent.__id__], titleNode, "保留 node_title/lbl_title 绑定");
  const badgeWidth = component(picker, node(picker, "spr_title_bg"), "cc.UITransform")._contentSize.width;
  const statuses = [
    ["lbl_full", "spot_full", "login.server.full"],
    ["lbl_normal", "spot_normal", "login.server.normal"],
    ["lbl_disabled", "spot_disabled", "login.server.offline"],
  ] as const;
  const name = node(serverCell, "lbl_server_name");
  const nameStyle = component(serverCell, name, "cc.Label");
  const regionWidth = component(picker, node(picker, "RegionScroll"), "cc.UITransform")._contentSize.width;
  const pickerWidth = component(picker, node(picker, "ServerPickerView"), "cc.UITransform")._contentSize.width;
  const titleBox = component(picker, title, "cc.UITransform")._contentSize;
  assert(titleBox.width >= 120 && titleBox.width <= badgeWidth - 24 && titleBox.height >= 32, "标题在牌面内有非空缩字区域");
  for (const [[label, marker], next] of statuses.map((row, index) => [row, statuses[index + 1]] as const)) {
    const caption = node(picker, label);
    const dot = node(picker, marker);
    const box = component(picker, caption, "cc.UITransform");
    const dotWidth = component(picker, dot, "cc.UITransform")._contentSize.width;
    const nextLeft = next ? node(picker, next[1])._lpos.x - 13 : pickerWidth;
    assert(box._contentSize.width >= 96 && box._contentSize.height >= 24, label + " 需要非空文字区");
    assert.equal(box._anchorPoint.x, 0);
    assert.equal(caption._lpos.y, dot._lpos.y);
    assert(caption._lpos.x >= dot._lpos.x + dotWidth / 2 + 8);
    assert(caption._lpos.x + box._contentSize.width <= nextLeft - 12);
  }
  assert.equal(loginStyle._overflow, Label.Overflow.SHRINK);
  assert.equal(loginStyle._enableOutline, true);
  assert(loginStyle._outlineColor.r < 80 && loginStyle._outlineWidth > 0);
  assert(loginBox.width > 360 && loginBox.width <= loginFrame.width - 28);
  assert.equal(component(serverCell, name, i18nId).shrink, true);
  assert.equal(nameStyle._overflow, Label.Overflow.SHRINK);

  // 载入四语包，按选服预制体键调用真实 I18nText；列表格保留业务区服名称和长分区全称。
  const expected = [
    ["zh-Hans", "选择区服", "爆满", "流畅", "维护"],
    ["zh-Hant", "選擇伺服器", "爆滿", "順暢", "維護"],
    ["ja", "サーバー選択", "満員", "快適", "メンテナンス中"],
    ["en", "Select Server", "Full", "Available", "Maintenance"],
  ];
  for (const [locale, ...texts] of expected) {
    await installUiLocale(locale);
    const captions = [["lbl_title", "login.server.title"], ...statuses.map(([label, , key]) => [label, key])];
    for (const [index, [label, key]] of captions.entries()) {
      const host = new Node(label);
      const target = host.addComponent(Label);
      const i18n = host.addComponent(I18nText);
      const serialized = component(picker, node(picker, label), i18nId);
      assert.equal(serialized.langKey, key);
      assert.equal(serialized.shrink, true);
      i18n.langKey = serialized.langKey;
      i18n.shrink = serialized.shrink;
      (i18n as any).onEnable();
      assert.equal(target.string, texts[index]);
      assert.equal(target.overflow, Label.Overflow.SHRINK);
      (i18n as any).onDisable();
      host.destroy();
    }
  }
  const cellNode = new Node("ServerCell");
  const cell = cellNode.addComponent(ServerCellView);
  cell.button = cellNode.addComponent(Button);
  const captionNode = new Node("Caption");
  const captionBox = captionNode.addComponent(UITransform);
  const label = captionNode.addComponent(Label);
  cell.caption = label;
  const personal = { id: "dev-hao", regionId: "lan-personal", regionName: "个人开发服", name: "Hao 个人开发服", enabled: true };
  cell.show(personal, false, true);
  assert.equal(label.string, "Personal test servers");
  assert.equal(captionNode.position.x, 14);
  assert.equal(regionWidth - captionNode.position.x - captionBox.width, 14);
  cell.show({ ...personal, regionId: "local" }, false, true);
  assert.equal(label.string, "Local test servers");
  cell.show(personal, true, false);
  assert.equal(label.string, personal.name, "同一复用格切回服务器列时，显示原始区服名");
  const login = new AccountLoginView();
  login.serverLabel = label;
  login.renderServer(personal);
  assert.equal(label.string, "Personal test servers · Hao 个人开发服  ▾");
  captionNode.destroy();
  cellNode.destroy();
}

/** 使用打包词条核对账号卡双语文案、默认展开、随机新号入口和关页退订。 */
async function checkLocalizedLogin(): Promise<void> {
  const rows = [
    ["zh-Hant", "開始遊戲"],
    ["en", "Start Game"],
    ["ja", "ゲーム開始", "アカウント", "テストログイン", "新規ID", "半角3～32文字（英数字・_・-）で他端末でも使えます", "テストIDを入力"],
    ["zh-Hans", "开始游戏", "账号切换", "测试账号登录", "随机新号", "3–32 位字母、数字、_ 或 -，可跨设备使用", "输入测试账号"],
  ];
  const captions = [
    [caption, "login.account.start"],
    [developerCaption, "login.accountSwitch"],
    [node(prefab, "AccountTitle"), "login.testAccount.title"],
    [node(prefab, "RandomAccountCaption"), "login.testAccount.random"],
    [node(prefab, "AccountHint"), "login.testAccount.hint"],
    [prefab[prefab[edit._placeholderLabel.__id__].node.__id__], "login.account.placeholder"],
  ];
  for (const [locale, ...expected] of rows) {
    await installUiLocale(locale);
    for (const [index, value] of expected.entries()) {
      const [serializedHost, key] = captions[index];
      const serialized = component(prefab, serializedHost, translation.__type__);
      assert.equal(serialized.langKey, key);
      assert.equal(serialized.shrink, true);
      const host = new Node(serializedHost._name);
      const label = host.addComponent(Label);
      const copy = host.addComponent(I18nText);
      copy.langKey = serialized.langKey;
      copy.shrink = serialized.shrink;
      (copy as any).onEnable();
      assert.equal(label.string, value);
      assert.equal(label.overflow, Label.Overflow.SHRINK);
      (copy as any).onDisable();
      host.destroy();
    }
  }

  // 真实 View 状态刷新只报告一次失败，新一次操作仍允许反馈相同原因。
  const loginView = new AccountLoginView();
  loginView.loginButton = new Node("StartGame").addComponent(Button);
  loginView.randomAccountButton = new Node("RandomAccountButton").addComponent(Button);
  loginView.developerButton = new Node("DeveloperButton").addComponent(Button);
  loginView.developerPanel = new Node("DeveloperPanel");
  loginView.accountInput = new Node("AccountInput").addComponent(EditBox);
  loginView.statusLabel = new Node("StatusLabel").addComponent(Label);
  let randomClicks = 0;
  const actions = { login() {}, randomAccount() { randomClicks++; } };
  loginView.developerPanel.active = false;
  const stop = loginView.bind(actions);
  assert.equal(loginView.developerPanel.active, true);
  assert.equal(loginView.accountInput.placeholder, "输入测试账号");
  loginView.developerButton.node.emit(Button.EventType.CLICK);
  assert.equal(loginView.developerPanel.active, false);
  loginView.developerButton.node.emit(Button.EventType.CLICK);
  assert.equal(loginView.developerPanel.active, true);
  loginView.randomAccountButton.node.emit(Button.EventType.CLICK);
  assert.equal(randomClicks, 1);
  loginView.developerButton.node.emit(Button.EventType.CLICK);
  stop();
  loginView.randomAccountButton.node.emit(Button.EventType.CLICK);
  assert.equal(randomClicks, 1, "关页后随机新号按钮不再交付操作");
  const stopReopened = loginView.bind(actions);
  assert.equal(loginView.developerPanel.active, true, "重新打开时不保留上次收起状态");
  stopReopened();

  const feedback: string[] = [];
  const stopFeedback = GlobalUI.instance.bindNotice(text => feedback.push(text));
  try {
    const state: any = { role: null, busy: false, error: "服务器暂未开放，请重新选择" };
    loginView.render(state);
    loginView.render(state);
    assert.deepEqual(feedback, [state.error], "同一错误不随渲染重复提示");
    assert.equal(loginView.statusLabel.string, "", "失败不留在界面固定提示区");
    loginView.render({ ...state, busy: true, error: "" });
    assert.equal(loginView.statusLabel.string, "正在连接服务器…", "加载进度仍留在界面");
    assert.equal(loginView.randomAccountButton.interactable, false);
    loginView.render(state);
    assert.equal(loginView.randomAccountButton.interactable, true);
    assert.equal(feedback.length, 2, "下一次操作失败可再次反馈");
  } finally {
    stopFeedback();
  }
}

/** 使用实际最长英文提示，抽验可见区缩放、旋转和重试显示共用的几何边界。 */
function checkTipGeometry(): void {
  const loading: any[] = read("bundles/module/bootstrap/prefabs/LoadingLayer.prefab");
  const tips = node(loading, "Tips");
  assert.equal(component(loading, tips, "cc.Label")._overflow, 2);
  assert.equal(component(loading, tips, "cc.Label")._enableWrapText, true);
  const boot = read("bundles/resources/config/lang-boot-en.json");
  const longest = Math.max(...boot.loadingTips.map((row: any) =>
    boot.rows.find((entry: any) => entry.key === row.tips).value.replace(/<[^>]*>/g, "").trim().length));
  assert(longest >= 130);
  const getVisible = ccView.getVisibleSize;
  const root = new Node("LoadingLayer");
  const child = (name: string) => {
    const n = new Node(name);
    n.parent = root;
    return n.addComponent(UITransform);
  };
  const tipBox = child("Tips");
  const bar = child("BarMask");
  const retry = child("Retry");
  retry.setContentSize(134, 56);
  const message = child("Message");
  try {
    for (const [width, height] of [[640, 1280], [360, 740], [740, 360], [360, 740]]) {
      ccView.getVisibleSize = () => ({ width, height } as any);
      BootChrome.fitLoadingBackdrop(root);
      assert(tipBox.width <= width - 64);
      assert(tipBox.node.position.y - tipBox.height / 2 >= -height / 2 + 32);
      assert(tipBox.node.position.y + tipBox.height / 2 < bar.node.position.y - 20);
      assert(retry.node.position.y > bar.node.position.y);
      assert(retry.node.position.y + retry.height / 2 <= height / 2 - 16);
      if (width > height) {
        assert(message.node.position.x + message.width / 2 < retry.node.position.x - retry.width / 2);
      } else {
        assert.equal(retry.node.position.x, 0);
      }
    }
  } finally {
    ccView.getVisibleSize = getVisible;
    root.destroy();
  }
}

checkAccountCardGeometry();
checkTipGeometry();
void checkServerPickerText().then(checkLocalizedLogin)
  .then(() => console.log("login-presentation-check passed: account card, viewport, bilingual controls, Spine converter and Prefab graph"))
  .catch(error => { console.error(error); process.exitCode = 1; });
