/**
 * 主城入口回归。使用引擎替身核对预制体绑定、红点状态和开关生命周期。
 */
import { Button, Color, Label, Node, Prefab, Sprite, UITransform } from "cc";
import { installUiLocale } from "./LocalizedUiFixture";
import { destructComponent } from "./CocosDestroyFixture";
import { cityActivityTitles } from "./CityActivityArtworkCheck";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { readFileSync } from "fs";

import { join } from "path";

import { CityMapLayoutUtils, CITY_EDGE_BLEED } from "../assets/scripts/features/city/utils/CityMapLayoutUtils";
import { CityHubView } from "../assets/scripts/features/city/ui/CityHubView";
import { CityChromeView } from "../assets/scripts/features/city/ui/CityChromeView";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
import { EventScope } from "../assets/scripts/kernel/framework/EventScope";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { RedDotBinding } from "../assets/scripts/kernel/framework/ui/RedDotBinding";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";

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

/** 检查红点挂点保留法阵旧尺寸和偏移，公共预制体提供图案。 */
function checkRedDotAnchor(data: PrefabObj[], target: PrefabObj, x: number): void {
  const children = target._children || [];
  const anchors = children.map(ref => nodeAt(data, ref)).filter(node => node._name === "RedDotAnchor");
  assert(anchors.length === 1 && anchors[0]._active === true, `${target._name} 恰有一个红点定位节点`);
  const anchor = anchors[0];
  assert(anchor._lpos?.x === x && anchor._lpos?.y === 33, `${target._name} 保留原红点位置`);
  const transforms = anchor._components?.map(ref => data[ref.__id__!]) ?? [];
  assert(transforms.length === 1 && transforms[0].__type__ === "cc.UITransform", `${target._name} 使用公共红点`);
  assert(transforms[0]._contentSize?.width === 28 && transforms[0]._contentSize?.height === 28, `${target._name} 保留原红点尺寸`);
}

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

const NARROW_VIEWS = [576, 590, 640, 720, 996];

function rightTreeOverhang(viewW: number): number {
  const layout = CityMapLayoutUtils.buildCityMapLayout(null, null, null, { viewW, viewH: 1280 });
  const plate = CityMapLayoutUtils.findCityNode(layout, "spr_map_bg1_2");
  const layer = CityMapLayoutUtils.findCityNode(layout, "spr_map_bg1");
  assert(plate !== null && layer !== null && layer.parallax, "right foreground plate is on the near layer");
  const scroll = layout.minScroll;
  const layerX = CityMapLayoutUtils.layerAnchorX(scroll, layer.parallax.ratio, layer.parallax.ox);
  const right = layerX + plate.x * layer.scale;
  return right - (-scroll + viewW);
}

