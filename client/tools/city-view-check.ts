/**
 * 主城入口回归。使用引擎替身核对预制体绑定、红点状态和开关生命周期。
 */
import { Button, Label, Node } from "cc";
import { installUiLocale } from "./LocalizedUiFixture";
import { destructComponent } from "./CocosDestroyFixture";
import { cityActivityTitles } from "./CityActivityArtworkCheck";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { readFileSync } from "fs";

import { join } from "path";

import { CityChromeView } from "../assets/scripts/features/city/ui/CityChromeView";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
import { EventScope } from "../assets/scripts/kernel/framework/EventScope";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";

import { CityTabUtils } from "../assets/scripts/features/city/utils/CityTabUtils";

const root = process.cwd();

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message);
}

function read(path: string): string {
  return readFileSync(join(root, path), "utf8");
}

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function classId(uuid: string): string {
  const hex = uuid.replace(/-/g, "").toLowerCase();
  let out = hex.slice(0, 5);
  for (let i = 5; i < hex.length; i += 3) {
    const h1 = parseInt(hex[i], 16);
    const h2 = parseInt(hex[i + 1], 16);
    const h3 = parseInt(hex[i + 2], 16);
    out += BASE64[(h1 << 2) | (h2 >> 2)];
    out += BASE64[((h2 & 3) << 4) | h3];
  }
  return out;
}

function metaUuid(path: string): string {
  const meta = JSON.parse(read(path)) as { uuid?: string };
  if (!meta.uuid) throw new Error("缺少 uuid " + path);
  return meta.uuid;
}

interface PrefabObj {
  contentRoot?: { __id__: number };
  backgroundRoot?: { __id__: number };
  btnMainline?: { __id__: number };
  btnDirectory?: { __id__: number };
  __type__?: string;
  _name?: string;
  langKey?: string;
  _active?: boolean;
  _spriteFrame?: { __uuid__?: string };
  _children?: { __id__?: number }[];
  _components?: { __id__?: number }[];
  _lpos?: { x: number; y: number; z: number };
  _contentSize?: { width: number; height: number };
  _overflow?: number;
  _enableWrapText?: boolean;
  _anchorPoint?: { x: number; y: number };
  _target?: { __id__?: number };
  data?: { __id__?: number };
  node?: { __id__?: number };
}

function loadPrefab(path: string): PrefabObj[] {
  return JSON.parse(read(path)) as PrefabObj[];
}

function component(data: PrefabObj[], typeId: string): PrefabObj {
  for (let i = 0; i < data.length; i++) {
    if (data[i].__type__ === typeId) return data[i];
  }
  throw new Error("预制上没有组件 " + typeId);
}

function nodeAt(data: PrefabObj[], ref: { __id__?: number } | null | undefined): PrefabObj {
  if (!ref || typeof ref.__id__ !== "number") throw new Error("节点引用是空的");
  const node = data[ref.__id__];
  if (!node || node.__type__ !== "cc.Node" || !node._name) throw new Error("引用不是节点 " + ref.__id__);
  return node;
}

function nodeName(data: PrefabObj[], ref: { __id__?: number } | null | undefined): string {
  return nodeAt(data, ref)._name || "";
}

function parentName(data: PrefabObj[], ref: { __id__?: number } | null | undefined): string {
  const node = nodeAt(data, ref) as PrefabObj & { _parent?: { __id__?: number } };
  if (!node._parent || typeof node._parent.__id__ !== "number") return "";
  const parent = data[node._parent.__id__];
  return parent && parent._name ? parent._name : "";
}

