/**
 * 背包、页面缓存与独立详情的行为回归，不启动Creator或访问玩家服务器。
 * 读取真实Prefab及配置核对绑定；格子、页签和详情的生命周期用引擎替身验证，几何显示另由本机预览检查。
 */
import { DragonEvent } from "../assets/scripts/features/dragon/utils/DragonEvent";
import { UITabGroup } from "../assets/scripts/kernel/framework/ui/UITabGroup";
import { CountdownLabel } from "../assets/scripts/kernel/framework/ui/CountdownLabel";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { RedDotFixture } from "./RedDotFixture";
import { readFixture } from "./CommonPanelFixture";
import { existsSync, readFileSync } from "fs";

/** 夹具按Bundle真实源目录读取配置，游戏加载键仍保持config/物品等原值。 */
const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
import { _decorator, assetManager, Button, createdNodes, director, Director, Label, Layers, Layout, Mask, Node, Prefab, RichText, ScrollView, sp, Sprite, SpriteFrame, UITransform } from "cc";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { ViewportLayoutUtils } from "../assets/scripts/kernel/framework/ui/ViewportLayoutUtils";
import { CONFIG_SCHEMA, ConfigName, GlobalConfig, SpiritDisplayRow } from "../assets/scripts/game/config/GlobalConfig";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { BagController } from "../assets/scripts/features/bag/BagController";
import { BagEvent } from "../assets/scripts/features/bag/utils/BagEvent";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { SpiritInfoView } from "../assets/scripts/features/bag/ui/SpiritInfoView";
import { BagItemView } from "../assets/scripts/features/bag/ui/BagItemView";
import { BagTabView } from "../assets/scripts/features/bag/ui/BagTabView";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { BagView } from "../assets/scripts/features/bag/ui/BagView";
import type { BagOpenArgs } from "../assets/scripts/features/bag/data/BagViewData";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { HeroGodEquipmentController } from "../assets/scripts/features/hero/HeroGodEquipmentController";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroRosterEvent } from "../assets/scripts/features/hero/utils/HeroRosterEvent";
import type { GodEquipmentItem } from "../assets/scripts/features/hero/data/HeroUtilityData";
import { UILayer } from "../assets/scripts/kernel/framework/ui/UILayer";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";

/** 背包配置夹具的可写源容器，仅用于构造测试JSON；生产查询类型由GlobalConfig生成。 */
interface ConfigTableFile<T> {
  /** 夹具原表名，仅用于标识输入，不参与运行时取表。 */
  table: string;
  /** 可选的源数据说明。 */
  note?: string;
  /** 本测试构造的行集合，加载后由ProjectConfigStore复制校验并冻结。 */
  rows: T[];
}

const { ccclass } = _decorator;
/** 保留统一配置的原始查行入口，旧页面几何夹具只替换自身使用的表，不污染其他配置。 */
const originalConfigLookup = ProjectConfigStore.instance.getConfig.bind(ProjectConfigStore.instance);

@UIRegistry.view({
  id: "life",
  prefab: "prefabs/test/Life",
  load: () => loadTestPrefab("test/Life"),
  layer: UILayer.Page,
  cache: true,
  allowMultiple: false,
})
@ccclass("LifeView")
class LifeView extends BaseView {
  static creates = 0;
  static binds = 0;
  static opens = 0;
  static closes = 0;
  static unbinds = 0;
  static disposes = 0;

  onCreate(): void {
    LifeView.creates += 1;
  }

  onBind(): void {
    LifeView.binds += 1;
  }

  onOpen(): void {
    LifeView.opens += 1;
  }

  onClose(): void {
    LifeView.closes += 1;
  }

  onUnbind(): void {
    LifeView.unbinds += 1;
  }

  dispose(): void {
    LifeView.disposes += 1;
  }
}

@UIRegistry.view({
  id: "multi",
  prefab: "prefabs/test/Multi",
  load: () => loadTestPrefab("test/Multi"),
  layer: UILayer.Page,
  cache: false,
  allowMultiple: true,
})
@ccclass("MultiView")
class MultiView extends BaseView {
  static opens = 0;

  onOpen(): void {
    MultiView.opens += 1;
  }
}

/** Test fixtures use the injected loader; they are deliberately outside the shipped Prefab plan. */
function loadTestPrefab(path: string): Promise<Prefab> {
  return new Promise((resolve, reject) => {
    assetManager.loadBundle("test", (error, bundle) => {
      if (error || !bundle) { reject(error || new Error("test bundle missing")); return; }
      bundle.load(path, Prefab, (failure, asset) => {
        if (failure || !asset) reject(failure || new Error("test prefab missing"));
        else resolve(asset);
      });
    });
  });
}

const CELL_UUID = "c4e8a1b2-7d33-4f61-9a20-6b5e0d4c8f11";
const TAB_UUID = "d5f9b2c3-8e44-4072-ab31-7c6f1e5d9022";
const INFO_UUID = "f151a2c1-a24a-4e5d-9d67-2096089cde82";
const DIM_UUID = "2b05e8f4-a16c-4397-d055-6ecf12a19084";
const VIEW_TYPE = "7b14eCiPFhNH45qnwssTV5h";
const CELL_TYPE = "8c25fGzTWlOIJ97oBw9Xm9y";
const TAB_TYPE = "9d360LEXnpPMaCMsS1Ob3CD";
const INFO_TYPE = "ae471PVb4tAQrGdwj5fcIGU";

type PrefabObj = {
  __type__?: string;
  _name?: string;
  _components?: { __id__?: number }[];
  __id__?: number;
  __uuid__?: string;
  node?: { __id__?: number } | null;
  [key: string]: unknown;
};

function assert(cond: unknown, message: string): void {
  if (!cond) throw new Error(message);
}

function openLineCount(): number {
  const recent = GlobalLog.shared.recent();
  let n = 0;
  for (let i = 0; i < recent.length; i++) {
    if (recent[i].message.indexOf("打开界面 ") === 0) n += 1;
  }
  return n;
}

function assertOpenLine(viewName: string, prefab: string): void {
  const recent = GlobalLog.shared.recent();
  const line = recent[recent.length - 1];
  const head = "打开界面 " + viewName + " ui " + prefab + " 耗时 ";
  assert(line.tag === "GlobalUI" && line.level === "info" && line.message.indexOf(head) === 0, "GlobalUI open log " + (line ? line.tag + " " + line.message : "(none)"));
  assert(line.message.lastIndexOf("ms") === line.message.length - 2, "open log ends with milliseconds");
}

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function prefabAt(path: string): PrefabObj[] {
  return readFixture<PrefabObj[]>(path);
}

function idOf(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const id = (value as { __id__?: number }).__id__;
  return typeof id === "number" ? id : null;
}

function spriteFrameOf(data: PrefabObj[], nodeId: number): string {
  const node = data[nodeId];
  const comps = node._components || [];
  for (let i = 0; i < comps.length; i++) {
    const comp = data[comps[i].__id__];
    if (!comp || comp.__type__ !== "cc.Sprite") continue;
    const frame = comp._spriteFrame as { __uuid__?: string } | null;
    return frame && frame.__uuid__ ? frame.__uuid__ : "";
  }
  return "";
}

function uuidOf(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const uuid = (value as { __uuid__?: string }).__uuid__;
  return typeof uuid === "string" ? uuid : "";
}

function componentOn(data: PrefabObj[], typeName: string): { index: number; comp: PrefabObj } {
  for (let i = 0; i < data.length; i++) {
    if (data[i] && data[i].__type__ === typeName) return { index: i, comp: data[i] };
  }
  throw new Error("预制上没有组件 " + typeName);
}

function assertNodeRef(data: PrefabObj[], comp: PrefabObj, field: string, nodeName: string): void {
  const id = idOf(comp[field]);
  const node = data[id!];
  assert(node && node.__type__ === "cc.Node" && node._name === nodeName, field + " 指向的不是 " + nodeName);
}

function assertCompRef(data: PrefabObj[], comp: PrefabObj, field: string, typeName: string): void {
  const id = idOf(comp[field]);
  const target = data[id!];
  assert(target && target.__type__ === typeName, field + " 指向的不是 " + typeName);
}

function nodeComponent(data: PrefabObj[], node: PrefabObj, type: string): PrefabObj {
  const target = node._components!.map(ref => data[ref.__id__!]).find(component => component.__type__ === type);
  if (!target) throw new Error(node._name + " 没有组件 " + type);
  return target;
}

function assertRootOwns(data: PrefabObj[], compIndex: number): void {
  const root = data[idOf(data[0].data)!];
  const ids = (root._components || []).map((row) => row.__id__);
  assert(ids.indexOf(compIndex) >= 0, "根节点组件列表没有 " + compIndex);
  const comp = data[compIndex];
  assert(comp && idOf(comp.node) === idOf(data[0].data), "组件 node 应是根节点");
}