/** 核对当前主城View与显示工具的分工，不再要求已退役工厂持有导航选中状态。 */
function checkSources(): void {
  const hub = read("client/assets/scripts/features/city/ui/CityHubView.ts");
  const chrome = read("client/assets/scripts/features/city/ui/CityChromeView.ts");
  assert(hub.indexOf("findNode") < 0 && chrome.indexOf("findNode") < 0, "new city views do not findNode");
  assert(hub.indexOf("indexByName") < 0 && chrome.indexOf("indexByName") < 0, "new city views do not index the tree");
  assert(!hub.includes("@UIRegistry.view(") && !chrome.includes("@UIRegistry.view("), "主城子视图只由组合页面持有，不重复登记");
  assert(hub.indexOf("onCityAtom") < 0, "hub does not reimplement routing");
  assert(hub.indexOf("cityAtomLocked") >= 0, "hub still locks buildings from the query");
  assert(chrome.indexOf("setCityExtras") >= 0, "chrome still hides the activity row");
  assert(!/setPosition|setScale|setContentSize|addComponent|new Node|layoutCityTab|prepareCityTab/.test(chrome),
    "主城顶底栏脚本不创建、重排或缩放固定控件");
  assert(chrome.includes("ViewportLayoutUtils.fitVisibleRoot"), "仅桥接根视口，子布局交给 Widget 和 ViewportScale");
  assert(hub.indexOf("layerCoverX") >= 0, "hub keeps far layers over the viewport");
  const skyLeft = CityMapLayoutUtils.layerCoverX(0, 0.63, 750, 0.5, 1200, 1.2, 640);
  const skyLeftEdge = skyLeft - 0.5 * 1200 * 1.2;
  assert(skyLeftEdge <= 0, "sky covers the left edge at scroll 0");
  assert(skyLeftEdge + 1200 * 1.2 >= 640, "sky still covers the view when pulled left");
  const skyMid = CityMapLayoutUtils.layerCoverX(-430, 0.63, 750, 0.5, 1200, 1.2, 640);
  assert(Math.abs(skyMid - CityMapLayoutUtils.layerAnchorX(-430, 0.63, 750)) < 0.001, "sky stays put while the view is covered");
  const farLeft = CityMapLayoutUtils.layerCoverX(0, 0.82, 750, 0.5, 1428, 1, 640);
  assert(farLeft - 0.5 * 1428 <= 0, "far city covers the left edge");
  const near = CityMapLayoutUtils.layerCoverX(-860, 1.3, 0, 0, 1500, 1, 640);
  assert(near === CityMapLayoutUtils.layerAnchorX(-860, 1.3, 0), "near layer is not dragged to hide its box");
  const ground = CityMapLayoutUtils.layerCoverX(0, 1, 750, 0.5, 1500, 1, 640);
  assert(ground === CityMapLayoutUtils.layerAnchorX(0, 1, 750), "ground anchor stays when it already fills the content");
  for (let i = 0; i < NARROW_VIEWS.length; i++) {
    const overhang = rightTreeOverhang(NARROW_VIEWS[i]);
    assert(overhang >= CITY_EDGE_BLEED - 0.01, "right tree passes the viewport at width " + NARROW_VIEWS[i]);
    assert(overhang < 64, "right tree stays on the cut building at width " + NARROW_VIEWS[i]);
  }
  const leftPlate = CityMapLayoutUtils.findCityNode(CityMapLayoutUtils.buildCityMapLayout(null, null, null, { viewW: 590, viewH: 1280 }), "spr_map_bg1_1");
  assert(leftPlate !== null && leftPlate.x === 0 && leftPlate.ax === 0, "left foreground plate stays on the content left");
  assert(chrome.includes("tabPaintState"), "new chrome keeps a single selected tab");
}

/** 核对视差底板、特效和入口仍由预制体绑定，入口绘制在地图之后。 */
function checkHubPrefab(): void {
  const uuid = metaUuid("client/assets/scripts/features/city/ui/CityHubView.ts.meta");
  const data = loadPrefab("client/assets/bundles/module/home/prefabs/CityHubView.prefab");
  const comp = component(data, classId(uuid)) as {
    node?: { __id__?: number };
    parallax?: { __id__?: number };
    mapNodes?: { __id__?: number }[];
    spots?: { __id__?: number }[];
    effects?: { __id__?: number }[];
    btnMainline?: { __id__?: number };
  };
  assert(nodeName(data, comp.parallax) === "CityParallax", "parallax is bound");
  const maps = (comp.mapNodes || []).map((ref) => nodeName(data, ref));
  const need = ["CityParallax", "spr_map_bg1", "spr_map_bg2", "spr_map_bg1_1", "spr_map_bg1_2"];
  for (let i = 0; i < need.length; i++) assert(maps.indexOf(need[i]) >= 0, "map node bound " + need[i]);
  const spots = (comp.spots || []).map((ref) => nodeName(data, ref));
  assert(spots.indexOf("spot-main_summon") >= 0, "summon building is bound");
  for (const [entrance, x] of [["spot-main_summon", 55], ["spot-main_hero_make", 70]] as const) {
    const button = (comp.spots || []).find(ref => nodeName(data, ref) === entrance);
    checkRedDotAnchor(data, nodeAt(data, button), x);
  }
  assert(spots.indexOf("spot-main_smith_shop") >= 0, "smith building is bound");
  const altar = nodeAt(data, comp.spots?.find(ref => nodeName(data, ref) === "spot-main_altar"));
  const artworkRef = altar._children?.find(ref => nodeName(data, ref) === "BuildingArtwork");
  const artwork = nodeAt(data, artworkRef);
  const altarParts = altar._components?.map(ref => data[ref.__id__!]) ?? [];
  const button = altarParts.find(part => part.__type__ === "cc.Button");
  const touch = altarParts.find(part => part.__type__ === "cc.UITransform")?._contentSize;
  const art = artwork._components?.map(ref => data[ref.__id__!])
    .find(part => part.__type__ === "cc.UITransform")?._contentSize;
  assert(art?.width === 158 && art.height === 92, "祭坛图标和铭牌沿用原图比例");
  assert(artwork._lpos?.x === 0 && artwork._lpos.y === 0
    && touch && art && touch.width >= art.width + 16 && touch.height >= art.height + 16,
    "祭坛入口热区覆盖整个图标和下方铭牌，四周保留点击余量");
  assert(button && button._target?.__id__ === artworkRef?.__id__, "祭坛按钮仅缩放美术节点");
  for (const ref of comp.spots || []) {
    assert(parentName(data, ref) === "BuildingEntries", "building is rendered in the entrance layer: " + nodeName(data, ref));
  }
  const layers = nodeAt(data, comp.node)._children?.map((ref) => nodeName(data, ref)) || [];
  const entries = layers.indexOf("BuildingEntries");
  assert(entries > layers.indexOf("CityParallax") && entries < layers.indexOf("BtnMainline"),
    "entrances render above the map and below the mainline button");
  assert(nodeName(data, comp.btnMainline) === "BtnMainline", "mainline button is bound");
  assert(nodeAt(data, comp.btnMainline)._active === false, "日服主城从底栏战斗进入主线，隐藏地图中额外的重复按钮");
  assert((comp.effects || []).length >= 1, "city effects are bound");
}