/** 检查主城业务没有进入框架层。 */
function checkFramework(): void {
  const files = [
    "client/assets/scripts/kernel/framework/ui/GlobalUI.ts",
    "client/assets/scripts/kernel/framework/ui/UIRegistry.ts",
    "client/assets/scripts/kernel/framework/ui/UILayer.ts",
    "client/assets/scripts/kernel/framework/ui/BaseView.ts",
    "client/assets/scripts/kernel/framework/ui/ViewCloseUtils.ts",
  ];
  const banned = ["CityHubView", "CityChromeView", "features/city", "BackpackView"];
  for (let i = 0; i < files.length; i++) {
    const text = read(files[i]);
    for (let j = 0; j < banned.length; j++) {
      assert(text.indexOf(banned[j]) < 0, files[i] + " mentions " + banned[j]);
    }
  }
  const manager = read("client/assets/scripts/kernel/framework/ui/GlobalUI.ts");
  assert(manager.indexOf("setResidentHost") >= 0, "GlobalUI can host a resident view");
  assert(manager.indexOf("openById") >= 0 && manager.indexOf("closeById") >= 0, "GlobalUI opens and closes by id");
  assert(manager.indexOf("back()") >= 0, "GlobalUI can go back");
  const layer = read("client/assets/scripts/kernel/framework/ui/UILayer.ts");
  assert(layer.indexOf("Hud") >= 0, "HUD layer exists");
}