/** 核对完整背包和共用格/详情的原UUID及字段目标，节点英文命名与真实Prefab保持一致。 */
function checkPrefabBindings(): void {
  const layer = prefabAt("client/assets/bundles/module/bag/prefabs/BagView.prefab");
  const view = componentOn(layer, VIEW_TYPE);
  assertRootOwns(layer, view.index);
  assert(!("sprBox" in view.comp) && !("hitMenu" in view.comp) && !("content" in view.comp),
    "背包View不再绑定只有布局职责的旧节点");
  const scroll=layer[idOf(view.comp.bagScroll)!],scrollNode=layer[idOf(scroll.node)!];
  assert(scrollNode._name==="BagScroll"&&scroll.__type__!=="cc.ScrollView","BagView binds the one SuperScroll");
  const content=layer[idOf(scroll._content)!],port=layer[idOf(content._parent)!];
  assert(content._name==="content"&&port._name==="view"&&idOf(port._parent)===idOf(scroll.node),"source Prefab owns BagScroll/view/content hierarchy");
  assert(layer.some(row=>row.__type__==="cc.Mask"&&idOf(row.node)===idOf(content._parent)),"viewport owns Mask");
  assertNodeRef(layer, view.comp, "tabContent", "content");
  assertNodeRef(layer, view.comp, "bubble", "spr_bubble_bg");
  assertCompRef(layer, view.comp, "talk", "cc.Label");
  const merchantSpeech = layer[idOf(layer[idOf(view.comp.talk)!].node)!];
  const transform = (node: PrefabObj) => nodeComponent(layer, node, "cc.UITransform");
  const speechFrame = transform(merchantSpeech);
  const bubble = layer[idOf(view.comp.bubble)!];
  const bubbleFrame = transform(bubble);
  const speechTop = bubble._lpos.y + bubbleFrame._contentSize.height;
  const speechBodyHeight = 65;
  assert(Math.abs(merchantSpeech._lpos.y - (speechTop - speechBodyHeight / 2)) <= 2,
    "欢迎语在气泡主体中垂直居中，框高不计下方尖尾");
  assert(speechFrame._contentSize.height <= speechBodyHeight - 10, "气泡主体上下留出文字间距");
  const speechGroup = layer[idOf(bubble._parent)!];
  const speechContainer = layer[idOf(speechGroup._parent)!];
  assert(speechGroup._lpos.x + bubbleFrame._contentSize.width === transform(speechContainer)._contentSize.width,
    "气泡右侧收在背包内容边缘");
  assert(merchantSpeech._lpos.x === bubbleFrame._contentSize.width / 2
    && speechFrame._contentSize.width < bubbleFrame._contentSize.width, "双语内容在气泡中水平居中并留出边距");
  const emptyLabel = layer.find(row => row._name === "EmptyCategoryLabel")!;
  assert(idOf(emptyLabel._parent) === idOf(scrollNode._parent)
    && emptyLabel._lpos.x === scrollNode._lpos.x
    && emptyLabel._lpos.y === scrollNode._lpos.y - transform(scrollNode)._contentSize.height / 2,
    "预制空态文案在列表视口中心，不跟随可滚动内容");
  assertNodeRef(layer, view.comp, "portrait", "node_portrait");
  assert(view.comp.btnClose === null, "BagView 没有关闭按钮，btnClose 应是 null");
  assertCompRef(layer, view.comp, "obtainGodButton", "cc.Button");
  const tabScroll = nodeComponent(layer, layer.find(row => row._name === "btn_scroll_view")!, "cc.ScrollView");
  const tabContent = layer[idOf(tabScroll._content)!];
  assert(tabContent === layer[idOf(view.comp.tabContent)!], "五签滚动区域与脚本引用同一内容节点");
  assert(tabScroll.horizontal && !tabScroll.vertical && !tabScroll.elastic, "五签使用不反弹的单向横滚");
  assert(transform(tabContent)._contentSize.width === 544, "五签占用 500 加四段 8 和两侧 6 的完整视口");
  assert(uuidOf(layer.find(row => "overrideCellSize" in row)!.cellPrefab) === CELL_UUID, "SuperContent.cellPrefab uuid");
  assert(uuidOf(view.comp.tabPrefab) === TAB_UUID, "tabPrefab uuid");
  assert(!view.comp.infoPrefab && !view.comp.dimPrefab, "背包不再绑定并组装详情与遮罩");
  assert(layer.some(row => row._name === "Background"), "完整背包预制体自带背景");

  const cellData = prefabAt("client/assets/bundles/module/common/prefabs/BagItemView.prefab");
  const cell = componentOn(cellData, CELL_TYPE);
  assertRootOwns(cellData, cell.index);
  assertNodeRef(cellData, cell.comp, "frame", "spr_frame");
  assertNodeRef(cellData, cell.comp, "icon", "spr_icon");
  assertCompRef(cellData, cell.comp, "count", "cc.Label");
  assertNodeRef(cellData, cell.comp, "selectMark", "spr_select");
  const shardDot = cellData[idOf(cell.comp.shardReminderAnchor)!];
  const shardDotUi = cellData[shardDot?._components[0].__id__];
  assert(shardDot?._name === "PendingPieceComposeAnchor" && shardDot._active && shardDot._components.length === 1
    && shardDotUi.__type__ === "cc.UITransform" && shardDotUi._contentSize.width === 23 && shardDotUi._contentSize.height === 23
    && shardDot._lpos.x === 43.2 && shardDot._lpos.y === 43.2, "碎片格只保存原红点尺寸和偏移");
  const slotPlate = "5e56f13c-937b-4e86-a0d7-b8abb2aa05fb@f9941";
  const selectMeta = JSON.parse(read("client/assets/bundles/module/common/ui/shared-controls/backpack_spr-select.png.meta"));
  const selectFrame = selectMeta.subMetas.f9941.uuid;
  const slot = spriteFrameOf(cellData, idOf(cell.comp.frame)!);
  const selection = spriteFrameOf(cellData, idOf(cell.comp.selectMark)!);
  assert(slot === slotPlate, "spr_frame 底图应是 common/other_rare-0");
  assert(selection === selectFrame, "spr_select 仍是选中框");
  assert(slot !== selection, "底图不能和选中框同一张");
  assert(cellData[idOf(cell.comp.icon)!]._active === false, "空槽预制不能默认亮着问号图标");
  const portrait = layer[idOf(view.comp.portrait)!];
  assert(portrait._lscale.x > 0 && portrait._lscale.x === portrait._lscale.y, "店员立绘保持正向等比缩放，具体尺寸由 Prefab 编辑");
  assert(Number.isFinite(portrait._lpos.x) && Number.isFinite(portrait._lpos.y), "店员位置由 Prefab 保存");
  const authoredContent = layer.find(row => row.__type__ === "cc.Node" && row._name === "Content");
  assert(authoredContent, "完整背包Prefab保留可编辑Content容器");
  const authoredContentId = layer.indexOf(authoredContent);
  const contentWidget = (authoredContent._components || []).map(ref => layer[ref.__id__])
    .find(row => row.__type__ === "cc.Widget");
  assert(contentWidget && contentWidget._alignFlags === 18 && contentWidget._horizontalCenter === 0
    && contentWidget._verticalCenter === 0, "内容居中由Prefab中的Widget维护");
  const viewportScale = layer.find(row => row.__type__ === "b1717x10KxEaZM0E/9VbOly");
  assert(viewportScale && idOf(viewportScale.target) === authoredContentId
    && viewportScale.designWidth === 640 && viewportScale.maxScale === 1,
    "统一ViewportScale只按640设计宽缩小完整Content，不再运行羊皮纸名称补丁");
  const order = (authoredContent._children || []).map((row) => row.__id__);
  assert(order[0] === idOf(view.comp.portrait), "node_portrait 画在羊皮纸和 spr_bg 下面");

  const tabData = prefabAt("client/assets/bundles/module/bag/prefabs/BagTabView.prefab");
  const tab = componentOn(tabData, TAB_TYPE);
  assertRootOwns(tabData, tab.index);
  assertCompRef(tabData, tab.comp, "title", "cc.Label");
  assertCompRef(tabData, tab.comp, "button", "cc.Button");
  const tabRoot = tabData[idOf(tab.comp.node)!];
  const tabTitle = tabData[idOf(tabData[idOf(tab.comp.title)!].node)!];
  assert(nodeComponent(tabData, tabRoot, "cc.UITransform")._contentSize.width === 100
    && nodeComponent(tabData, tabTitle, "cc.UITransform")._contentSize.width <= 86,
    "页签宽度为 100 并给双语标题保留横向留白");
  const tabDot = tabData[idOf(tab.comp.pieceDotAnchor)!];
  const tabDotUi = tabData[tabDot?._components[0].__id__];
  assert(tabDot?._name === "PendingPieceTabDotAnchor" && tabDot._active && tabDot._components.length === 1
    && tabDotUi.__type__ === "cc.UITransform" && tabDotUi._contentSize.width === 23 && tabDotUi._contentSize.height === 23
    && tabDot._lpos.x === 42 && tabDot._lpos.y === 14, "五签状态的碎片红点避开标题");

  const infoData = prefabAt("client/assets/bundles/module/bag/prefabs/BagInfoView.prefab");
  const info = componentOn(infoData, INFO_TYPE);
  assertRootOwns(infoData, info.index);
  assertNodeRef(infoData, info.comp, "bg", "DetailBackground");
  assertCompRef(infoData, info.comp, "propName", "cc.Label");
  assertCompRef(infoData, info.comp, "propType", "cc.Label");
  assertCompRef(infoData, info.comp, "desc", "cc.RichText");
  assertNodeRef(infoData, info.comp, "icon", "ItemIcon");
  assertNodeRef(infoData, info.comp, "rare", "QualityFrame");
  assertCompRef(infoData, info.comp, "btnClose", "cc.Button");
  assertCompRef(infoData, info.comp, "btnEnter", "cc.Button");
  assertCompRef(infoData, info.comp, "enterLabel", "cc.Label");
  assertCompRef(infoData, info.comp, "btnSrc", "cc.Button");
  assertNodeRef(infoData, info.comp, "btnDetail", "DetailButton");
  assertNodeRef(infoData, info.comp, "btnDecompose", "DecomposeButton");
  assertNodeRef(infoData, info.comp, "hitMenu", "ActionGrid");
  assertNodeRef(infoData, info.comp, "hitMenuClose", "CloseControls");
  const countdownIndex=idOf(info.comp.countdown);
  assert(countdownIndex!==null && infoData[countdownIndex].__type__==="cc.Label", "倒计时必须绑定静态 Prefab 标签");
}

function checkSources(): void {
  const views = [
    "client/assets/scripts/features/bag/ui/BagView.ts",
    "client/assets/scripts/features/bag/ui/BagItemView.ts",
    "client/assets/scripts/features/bag/ui/BagTabView.ts",
    "client/assets/scripts/features/bag/ui/BagInfoView.ts",
  ];
  for (let i = 0; i < views.length; i++) {
    const text = read(views[i]);
    assert(text.indexOf("getChildByName") < 0, views[i] + " 不应 getChildByName");
    assert(text.indexOf("findNamed") < 0, views[i] + " 不应 findNamed");
  }
  const cellSrc = read("client/assets/scripts/features/bag/ui/BagItemView.ts");
  assert(cellSrc.includes("spriteFrame = this.emptyFrame"), "空槽同步恢复预制体绑定图片，不重复加载");
  assert(cellSrc.indexOf("backpack_item-frame-1") < 0, "运行时不再把细金框刷进 spr_frame");
  assert(cellSrc.indexOf("backpack_spr-rare-") < 0, "运行时不再把稀有文字图刷进 spr_frame");
  assert(cellSrc.indexOf("other_spr-null") < 0, "空槽不再换成菱形空图");
  assert(!existsSync("client/assets/scripts/features/bag/ui/BagMount.ts"), "删除运行时背包组装入口");
  assert(read("client/assets/scripts/kernel/framework/ui/GlobalUI.ts").includes("noteOpened("), "GlobalUI records page readiness");
  const detail =
    read("client/assets/scripts/features/bag/ui/BagInfoView.ts");
  assert(detail.indexOf("195, 148") < 0, "详情底不再写死 195,148");
  assert(detail.indexOf("125, 330") < 0, "详情卡不再写死 125,330");
  assert(detail.indexOf("320, 480") < 0, "遮罩不再写死 320,480");
  assert(detail.indexOf("720, 1100") < 0, "遮罩不再写死 720×1100");
  const manager = read("client/assets/scripts/kernel/framework/ui/GlobalUI.ts");
  assert(manager.indexOf("mountBagPage") < 0 && manager.indexOf("backpackMount") < 0, "GlobalUI 不写死背包挂载");
  assert(manager.indexOf("keepOnly") >= 0, "打开意图可以被后来的页面取消");
  assert(manager.indexOf("onPageOpened") >= 0, "入栈成功才通知底栏");
  assert(manager.indexOf("OpenCancelled") >= 0, "取消和失败分开");
  const base = read("client/assets/scripts/kernel/framework/ui/BaseView.ts");
  assert(base.indexOf("onCreate") >= 0 && base.indexOf("onBind") >= 0, "BaseView 有 onCreate/onBind");
  assert(base.indexOf("onUnbind") >= 0 && base.indexOf("dispose") >= 0, "BaseView 有 onUnbind/dispose");
  assert(base.indexOf("failOpen") >= 0, "BaseView 能拒绝 whenReady");
  const bagView = read("client/assets/scripts/features/bag/ui/BagView.ts");
  assert(bagView.indexOf("failOpen") >= 0, "背包挂载失败要拒绝 whenReady");
  const initialize = bagView.slice(bagView.indexOf("private async initialize()"), bagView.indexOf("private refreshGrid()"));
  assert(initialize.indexOf("this.finishOpen()") >= 0
    && initialize.indexOf("this.finishOpen()") < initialize.indexOf("catch"), "初始化成功后才 finishOpen");
  // cache/allowMultiple 定义在页面注册中，下方按实际登记结果检查，不再要求 View 重复常量。

}

/** 核对背包独立登记、缓存和未打开前的宿主，不限制加载方案已登记的其他页面。 */
function checkRegistry(): void {
  const spec = UIRegistry.viewSpecOf(BagView);
  assert(spec !== null, "BagView 未注册");
  assert(spec.id === "bag", "页面 id 应是 bag");
  assert(spec.prefab === "bundles/module/bag/prefabs/BagView", "预制路径");
  assert(spec.openFailedKey === "bag.openFailed", "加载失败要有可见提示");
  assert(spec.layer === UILayer.Page, "层应是 Page");
  assert(spec.cache === true, "背包启用有界实例缓存");
  assert(spec.allowMultiple === false, "背包不叠两份");
  assert(UIRegistry.viewSpecOf(BagInfoView)?.layer === UILayer.Popup, "详情登记为独立弹窗");
  assert(UIRegistry.viewCtorById("bag") === BagView, "id bag 应对回 BagView");
  assert(GlobalUI.instance.createPageHost("bag") === null, "没 open 时 presentPage 继续走旧壳");
  assert(GlobalUI.instance.createPageHost("hero") === null, "未迁移页面不进 GlobalUI");
}

function sized(name: string, width: number, height: number): Node {
  const node = new Node(name);
  node.addComponent(UITransform).setContentSize(width, height);
  return node;
}

function labelOn(node: Node): Label {
  return node.addComponent(Label);
}

function buttonOn(name: string): Button {
  const node = new Node(name);
  node.addComponent(Sprite);
  return node.addComponent(Button);
}

function fakePrefab(build: (node: Node) => void): Prefab {
  const prefab = new Prefab() as Prefab & { _instantiate: () => Node };
  prefab._instantiate = () => {
    const node = new Node("inst");
    build(node);
    return node;
  };
  (prefab as any).data = prefab._instantiate();
  return prefab;
}