/** 入口绘制层固定图标比例，位置仍以配置指定的近景或远景图层为准。 */
function checkEntryLayout(): void {
  const positions = { main: [
    { idx: 1, atom: "main_shop", zorder: 2, x: 100, y: 120 },
    { idx: 2, atom: "main_summon", zorder: 3, x: 300, y: 420 },
  ] };
  for (const viewH of [720, 1280, 1440]) {
    const [shop, summon] = CityMapLayoutUtils.buildCityMapLayout(positions, null, null, { viewW: 640, viewH }).buildings;
    assert(shop.parent === "spr_map_bg2" && shop.x === 100 && shop.y === 120, "shop follows its configured layer");
    assert(summon.parent === "spr_map_bg3" && summon.x === 300 && summon.y === 420, "summon follows its configured layer");
    assert(shop.scale === 0.9 && summon.scale === 0.9, "entrances keep their on-screen size as the map scales");
  }
}

/** 检查顶栏布局和导航引用，红点样式统一由公共预制体提供。 */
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
  assert(Array.isArray(comp.shortcutButtons)
    && !comp.shortcutButtons.some(ref => nodeName(data, ref) === "BtnChat"), "聊天点击不重复走快捷入口");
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

/** 按真实父子路径取出建筑和两套底栏标题，确保每个可见文字绑定唯一的预期键。 */
async function checkLocalizedCityTitles(): Promise<void> {
  const translationType = classId(metaUuid("client/assets/scripts/kernel/framework/ui/I18nText.ts.meta"));
  const hub = loadPrefab("client/assets/bundles/module/home/prefabs/CityHubView.prefab");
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
  // 原图十九块铭牌的可见标题，其中艾尼亚战役的旧牌使用日文。
  const buildingTitles = {
    ancient: ["4325", "远古战场"], hero_make: ["4304", "创造法阵"], summon: ["4305", "召唤法阵"],
    blessingpool: ["2301", "许愿所"], shop: ["41036", "市场"], smith_shop: ["4308", "铁匠铺"],
    pub_task: ["4309", "咖啡馆"], altar: ["4310", "祭坛"], prophet_tree: ["4311", "先知之树"],
    fantasy_land: ["4312", "跨服时空"], pvp: ["4313", "竞技场"], fantasy_tower: ["4316", "幻境之塔"],
    black_market: ["4322", "黑市"], hero_pernute: ["4330", "时光神殿"], hero_palace: ["4327", "英雄殿堂"],
    exotic_adventure: ["76570", "异界冒险"], magic_cube: ["city.building.sharedCube", "共享魔方"],
    crusade_group: ["77602", "讨伐团"], country_war: ["53331", "艾尼亚战役"],
  } as const;
  for (const [atom, [key]] of Object.entries(buildingTitles)) {
    const plate = atom === "altar" ? "BuildingArtwork/NamePlate" : "NamePlate";
    checkBinding(hub, "BuildingEntries/spot-main_" + atom + "/" + plate + "/BuildingTitle", key);
  }
  for (const tab of ["City", "Hero", "Bag", "Battle", "Dungeon", "Clan", "Fetter"]) {
    const key = "city." + tab.toLowerCase();
    checkBinding(chrome, "BottomDock/BottomBar/Tab" + tab + "/Default/Caption", key);
    checkBinding(chrome, "BottomDock/BottomBar/SelectedTabArtwork/" + tab + "Selected/Caption", key);
  }
  cityActivityTitles(chrome).forEach((key, path) => captions.set(path, key));
  assert(captions.size === 47, "核对 19 个建筑、14 个底栏状态和 14 个活动入口的标题");
  for (const locale of ["zh-Hans", "zh-Hant", "en", "ja"]) {
    await installUiLocale(locale);
    assert(GlobalI18n.instance.locale === locale, "激活实际语种包 " + locale);
    if (locale === "zh-Hans") {
      assert(GlobalI18n.instance.t("city.activity.welfare") === "福利", "简中福利标题");
      for (const [key, title] of Object.values(buildingTitles)) {
        assert(GlobalI18n.instance.t(key) === title, key + " 应显示建筑名 " + title);
      }
    } else if (locale === "ja") {
      assert(GlobalI18n.instance.t("city.activity.welfare") === "特典", "日语福利标题");
      assert(GlobalI18n.instance.t(buildingTitles.country_war[0]) === "アエニア戦争", "艾尼亚战役沿用日服原牌");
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
    const source = metaUuid("client/assets/bundles/module/common/ui/other_spr-reddot-1.png.meta");
    assert(component(data, "cc.Sprite")._spriteFrame?.__uuid__ === `${source}@f9941`, "公共红点使用原贴图");
}

/** 导航立即切换页面，底栏仍只保留最后一个选中按钮。 */
function checkTabSelection(): void {
  const paint = CityTabUtils.tabPaintState(["selected", "selected", "open", "locked"]);
  assert(paint.join(",") === "open,selected,open,locked");
}
/** 顶底栏状态由 home-presentation 验证；此处检查地图上的两个法阵挂点。 */
async function checkRedDotLifecycle(): Promise<void> {
  const prefab = Object.assign(new Prefab(), { _instantiate: () => {
    const node = new Node("RedDot");
    node.addComponent(UITransform).setContentSize(28, 28);
    return node;
  } });
  RedDotBinding.configurePrefab("bundles/module/common/prefabs/RedDot");
  const loadPrefab = PrefabLoader.loadPrefab;
  PrefabLoader.loadPrefab = async () => prefab;

  const hub = new Node("CityHubFixture").addComponent(CityHubView);
  const summon = new Node("spot-main_summon");
  const summonAnchor = new Node("RedDotAnchor");
  summonAnchor.parent = summon;
  summonAnchor.addComponent(UITransform).setContentSize(28, 28);
  const creation = new Node("spot-main_hero_make");
  const creationAnchor = new Node("RedDotAnchor");
  creationAnchor.parent = creation;
  creationAnchor.addComponent(UITransform).setContentSize(28, 28);
  Object.assign(hub, {
    started: true,
    views: new Map([[summon.name, summon], [creation.name, creation]]),
  });
  let open = false;
  hub.runOpen({
    onAtom: () => {},
    onMainline: () => {},
    query: { level: () => 1, openDay: () => 0, db: () => open ? { opencondition: [], systemGate: [] } : null },
  });
  const dots = GlobalRedDot.instance;
  try {
    dots.set(GameRedDotKey.SUMMON + ".test", true);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert(!summonAnchor.getChildByName("RedDot"), "锁定中的法阵不挂红点");
    open = true;
    hub.refreshLocks();
    await new Promise<void>(resolve => setImmediate(resolve));
    assert(summonAnchor.getChildByName("RedDot")?.active, "已亮条件在入口开放后显示");
    dots.set(GameRedDotKey.HERO_CREATION, true);
    dots.set(GameRedDotKey.SUMMON + ".test", false);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert(creationAnchor.getChildByName("RedDot")?.active && summonAnchor.getChildByName("RedDot")?.active === false,
      "两个法阵分别使用各自的条件，不共用显示状态");

    hub.runClose();
    dots.reset();
    assert(!summonAnchor.getChildByName("RedDot") && !creationAnchor.getChildByName("RedDot"), "关闭时释放法阵红点");
  } finally {
    hub.runDispose();
    dots.reset();
    PrefabLoader.loadPrefab = loadPrefab;
    RedDotBinding.configurePrefab(null);
  }
}

/** 平级和内嵌铭牌都跟随锁态灰阶，重复刷新保留正文及描边原色，红点始终独立。 */
function checkBuildingLockColors(): void {
  const hub = new Node("BuildingLocks").addComponent(CityHubView);
  const buildings = ["main_summon", "main_altar"];
  const child = (parent: Node, name: string) => {
    const entry = new Node(name);
    entry.parent = parent;
    return entry;
  };
  const entries = buildings.map(atom => {
    const spot = child(hub.node, "spot-" + atom);
    spot.addComponent(Button);
    const art = atom === "main_altar" ? child(spot, "BuildingArtwork") : spot;
    const icon = art.addComponent(Sprite);
    const plate = child(art, "NamePlate").addComponent(Sprite);
    const title = child(plate.node, "BuildingTitle").addComponent(Label);
    title.color = new Color(255, 236, 170, 225);
    title.enableOutline = true;
    title.outlineColor = new Color(36, 22, 16, 190);
    const dot = child(child(spot, "RedDotAnchor"), "RedDot").addComponent(Sprite);
    dot.color = new Color(220, 15, 45, 255);
    return { spot, icon, plate, title, dot };
  });
  let open = false;
  Object.assign(hub, {
    views: new Map(entries.map(({ spot }) => [spot.name, spot])),
    layout: CityMapLayoutUtils.buildCityMapLayout({ main: buildings.map(atom => ({ atom, x: 0, y: 0, zorder: 2 })) }, null, null),
    args: { onAtom: () => {}, query: { level: () => 100, openDay: () => 100,
      db: () => open ? { opencondition: [], systemGate: [] } : null } },
  });
  (hub as unknown as { bindSpots(): void }).bindSpots();
  for (const locked of [true, true, false, true, false]) {
    open = !locked;
    hub.refreshLocks();
    for (const { spot, icon, plate, title, dot } of entries) {
      assert(icon.grayscale === locked && plate.grayscale === locked, spot.name + " 图标和铭牌均随锁态变化");
      assert(plate.color.r === icon.color.r, spot.name + " 铭牌明度与图标一致");
      assert(dot.grayscale === false && dot.color.r === 220 && dot.color.g === 15 && dot.color.b === 45,
        spot.name + " 红点颜色由红点组件独立管理");
      const fill = title.color;
      const outline = title.outlineColor;
      assert(fill.a === 225 && outline.a === 190, spot.name + " 标题和描边保留透明度");
      if (locked) {
        assert(fill.r === fill.g && fill.g === fill.b && outline.r === outline.g && outline.g === outline.b,
          spot.name + " 标题和描边均为灰阶");
      } else {
        assert(fill.r === 255 && fill.g === 236 && fill.b === 170
          && outline.r === 36 && outline.g === 22 && outline.b === 16, spot.name + " 解锁完整恢复原色");
      }
    }
  }
  hub.runDispose();
}

/** 模拟引擎按钮截断冒泡，检查拖动不会误开窗，下一次点击照常生效。 */
function checkDragThenTap(): void {
  const map = new Node("CityGestureFixture");
  const hub = map.addComponent(CityHubView);
  const summon = new Node("spot-main_summon");
  const mainline = new Node("BtnMainline");
  for (const node of [summon, mainline]) {
    node.parent = map;
    node.addComponent(Button);
  }
  const clicks: string[] = [];
  Object.assign(hub, {
    layout: CityMapLayoutUtils.buildCityMapLayout({ main: [{ atom: "main_summon", x: 0, y: 0, zorder: 2 }] }, null, null),
    views: new Map([[summon.name, summon]]),
    btnMainline: mainline,
    args: { onAtom: (atom: string) => clicks.push(atom), onMainline: () => clicks.push("mainline") },
  });

  const listeners = new Map<string, { callback: (...args: unknown[]) => void; owner: unknown; capture: boolean }>();
  map.on = (type, callback, owner, capture = false) => listeners.set(type, { callback, owner, capture });
  map.off = (type, callback, owner, capture = false) => {
    const registered = listeners.get(type);
    if (registered && registered.callback === callback && registered.owner === owner && registered.capture === capture) {
      listeners.delete(type);
    }
  };
  const hooks = hub as unknown as { bindSpots(): void; bindMainline(): void; bindDrag(): void };
  hooks.bindSpots();
  hooks.bindMainline();
  hooks.bindDrag();

  const { TOUCH_START, TOUCH_MOVE, TOUCH_END, TOUCH_CANCEL } = Node.EventType;
  // 子 Button 会在处理开始、移动和结束时停止冒泡；捕获监听和地图自身触摸不受影响。
  const touch = (target: Node, type: string, dx = 0): void => {
    const listener = listeners.get(type);
    if (listener && (listener.capture || target === map || type === TOUCH_CANCEL)) {
      listener.callback.call(listener.owner, { getUIDelta: () => ({ x: dx }) });
    }
    if (target !== map && type === TOUCH_END) {
      target.emit(Button.EventType.CLICK);
    }
  };
  touch(summon, TOUCH_START);
  touch(summon, TOUCH_END);
  assert(clicks.join() === "main_summon", "地图刚打开时可点建筑入口");
  for (const dx of [-500, 500]) {
    touch(map, TOUCH_START);
    touch(map, TOUCH_MOVE, dx);
    touch(map, TOUCH_END);
  }
  touch(summon, TOUCH_START);
  touch(summon, TOUCH_END);
  assert(clicks.length === 2, "拖出又拖回后，新触摸不继承上一轮拖动标记");

  touch(summon, TOUCH_START);
  touch(summon, TOUCH_MOVE, 7);
  touch(summon, TOUCH_MOVE, 7);
  touch(summon, TOUCH_END);
  assert(clicks.length === 2, "从建筑按钮起拖且累计越过阈值时，不误触建筑入口");
  touch(mainline, TOUCH_START);
  touch(mainline, TOUCH_END);
  assert(clicks.join() === "main_summon,main_summon,mainline", "新的主线点击不受上一次拖动影响");

  touch(summon, TOUCH_START);
  touch(summon, TOUCH_MOVE, -100);
  touch(summon, TOUCH_CANCEL);
  assert(clicks.length === 3, "取消手势不打开入口");
  hub.onClose();
  assert(listeners.size === 0, "关闭地图时按注册阶段清理全部触摸监听");
}

/** 模拟语言重载时子按钮先于主城地图和顶栏析构。 */
function checkSceneTeardown(): void {
    const scene = new Node("City");
    const map = new Node("CityHub");
    const chrome = new Node("CityChrome");
    map.parent = scene;
    chrome.parent = scene;
    const hub = map.addComponent(CityHubView);
    const hud = chrome.addComponent(CityChromeView);
    const build = (name: string, parent: Node) => {
        const node = new Node(name);
        node.parent = parent;
        node.addComponent(Button);
        return node.addComponent(UIButton);
    };
    const building = build("BtnMainline", map);
    const entry = build("BtnMail", chrome);
    hub.onOpen = () => {
        hub.btnMainline = building.node;
        Object.assign(hub, { args: { onMainline: () => {} } });
        (hub as unknown as { bindMainline(): void }).bindMainline();
    };
    hud.onOpen = () => {
        (hud as unknown as { bindEntryClick(node: Node, action: () => void): void })
            .bindEntryClick(entry.node, () => {});
    };
    const baseline = EventScope.snapshot();
    hub.runOpen();
    hud.runOpen();
    assert(EventScope.snapshot() === baseline + 2, "实际主城页面持有两个子按钮退订");
    const log = GlobalLog.shared;
    const classified = log.classified;
    const errors: string[] = [];
    log.classified = (layer, level, source, message) => {
        if (level === "error") errors.push(source + " " + message);
        else classified.call(log, layer, level, source, message);
    };
    try {
        destructComponent(building);
        destructComponent(entry);
        destructComponent(hub);
        destructComponent(hud);
        hub.runDispose();
        hud.runDispose();
        assert(errors.length === 0, "子组件析构后不得记录父级清理错误：" + errors.join(", "));
        assert(EventScope.snapshot() === baseline, "语言重载归还主城页面订阅");
    } finally {
        log.classified = classified;
        scene.destroy();
    }
}

/** 先检查预制绑定与样式，再复验拖动点击和动态红点生命周期。 */
async function main(): Promise<void> {
    checkFramework();
    checkHubPrefab();
    checkEntryLayout();
    checkChromePrefab();
    await checkLocalizedCityTitles();
    checkSharedRedDotPrefab();
    checkSources();
    checkTabSelection();
    checkDragThenTap();
    checkBuildingLockColors();
    await checkRedDotLifecycle();
    checkSceneTeardown();
    console.log("city-view passed: bindings, entrance layering, drag then tap, red dot lifecycle, framework isolation, tab layout and 47 localized titles in 4 languages");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
