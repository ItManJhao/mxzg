/**
 * 主城地图View：同步读取登录后已安装的ProjectConfigStore，装配地图、建筑、入口红点和特效并转交点击。
 * 本页不准备或下载配置；页面只持有仓库中只读表的引用，美术资源仍由现有服务按需提供。
 */
import type {
    CityHubOpenArgs,
    CityMapLayout,
    ICityEffectHandle,
    ICityMapQuery,
    MainCityBtnFileData,
    MainCityEffectFileData,
    MainCityPosFileData,
} from "../data/CityViewData";
import { _decorator, Button, Color, EventTouch, Label, Node, Sprite, UITransform, Vec3 } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalErrorUtils } from "../../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { CityMapService } from "./CityMapService";
import { CityEffectPlayUtils } from "./CityEffectPlayUtils";
import { CITY_CFG_BTN, CITY_CFG_EFFECT, CITY_CFG_POS, CityMapLayoutUtils } from "../utils/CityMapLayoutUtils";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
const { ccclass, property } = _decorator;
const LOCKED_COLOR = new Color(150, 150, 150, 255);
const OPEN_COLOR = new Color(255, 255, 255, 255);
/** 首次绑定时保存预制颜色与对应的锁态灰阶；Label 赋色会原地修改引擎内部颜色。 */
type LockColors = { open: Color; locked: Color };

const DRAG_PX = 12;
const MAP_NODES = [
    "CityParallax",
    "spr_map_bg4",
    "spr_map_bg3",
    "spr_map_bg2",
    "spr_map_bg1",
    "spr_map_bg4_1",
    "spr_map_bg3_1",
    "spr_map_bg2_1",
    "spr_map_bg1_1",
    "spr_map_bg1_2",
];
const CITY_PLATES: {
    name: string;
    layer: number;
    piece: number;
}[] = [
    { name: "spr_map_bg4_1", layer: 4, piece: 1 },
    { name: "spr_map_bg3_1", layer: 3, piece: 1 },
    { name: "spr_map_bg2_1", layer: 2, piece: 1 },
    { name: "spr_map_bg1_1", layer: 1, piece: 1 },
    { name: "spr_map_bg1_2", layer: 1, piece: 2 },
];
const plateMisses = new Set<string>();
/**
 * 主城地图。视差和建筑都绑在 CityHub 上。
 * 生命周期仅由HomeView持有，不独立登记到GlobalUI。
 * 点击交给打开参数里的 onAtom，主线按钮交给原来的主线页。
 * 锁态只问 query，这里不读协议。
 */