/** 独立详情宿主，刻意不放在背包节点下，检验真正的窗口生命周期。 */
const detailHost = new Node("DetailHost");

/** 构造包含实际必需绑定的页面替身，隔离异步加载、列表复用及独立详情生命周期。 */
function makeView(): BagView {
  const scene = new Node("scene");
  const host = new Node("BagView");
  host.parent = scene;
  const hostUi = host.addComponent(UITransform);
  hostUi.setContentSize(640, 960);
  hostUi.setAnchorPoint(0, 0);
  const view = host.addComponent(BagView);
  const pageContent = sized("Content", 640, 960);
  pageContent.parent = host;
  const paper = sized("CommonPanel1", 640, 830);
  paper.parent = pageContent;
  const gridBackground = sized("spr_box", 560, 520);
  gridBackground.parent = host;
  const scrollNode = sized("BagScroll",520,555); scrollNode.parent=gridBackground;
  const port=sized("view",520,555); port.parent=scrollNode;
  (port.getComponent(UITransform) as UITransform).setAnchorPoint(0.5,1); port.addComponent(Mask);
  const content=sized("content",520,555); content.parent=port; content.setPosition(-260,0,0);
  (content.getComponent(UITransform) as UITransform).setAnchorPoint(0,1);
  const list=content.addComponent(SuperContent) as SuperContent;
  list.spacingX=22;list.spacingY=22;list.paddingLeft=35;list.paddingRight=35;list.paddingTop=8;list.paddingBottom=38;
  view.bagScroll=scrollNode.addComponent(SuperScroll) as SuperScroll;
  view.bagScroll.content=content;
  view.tabContent = new Node("tabs");
  view.tabContent.layer = Layers.Enum.UI_2D;
  view.tabContent.parent = host;
  view.tabGroup = host.addComponent(UITabGroup);
  (view.tabGroup as any).onEnable();
  view.categoryState = host.addComponent(UIStateSwitch);
  view.categoryState.configure([{state: "items", nodes: []}, {state: "empty", nodes: [new Node("EmptyCategoryLabel")]}]);
  view.bubble = new Node("bubble");
  view.bubble.parent = host;
  view.talk = labelOn(new Node("lbl_talk"));
  if (view.talk.node) view.talk.node.parent = host;
  view.portrait = new Node("node_portrait");
  view.portrait.parent = host;
  view.btnClose = null;
  list.cellPrefab = fakePrefab((node) => {
    node.addComponent(UITransform).setContentSize(96,96);
    const cell = node.addComponent(BagItemView);
    cell.emptyFrame = new SpriteFrame();
    cell.button = node.addComponent(Button);
    cell.frame = new Node("spr_frame");
    cell.frame.addComponent(Sprite);
    cell.frame.parent = node;
    cell.icon = new Node("spr_icon");
    cell.icon.addComponent(Sprite);
    cell.icon.parent = node;
    cell.shardIcon = new Node("ShardIcon");
    cell.shardIcon.addComponent(Sprite);
    cell.shardIcon.parent = node;
    cell.shardCorner = new Node("ShardCorner");
    cell.shardCorner.parent = node;
    cell.shardReminderAnchor = new Node("PendingPieceComposeAnchor");
    cell.shardReminderAnchor.parent = node;
    cell.shardReminderAnchor.addComponent(UITransform).setContentSize(23, 23);
    cell.shardStars = Array.from({ length: 5 }, (_, index) => {
      const star = new Node("ShardStar" + index);
      star.parent = node;
      return star;
    });
    cell.shardProgress = new Node("ShardProgress");
    cell.shardProgress.parent = node;
    cell.shardProgressFill = new Node("ShardProgressFill").addComponent(Sprite);
    cell.shardProgressFill.node.parent = cell.shardProgress;
    cell.shardProgressLabel = labelOn(new Node("ShardProgressLabel"));
    cell.shardProgressLabel.node.parent = cell.shardProgress;
    cell.selectMark = new Node("spr_select");
    cell.selectMark.parent = node;
    cell.relicCount = labelOn(new Node("RelicCount"));
    cell.count = labelOn(new Node("lbl_count"));
    if (cell.count.node) cell.count.node.parent = node;
  });
  view.tabPrefab = fakePrefab((node) => {
    node.addComponent(Sprite);
    const tab = node.addComponent(BagTabView);
    tab.normalFrame = new SpriteFrame();
    tab.selectedFrame = new SpriteFrame();
    tab.title = labelOn(new Node("lbl_title"));
    if (tab.title.node) tab.title.node.parent = node;
    tab.button = node.addComponent(Button);
    tab.pieceDotAnchor = new Node("PendingPieceTabDotAnchor");
    tab.pieceDotAnchor.parent = node;
    tab.pieceDotAnchor.addComponent(UITransform).setContentSize(23, 23);
  });
  const detailPrefab = fakePrefab((node) => {
    const cardUi = node.addComponent(UITransform);
    cardUi.setContentSize(390, 300);
    cardUi.setAnchorPoint(0, 0);
    const info = node.addComponent(BagInfoView);
    info.bg = new Node("spr_bg");
    info.bg.setPosition(195, 150, 0);
    info.bg.parent = node;
    info.propName = labelOn(new Node("lbl_prop_name"));
    info.propType = labelOn(new Node("lbl_prop_type"));
    info.desc = new Node("DescriptionText").addComponent(RichText);
    info.desc.node.addComponent(UITransform).setContentSize(350, 60);
    info.countdown = labelOn(new Node("lbl_countdown"));
    info.expiryTimer = info.countdown.node.addComponent(CountdownLabel);
    Object.assign(info.expiryTimer, { schedule: () => {}, unschedule: () => {} });
    (info.expiryTimer as any).onEnable();
    info.icon = new Node("spr_icon");
    info.icon.addComponent(Sprite);
    info.shardIcon = new Node("ShardIcon");
    info.shardIcon.addComponent(Sprite);
    info.iconState = node.addComponent(UIStateSwitch);
    info.iconState.configure([{state: "item", nodes: [info.icon]}, {state: "shard", nodes: [info.shardIcon]}]);
    info.shardCorner = new Node("ShardCorner");
    info.shardStars = Array.from({ length: 5 }, (_, index) => new Node("ShardStar" + index));
    info.descriptionViewport = sized("DescriptionViewport", 350, 60);
    info.descriptionScroll = new Node("DescriptionScroll").addComponent(ScrollView);
    info.descriptionScroll.content = sized("DescriptionContent", 350, 60);
    info.descriptionScroll.content.parent = info.descriptionViewport;
    info.desc.node.parent = info.descriptionScroll.content;
    info.rare = new Node("spr_rare");
    info.rare.addComponent(Sprite);
    info.btnClose = buttonOn("btn_close");
    info.btnEnter = buttonOn("btn_enter");
    info.enterLabel = labelOn(new Node("enter"));
    info.btnSrc = buttonOn("btn_src");
    info.btnDetail = new Node("btn_detail");
    info.btnDecompose = new Node("btn_decompose");
    info.detailLabel = labelOn(new Node("DetailLabel"));
    info.decomposeLabel = labelOn(new Node("DecomposeLabel"));
    info.hitMenu = sized("menu", 0, 0);
    info.emptyActionSpacer = sized("NoActionSpacer", 136, 58);
    info.hitMenuClose = sized("menu_close", 0, 0);
  });
  UIRegistry.registerView(BagInfoView, { ...UIRegistry.viewSpecOf(BagInfoView)!, load: async () => detailPrefab });
  const spiritPrefab = fakePrefab((node) => {
    node.addComponent(UITransform).setContentSize(390, 580);
    const info = node.addComponent(SpiritInfoView);
    info.panel = node;
    node.addComponent(Layout);
    info.skillSection = new Node("SkillSection");
    info.skillSection.parent = node;
    info.skillSection.addComponent(Layout);
    info.noSkills = new Node("NoSkills");
    info.noSkills.parent = info.skillSection;
    info.actionArea = new Node("Actions");
    info.actionArea.parent = node;
    for (const key of ["nameLabel", "attributeName", "attributeValue"] as const) {
      const child = new Node(key); child.parent = node;
      info[key] = labelOn(child);
    }
    for (const key of ["icon", "attributeIcon"] as const) {
      const child = new Node(key); child.parent = node;
      info[key] = child.addComponent(Sprite);
    }
    for (const name of ["FirstSkill", "SecondSkill"]) {
      const child = new Node(name); child.parent = info.skillSection;
      info.skillRows.push(child);
      info.skillNames.push(labelOn(new Node(name + "Name")));
      info.skillDescriptions.push(labelOn(new Node(name + "Description")));
      info.skillIcons.push(new Node(name + "Icon").addComponent(Sprite));
    }
    for (const key of ["closeButton", "sourceButton", "combineButton", "rebirthButton", "decomposeButton", "equipButton"] as const) {
      info[key] = buttonOn(key); info[key]!.node.parent = node;
    }
  });
  UIRegistry.registerView(SpiritInfoView, { ...UIRegistry.viewSpecOf(SpiritInfoView)!, load: async () => spiritPrefab });
  GlobalUI.instance.setResidentHost(UIRegistry.viewSpecOf(BagInfoView)!.hostId!, () => detailHost);
  view.bagScroll.onEnable();
  return view;
}

function pump(frames: number): void {
  for (let i = 0; i < frames; i++) director.emit(Director.EVENT_AFTER_UPDATE);
}

function cells(view: BagView): BagItemView[] {
  const content = view.bagScroll!.content;
  if (!content) return [];
  const out: BagItemView[] = [];
  for (let i = 0; i < content.children.length; i++) {
    const cell = content.children[i].getComponent(BagItemView) as BagItemView | null;
    if (cell) out.push(cell);
  }
  return out;
}

function tabs(view: BagView): BagTabView[] {
  const host = view.tabContent;
  if (!host) return [];
  const out: BagTabView[] = [];
  for (let i = 0; i < host.children.length; i++) {
    const tab = host.children[i].getComponent(BagTabView) as BagTabView | null;
    if (tab) out.push(tab);
  }
  return out;
}

function activeIcons(list: BagItemView[]): BagItemView[] {
  const out: BagItemView[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].icon && list[i].icon.active) out.push(list[i]);
  }
  return out;
}

function infoCard(view: BagView): BagInfoView {
  const info = detailHost.children.filter(node => node.isValid).map(node => node.getComponent(BagInfoView)).find(Boolean);
  assert(info, "独立详情窗口应已打开");
  assert(info!.node.parent !== view.node, "详情不能组装在背包内部");
  return info!;
}

/** 精灵格必须打开专用详情，不能落回通用道具窗口。 */
function spiritCard(): SpiritInfoView {
  const info = detailHost.children.filter(node => node.isValid).map(node => node.getComponent(SpiritInfoView)).find(Boolean);
  assert(info, "精灵专用详情应已打开");
  assert(!GlobalUI.instance.isOpen(BagInfoView), "精灵详情与普通详情不能重叠");
  return info!;
}

/** 检查专用精灵Prefab的属性目标类型；只验证脚本UUID会漏过Label被误写为普通字符串的绑定错误。 */
function checkSpiritPrefabBindings(): void {
  const rows=prefabAt("client/assets/bundles/module/bag/prefabs/SpiritInfoView.prefab");
  const component=rows.find(row=>row.attributeValue&&row.skillDescriptions&&row.equipButton);
  assert(component,"专用精灵Prefab必须绑定实际SpiritInfoView");
  const expected:Record<string,string>={
    panel:"cc.Node",icon:"cc.Sprite",attributeIcon:"cc.Sprite",skillSection:"cc.Node",actionArea:"cc.Node",
    nameLabel:"cc.Label",attributeName:"cc.Label",attributeValue:"cc.Label",noSkills:"cc.Node",
    closeButton:"cc.Button",sourceButton:"cc.Button",
    combineButton:"cc.Button",rebirthButton:"cc.Button",decomposeButton:"cc.Button",equipButton:"cc.Button",
  };
  for(const [field,type] of Object.entries(expected)) {
    const reference=component[field];
    assert(reference&&Number.isInteger(reference.__id__)&&rows[reference.__id__]?.__type__===type,
      "SpiritInfoView."+field+"必须指向"+type+"，不能是名称字符串或其他组件");
  }
  for (const [field,type] of Object.entries({
    skillRows:"cc.Node",skillIcons:"cc.Sprite",skillNames:"cc.Label",skillDescriptions:"cc.Label",
  })) {
    const refs=component[field];
    assert(refs.length===2 && refs.every((row: {__id__: number})=>rows[row.__id__]?.__type__===type),
      "SpiritInfoView."+field+" 必须完整绑定两个技能槽");
  }
  const panel=rows[component.panel.__id__];
  assert(panel._components.some((reference:{__id__:number})=>rows[reference.__id__].__type__==="cc.BlockInputEvents"),
    "内容面板拦截内部空白，外部由共享模态关闭");
  assert(!rows.some(row=>row._name==="ModalMask"),"精灵详情不能另外创建蒙版导致叠色");
}