function checkSingleScreen(): void {
  const data = loadPrefab("client/assets/bundles/module/home/prefabs/HomeView.prefab");
  const home = component(data, classId(metaUuid("client/assets/scripts/features/home/ui/HomeView.ts.meta")));
  const viewport = component(data, classId(metaUuid("client/assets/scripts/kernel/framework/ui/SafeAreaViewport.ts.meta")));
  const root = nodeAt(data, component(data, "cc.Prefab").data);
  assert(root._children?.map(child => nodeName(data, child)).join() === "LongBackground,SafeContent",
    "单屏主城不再嵌套地图、导航或功能页");
  const verify = (node: PrefabObj, width: number, height: number): void => {
    const size = node._components?.map(ref => data[ref.__id__!]).find(c => c.__type__ === "cc.UITransform")?._contentSize;
    assert(size?.width === width && size.height === height, node._name + " 设计尺寸");
  };
  const art = nodeAt(data, viewport.backgroundRoot);
  const content = nodeAt(data, viewport.contentRoot);
  verify(art, 750, 1720);
  verify(content, 750, 1334);
  assert(home.contentRoot?.__id__ === viewport.contentRoot?.__id__ &&
    home.backgroundRoot?.__id__ === viewport.backgroundRoot?.__id__, "换页显隐与视口组件使用相同的两棵子树");
  const plates = ["map-bg-city-4-1-1.jpg", "map-bg-city-3-1-1.png", "map-bg-city-2-1-1.png"];
  assert(art._children?.length === plates.length, "静态天空、远城与中景完整");
  art._children?.forEach((ref, index) => {
    const node = nodeAt(data, ref);
    const frame = node._components?.map(c => data[c.__id__!]).find(c => c.__type__ === "cc.Sprite")?._spriteFrame;
    assert(frame?.__uuid__ === metaUuid("client/assets/bundles/resources/maps/ui/" + plates[index] + ".meta") + "@f9941",
      "只使用现仓静态地图素材");
  });
  for (const [name, ref] of [["BtnDirectory", home.btnDirectory], ["BtnMainline", home.btnMainline]] as const) {
    const button = nodeAt(data, ref);
    assert(button._name === name && button._active && parentName(data, ref) === "SafeContent", name + " 保持在安全区");
    assert(button._components?.some(c => data[c.__id__!].__type__ === "cc.Button"), name + " 可交互");
    if (name === "BtnDirectory") {
      const anchor = nodeAt(data, button._children?.find(r => nodeName(data, r) === "RedDotAnchor"));
      verify(anchor, 24, 24);
    }
  }
  const chrome = read("client/assets/scripts/features/city/ui/CityChromeView.ts");
  assert(!/findNode|indexByName|@UIRegistry.view\(/.test(chrome), "顶底栏使用预制绑定");
  assert(chrome.includes("setCityExtras"), "顶底栏保留活动入口显隐");
  assert(!/setPosition|setScale|setContentSize|addComponent|new Node|layoutCityTab|prepareCityTab/.test(chrome),
    "顶底栏脚本不创建或重排固定控件");
  const source = read("client/assets/scripts/features/home/ui/HomeView.ts");
  assert(!/CityHubView|CityParallax|TOUCH_MOVE|CityMapHost/.test(source), "主城不再挂载旧地图与拖动交互");
}

function checkChromePrefab(): void {
  const uuid = metaUuid("client/assets/scripts/features/city/ui/CityChromeView.ts.meta");
  const data = loadPrefab("client/assets/bundles/module/home/prefabs/CityChromeView.prefab");
  const comp = component(data, classId(uuid)) as { [key: string]: { __id__?: number } | { __id__?: number }[] };
  const one = (key: string, name: string) => {
    const ref = comp[key];
    if (!ref || Array.isArray(ref)) throw new Error(key + " 不是单节点");
    assert(nodeName(data, ref) === name, key + " bound to " + name);
  };
  one("lblName", "LblName");
  one("goldValue", "Value");
  one("gemValue", "Value");
  one("powerValue", "Value");
  const gold = comp.goldValue;
  const gem = comp.gemValue;
  const power = comp.powerValue;
  const bottom = comp.bottomBg;
  if (!gold || Array.isArray(gold) || !gem || Array.isArray(gem) || !power || Array.isArray(power) || !bottom || Array.isArray(bottom)) {
    throw new Error("chrome value refs missing");
  }
  assert(parentName(data, gold) === "CurrencyGold", "gold value sits under CurrencyGold");
  assert(parentName(data, gem) === "CurrencyGem", "gem value sits under CurrencyGem");
  assert(parentName(data, power) === "PowerSlot", "power value sits under PowerSlot");
  assert(parentName(data, bottom) === "BottomBar", "bottom pad targets BottomBar/Bg");
  one("avatar", "Avatar");
  one("avatarFace", "Face");
  one("avatarBorder", "Border");
  one("lblLevel", "LblLevel");
  one("levelBg", "LevelBg");
  const componentOf = (saved: PrefabObj, type: string) => saved._components?.map(ref => data[ref.__id__!])
    .find(value => value.__type__ === type);
  const transformOf = (saved: PrefabObj) => componentOf(saved, "cc.UITransform");
  const childOf = (saved: PrefabObj, name: string) => {
    const child = saved._children?.map(ref => nodeAt(data, ref)).find(value => value._name === name);
    assert(child, `${saved._name} 的 ${name} 保存于预制体`);
    return child!;
  };
  const namedNode = (name: string) => {
    const saved = data.find(value => value.__type__ === "cc.Node" && value._name === name);
    if (!saved) {
      throw new Error(`顶栏缺少 ${name}`);
    }
    return saved;
  };
  const rootNode = namedNode("CityChromeView");
  const design = transformOf(rootNode)?._contentSize;
  assert(design?.width === 640 && design.height === 1280, "主城常驻层使用项目的 640×1280 设计尺寸");
  const flags = (node: PrefabObj) => (componentOf(node, "cc.Widget") as (PrefabObj & { _alignFlags: number }))?._alignFlags;
  const topDock = childOf(rootNode, "TopDock");
  const bottomDock = childOf(rootNode, "BottomDock");
  const floatingDock = childOf(rootNode, "FloatingDock");
  assert(flags(topDock) === (1 | 16) && flags(bottomDock) === (4 | 16) && flags(floatingDock) === (4 | 16),
    "顶底栏和聊天默认位置通过 Widget 贴住实际屏幕边缘");
  assert(nodeAt(data, rootNode._children!.at(-1)!) === floatingDock, "浮动聊天在顶底栏上方绘制并可重新抓取");
  const scaleType = classId(metaUuid("client/assets/scripts/kernel/framework/ui/ViewportScale.ts.meta"));
  const scales = rootNode._components?.map(ref => data[ref.__id__!]).filter(row => row.__type__ === scaleType) as
    Array<PrefabObj & { target: { __id__: number }; designWidth: number; maxScale: number }>;
  assert(scales?.length === 3 && scales.every(row => row.designWidth === 640 && row.maxScale === 1)
    && scales.map(row => nodeName(data, row.target)).join() === "TopDock,BottomDock,FloatingDock",
    "缩放整体对齐，不逐个重排控件");
  const header = childOf(topDock, "TopBar");
  const bar = childOf(bottomDock, "BottomBar");
  assert(transformOf(bar)?._contentSize?.width === 640 && transformOf(header)?._contentSize?.width === 640,
    "顶底栏设计宽度统一为 640");
  const avatar = childOf(header, "Avatar");
  const name = childOf(header, "LblName");
  const powerSlot = childOf(header, "PowerSlot");
  const halfWidth = (node: PrefabObj) => transformOf(node)!._contentSize!.width / 2;
  assert(avatar._lpos!.x - halfWidth(avatar) >= -320
    && avatar._lpos!.x + halfWidth(avatar) < name._lpos!.x - halfWidth(name), "头像位于可见范围且不叠昵称");
  assert(name._lpos!.x + halfWidth(name) < powerSlot._lpos!.x - halfWidth(powerSlot), "昵称不挡战力栏");
  const levelPos = namedNode("LblLevel")._lpos!;
  assert(levelPos.x === avatar._lpos!.x && levelPos.y === namedNode("LevelBg")._lpos!.y, "等级底牌、文字与头像对齐");
  const label = namedNode("LblLevel")._components?.map(ref => data[ref.__id__!])
    .find(value => value.__type__ === "cc.Label") as (PrefabObj & { _fontSize?: number }) | undefined;
  assert(label?._fontSize === 17, "等级字号保留放大后的 17 尺寸");
  one("actGroup", "ActGroup");
  one("utilityRow", "UtilityRow");
  one("bottomBg", "Bg");
  one("tabCity", "TabCity");
  one("tabFetter", "TabFetter");
  const selectionGroup = childOf(bar, "SelectedTabArtwork");
  const selected = comp.selectedTabs;
  assert(Array.isArray(selected) && selected.length === 7, "七个页签都有独立的预制选中外观");
  const keys = ["tabCity", "tabHero", "tabBag", "tabBattle", "tabDungeon", "tabClan", "tabFetter"];
  for (const [index, key] of keys.entries()) {
    const ref = comp[key];
    assert(ref && !Array.isArray(ref), `${key} 绑定底栏入口`);
    const tab = nodeAt(data, ref as { __id__?: number });
    const normal = childOf(tab, "Default");
    const lock = childOf(tab, "Lock");
    assert(tab._children!.indexOf(tab._children!.find(link => nodeAt(data, link) === normal)!)
      < tab._children!.indexOf(tab._children!.find(link => nodeAt(data, link) === lock)!), "锁标在普通图案之后绘制");
    childOf(lock, "Lv");
    const picked = nodeAt(data, (selected as { __id__: number }[])[index]);
    assert(parentName(data, (selected as { __id__: number }[])[index]) === selectionGroup._name, "选中图案绘制于共同前层");
    assert(!componentOf(picked, "cc.Button") && picked._lpos!.x === tab._lpos!.x
      && picked._lpos!.y > tab._lpos!.y && halfWidth(picked) > halfWidth(normal), `${key} 选中图案大且高，点击区不变`);
    assert(picked._active === (index === 0) && normal._active === (index !== 0), `${key} 初始只显示一种外观`);
    for (const artwork of [normal, picked]) {
      childOf(artwork, "RedDotAnchor");
      const caption = childOf(artwork, "Caption");
      assert(componentOf(caption, "cc.Label") && !componentOf(caption, "cc.Sprite"), "两套页签使用可翻译文字，原带字图已移除");
    }
  }
  one("btnMail", "BtnMail");
  const activity = comp.activityButtons;
  if (!Array.isArray(activity)) throw new Error("activity buttons missing");
  assert(activity.length === 5 && activity.every(ref => componentOf(nodeAt(data, ref), "cc.Button")), "未接入活动入口分组使用现有图与按钮");
  one("monthFundButton", "ActivityMonthFund");
  const monthFund = nodeAt(data, comp.monthFundButton as { __id__: number });
  const leftRail = childOf(childOf(topDock, "ActGroup"), "LeftActivityRail");
  one("sevenDayLoginButton", "ActivityLoginGift");
  const login = nodeAt(data, comp.sevenDayLoginButton as { __id__: number });
  assert(childOf(childOf(leftRail, "ActivityEntries"), "ActivityLoginGift") === login && !login._active
    && componentOf(login, "cc.Button") && !activity.some(ref => nodeAt(data, ref) === login),
    "七登仅从左轨独立触发，状态同步前不展示");
  assert(transformOf(childOf(login, "RedDotAnchor"))?._contentSize?.width === 22, "七登使用独立红点锚点");
  one("adventureDiaryButton", "ActivityAdventureNotes");
  const diary = nodeAt(data, comp.adventureDiaryButton as { __id__: number });
  const diaryButton = componentOf(diary, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(childOf(childOf(leftRail, "ActivityEntries"), "ActivityAdventureNotes") === diary && !diary._active
    && diaryButton?.clickEvents.length === 0 && !activity.some(ref => nodeAt(data, ref) === diary),
    "冒险日记只使用左轨独立入口，权威状态回包前默认隐藏");
  assert(transformOf(childOf(diary, "RedDotAnchor"))?._contentSize?.width === 22,
    "冒险日记使用独立红点锚点");
  const monthEntryButton = componentOf(monthFund, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(leftRail._active && childOf(leftRail, "ActivityMonthFund") === monthFund
    && monthEntryButton?.clickEvents.length === 0 && !activity.some(ref => nodeAt(data, ref) === monthFund),
    "月度基金保留默认左轨位置并只使用独立点击");
  const monthFundAnchor = childOf(monthFund, "RedDotAnchor");
  assert(monthFundAnchor._components?.length === 1 && transformOf(monthFundAnchor)?._contentSize?.width === 22,
    "月度基金使用独立预制红点锚点");
  one("firstRechargeButton", "ActivityFirstRecharge");
  const firstRecharge = nodeAt(data, comp.firstRechargeButton as { __id__: number });
  const rightRail = childOf(childOf(topDock, "ActGroup"), "RightActivityRail");
  assert(rightRail._active && childOf(rightRail, "ActivityFirstRecharge") === firstRecharge,
    "首充使用默认展开的主城右轨入口");
  const firstRechargeButton = componentOf(firstRecharge, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(!firstRecharge._active && firstRechargeButton?.clickEvents.length === 0
    && !activity.some(ref => nodeAt(data, ref) === firstRecharge), "首充等待状态同步，只绑定一次独立点击");
  const firstRechargeAnchor = childOf(firstRecharge, "RedDotAnchor");
  assert(firstRechargeAnchor._components?.length === 1 && transformOf(firstRechargeAnchor)?._contentSize?.width === 22,
    "首充公共红点使用独立的预制体锚点");
  one("dailyPurchaseButton", "ActivityDailyRecharge");
  const dailyPurchase = nodeAt(data, comp.dailyPurchaseButton as { __id__: number });
  const dailyPurchaseButton = componentOf(dailyPurchase, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(childOf(rightRail, "ActivityDailyRecharge") === dailyPurchase && !dailyPurchase._active
    && dailyPurchaseButton?.clickEvents.length === 0 && !activity.some(ref => nodeAt(data, ref) === dailyPurchase),
    "每日首充使用右轨独立入口，等待服务器状态后显示");
  const dailyPurchaseAnchor = childOf(dailyPurchase, "RedDotAnchor");
  const dailyCaption = childOf(dailyPurchase, "ActivityCaption");
  assert(dailyPurchaseAnchor !== firstRechargeAnchor && transformOf(dailyPurchaseAnchor)?._contentSize?.width === 22
    && componentOf(dailyCaption, "cc.Label") && !componentOf(dailyCaption, "cc.Sprite"), "每日首充使用独立红点和无字图上的本地化标签");
  one("triggerGiftButton", "ActivityLimitGift");
  const triggerGift = nodeAt(data, comp.triggerGiftButton as { __id__: number });
  const triggerGiftButton = componentOf(triggerGift, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(!triggerGift._active && triggerGiftButton?.clickEvents.length === 0
    && !activity.some(ref => nodeAt(data, ref) === triggerGift), "限时礼包默认隐藏且只绑定专用入口");
  const triggerCaption = childOf(triggerGift, "ActivityCaption");
  const triggerLabel = componentOf(triggerCaption, "cc.Label");
  assert(triggerLabel?._overflow === 2 && triggerLabel._enableWrapText === false, "限时礼包标题应单行缩字");
  const dailyTitleLeft = rightRail._lpos!.x + dailyPurchase._lpos!.x + dailyCaption._lpos!.x
    - transformOf(dailyCaption)!._contentSize!.width / 2;
  const giftTitleRight = triggerGift._lpos!.x + triggerCaption._lpos!.x
    + transformOf(triggerCaption)!._contentSize!.width / 2;
  assert(dailyTitleLeft - giftTitleRight >= 14, "限时礼包与每日首购标题各自的文字安全区间至少相隔 14px");
  const triggerGiftCountdown = childOf(triggerGift, "TriggerGiftCountdown");
  const triggerGiftTimerType = classId(metaUuid("client/assets/scripts/kernel/framework/ui/CountdownLabel.ts.meta"));
  const boundTimer = comp.triggerGiftCountdown as { __id__: number } | undefined;
  assert(boundTimer && boundTimer.__id__
    === triggerGiftCountdown._components?.find(ref => data[ref.__id__!].__type__ === triggerGiftTimerType)?.__id__,
    "限时礼包倒计时由自身的服务器时钟组件刷新");
  assert(componentOf(childOf(triggerGift, "RedDot"), "cc.Sprite"), "有效限时礼包使用预制独立红点");
  one("privilegeButton", "ActivityPrivilege");
  const privilege = nodeAt(data, comp.privilegeButton as { __id__: number });
  const privilegeButton = componentOf(privilege, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(privilege._active && childOf(rightRail, "ActivityPrivilege") === privilege && privilegeButton?.clickEvents.length === 0
    && !activity.some(ref => nodeAt(data, ref) === privilege), "特权使用右轨独立入口，不会同时触发占位活动");
  const privilegeAnchor = childOf(privilege, "RedDotAnchor");
  assert(privilegeAnchor._components?.length === 1 && transformOf(privilegeAnchor)?._contentSize?.width === 22,
    "特权红点使用独立预制锚点");
  const privilegeCaption = childOf(privilege, "ActivityCaption");
  assert(componentOf(privilegeCaption, "cc.Label") && JSON.stringify(privilegeCaption._components
    ?.map(reference => data[reference.__id__!])).includes("city.privilege"), "主城特权使用独立动态双语标题");
  one("monthCardButton", "ActivityWelfare");
  const welfare = nodeAt(data, comp.monthCardButton as { __id__: number });
  const welfareButton = componentOf(welfare, "cc.Button") as (PrefabObj & { clickEvents: unknown[] }) | undefined;
  assert(welfare._active && welfareButton?.clickEvents.length === 0
    && !activity.some(ref => nodeAt(data, ref) === welfare), "福利入口默认可见，且只绑定独立月卡点击");
  const welfareAnchor = childOf(welfare, "RedDotAnchor");
  assert(welfareAnchor._components?.length === 1 && transformOf(welfareAnchor)?._contentSize?.width === 22,
    "福利使用独立公共红点锚点");
  const welfareIcon = metaUuid("client/assets/bundles/module/home/ui/month-card-welfare.png.meta") + "@f9941";
  assert(componentOf(welfare, "cc.Sprite")?._spriteFrame?.__uuid__ === welfareIcon, "福利按钮绑定无字原图");
  const oldWelfareIcon = metaUuid("client/assets/bundles/module/home/ui/main-city_icon-act_welfare.png.meta");
  assert(!JSON.stringify(welfareButton).includes(oldWelfareIcon), "鼠标交互状态也使用无字图标");
  const welfareCaption = childOf(welfare, "ActivityCaption");
  assert(componentOf(welfareCaption, "cc.Label") && !componentOf(welfareCaption, "cc.Sprite"), "福利标题使用独立文字节点");
  assert(parentName(data, comp.actGroup as { __id__: number }) === "TopDock"
    && parentName(data, comp.utilityRow as { __id__: number }) === "BottomDock", "主城活动和快捷行分别跟随各自屏幕边缘");
  one("btnChat", "BtnChat");
  const chat = childOf(floatingDock, "BtnChat");
  assert(chat._lpos!.x === 274 && chat._lpos!.y === 535, "聊天初始位置仍由预制体保存");
  one("heroAdviceButton", "BtnHeroRecommend");
  assert(!("shortcutButtons" in comp), "推荐与聊天均不重复绑定旧的占位快捷入口");
  one("utilityEntries", "ShortcutArtwork");
  one("utilityFoldAnchor", "UtilityFoldAnchor");
  const utilityRow = nodeAt(data, comp.utilityRow as { __id__: number });
  const foldItems = childOf(utilityRow, "ShortcutArtwork");
  const plus = childOf(utilityRow, "BtnMore");
  const foldAnchor = childOf(foldItems, "UtilityFoldAnchor");
  assert(foldAnchor._lpos!.x + foldItems._lpos!.x === plus._lpos!.x
    && foldAnchor._lpos!.y + foldItems._lpos!.y === plus._lpos!.y, "工具收拢位置与加号中心重合");
  assert(nodeName(data, utilityRow._children![utilityRow._children!.length - 1]) === "BtnMore", "加号绘制在移动工具上方");
  one("btnRank", "BtnRank");
  assert(childOf(foldItems, "BtnRank")._lpos!.x < plus._lpos!.x
    && childOf(foldItems, "BtnRank")._lpos!.x > childOf(foldItems, "BtnMail")._lpos!.x,
  "排行位于加号左边第一个");
  childOf(foldItems, "BtnDailyTask");
  childOf(utilityRow, "BtnHeroRecommend");
  const shell = "c4e8aHSe2NOkI8Vai2cC0fj";
  const text = read("client/assets/bundles/module/home/prefabs/CityChromeView.prefab");
  assert(text.split(shell).length === 2, "CityChromeShell class id stays once");
}

/** 按真实父子路径取出主线和两套底栏标题，确保每个可见文字绑定唯一的预期键。 */
async function checkLocalizedCityTitles(): Promise<void> {
  const translationType = classId(metaUuid("client/assets/scripts/kernel/framework/ui/I18nText.ts.meta"));
  const home = loadPrefab("client/assets/bundles/module/home/prefabs/HomeView.prefab");
  const chrome = loadPrefab("client/assets/bundles/module/home/prefabs/CityChromeView.prefab");
  const captions = new Map<string, string>();
  const checkBinding = (data: PrefabObj[], path: string, expected: string): void => {
    let node = nodeAt(data, component(data, "cc.Prefab").data);
    for (const name of path.split("/")) {
      node = nodeAt(data, node._children?.find(ref => nodeName(data, ref) === name));
    }
    const parts = node._components!.map(ref => data[ref.__id__!]);
    const translations = parts.filter(part => part.__type__ === translationType);
    assert(node._active && parts.some(part => part.__type__ === "cc.Label"), path + " 须保留启用的标题节点和 Label");
    assert(translations.length === 1 && translations[0].langKey === expected, path + " 须绑定 " + expected);
    captions.set(path, translations[0].langKey!);
  };
  checkBinding(home, "SafeContent/BtnMainline/Title", "city.mainline");
  for (const tab of ["City", "Hero", "Bag", "Battle", "Dungeon", "Clan", "Fetter"]) {
    const key = "city." + tab.toLowerCase();
    checkBinding(chrome, "BottomDock/BottomBar/Tab" + tab + "/Default/Caption", key);
    checkBinding(chrome, "BottomDock/BottomBar/SelectedTabArtwork/" + tab + "Selected/Caption", key);
  }
  cityActivityTitles(chrome).forEach((key, path) => captions.set(path, key));
  assert(captions.size === 29, "核对主线、14 个底栏状态和 14 个活动入口的标题");
  for (const locale of ["zh-Hans", "zh-Hant", "en", "ja"]) {
    await installUiLocale(locale);
    assert(GlobalI18n.instance.locale === locale, "激活实际语种包 " + locale);
    if (locale === "zh-Hans") {
      assert(GlobalI18n.instance.t("city.activity.welfare") === "福利", "简中福利标题");
    } else if (locale === "ja") {
      assert(GlobalI18n.instance.t("city.activity.welfare") === "特典", "日语福利标题");
    }
    for (const [path, key] of captions) {
      const host = new Node("Caption");
      const label = host.addComponent(Label);
      const copy = host.addComponent(I18nText);
      copy.langKey = key;
      const lifecycle = copy as unknown as { onEnable(): void; onDisable(): void };
      lifecycle.onEnable();
      try {
        const expected = GlobalI18n.instance.text(key);
        assert(expected?.trim() && expected !== key && label.string === expected,
          locale + " " + path + " 应从当前语种包显示标题 " + key);
      } finally {
        lifecycle.onDisable();
        host.destroy();
      }
    }
  }
}

/** 公共模板保留旧底栏红点的位置、尺寸、锚点和原贴图。 */
function checkSharedRedDotPrefab(): void {
    const data = loadPrefab("client/assets/bundles/module/common/prefabs/RedDot.prefab");
    const root = nodeAt(data, component(data, "cc.Prefab").data);
    assert(root._name === "RedDot" && root._active === false, "公共红点默认隐藏");
    const position = root._lpos;
    assert(position?.x === 28 && position.y === 28 && position.z === 0, "公共红点保留导航按钮内原相对坐标");
    const transform = component(data, "cc.UITransform");
    assert(transform._contentSize?.width === 28 && transform._contentSize.height === 28, "公共红点保留原尺寸");
    assert(transform._anchorPoint?.x === 0.5 && transform._anchorPoint.y === 0.5, "公共红点保留居中锚点");
    const source = metaUuid("client/assets/bundles/module/common/ui/chrome/other_spr-reddot-1.png.meta");
    assert(component(data, "cc.Sprite")._spriteFrame?.__uuid__ === `${source}@f9941`, "公共红点使用原贴图");
}

/** 导航立即切换页面，底栏仍只保留最后一个选中按钮。 */
function checkTabSelection(): void {
  const paint = CityTabUtils.tabPaintState(["selected", "selected", "open", "locked"]);
  assert(paint.join(",") === "open,selected,open,locked");
}

/** 组件先于顶底栏销毁时也能正常退订。 */
function checkSceneTeardown(): void {
    const scene = new Node("City");
    const chrome = new Node("CityChrome");
    chrome.parent = scene;
    const hud = chrome.addComponent(CityChromeView);
    const build = (name: string, parent: Node) => {
        const node = new Node(name);
        node.parent = parent;
        node.addComponent(Button);
        return node.addComponent(UIButton);
    };
    const entry = build("BtnMail", chrome);
    hud.onOpen = () => {
        (hud as unknown as { bindEntryClick(node: Node, action: () => void): void })
            .bindEntryClick(entry.node, () => {});
    };
    const baseline = EventScope.snapshot();
    hud.runOpen();
    assert(EventScope.snapshot() === baseline + 1, "顶底栏持有邮件按钮退订");
    const log = GlobalLog.shared;
    const classified = log.classified;
    const errors: string[] = [];
    log.classified = (layer, level, source, message) => {
        if (level === "error") errors.push(source + " " + message);
        else classified.call(log, layer, level, source, message);
    };
    try {
        destructComponent(entry);
        destructComponent(hud);
        hud.runDispose();
        assert(errors.length === 0, "子组件析构后不得记录父级清理错误：" + errors.join(", "));
        assert(EventScope.snapshot() === baseline, "语言重载归还主城页面订阅");
    } finally {
        log.classified = classified;
        scene.destroy();
    }
}

/** 检查静态主城、导航绑定、双语标题和销毁行为。 */
async function main(): Promise<void> {
    checkFramework();
    checkSingleScreen();
    checkChromePrefab();
    await checkLocalizedCityTitles();
    checkSharedRedDotPrefab();
    checkTabSelection();
    checkSceneTeardown();
    console.log("city-view passed: single-screen bindings, chrome cleanup, framework isolation, tab layout and 29 localized titles in 4 languages");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