@ccclass("CityHubView")
export class CityHubView extends BaseView<CityHubOpenArgs> {
    /** 预制体绑定的主城视差根节点，横向滚动只改变该根与各背景层的位置。 */
    @property(Node)
    parallax: Node | null = null;
    /** 预制体绑定的地图图层和底板节点，首次打开按名称建立索引。 */
    @property([Node])
    mapNodes: Node[] = [];
    /** 预制体绑定的建筑入口节点，配置只决定其位置和锁定显示。 */
    @property([Node])
    spots: Node[] = [];
    /** 预制体绑定的特效挂点，动态播放器在这些既有挂点内工作。 */
    @property([Node])
    effects: Node[] = [];
    /** 预制体绑定的主线入口按钮，点击操作由主城宿主注入。 */
    @property(Node)
    btnMainline: Node | null = null;
    /** 已安装位置表的只读引用，地图首次初始化前为null，不另存配置副本。 */
    private pos: MainCityPosFileData | null = null;
    /** 已安装建筑按钮表的只读引用，地图首次初始化前为null。 */
    private btn: MainCityBtnFileData | null = null;
    /** 已安装主城特效表的只读引用，地图首次初始化前为null。 */
    private effect: MainCityEffectFileData | null = null;
    /** 当前视口与配置生成的布局描述，配置就绪或视口变化时整体重算。 */
    private layout: CityMapLayout = CityMapLayoutUtils.buildCityMapLayout(null, null, null);
    /** 节点名称到本实例已绑定节点的索引，首次收集时清空后重建。 */
    private views = new Map<string, Node>();
    /** 按建筑缓存图标、铭牌和标题的两套颜色，红点由各自挂点管理。 */
    private spotViews = new Map<string, {
        sprites: Sprite[];
        title: { label: Label; fill: LockColors; outline: LockColors | null } | null;
    }>();
    /** 当前地图横向滚动位置，单位为UI像素，更新时限制在布局允许区间。 */
    private scroll = 0;
    /** 当前手势超过拖动阈值后为true，用于屏蔽同次手势产生的建筑和主线点击。 */
    private dragged = false;
    /** 本实例发生过有效拖动后为true，视口更新时保留用户滚动位置。 */
    private gestureMoved = false;
    /** 当前手势累计的横向移动绝对距离，单位为UI像素，触摸开始或取消时归零。 */
    private movedPx = 0;
    /** 本实例主城特效的停止入口；初始化后设置，清理时停止并置null。 */
    private fxHandle: ICityEffectHandle | null = null;
    /** 首次打开开始初始化后为true，防止同一实例重复装配按钮与特效。 */
    private started = false;
    /** 建筑按钮已开始绑定时为true，同一实例后续刷新不重复登记点击。 */
    private clicksBound = false;
    /** 当前主城显示期的法阵红点绑定，刷新建筑锁态时同步更新。 */
    private readonly buildingRedDots: RedDotBinding[] = [];
    /** 关闭或释放后为true，重复清理直接返回，动态显示由各自资源作用域结束迟到交付。 */
    private cleaned = false;
    /** 返回主城地图根节点，由HomeView统一持有其显示和生命周期。 */
    get root(): Node {
        return this.node;
    }

    /** 左下主线入口。文案仍由 MainApp 写成当前关。 */
    get mainButton(): Node | null {
        return this.btnMainline;
    }
    /** 接收主城入口操作及已安装配置；已开始的实例只恢复监听并刷新建筑锁态。 */
    onOpen(args?: CityHubOpenArgs): void {
        if (args) {
            this.args = args;
        }
        if (this.started) {
            this.bindBuildingRedDots();
            this.refreshLocks();
            return;
        }
        this.started = true;
        this.beginOpen();
        this.initializeCity();
    }
    /** 关闭主城地图时停止特效并解除触摸监听，不释放应用持有的资源缓存。 */
    onClose(): void {
        this.cleanup();
    }
    /** 释放地图实例的动态显示和触摸监听；与关闭共用幂等清理，不重复停止特效。 */
    dispose(): void {
        this.cleanup();
    }

    /** 等级和开服天变化后刷新建筑锁定与红点可见性。 */
    refreshLocks(): void {
        const query = this.args ? this.args.query : null;
        if (!query) {
            GlobalLog.shared.classified("MODULE", "warn", "CityHubView", "没有等级数据，不改建筑锁");
            return;
        }
        this.spotViews.forEach((spot, atom) => {
            const locked = CityMapLayoutUtils.cityAtomLocked(atom, query.level(), query.openDay(), query.db());
            for (const sprite of spot.sprites) {
                sprite.grayscale = locked;
                sprite.color = locked ? LOCKED_COLOR : OPEN_COLOR;
            }
            if (spot.title) {
                const { label, fill, outline } = spot.title;
                const state = locked ? "locked" : "open";
                label.color = fill[state];
                if (outline) {
                    label.outlineColor = outline[state];
                }
            }
        });
        this.buildingRedDots.forEach(binding => binding.refresh());
    }