/** 等待页面管理器完成加载、挂载和打开承诺，不用帧回调代替微任务。 */
async function flushDetail(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

/** 验证独立详情的合并加载、最新点击、库存刷新、关闭取消与重试，不依赖同步实例化。 */
async function checkIndependentDetails(): Promise<void> {
  bindTables();
  installNav();
  noteBag([{ itemId: 20, quantity: 2 }, { itemId: 902025, quantity: 7 }]);
  const page = await openView();
  const spec = UIRegistry.viewSpecOf(BagInfoView)!;
  const prefab = await spec.load!();
  let release!: () => void;
  let requests = 0;
  UIRegistry.registerView(BagInfoView, {
    ...spec,
    load: async () => {
      requests += 1;
      await new Promise<void>(resolve => { release = resolve; });
      return prefab;
    },
  });
  cells(page)[0].node.emit(Button.EventType.CLICK);
  cells(page)[1].node.emit(Button.EventType.CLICK);
  await flushDetail();
  assert(requests === 1, "连续点击共用一次详情加载");
  release();
  await flushDetail();
  const selected = page.visibleItems()[1];
  const card = infoCard(page);
  assert(card.propType!.string.includes(String(selected.quantity)), "加载完成展示最后点击的条目");
  const items = BagModel.instance.items.map(item => ({ ...item, quantity: 11 }));
  BagModel.instance.replaceAll(items);
  GlobalEvent.instance.emit(BagEvent.BagUpdate);
  assert(infoCard(page) === card && card.propType!.string.includes("11"), "数量变化刷新同一独立窗口");
  card.btnClose!.node.emit(Button.EventType.CLICK);
  assert(!GlobalUI.instance.isOpen(BagInfoView), "关闭按钮只关闭详情；遮罩交互由modal-layer专项验证");
  assert(page.node.isValid, "关闭详情保留背包");
  cells(page)[0].node.emit(Button.EventType.CLICK);
  page.runClose();
  release();
  await flushDetail();
  assert(!GlobalUI.instance.isOpen(BagInfoView), "背包关闭后迟到加载不能弹出详情");
  UIRegistry.registerView(BagInfoView, spec);
  page.runOpen();
  cells(page)[0].node.emit(Button.EventType.CLICK);
  await flushDetail();
  assert(GlobalUI.instance.isOpen(BagInfoView), "取消后重新进入可以正常打开详情");
  BagModel.instance.replaceAll([]);
  GlobalEvent.instance.emit(BagEvent.BagUpdate);
  assert(!GlobalUI.instance.isOpen(BagInfoView), "库存删除关闭详情");
  page.runDispose();
  page.node.destroy();
}

function noteBag(items: readonly {itemId:number;quantity:number}[] | null): void {
  BagModel.instance.reset();
  if (items) BagModel.instance.replaceAll(items);
}

/** 提供与源表 place 标签规则一致的测试配置；故意让不同标签共用 type=6，防止误用效用类型分类。 */
/** 用独立展示表替换夹具读取，按schema主键查询同一份表；真实配置统一由专项入口安装。 */
function bindTables(): void {
  // 真实配置已统一安装；展示夹具只替换读取结果，不重新初始化唯一仓库。
  const language: ConfigTableFile<Record<string, unknown>> = {
    table: "language",
    rows: [
      { key: 5788, value: "店里欢迎光临" },
      { key: 10014, value: "木剑" },
      { key: 10020, value: "红药" },
      { key: 10007, value: "碎片甲" },
      { key: 10008, value: "小精灵" },
      { key: 10001, value: "金币" },
      { key: 10021, value: "空药" },
      { key: 10022, value: "无数量药" },
      { key: 20020, value: "回一点血" },
      { key: 20022, value: "数量没同步" },
    ],
  };
  const item: ConfigTableFile<Record<string, unknown>> = {
    table: "item",
    rows: [
      { idx: 14, type: 6, place: 1, name: 10014, rare_mark: 2, icon: "backpack/sword" },
      { idx: 20, type: 6, place: 2, name: 10020, rare_mark: 1, icon: "backpack/potion", content: 20020 },
      { idx: 7, type: 6, place: 3, name: 10007, rare_mark: 1, icon: "backpack/shard" },
      { idx: 8, type: 8, place: 4, name: 10008, rare_mark: 3, icon: "backpack/spirit" },
      { idx: 2000002, type: 8, place: 4, name: 10008, rare_mark: 2, icon: "backpack/spirit" },
      { idx: 1, type: 5, place: 0, name: 10001, rare_mark: 1, icon: "backpack/gold" },
      { idx: 21, type: 3, name: 10021, rare_mark: 1, icon: "backpack/empty" },
      { idx: 22, type: 3, name: 10022, rare_mark: 1, icon: "backpack/unknown", content: 20022 },
    ],
  };
  const tables = new Map<string, ConfigTableFile<Record<string, unknown>>>();
  tables.set("language", language);
  item.rows.push(...originalConfigLookup(GlobalConfig.Item).filter(row => row.place === 7 || row.idx === 902021));
  tables.set("item", item);
  item.rows.push({idx:902025,type:6,place:2,name:10020,rare_mark:1,sort:100});
  tables.set("timelimititem", {table:"timelimititem",rows:[{item_id:902025,type:1,valid_time:7,reward:"[]"}]});
  tables.set("spirit-display", {table:"spirit-display",rows:[{
    idx:2000002,
    combineTarget:2000003,
    abilities:[
      {id:1,attributeId:1,value:1476,name:"生命",description:"生命+1476"},
      {id:2,attributeId:2,value:200,name:"攻击",description:"攻击+200"},
    ],
    skills:[
      {skillId:301,level:1,name:"生命祝福",description:"增加生命",icon:"skill-icon/test-301"},
      {skillId:302,level:2,name:"攻击祝福",description:"增加攻击",icon:"skill-icon/test-303"},
    ],
  }]});
  ProjectConfigStore.instance.getFile = ((name: ConfigName) => tables.get(CONFIG_SCHEMA[name].path.replace("config/", ""))) as typeof ProjectConfigStore.instance.getFile;
  ProjectConfigStore.instance.getConfig = ((name: ConfigName, key?: number | string) => {
    const schema = CONFIG_SCHEMA[name];
    const table = tables.get(schema.path.replace("config/", ""));
    if (table) {
      return key === undefined ? table.rows : table.rows.find(row => String(row[schema.key]) === String(key));
    }
    return originalConfigLookup(name, key as never);
  }) as typeof ProjectConfigStore.instance.getConfig;
}

const toasts: string[] = [];

function installNav(): { backs: { n: number }; current: { id: string | null } } {
  const backs = { n: 0 };
  const current = { id: "city" as string | null };
  GlobalUI.instance.install(
    {
      get current() {
        return current.id;
      },
      openChild(id: string) {
        current.id = id;
      },
      back() {
        if (!current.id || current.id === "city") return false;
        current.id = "city";
        backs.n += 1;
        return true;
      },
    },
    {
      showToast(text: string) {
        toasts.push(text);
      },
    }
  );
  return { backs, current };
}

async function openView(args?: BagOpenArgs): Promise<BagView> {
  const view = makeView();
  view.runOpen(args);
  await view.whenReady();
  pump(50);
  return view;
}

/** 首屏等待店员和真实进阶石，交给物品格时复用已就绪的原帧。 */
async function checkColdOpenArtwork(): Promise<void> {
  const originalLoadBundle = assetManager.loadBundle;
  const pending = new Map<string, (error: Error | null, asset: unknown) => void>();
  const starter = new SpriteFrame();
  const view = makeView();
  try {
    noteBag([{ itemId: 900102, quantity: 200 }]);
    assetManager.loadBundle = (name, callback) => callback(null, {
      load(path: string, _type: unknown, done: (error: Error | null, asset: unknown) => void) {
        const address = name + "/" + path;
        if (address === "spine/shangcheng" || address === "icons/item/backpack_900102/spriteFrame") {
          pending.set(address, done);
        } else {
          done(null, new SpriteFrame());
        }
      },
    });
    let ready = false;
    view.node.active = false;
    view.runOpen();
    const opening = view.whenReady().then(() => { ready = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert(!ready && pending.size === 2, "首屏按真实配置并行读取店员与格子原图：" + Array.from(pending.keys()).join(", "));
    pending.get("spine/shangcheng")!(null, new sp.SkeletonData());
    await new Promise(resolve => setImmediate(resolve));
    assert(!ready, "立绘就绪后仍等待首屏进阶石");
    pending.get("icons/item/backpack_900102/spriteFrame")!(null, starter);
    await opening;
    view.node.active = true;
    pump(1);
    const cell = cells(view)[0];
    assert(cell.count!.string === "200" && cell.icon!.getComponent(Sprite)!.spriteFrame === starter,
      "首格显示真实进阶石帧和数量 200");
    assert(view.portrait!.getComponent(sp.Skeleton) !== null && view.bubble!.active && view.talk!.node.active,
      "店员和气泡一起显示");
  } finally {
    view.runDispose();
    view.node.destroy();
    noteBag(null);
    assetManager.loadBundle = originalLoadBundle;
  }
}

/** 临时加载失败时收起气泡，缓存重开重试一次，已恢复的动画继续复用。 */
async function checkCachedPortraitRetry(): Promise<void> {
  const originalLoadBundle = assetManager.loadBundle;
  const view = makeView();
  let attempts = 0;
  try {
    assetManager.loadBundle = (name, callback) => callback(null, {
      load(path: string, _type: unknown, done: (error: Error | null, asset: unknown) => void) {
        if (name === "spine" && path === "shangcheng") {
          attempts++;
          if (attempts === 1) {
            done(new Error("temporary Spine load failure"), null);
          } else {
            done(null, new sp.SkeletonData());
          }
        } else {
          done(new Error("unexpected portrait fixture path"), null);
        }
      },
    });
    view.runOpen();
    await view.whenReady();
    assert(attempts === 1 && !view.bubble!.active, "立绘加载失败仍打开背包，气泡随立绘收起");
    view.runClose();
    view.runOpen();
    view.runOpen();
    await new Promise(resolve => setImmediate(resolve));
    assert(attempts === 2 && view.bubble!.active, "缓存重开合并加载并恢复立绘和气泡");
    view.runClose();
    view.runOpen();
    await new Promise(resolve => setImmediate(resolve));
    assert(attempts === 2 && view.bubble!.active, "缓存复用已恢复的立绘");
  } finally {
    view.runDispose();
    view.node.destroy();
    assetManager.loadBundle = originalLoadBundle;
  }
}

/** 用生产图标解析器审计全部物品行；记录旧表已知未导入的资源，发现新增断链时失败。 */
function checkItemIconInventory(): void {
  const pendingImport = new Set([900006, 900303, 902038, 10505021]);
  const config = ProjectConfigStore.instance;
  const rows = config.getConfig(GlobalConfig.Item);
  const missing = rows.filter(row => {
    const path = BagItemCatalog.iconSource(row);
    if (!path || !resolveBundleFile(path + ".png", { optional: true })) {
      return true;
    }
    const meta = resolveBundleFile(path + ".png.meta", { optional: true });
    return !meta || !JSON.parse(readFileSync(meta, "utf8")).subMetas?.f9941?.uuid;
  });
  assert(missing.every(row => pendingImport.has(row.idx)), "物品图标新增断链：" + missing.map(row => row.idx).join(", "));
  assert(BagItemCatalog.iconSource(config.getConfig(GlobalConfig.Item, 900102)) === "icons/item/backpack_900102",
    "初始化赠礼 900102 复用旧进阶石原图");
}

async function checkBehavior(): Promise<void> {
  bindTables(); const nav=installNav();
  noteBag(null); const unsynced=await openView();
  assert(cells(unsynced).length===20&&activeIcons(cells(unsynced)).length===0,"idle inventory is distinct from ready empty");
  assert(unsynced.talk.string==="背包尚未同步","unsynced message");unsynced.runDispose();unsynced.node.destroy();
  noteBag([{itemId:14,quantity:1},{itemId:20,quantity:3},{itemId:7,quantity:2},{itemId:8,quantity:5},{itemId:1,quantity:99}]);
  const before=GlobalEvent.instance.listenerCount(BagEvent.BagUpdate);
  const beforeSync=GlobalEvent.instance.listenerCount(BagEvent.BagSyncStateChanged);
  const view=await openView();
  assert(GlobalEvent.instance.listenerCount(BagEvent.BagUpdate)===before+1,"one event subscription per opened View");
  assert(GlobalEvent.instance.listenerCount(BagEvent.BagSyncStateChanged)===beforeSync+1,"one separate status subscription per opened View");
  const slots=cells(view);assert(slots.length===20&&activeIcons(slots).length===1,"ready item category reads BagModel immediately");
  assert(view.bagScroll.content.parent.getComponent(Mask).enabled,"authored viewport Mask remains enabled");
  assert(slots[0].node.position.x===83&&slots[0].node.position.y===-56,"Inspector layout survives module migration");
  assert(view.bagScroll.content.getComponent(UITransform).height===614,"native content sizing survives migration");
  const tabRow=tabs(view);assert(tabRow.map(tab=>tab.title.string).join("/")==="装备/道具/碎片/精灵","four categories");
  for(const index of [0,2,3,1]) {
    tabRow[index].node.emit(Button.EventType.CLICK);
    assert(activeIcons(cells(view)).length===1,"category uses config and current Model items");
  }
  const cell=activeIcons(cells(view))[0];cell.node.emit(Button.EventType.CLICK);await flushDetail();
  assert(infoCard(view).propName.string==="红药","details use configuration");
  assert(infoCard(view).enterLabel.string==="确定","current API bag is read-only, no legacy use protocol");
  for(let i=0;i<5;i++)view.refreshFromModel();
  assert(cells(view)[0]===cell,"data refresh reuses Cell");
  assert(cell.selectMark.active,"selection preserved");
  view.bagScroll.restorePosition(new (require("cc").Vec2)(0,45));
  view.refreshFromModel();assert(view.bagScroll.readPosition().y===45,"same category keeps scroll offset");
  const external=GlobalEvent.instance.on(BagEvent.BagUpdate,()=>{});
  view.runClose();assert(GlobalEvent.instance.listenerCount(BagEvent.BagSyncStateChanged)===beforeSync,"close releases status subscription too");assert(GlobalEvent.instance.listenerCount(BagEvent.BagUpdate)===before+1,"closing removes only own subscription");
  noteBag([{itemId:20,quantity:9}]);view.runOpen();await view.whenReady();pump(1);
  assert(activeIcons(cells(view))[0].count.string==="9","reopen immediately reads latest Model");
  assert(GlobalEvent.instance.listenerCount(BagEvent.BagUpdate)===before+2,"reopen has no duplicate subscription");
  view.runOpen();assert(GlobalEvent.instance.listenerCount(BagEvent.BagUpdate)===before+2,"reopening the current View does not duplicate listeners");
  nav.current.id="bag";view.close();assert(nav.backs.n===1,"existing GlobalUI navigation retained");
  view.runDispose();view.node.destroy();external();external();
  assert(GlobalEvent.instance.listenerCount(BagEvent.BagUpdate)===before,"all page-owned listeners are released");
  assert(GlobalEvent.instance.listenerCount(BagEvent.BagSyncStateChanged)===beforeSync,"reopen/dispose has no remaining status listener");
  noteBag([]);const empty=await openView();
  assert(cells(empty).length===20&&empty.talk.string==="背包为空","ready empty retains authored empty slots");
  empty.runDispose();empty.node.destroy();
  noteBag([{itemId:20,quantity:2}]);const hidden=makeView();hidden.node.active=false;hidden.runOpen();await hidden.whenReady();
  assert(cells(hidden).length===0,"render waits for mounting without repairing hierarchy");hidden.node.active=true;pump(1);
  assert(activeIcons(cells(hidden)).length===1,"after mounting current Model renders");hidden.runDispose();hidden.node.destroy();
}

async function checkOpenFailure(): Promise<void> {
  const stack: string[] = ["city"];
  let opens = 0;
  let backs = 0;
  const highlights: string[] = [];
  const root = new Node("pageLayer");
  GlobalUI.instance.install(
    {
      get current() {
        return stack[stack.length - 1] || null;
      },
      openChild(id: string) {
        opens += 1;
        const host = GlobalUI.instance.createPageHost(id);
        assert(host !== null && host.isValid, "进栈前必须完成页面准备");
        host.parent = root;
        stack.push(id);
      },
      back() {
        if (stack.length <= 1) return false;
        backs += 1;
        const id = stack.pop() || "";
        if (id) GlobalUI.instance.noteClosed(id);
        return true;
      },
    },
    {
      showToast(text: string) {
        toasts.push(text);
      },
      onPageOpened(id: string) {
        highlights.push(id);
      },
    }
  );

  const failBundle = (_name: string, cb: (err: Error | null, bundle: null) => void) => {
    cb(new Error("bundle down"), null);
  };
  const failAny = (_request: unknown, cb: (err: Error | null, asset: null) => void) => {
    cb(new Error("uuid down"), null);
  };
  assetManager.loadBundle = failBundle;
  assetManager.loadAny = failAny;
  PrefabLoader.clearPrefabCache();

  const mark = createdNodes.length;
  const toastAt = toasts.length;
  const openLinesAt = openLineCount();
  let failed = false;
  try {
    await GlobalUI.instance.open(BagView);
  } catch (_err) {
    failed = true;
  }
  assert(failed, "预制加载失败要拒绝打开");
  assert(openLineCount() === openLinesAt, "预制没装上不打打开界面");
  assert(opens === 0, "预制加载失败不能压进页面栈");
  assert(backs === 0, "还没进栈就不用再 pop");
  assert(stack.length === 1 && stack[0] === "city", "失败后仍停在原来的页");
  assert(root.children.length === 0, "失败后页面层上没有占位节点");
  assert(toasts[toastAt] === "背包没有打开", "失败要 Toast，不能只打日志");
  assert(highlights.length === 0, "加载失败不能改底栏高亮");
  assert(createdNodes.length === mark, "加载失败前不能创建占位节点");
  assert(GlobalUI.instance.createPageHost("bag") === null, "失败后不能再交出空壳");

  PrefabLoader.clearPrefabCache();
  const bare = new Prefab() as Prefab & { _instantiate: () => Node };
  bare._instantiate = () => new Node("bare");
  assetManager.loadBundle = (_name: string, cb: (err: Error | null, bundle: object | null) => void) => {
    cb(null, {
      load(_path: string, _type: unknown, done: (err: Error | null, asset: Prefab | null) => void) {
        done(null, bare);
      },
    });
  };
  const markBare = createdNodes.length;
  const toastBare = toasts.length;
  let missing = false;
  try {
    await GlobalUI.instance.open(BagView);
  } catch (_err) {
    missing = true;
  }
  assert(missing, "预制上没有视图组件要拒绝打开");
  assert(opens === 0, "没有视图组件也不能压进页面栈");
  assert(toasts[toastBare] === "背包没有打开", "缺组件也要 Toast");
  assert(highlights.length === 0, "缺组件不能改底栏高亮");
  const invalid = createdNodes.slice(markBare);
  assert(invalid.length === 1 && invalid[0].name === "bare" && !invalid[0].isValid && !invalid[0].parent, "缺组件的预制根也要销毁");
  assert(root.children.length === 0, "缺组件时页面层仍是空的");

  PrefabLoader.clearPrefabCache();
  assetManager.loadBundle = (_name: string, cb: (err: Error | null, bundle: object | null) => void) => {
    cb(null, {
      load(inner: string, _type: unknown, done: (err: Error | null, asset: Prefab | null) => void) {
        const prefab = new Prefab() as Prefab & { _instantiate: () => Node };
        prefab._instantiate = () => {
          const node = new Node(inner);
          if (inner.indexOf("BagView") >= 0) return makeView().node;
          return node;
        };
        done(null, prefab);
      },
    });
  };
  const opened = await GlobalUI.instance.open(BagView);
  assertOpenLine("BagView", "BagView");
  assert(opens === 1 && stack[stack.length - 1] === "bag", "装好之后才进栈");
  assert(highlights.length === 1 && highlights[0] === "bag", "进栈之后才通知底栏");
  assert(opened.node.isValid && opened.node.parent !== null, "装好的视图留在页面上");
  assert(root.children.length === 1 && root.children[0] === opened.node, "背包根直接进栈");
  assert(GlobalUI.instance.close(opened) === true, "装好的背包可以关");
  assert(backs === 1 && stack[stack.length - 1] === "city", "关闭后回到原来的页");
  assert(root.children.length === 0 && !opened.node.parent && !opened.node.active, "缓存页隐藏并脱离页面层");
  GlobalUI.instance.clearCached();
  PrefabLoader.clearPrefabCache();
}

interface Harness {
  stack: string[];
  opens: number;
  backs: number;
  highlights: string[];
  root: Node;
}

function installHarness(cacheClose: boolean): Harness {
  const stack = ["city"];
  const box: Harness = { stack, opens: 0, backs: 0, highlights: [], root: new Node("pageLayer") };
  GlobalUI.instance.install(
    {
      get current() {
        return stack[stack.length - 1] || null;
      },
      openChild(id: string) {
        box.opens += 1;
        const host = GlobalUI.instance.createPageHost(id);
        assert(host !== null && host.isValid, "进栈前必须完成页面准备");
        host.parent = box.root;
        stack.push(id);
      },
      back() {
        if (stack.length <= 1) return false;
        box.backs += 1;
        const id = stack.pop() || "";
        const host = box.root.children[box.root.children.length - 1] || null;
        if (cacheClose) {
          if (id) GlobalUI.instance.noteClosed(id);
          if (host && host.isValid && host.parent) host.destroy();
        } else {
          if (host) host.destroy();
          if (id) GlobalUI.instance.noteClosed(id);
        }
        return true;
      },
    },
    {
      showToast(text: string) {
        toasts.push(text);
      },
      onPageOpened(id: string) {
        box.highlights.push(id);
      },
    }
  );
  return box;
}

function blankPiece(): Prefab {
  const piece = new Prefab() as Prefab & { _instantiate: () => Node };
  piece._instantiate = () => new Node("piece");
  return piece;
}

function bagNode(inner: string, withCells: boolean): Node {
  if (inner.indexOf("BagView") >= 0 && withCells) return makeView().node;
  const node = new Node(inner);
  if (inner.indexOf("BagView") >= 0) node.addComponent(BagView);
  return node;
}

function holdLoads(make: (inner: string) => Node): { release: () => void; loads: { n: number } } {
  const loads = { n: 0 };
  let hold = true;
  const pending: (() => void)[] = [];
  assetManager.loadBundle = (_name: string, cb: (err: Error | null, bundle: object | null) => void) => {
    loads.n += 1;
    const run = () => {
      cb(null, {
        load(inner: string, _type: unknown, done: (err: Error | null, asset: Prefab | null) => void) {
          const prefab = new Prefab() as Prefab & { _instantiate: () => Node };
          prefab._instantiate = () => make(inner);
          done(null, prefab);
        },
      });
    };
    if (hold) pending.push(run);
    else run();
  };
  return {
    loads,
    release() {
      hold = false;
      const list = pending.splice(0, pending.length);
      for (let i = 0; i < list.length; i++) list[i]();
    },
  };
}

function resetLife(): void {
  LifeView.creates = 0;
  LifeView.binds = 0;
  LifeView.opens = 0;
  LifeView.closes = 0;
  LifeView.unbinds = 0;
  LifeView.disposes = 0;
}

async function checkOpenRaces(): Promise<void> {
  const node = new Node("life");
  const life = node.addComponent(LifeView);
  resetLife();
  life.runOpen();
  life.runOpen();
  life.runClose();
  life.runClose();
  life.runUnbind();
  life.runUnbind();
  life.runDispose();
  life.runDispose();
  life.runOpen();
  assert(LifeView.creates === 1 && LifeView.binds === 1, "onCreate/onBind 只走一次");
  assert(LifeView.opens === 2, "onOpen 每次显示一次");
  assert(LifeView.closes === 1, "onClose 每次关掉一次");
  assert(LifeView.unbinds === 1 && LifeView.disposes === 1, "onUnbind/dispose 只走一次");
  node.destroy();

  const nav = installHarness(false);
  PrefabLoader.clearPrefabCache();
  const gate = holdLoads((inner) => bagNode(inner, true));
  const toastAt = toasts.length;
  const mark = createdNodes.length;
  let switched = false;
  const switching = GlobalUI.instance.open(BagView).then(
    () => {
      throw new Error("切走之后不应打开成功");
    },
    (err) => {
      switched = GlobalUI.isOpenCancelled(err);
      if (!switched) throw err;
    }
  );
  nav.stack.push("mail");
  gate.release();
  await switching;
  assert(switched, "加载期间切到别的页要取消");
  assert(nav.opens === 0, "取消后不能再压栈");
  assert(toasts.length === toastAt, "取消不 Toast");
  assert(nav.highlights.length === 0, "取消不改底栏高亮");
  assert(nav.root.children.length === 0, "取消后页面层上没有占位节点");
  assert(createdNodes.length === mark, "下载期间取消不产生节点");
  nav.stack.pop();

  PrefabLoader.clearPrefabCache();
  const gateOnly = holdLoads((inner) => bagNode(inner, true));
  const toastOnly = toasts.length;
  let dropped = false;
  const dropping = GlobalUI.instance.open(BagView).then(
    () => {
      throw new Error("意图作废后不应打开成功");
    },
    (err) => {
      dropped = GlobalUI.isOpenCancelled(err);
      if (!dropped) throw err;
    }
  );
  GlobalUI.instance.keepOnly("hero");
  gateOnly.release();
  await dropping;
  assert(dropped, "切页意图要取消旧打开");
  assert(nav.opens === 0, "意图作废后不能压栈");
  assert(toasts.length === toastOnly, "意图作废不 Toast");
  assert(nav.highlights.length === 0, "意图作废不改高亮");

  PrefabLoader.clearPrefabCache();
  const gateSame = holdLoads((inner) => bagNode(inner, true));
  const kept = GlobalUI.instance.open(BagView);
  GlobalUI.instance.keepOnly("bag");
  gateSame.release();
  const keptView = await kept;
  assert(nav.opens === 1 && nav.stack[nav.stack.length - 1] === "bag", "同一页的意图还要进栈");
  assert(nav.highlights.length === 1 && nav.highlights[0] === "bag", "进栈后通知一次底栏");
  assert(GlobalUI.instance.close(keptView) === true, "打开成功的背包能关");
  assert(nav.stack[nav.stack.length - 1] === "city", "关掉后回到原来的页");

  PrefabLoader.clearPrefabCache();
  const gateDup = holdLoads((inner) => bagNode(inner, true));
  const proto = BagView.prototype as unknown as { onOpen(args?: unknown): void };
  const origOpen = proto.onOpen;
  let openCount = 0;
  proto.onOpen = function (this: BagView, args?: unknown): void {
    openCount += 1;
    origOpen.call(this, args);
  };
  try {
    const opensBeforeDup = nav.opens;
    const highlightsBeforeDup = nav.highlights.length;
    const first = GlobalUI.instance.open(BagView);
    const second = GlobalUI.instance.open(BagView);
    gateDup.release();
    const pair = await Promise.all([first, second]);
    assert(pair[0] === pair[1], "不允许叠两份时共用同一个实例");
    assert(openCount === 1, "进行中的第二次打开不再 onOpen");
    assert(nav.opens === opensBeforeDup + 1, "重复打开只压一层");
    assert(nav.highlights.length === highlightsBeforeDup + 1, "重复打开只通知一次底栏");
    assert(GlobalUI.instance.close(pair[0]) === true, "重复打开的那一层能关");
  } finally {
    proto.onOpen = origOpen;
  }

  PrefabLoader.clearPrefabCache();
  assetManager.loadBundle = (_name: string, cb: (err: Error | null, bundle: object | null) => void) => {
    cb(null, {
      load(inner: string, _type: unknown, done: (err: Error | null, asset: Prefab | null) => void) {
        if (inner.indexOf("BagItemView") >= 0) {
          done(new Error("cell down"), null);
          return;
        }
        const prefab = new Prefab() as Prefab & { _instantiate: () => Node };
        prefab._instantiate = () => bagNode(inner, false);
        done(null, prefab);
      },
    });
  };
  const toastCell = toasts.length;
  const opensBeforeCell = nav.opens;
  const highlightsBeforeCell = nav.highlights.length;
  let cellFailed = false;
  try {
    await GlobalUI.instance.open(BagView);
  } catch (err) {
    cellFailed = !GlobalUI.isOpenCancelled(err);
  }
  assert(cellFailed, "start 失败要拒绝 whenReady");
  assert(nav.opens === opensBeforeCell, "start 失败不能压栈");
  assert(nav.highlights.length === highlightsBeforeCell, "start 失败不改高亮");
  assert(toasts[toastCell] === "背包没有打开", "start 失败要 Toast");
  assert(nav.root.children.length === 0, "start 失败不留空壳");

  PrefabLoader.clearPrefabCache();
  MultiView.opens = 0;
  const gateMulti = holdLoads((inner) => {
    const made = new Node(inner);
    if (inner.indexOf("test/Multi") >= 0) made.addComponent(MultiView);
    return made;
  });
  const multiA = GlobalUI.instance.open(MultiView);
  const multiB = GlobalUI.instance.open(MultiView);
  gateMulti.release();
  const multis = await Promise.all([multiA, multiB]);
  assert(multis[0] !== multis[1], "allowMultiple 各开一份");
  assert(MultiView.opens === 2, "allowMultiple 两份各 onOpen 一次");
  assert(nav.opens === opensBeforeCell + 2, "allowMultiple 压两层");
  assert(GlobalUI.instance.close() === true, "先关上面一份");
  assert(GlobalUI.instance.close() === true, "再关下面一份");

  PrefabLoader.clearPrefabCache();
  resetLife();
  const cachedNav = installHarness(true);
  const gateLife = holdLoads((inner) => {
    const made = new Node(inner);
    if (inner.indexOf("test/Life") >= 0) made.addComponent(LifeView);
    return made;
  });
  gateLife.release();
  const lifeOpen = await GlobalUI.instance.open(LifeView);
  assertOpenLine("LifeView", "Life");
  assert(cachedNav.opens === 1, "缓存页第一次要进栈");
  assert(LifeView.creates === 1 && LifeView.binds === 1 && LifeView.opens === 1, "第一次打开走 create/bind/open");
  assert(GlobalUI.instance.close(lifeOpen) === true, "缓存页可以关");
  assert(lifeOpen.node.isValid, "cache 关掉后节点还在");
  assert(GlobalUI.instance.snapshot().cached === 1, "关闭后登记一个闲置页面");
  assert(LifeView.closes === 1 && LifeView.unbinds === 0 && LifeView.disposes === 0, "cache 只 onClose，不 unbind/dispose");
  const loadsAfter = gateLife.loads.n;
  PrefabLoader.clearPrefabCache();
  const lifeAgain = await GlobalUI.instance.open(LifeView);
  assert(lifeAgain === lifeOpen, "cache 第二次还是同一个实例");
  assert(gateLife.loads.n === loadsAfter, "cache 第二次不再加载");
  assert(LifeView.creates === 1 && LifeView.binds === 1 && LifeView.opens === 2, "cache 再次打开只再 onOpen");
  assert(cachedNav.highlights.length === 2, "cache 再次进栈也通知底栏");
  assert(GlobalUI.instance.close(lifeAgain) === true, "缓存页第二次也能关");
  GlobalUI.instance.clearCached();
  assert(!lifeAgain.node.isValid, "清空缓存销毁实际节点");
  assert(LifeView.disposes === 1 && LifeView.unbinds === 1, "清空只解绑和释放一次");
  GlobalUI.instance.clearCached();
  assert(GlobalUI.instance.snapshot().cached === 0, "重复清空安全");
  PrefabLoader.clearPrefabCache();
}

/** 详情重复展示不累计回调；销毁只解除自身监听，并兼容引擎先销毁子按钮的顺序。 */
/** 检查重复显示、外部监听保留及Creator先销毁子节点/输入处理器时的幂等清理。 */
function checkInfoLifecycle(): void {
  const info = new Node("BagInfoView").addComponent(BagInfoView);
  info.btnClose = buttonOn("close");
  info.btnEnter = buttonOn("confirm");
  info.btnSrc = buttonOn("source");
  info.enterLabel = labelOn(new Node("label"));
  let closed = 0, notices = 0, external = 0;
  const face = {title:"测试物品", typeLine:"道具", body:"详情", icon:"", fallback:"", frame:""} as Parameters<BagInfoView["show"]>[0];
  info.show(face, () => { closed += 100; }, () => { notices += 100; });
  info.show(face, () => { closed++; }, () => { notices++; });
  info.btnEnter!.node.on(Button.EventType.CLICK, () => { external++; });
  info.btnEnter!.node.emit(Button.EventType.CLICK);
  info.btnSrc!.node.emit(Button.EventType.CLICK);
  assert(closed === 1 && notices === 1, "重复展示仅调用最新回调一次");
  assert(info.enterLabel!.string === "确定", "只读详情明确显示确认入口");
  info.onDestroy();
  info.btnEnter!.node.emit(Button.EventType.CLICK);
  info.btnClose!.node.emit(Button.EventType.CLICK);
  info.btnSrc!.node.emit(Button.EventType.CLICK);
  assert(closed === 1 && notices === 1 && external === 2, "销毁解除自身监听并保留其他监听");
  // 真实 Creator 销毁子树时，Button 对象仍可被字段引用，但其 node 已清空。
  for (const button of [info.btnClose, info.btnEnter, info.btnSrc]) {
    (button as unknown as { node: Node | null }).node = null;
  }
  info.onDestroy();
  assert((info as any).closeAction === null && (info as any).toast === null, "子按钮已销毁时仍完成回调释放");
  const deadAction = new Node("DestroyedAction");
  deadAction.destroy();
  deadAction.off = () => { throw new Error("已销毁节点的输入处理器不可访问"); };
  info.btnDetail = deadAction;
  info.btnDecompose = deadAction;
  info.onDestroy();
  assert((info as any).closeAction === null, "失效操作节点不再调用off且重复清理安全");
}

/** 显示只按主键查询当前ProjectConfigStore，不读取整表或保留语言副本；重复调用必须看到当前行。 */
async function checkDirectConfigProjection(): Promise<void> {
  const config = await ConfigFixtureUtils.installReal(new ProjectConfigStore());
  const query = config.getConfig.bind(config);
  const item = config.requireConfig(GlobalConfig.Item, 900102);
  const originalTitle = config.requireConfig(GlobalConfig.Language, Number(item.name)).value;
  let revised = false;
  config.getFile = (() => { throw new Error("背包显示不能重新取得整张配置表"); }) as typeof config.getFile;
  config.getConfig = ((name: ConfigName, key?: number | string) => {
    assert(key !== undefined, "当前物品显示必须按主键获取配置，不遍历或重建整表索引");
    const row = query(name, key as never);
    return revised && name === GlobalConfig.Language && String(key) === String(item.name)
      ? { ...row, value: "当前映射名称" } : row;
  }) as typeof config.getConfig;
  assert(BagItemCatalog.face(900102, 2, config).title === originalTitle, "名称来自唯一配置仓库");
  revised = true;
  assert(BagItemCatalog.face(900102, 2, config).title === "当前映射名称", "不读取旧Catalog快照");
  assert(config.getConfig(GlobalConfig.Item, 1001001)?.mode === 1, "普通装备模式直接来自物品主键");
  const display = query(GlobalConfig.SpiritDisplay, 2000002)!;
  const skill = display.skills[0];
  const detail = BagItemCatalog.spiritDetail({ instanceId: "direct-config", itemId: 2000002,
    abilityId: display.abilities[0].id, skills: [{ sort: 1, skillId: skill.skillId, level: skill.level }] }, config);
  assert(detail.skills[0].name === skill.name && detail.attributeName === display.abilities[0].name,
    "精灵保留实例关联与精确技能等级，但不创建配置索引");
}

/** 用实际导出配置验证首通奖励的分类，避免测试夹具与错误实现一起漂移。 */
function checkRealItemCategories(): void {
  const catalog = BagItemCatalog;
  assert(catalog.face(1004001, 1).category === "equip", "真实首通装备进入装备标签");
  assert(catalog.face(20204004, 30).category === "shard", "真实首通英雄碎片进入碎片标签");
  assert(catalog.face(900102, 4).category === "item" && !catalog.face(900102, 4).hiddenInBag, "真实道具可见");
  assert(catalog.face(900101, 550).hiddenInBag, "place=0 的经验只隐藏展示，不修改数量");
  // 旧 Lua 明确按 sort 降序；真实配置中这三件道具权重分别为 105、201、401。
  const inventory = Object.freeze([
    Object.freeze({ itemId: 900201, quantity: 10 }),
    Object.freeze({ itemId: 900102, quantity: 4 }),
    Object.freeze({ itemId: 900202, quantity: 1 }),
  ]);
  assert(catalog.sortForTab(inventory, "item").map(x => x.itemId).join(",") === "900202,900102,900201", "普通道具按旧配置权重降序");
  assert(inventory[0].itemId === 900201 && inventory[0].quantity === 10, "显示排序不改变原库存顺序或数量");
  assert(catalog.sortForTab(inventory, "equip") === inventory, "装备不能误用普通道具排序");
  const ties = [{ itemId: 900508, quantity: 1 }, { itemId: 900504, quantity: 2 }];
  assert(catalog.sortForTab(ties, "item")[0].itemId === 900508, "旧 Lua 未定义同权重次序，当前保持输入顺序");
}

/** 碎片分类和虚拟格显示同一来源，换分类、领取及缓存重开时不残留红点。 */
async function checkShardRedDot(): Promise<void> {
  installNav();
  const manager = GlobalRedDot.instance;
  const itemId = 20204004;
  const path = GameRedDotKey.bagPiece(itemId);
  noteBag([{ itemId, quantity: 30 }, { itemId: 900102, quantity: 1 }]);
  manager.set(path, true);
  const restoreRedDot = RedDotFixture.stubLoad();
  const page = await openView();
  try {
    const [, items, pieces] = tabs(page);
    await Promise.resolve();
    const tabAnchor = pieces.pieceDotAnchor!;
    assert(tabAnchor.getChildByName("RedDot")?.active, "碎片分类首次打开读取已算好的红点");
    pieces.node.emit(Button.EventType.CLICK);
    const shardCell = cells(page)[0];
    shardCell.onEnable();
    await Promise.resolve();
    const cellAnchor = shardCell.shardReminderAnchor!;
    const dot = cellAnchor.getChildByName("RedDot");
    assert(dot?.active && dot.position.x === 0 && dot.position.y === 0
      && (dot.getComponent(UITransform) as UITransform).width === 23, "碎片格按原锚点尺寸点亮红点");
    shardCell.onDisable();
    assert(!dot!.active, "离屏立即熄灭碎片格红点");
    shardCell.onEnable();
    assert(dot!.active && cellAnchor.children.length === 1, "同格回到视口复用原实例");
    items.node.emit(Button.EventType.CLICK);
    assert(!cells(page)[0].shardReminderAnchor!.getChildByName("RedDot")?.active, "虚拟格复用为普通物品必须熄灭");
    manager.set(path, false);
    noteBag([{ itemId, quantity: 29 }]);
    assert(!tabAnchor.getChildByName("RedDot")?.active, "来源清空后分类即时熄灭");
    pieces.node.emit(Button.EventType.CLICK);
    assert(!cells(page)[0].shardReminderAnchor!.getChildByName("RedDot")?.active, "数量不足时格子熄灭");
    page.runClose();
    manager.set(path, true);
    assert(!tabAnchor.getChildByName("RedDot"), "关页取消碎片分类订阅并销毁实例");
    noteBag([{ itemId, quantity: 30 }]);
    page.runOpen();
    await page.whenReady();
    pump(1);
    await Promise.resolve();
    assert(tabAnchor.getChildByName("RedDot")?.active, "缓存重开按最新状态恢复红点");
  } finally {
    restoreRedDot();
    page.runDispose();
    page.node.destroy();
    manager.reset();
    noteBag(null);
  }
}

/** 宽屏及父层缩放下，详情遮罩必须覆盖整个可见区域，不只覆盖纸张宽度。 */
async function checkInfoMaskCoverage(): Promise<void> {
  const engineView = require("cc").view;
  const original = engineView.getVisibleSize;
  engineView.getVisibleSize = () => ({ width: 960, height: 1280 });
  let page: BagView | null = null;
  try {
    noteBag([{ itemId: 20, quantity: 2 }]);
    page = await openView();
    page.node.setScale(0.75, 0.75, 1);
    cells(page)[0].node.emit(Button.EventType.CLICK);
    pump(1);
    await flushDetail();
    const dim = infoCard(page).node;
    const ui = dim.getComponent(UITransform)!;
    assert(Math.abs(ui.width * ViewportLayoutUtils.ancestorScale(dim) - 960) < 0.01, "遮罩覆盖宽屏左右边缘");
    assert(Math.abs(ui.height * ViewportLayoutUtils.ancestorScale(dim) - 1280) < 0.01, "遮罩覆盖完整可见高度");
  } finally {
    page?.runDispose();
    page?.node.destroy();
    engineView.getVisibleSize = original;
  }
}

/** 同配置期限物品分格，倒计时随公共时钟恢复；到期只移出界面，重开继续原计时。 */
async function checkTimedItems(): Promise<void> {
  bindTables();installNav();noteBag([]);
  let now: number | null = 1000;
  const model = BagModel.instance;
  const clock = GlobalClock.instance;
  const original = clock.nowSeconds;
  clock.nowSeconds = () => now;
  model.replaceAll([], {serverTimeSeconds:1000,items:[
    {instanceId:"timed-a",itemId:902025,activeAtSeconds:900,expiresAtSeconds:1002},
    {instanceId:"timed-b",itemId:902025,activeAtSeconds:900,expiresAtSeconds:1005},
  ]});
  let page:BagView|null=null;
  try {
    page=await openView();assert(page.visibleItems().length===2,"同配置期限物品逐件显示");
    assert(page.visibleItems()[0].key!==page.visibleItems()[1].key,"不同实例具有不同选中键");
    cells(page)[0].node.emit(Button.EventType.CLICK);await flushDetail();pump(1);
    const info=infoCard(page);assert(info.countdown!.string==="剩余： 00:00:02","首件显示自己的到期时间");
    assert(info.enterLabel!.string==="确定"&&!info.btnDecompose!.active,"只读详情不开放使用分解");
    now=1001;(info.expiryTimer as any).refresh();assert(info.countdown!.string==="剩余： 00:00:01","每秒更新剩余时间");
    now = null;
    (info.expiryTimer as any).refresh();
    assert(info.countdown!.string === "剩余： --:--:--", "后台校时失效时显示等待");
    now = 1001;
    (info.expiryTimer as any).refresh();
    assert(info.countdown!.string === "剩余： 00:00:01", "恢复到同一秒也清除校时提示");
    now=1002;page.update(1);assert(page.visibleItems().length===1,"到期实例从格子隐藏");
    assert(model.snapshot.timedItems.length===2,"本地到期不删服务器库存");
    assert(!GlobalUI.instance.isOpen(BagInfoView),"到期详情随对应实例关闭");
    cells(page)[0].node.emit(Button.EventType.CLICK);await flushDetail();pump(1);assert(infoCard(page).countdown!.string==="剩余： 00:00:03","另一个实例仍可独立查看");
    page.runDispose();page.node.destroy();page=null;now=1004;
    page=await openView();cells(page)[0].node.emit(Button.EventType.CLICK);await flushDetail();pump(1);
    assert(infoCard(page).countdown!.string==="剩余： 00:00:01","重新打开不重置期限");
    now=1005;page.update(1);assert(page.visibleItems().length===0,"所有实例到期后显示空槽");
  } finally {page?.runDispose();page?.node.destroy();clock.nowSeconds=original;noteBag(null);}
}

/** 虚拟格子在普通物品、真实精灵和空槽间复用时，数量不能闪回上一件，也不能误隐藏普通单件物品。 */
async function checkSpiritCellQuantity(): Promise<void> {
  bindTables();
  installNav();
  noteBag([{ itemId: 14, quantity: 1 }]);
  const page = await openView();
  try {
    const cell = cells(page)[0];
    const face = {
      title: "数量显示检查",
      typeLine: "",
      body: "",
      icon: "icons/item/backpack_2000002",
      fallback: "icons/item/backpack_2000002",
      frame: "bag/ui/backpack_rare-2",
    };
    cell.show({ itemId: 14, quantity: 1 }, false, face);
    assert(cell.count!.node.active && cell.count!.string === "1", "普通单件物品仍显示数量1");
    cell.show({
      itemId: 2000002,
      instanceId: "quantity-spirit",
      key: "spirit:quantity-spirit",
      quantity: 1,
      spirit: {
        instanceId: "quantity-spirit",
        itemId: 2000002,
        abilityId: 1,
        skills: [{ sort: 1, skillId: 301, level: 1 }],
      },
    }, false, face);
    assert(!cell.count!.node.active && cell.count!.string === "", "精灵以真实实例各占一格，不显示数量并清除上件文字");
    cell.show({ itemId: 20, quantity: 7 }, false, face);
    assert(cell.count!.node.active && cell.count!.string === "7", "格子复用为普通物品时恢复最新数量");
    cell.show(null, false);
    assert(!cell.count!.node.active && cell.count!.string === "", "格子复用为空槽后隐藏并清空数量");
  } finally {
    page.runDispose();
    page.node.destroy();
    noteBag(null);
  }
}

/** 同配置精灵按实例独立选中，详情随权威生成结果刷新；删除、换号与迟到加载都不能串件。 */
async function checkSpiritItems(): Promise<void> {
  bindTables();installNav();noteBag([]);
  const first={instanceId:"9223372036854775807",itemId:2000002,abilityId:1,skills:[{sort:1,skillId:301,level:1}]};
  const second={instanceId:"spirit-b",itemId:2000002,abilityId:2,skills:[{sort:1,skillId:302,level:2}]};
  const model=BagModel.instance;
  model.replaceAll([],undefined,{schemaVersion:1,items:[first,second]});
  let page:BagView|null=null;
  try {
    const routes: string[] = [];
    page=await openView({openSmith: tab => { routes.push(tab); return true; }});
    tabs(page)[3].node.emit(Button.EventType.CLICK);
    const rows=page.visibleItems();
    assert(rows.length===2&&rows[0].key!==rows[1].key,"同物品精灵各占一格，以实例键区分");
    assert(rows.every(row=>row.quantity===1)&&model.items.length===0,"精灵不加入普通数量库存");
    cells(page)[0].node.emit(Button.EventType.CLICK);await flushDetail();pump(1);
    let detail=spiritCard();
    assert(detail.attributeName!.string==="生命"&&detail.attributeValue!.string==="1476"&&detail.skillNames[0].string==="生命祝福 Lv.1"&&detail.skillDescriptions[0].string==="增加生命","专用详情分开显示真实基础属性和精确等级技能");
    assert(detail.skillRows[0].active && !detail.skillRows[1].active && !detail.noSkills!.active,"单技能只占一行");
    const before=model.snapshot.revision, notices=toasts.length;
    for(const button of [detail.sourceButton,detail.rebirthButton,detail.decomposeButton,detail.equipButton]) button!.node.emit(Button.EventType.CLICK);
    assert(toasts.length===notices+4&&toasts.slice(notices).every(text=>text.includes("暂未开放")),"其余未开放操作只显示提示");
    assert(model.snapshot.revision===before,"点击未开放操作不能修改资产");
    detail.combineButton!.node.emit(Button.EventType.CLICK);
    assert(routes.join(",")==="spirit"&&!GlobalUI.instance.isOpen(SpiritInfoView),"合成单次跳转并关闭详情");
    cells(page)[1].node.emit(Button.EventType.CLICK);await flushDetail();pump(1);
    detail=spiritCard();
    assert(detail.attributeName!.string==="攻击"&&detail.attributeValue!.string==="200"&&detail.skillNames[0].string==="攻击祝福 Lv.2","相同物品配置的第二件不会借用第一件属性");
    model.replaceAll([],undefined,{schemaVersion:1,items:[first,{...second,abilityId:1}]});
    GlobalEvent.instance.emit(BagEvent.BagUpdate);
    assert(spiritCard().attributeName!.string==="生命"&&spiritCard().attributeValue!.string==="1476","实例属性变化刷新同一详情");
    model.replaceAll([],undefined,{schemaVersion:1,items:[first]});
    GlobalEvent.instance.emit(BagEvent.BagUpdate);
    assert(page.visibleItems().length===1&&!GlobalUI.instance.isOpen(SpiritInfoView),"选中实例删除即关详情，不按物品ID选中剩余件");
    const spec=UIRegistry.viewSpecOf(SpiritInfoView)!, prefab=await spec.load!();
    let release!:()=>void;
    UIRegistry.registerView(SpiritInfoView,{...spec,load:async()=>{
      await new Promise<void>(resolve=>{release=resolve;});return prefab;
    }});
    try {
      cells(page)[0].node.emit(Button.EventType.CLICK);await flushDetail();
      model.reset();GlobalEvent.instance.emit(BagEvent.BagUpdate);
      release();await flushDetail();
      assert(!GlobalUI.instance.isOpen(SpiritInfoView),"换号重置后迟到详情不能重建旧精灵");
    } finally {UIRegistry.registerView(SpiritInfoView,spec);}
    assert(page.visibleItems().length===0,"重置清空精灵投影");
    model.replaceAll([]);GlobalEvent.instance.emit(BagEvent.BagUpdate);
    assert(page.talk!.string==="精灵库存尚未同步","旧快照缺字段明确显示能力未提供");
    model.replaceAll([],undefined,{schemaVersion:1,items:[]});GlobalEvent.instance.emit(BagEvent.BagUpdate);
    assert(page.talk!.string==="背包为空","完整空精灵列表与未知分开显示");
  } finally {page?.runDispose();page?.node.destroy();noteBag(null);}
}

/** 用全部真实特性/技能核对专用详情的分区和精确等级图标，缺配置明确提示且不借用相邻等级。 */
function checkAllSpiritDescriptions(): void {
  const display=JSON.parse(readFileSync(resolveBundleFile("config/spirit-display.json"),"utf8")) as {rows:SpiritDisplayRow[]};
  const catalog=BagItemCatalog;
  const source=display.rows.find(row=>row.idx===2000002)!;
  assert(source.abilities.length===4&&source.skills.length===98,"覆盖本批精灵全部四种特性和98项技能显示行");
  const generic=catalog.face(2000002,1).body;
  let checked=0;
  for(const ability of source.abilities){
    for(const skill of source.skills){
      const spirit = {instanceId:"description-test",itemId:2000002,abilityId:ability.id,
        skills:[{sort:1,skillId:skill.skillId,level:skill.level}]};
      const detail = catalog.spiritDetail(spirit);
      assert(detail.attributeName===ability.name&&detail.attributeValue===String(ability.value),"基础属性来自当前实例的精确特性");
      assert(detail.skills[0].name===skill.name&&detail.skills[0].description===skill.description,"专用详情保留精确等级全文");
      assert(detail.skills[0].icon==="icons/skill/"+skill.icon.replace("/","_"),"图标读取配置的精确等级地址");
      assert(existsSync(resolveBundleFile(detail.skills[0].icon!+".png")),"当前已恢复的精灵技能实际图片依赖有效");
      const face=catalog.spiritFace({instanceId:"description-test",itemId:2000002,abilityId:ability.id,
        skills:[{sort:1,skillId:skill.skillId,level:skill.level}]});
      assert(face.body==="特性："+ability.description+"\n"+skill.name+" Lv."+skill.level+"  "+skill.description,
        "完整保留真实技能说明："+skill.skillId+"/"+skill.level);
      assert(!face.body.includes(generic)&&!face.body.includes("\n\n"),"不拼通用精灵使用说明，也不另占空行");
      checked++;
    }
  }
  assert(checked===392,"全部98项技能均经过四种实例特性组合检查，不截断长说明");
  const missing=catalog.spiritDetail({instanceId:"missing",itemId:2000002,abilityId:1,
    skills:[{sort:1,skillId:source.skills[0].skillId,level:99}]});
  assert(missing.skills[0].name==="技能配置缺失"&&missing.skills[0].icon===null&&missing.skills[0].description.includes("等级99"),
    "缺失等级不回退其他等级名称、数值或图标");

  const unskilled={instanceId:"unskilled",itemId:2000001,abilityId:1,skills:[]};
  const unskilledDetail=catalog.spiritDetail(unskilled);
  assert(unskilledDetail.attributeValue!=="—"&&unskilledDetail.skills.length===0&&!catalog.spiritFace(unskilled).body.includes("\n"),
    "零技能精灵保留真实特性并清空技能展示");
  const thirdLevel=display.rows.find(row=>row.idx===2000006)!.skills.filter(skill=>skill.level===3).slice(0,2);
  const twoSkills={instanceId:"two-skills",itemId:2000006,abilityId:1,
    skills:thirdLevel.map((skill,index)=>({sort:index+1,skillId:skill.skillId,level:skill.level}))};
  const twoSkillsDetail=catalog.spiritDetail(twoSkills);
  assert(twoSkillsDetail.skills.length===2&&twoSkillsDetail.skills.every((row,index)=>row.name===thirdLevel[index].name&&row.description===thirdLevel[index].description)
    &&!twoSkillsDetail.canCombine,"最高阶权威双技能保留两个槽位的完整等级说明");
}

/** 第五签随真实角色和名册门槛变化，投影顺序按物品权重与持久实例键。 */
async function checkGodEquipmentTab(): Promise<void> {
  bindTables();installNav();noteBag([]);
  const account = new AccountModel();
  const roster = HeroRosterModel.instance;
  const replaceRole = (level: number) => account.replace({
    role: { id: "bag-god-test", nickname: "", level, gold: 0, diamonds: 0 }, busy: false, error: "",
  });
  const replaceRoster = (worldLevel: number) => {
    roster.replace({status:"ready",heroes:[],error:"",godEquipment:{
      worldLevel,requiredRoleLevel:70,requiredWorldLevel:1,requiredHeroStar:9,drawCount:0,freeDraw:false,items,
    }});
    GlobalEvent.instance.emit(HeroRosterEvent.Updated, { revision: roster.version });
  };
  const item = (instanceId: string, templateId: number, heroId?: string): GodEquipmentItem =>
    ({instanceId,templateId,heroId,slot:1,star:2,quality:2,modifiers:[],attributes:[{type:1,value:15}]});
  const items = [
    item("b",902025),item("c",14),item("a",902025),item("worn",902025,"hero"),
  ];
  const noGodRequest = (): never => { throw new Error("背包测试不能发请求"); };
  HeroGodEquipmentController.instance.configure({send:noGodRequest,deliver:noGodRequest,refreshSnapshot:noGodRequest},
      roster, account, () => 0, noGodRequest);
  replaceRole(60);replaceRoster(1);
  const page=await openView({tab:"godEquip"});
  try {
    assert(tabs(page).filter(tab=>tab.node.active).length===4&&page.tabGroup!.selectedKey==="item",
      "Lv.60 打开神装参数仍使用四签和默认分类");
    replaceRole(70);replaceRoster(0);
    assert(tabs(page).filter(tab=>tab.node.active).length===4,"世界等级不足时保留四签");
    replaceRoster(1);
    const active=tabs(page).filter(tab=>tab.node.active);
    assert(active.length===5&&active.every((tab,index)=>tab.node.position.x===56+index*108),"五签固定间距与边距");
    active[4].node.emit(Button.EventType.CLICK);
    assert(page.visibleItems().map(row=>row.instanceId).join(",")==="a,b,c","排除已穿实例，同排序权重按实例键");
    const selected=cells(page)[0];
    assert(selected.shardStars.filter(star=>star.active).length===2&&!selected.count!.node.active,
      "神装格显示真实星级且无堆叠数量");
    const relics = originalConfigLookup(GlobalConfig.Item).filter(row => row.place === 7 && row.mode === 15)
      .map(row => ({ itemId: row.idx, quantity: 3 }));
    assert(relics.length === 75, "旧表 75 个圣物模板");
    noteBag([...relics.reverse(), {itemId: 902021, quantity: 2}]);
    GlobalEvent.instance.emit(BagEvent.BagUpdate);
    const six = tabs(page).filter(tab => tab.node.active);
    assert(six.length === 6 && six[5].node.position.x <= 501, "圣物签在可见区域内");
    six[5].node.emit(Button.EventType.CLICK);
    const rows = page.visibleItems();
    assert(rows.length === 75 && rows[0].itemId === 2015001 && rows[74].itemId === 2011015,
      "全部圣物按星降序、同星编号升序");
    const first = cells(page)[0];
    assert(first.shardStars.filter(star => star.active).length === 5 && first.relicCount!.string === "3"
      && !first.count!.node.active, "数量不覆盖星级");
    let relicId = 0;
    const release = GlobalEvent.instance.on(DragonEvent.DETAIL, e => {
      assert(e.slot === 0, "背包圣物不绑定穿戴槽位");
      relicId = e.relicId;
    });
    first.node.emit(Button.EventType.CLICK);
    release();
    assert(relicId === 2015001, "圣物详情意图指向已选物品");
    six[1].node.emit(Button.EventType.CLICK);
    assert(page.visibleItems().length === 1 && !cells(page)[0].relicCount!.node.active, "普通道具不混入圣物");
    noteBag([]);
    roster.reset();
    GlobalEvent.instance.emit(HeroRosterEvent.Updated, { revision: roster.version });
    assert(tabs(page).filter(tab=>tab.node.active).length===4&&page.tabGroup!.selectedKey==="item"
      &&page.visibleItems().length===0,"换号名册复位撤销第五签与旧实例");
  } finally {
    page.runDispose();page.node.destroy();roster.reset();noteBag(null);
  }
}

/** 破损遗物的来源按钮交给圣龙入口，不经过黑市，也不直接下单。 */
function checkDragonShopSource(): void {
  const item = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, 902021)!;
  const detail = ItemDetailUtils.read(item, { inventory: true });
  assert(detail?.bottomAction === "source", "破损遗物沿用获取来源按钮");
  assert(!ItemDetailUtils.hasSource('[{"buy":1,"shop":100800}]', "dragonShop"), "黑市不是圣龙商店");
  const view = new Node("BagInfoView").addComponent(BagInfoView);
  view.btnDetail = buttonOn("DetailButton").node;
  let target = "";
  const off = GlobalEvent.instance.on(DragonEvent.OPEN, e => { target = e.tab; });
  try {
    view.show(BagItemCatalog.face(item.idx, 1), () => {}, () => {}, detail);
    view.btnDetail.emit(Button.EventType.CLICK);
    assert(target === "shop", "物品来源直达鉴定室金币商店");
  } finally {
    off();
    view.node.destroy();
  }
}

/** 执行绑定、真实配置、页面行为与关闭/迟到加载回归；不连接服务器。 */
async function main(): Promise<void> {
  await ConfigFixtureUtils.installReal();
  GlobalLog.shared.mirrorConsole = false;
  checkPrefabBindings();
  checkSpiritPrefabBindings();
  checkSources();
  checkRegistry();
  checkInfoLifecycle();
  checkDragonShopSource();
  await checkDirectConfigProjection();
  checkRealItemCategories();
  checkItemIconInventory();
  checkAllSpiritDescriptions();
  await checkColdOpenArtwork();
  await checkCachedPortraitRetry();
  await checkShardRedDot();
  await checkBehavior();
  await checkIndependentDetails();
  await checkTimedItems();
  await checkSpiritCellQuantity();
  await checkSpiritItems();
  await checkGodEquipmentTab();
  await checkInfoMaskCoverage();
  await checkOpenFailure();
  await checkOpenRaces();
  BagModel.instance.reset();
  console.log("backpack-view-check ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