    /** 按场景挂点绑定建筑提醒，建筑开放且树节点点亮时显示。 */
    private bindBuildingRedDots(): void {
        if (this.buildingRedDots.length > 0) {
            return;
        }
        const entries = [
            ["main_summon", GameRedDotKey.SUMMON],
            ["main_hero_make", GameRedDotKey.HERO_CREATION],
            ["main_hero_palace", GameRedDotKey.HERO_PALACE],
            ["main_blessingpool", GameRedDotKey.BLESSING_POOL],
        ] as const;
        for (const [atom, path] of entries) {
            const anchor = this.views.get("spot-" + atom)?.getChildByName("RedDotAnchor");
            if (anchor) {
                const binding = RedDotBinding.atAnchor(anchor, path, () => {
                    const query = this.args?.query;
                    return !!query && !CityMapLayoutUtils.cityAtomLocked(atom, query.level(), query.openDay(), query.db());
                });
                this.buildingRedDots.push(binding);
            }
        }
        this.ownListener(() => {
            this.buildingRedDots.forEach(binding => binding.dispose());
            this.buildingRedDots.length = 0;
        });
    }

    /** 同步读取三张已安装主城表并完成入口和特效装配；缺配置直接使开页等待失败，不补加载或退回空表。 */
    private initializeCity(): void {
        try {
            if (!this.args) {
                throw new Error("主城没有打开参数");
            }
            this.collect();
            this.requireBound();
            this.pos = ProjectConfigStore.instance.getFile(CITY_CFG_POS);
            this.btn = ProjectConfigStore.instance.getFile(CITY_CFG_BTN);
            this.effect = ProjectConfigStore.instance.getFile(CITY_CFG_EFFECT);
            this.layout = CityMapLayoutUtils.buildCityMapLayout(this.pos, this.btn, this.effect);
            ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.applyVisible());
            this.ensurePlates();
            this.bindSpots();
            if (this.spotViews.size < 1 || !this.views.has("spot-main_summon")) {
                throw new Error("CityHub 没有建筑按钮");
            }
            this.bindBuildingRedDots();
            this.fxHandle = CityEffectPlayUtils.startCityEffects(this.views, this.layout.effects, (node, parent, x, y) => this.placeBottomLeft(node, parent, x, y));
            this.bindMainline();
            this.bindDrag();
            this.refreshLocks();
            this.finishOpen();
        }
        catch (err) {
            const error = err instanceof Error ? err : new Error(GlobalErrorUtils.messageOf(err));
            GlobalLog.shared.classified("MODULE", "warn", "CityHubView", "没有挂上 " + error.message);
            this.failOpen(error);
        }
    }

    /** 只用预制上绑好的节点。不从根往下扫。 */
    private collect(): void {
        this.views.clear();
        const add = (node: Node | null): void => {
            if (!node) {
                return;
            }
            if (!this.views.has(node.name)) {
                this.views.set(node.name, node);
            }
        };
        add(this.parallax);
        add(this.btnMainline);
        this.addAll(this.mapNodes);
        this.addAll(this.spots);
        this.addAll(this.effects);
    }

    /** 将预制体绑定的节点按名称加入本实例索引，跳过空引用和已存在名称。 */
    private addAll(list: Node[] | null): void {
        if (!list) {
            return;
        }
        for (let i = 0; i < list.length; i++) {
            const node = list[i];
            if (!node) {
                continue;
            }
            if (!this.views.has(node.name)) {
                this.views.set(node.name, node);
            }
        }
    }

    /** 检查主城底板、视差根及主线按钮的静态绑定，缺失时中止初始化。 */
    private requireBound(): void {
        if (!this.parallax) {
            throw new Error("缺少节点 CityParallax");
        }
        for (let i = 0; i < MAP_NODES.length; i++) {
            if (!this.views.has(MAP_NODES[i])) {
                throw new Error("缺少节点 " + MAP_NODES[i]);
            }
        }
        if (!this.btnMainline) {
            throw new Error("缺少节点 BtnMainline");
        }
        if (!this.btnMainline.getComponent(Button)) {
            throw new Error("BtnMainline 缺少 Button");
        }
    }

    /** 首次为已配置建筑绑定点击和锁态显示索引；忽略来自同一次拖动的点击。 */
    private bindSpots(): void {
        if (this.clicksBound) {
            return;
        }
        this.clicksBound = true;
        const onAtom = this.args ? this.args.onAtom : null;
        if (!onAtom) {
            throw new Error("主城没有建筑回调");
        }
        for (let i = 0; i < this.layout.buildings.length; i++) {
            const spot = this.layout.buildings[i];
            const node = this.views.get("spot-" + spot.atom);
            if (!node) {
                continue;
            }
            node.setScale(spot.scale, spot.scale, 1);
            const artwork = node.getChildByName("BuildingArtwork") ?? node;
            const sprite = artwork.getComponent(Sprite);
            const plate = artwork.getChildByName("NamePlate");
            const plateSprite = plate?.getComponent(Sprite);
            const label = plate?.getChildByName("BuildingTitle")?.getComponent(Label);
            if (sprite) {
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.color = OPEN_COLOR;
            }
            if (!node.getComponent(Button)) {
                throw new Error(node.name + " 缺少 Button");
            }
            this.onClick(node, () => {
                if (this.dragged) {
                    return;
                }
                onAtom(spot.atom);
            });
            this.spotViews.set(spot.atom, {
                sprites: [sprite, plateSprite].filter((part): part is Sprite => !!part),
                title: label ? {
                    label,
                    fill: CityHubView.lockColors(label.color),
                    outline: label.enableOutline ? CityHubView.lockColors(label.outlineColor) : null,
                } : null,
            });
        }
    }

    /** 将文字亮度换成与锁定建筑相同的灰阶和亮度，并保留原透明度。 */
    private static lockColors(color: Color): LockColors {
        const { r, g, b, a } = color;
        const gray = Math.round((r * 0.299 + g * 0.587 + b * 0.114) * LOCKED_COLOR.r / 255);
        return { open: new Color(r, g, b, a), locked: new Color(gray, gray, gray, a) };
    }

    /** 绑定已有主线按钮并转交宿主操作；缺少按钮或回调时拒绝初始化。 */
    private bindMainline(): void {
        const button = this.btnMainline;
        const onMainline = this.args ? this.args.onMainline : null;
        if (!button || !onMainline) {
            throw new Error("主城没有主线按钮");
        }
        this.onClick(button, () => {
            if (this.dragged) {
                return;
            }
            onMainline();
        });
    }

    /** 在捕获阶段处理地图手势，避免子 Button 截断冒泡后，下一次触摸无法重置拖动状态。 */
    private bindDrag(): void {
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this, true);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this, true);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchStart, this, true);
    }

    /** 重置当前手势的拖动标记和累计横向移动距离，供点击与拖动判定使用。 */
    private onTouchStart(): void {
        this.dragged = false;
        this.movedPx = 0;
    }

    /** 累计横向移动像素并在超过阈值后屏蔽点击，同时把地图滚动限制在配置边界内。 */
    private onTouchMove(event: EventTouch): void {
        const delta = event.getUIDelta();
        const dx = delta && typeof delta.x === "number" ? delta.x : 0;
        this.movedPx += Math.abs(dx);
        if (this.movedPx > DRAG_PX) {
            this.dragged = true;
            this.gestureMoved = true;
        }
        this.applyScroll(CityHubView.clamp(this.scroll + dx, this.layout.minScroll, this.layout.maxScroll));
    }

    /** 根据当前视口重算地图与特效布局，再用滚动位置同步入口。未手动拖动时使用默认中心位置。 */
    private applyVisible(): void {
        if (!this.node || !this.node.isValid || !this.parallax) {
            return;
        }
        const parent = this.node.parent;
        const host = parent?.name === "CityMapHost" ? parent : this.node;
        const background = host.parent?.getChildByName("bg") ?? null;
        const box = ViewportLayoutUtils.fitViewport(this.node, host, background);
        this.layout = CityMapLayoutUtils.buildCityMapLayout(this.pos, this.btn, this.effect, { viewW: box.width, viewH: box.height });
        const parallaxUi = this.parallax.getComponent(UITransform);
        if (parallaxUi) {
            ViewportLayoutUtils.assignContentSize(parallaxUi, this.layout.contentW, this.layout.viewH);
            parallaxUi.setAnchorPoint(0, 0);
        }
        for (let i = 0; i < this.layout.nodes.length; i++) {
            const desc = this.layout.nodes[i];
            const node = this.views.get(desc.name);
            if (!node) {
                throw new Error("缺少节点 " + desc.name);
            }
            CityHubView.fitNode(node, desc.w, desc.h, desc.ax, desc.ay, desc.scale);
            if (desc.parallax) {
                continue;
            }
            const host = desc.parent ? this.views.get(desc.parent) : this.parallax;
            if (!host) {
                continue;
            }
            this.placeBottomLeft(node, host, desc.x, desc.y);
        }
        for (let i = 0; i < this.layout.effects.length; i++) {
            const spot = this.layout.effects[i];
            const node = this.views.get("fx-" + spot.name);
            if (!node) {
                continue;
            }
            const parent = this.views.get(spot.parent);
            if (!parent || node.parent !== parent) {
                continue;
            }
            this.placeBottomLeft(node, parent, spot.x, spot.y);
        }
        if (this.btnMainline) {
            ViewportLayoutUtils.squeezeWideNode(this.btnMainline, box.width, 720);
        }
        if (!this.gestureMoved) {
            this.scroll = this.layout.scroll;
        }
        else {
            this.scroll = CityHubView.clamp(this.scroll, this.layout.minScroll, this.layout.maxScroll);
        }
        this.applyScroll(this.scroll);
    }

    /** 将建筑原图层上的左下角坐标换算到世界坐标，入口仍绘制于预制体的独立入口层。 */
    private placeBuildings(): void {
        const point = new Vec3();
        for (let i = 0; i < this.layout.buildings.length; i++) {
            const spot = this.layout.buildings[i];
            const node = this.views.get("spot-" + spot.atom);
            const layer = this.views.get(spot.parent)?.getComponent(UITransform);
            if (!node || !layer) {
                continue;
            }
            point.set(spot.x - layer.width * layer.anchorX, spot.y - layer.height * layer.anchorY, 0);
            layer.convertToWorldSpaceAR(point, point);
            node.setWorldPosition(point);
        }
    }

    /** 保存地图横向滚动像素，先更新各背景层的视差，再同步其对应入口坐标。 */
    private applyScroll(next: number): void {
        if (!this.parallax) {
            return;
        }
        this.scroll = next;
        // 城景贴视口底边。底栏盖在上面。不要把整层上移，否则屏底露出页面黑底。
        this.placeBottomLeft(this.parallax, this.node, this.scroll, 0);
        for (let i = 0; i < this.layout.nodes.length; i++) {
            const desc = this.layout.nodes[i];
            if (!desc.parallax) {
                continue;
            }
            const node = this.views.get(desc.name);
            if (!node) {
                continue;
            }
            this.placeBottomLeft(node, this.parallax, CityMapLayoutUtils.layerCoverX(this.scroll, desc.parallax.ratio, desc.parallax.ox, desc.ax, desc.w, desc.scale, this.layout.viewW), desc.parallax.oy);
        }
        this.placeBuildings();
    }

    /** 将配置的左下角坐标换算为父节点锚点坐标，再更新现有节点位置。 */
    private placeBottomLeft(node: Node, parent: Node, x: number, y: number): void {
        const ui = parent.getComponent(UITransform);
        const size = ViewportLayoutUtils.uiSize(ui) || { width: 0, height: 0 };
        const anchor = CityHubView.anchorOf(ui);
        node.setPosition(x - size.width * anchor.x, y - size.height * anchor.y, 0);
    }

    /** 检查全部主城底板，每张最多尝试三次；已具备有效纹理的底板直接复用。 */
    private ensurePlates(): void {
        for (let i = 0; i < CITY_PLATES.length; i++) {
            this.fillPlate(CITY_PLATES[i], 3);
        }
    }

    /** 为尚未就绪的底板补图；仅在Sprite有效时接收迟到结果，明确失败后按剩余次数重试。 */
    private fillPlate(plate: {
        name: string;
        layer: number;
        piece: number;
    }, left: number): void {
        const node = this.views.get(plate.name);
        if (!node) {
            return;
        }
        const sprite = node.getComponent(Sprite);
        if (!sprite || CityHubView.plateReady(sprite)) {
            return;
        }
        const path = CityMapLayoutUtils.mapFramePath(plate.layer, plate.piece, 1);
        void CityMapService.instance.paintCitySpriteWhenReady(path, (frame) => {
            if (!sprite.isValid || CityHubView.plateReady(sprite)) {
                return;
            }
            sprite.spriteFrame = frame;
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        }).then((status) => {
            if (!sprite.isValid || CityHubView.plateReady(sprite) || status === "ok") {
                return;
            }
            if (left > 1) {
                CityMapService.instance.dropCitySpriteLoad(path);
                this.fillPlate(plate, left - 1);
                return;
            }
            if (plateMisses.has(path)) {
                return;
            }
            plateMisses.add(path);
            GlobalLog.shared.classified("MODULE", "warn", "CityHubView", "plate miss " + path);
        });
    }

    /** 幂等标记页面关闭，停止特效并移除捕获阶段的地图触摸监听。 */
    private cleanup(): void {
        if (this.cleaned) {
            return;
        }
        this.cleaned = true;
        if (this.fxHandle) {
            this.fxHandle.stop();
            this.fxHandle = null;
        }
        if (!this.node || !this.node.isValid) {
            return;
        }
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this, true);
        this.node.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this, true);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchStart, this, true);
    }

    /** 设置已有主城节点的尺寸、锚点与缩放，不重建页面层级。 */
    private static fitNode(node: Node, w: number, h: number, ax: number, ay: number, scale: number): void {
        const ui = node.getComponent(UITransform);
        if (ui) {
            ViewportLayoutUtils.assignContentSize(ui, w, h);
            ui.setAnchorPoint(ax, ay);
        }
        node.setScale(scale, scale, 1);
        const sprite = node.getComponent(Sprite);
        if (!sprite) {
            return;
        }
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        const trimable = sprite as Sprite & {
            trim?: boolean;
        };
        if (typeof trimable.trim === "boolean") {
            trimable.trim = false;
        }
    }

    /** 检查主城底板帧及纹理是否就绪，底层资源异常时返回false。 */
    private static plateReady(sprite: Sprite): boolean {
        try {
            const frame = sprite.spriteFrame;
            if (!frame) {
                return false;
            }
            const texture = frame.texture;
            return !!texture && typeof texture.width === "number" && texture.width > 0;
        }
        catch (_err) {
            return false;
        }
    }

    /** 读取既有节点锚点，节点未提供尺寸组件时使用中心锚点。 */
    private static anchorOf(ui: UITransform | null): {
        x: number;
        y: number;
    } {
        if (!ui) {
            return { x: 0.5, y: 0.5 };
        }
        if (typeof ui.anchorX === "number" && typeof ui.anchorY === "number") {
            return { x: ui.anchorX, y: ui.anchorY };
        }
        const point = ui.anchorPoint;
        if (point && typeof point.x === "number" && typeof point.y === "number") {
            return { x: point.x, y: point.y };
        }
        return { x: 0.5, y: 0.5 };
    }

    /** 将数值限制在给定最小值与最大值之间。 */
    private static clamp(value: number, min: number, max: number): number {
        if (value < min) {
            return min;
        }
        if (value > max) {
            return max;
        }
        return value;
    }
}
