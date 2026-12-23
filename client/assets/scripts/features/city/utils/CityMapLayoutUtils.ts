/**
 * 主城地图层（方案 B）的纯布局。
 * 只排视差底板、建筑点和活动图标，不包含 Pilot 的 7 项底栏、顶栏和日文图字。
 * 坐标：配置里的 x/y 是父节点左下角空间里的锚点位置；屏幕坐标原点在画面中心。
 * 设计分辨率是 640×1280。视口宽跟当前可见宽走，可以大于或小于 640。
 * 底板仍是 map-bg-city-* 多层长图，逻辑宽约 1500，不把一张图拉满屏幕。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { CITY_PARALLAX_SPEEDS } from "../data/CityViewData";
import type {
    CityActivitySpotData,
    CityAtomRoute,
    CityEffectSpotData,
    CityMapLayout,
    CityMapNodeData,
    CitySpotData,
    MainCityActRow,
    MainCityBtnFileData,
    MainCityEffectFileData,
    MainCityPosFileData,
} from "../data/CityViewData";
import { CityNavigationUtils, GateSnapshot } from "../../../game/config/CityNavigationUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
export const CITY_CFG_POS = GlobalConfig.CityPosition;
export const CITY_CFG_BTN = GlobalConfig.CityButton;
export const CITY_CFG_EFFECT = GlobalConfig.CityEffect;
export const CITY_VIEW_W = 640;
export const CITY_VIEW_H = 1280;
export const CITY_MAP_W = 1500;
export const CITY_MAP_H = 1280;
export const CITY_MAP_VARIANT = 1;
interface FrameSize {
    w: number;
    h: number;
}
/** 仓内 map-bg-city 的像素尺寸。加载到贴图后仍以这里排版，避免和配置坐标错位。 */
const FRAME_SIZE: {
    [key: string]: FrameSize;
} = {
    "1-1-1": { w: 488, h: 937 },
    "1-2-1": { w: 238, h: 1085 },
    "2-1-1": { w: 1500, h: 890 },
    "2-2-1": { w: 120, h: 140 },
    "3-1-1": { w: 1428, h: 689 },
    "4-1-1": { w: 1200, h: 900 },
    "1-1-2": { w: 488, h: 937 },
    "1-2-2": { w: 238, h: 1098 },
    "2-1-2": { w: 1500, h: 890 },
    "2-2-2": { w: 120, h: 140 },
    "3-1-2": { w: 1428, h: 689 },
    "4-1-2": { w: 1200, h: 900 },
};
const LABELS: {
    [atom: string]: string;
} = {
    main_ancient: "city.ancient",
    main_hero_make: "4304",
    main_summon: "2807",
    main_blessingpool: "city.pool",
    main_shop: "4307",
    main_smith_shop: "4308",
    main_pub_task: "4309",
    main_altar: "4310",
    main_prophet_tree: "4311",
    main_fantasy_land: "city.phantom",
    main_pvp: "4313",
    main_fantasy_tower: "4316",
    main_black_market: "4322",
    main_hero_pernute: "2405",
    main_hero_palace: "4327",
    main_exotic_adventure: "city.exotic",
    main_magic_cube: "city.cube",
    main_crusade_group: "city.crusade",
    main_country_war: "city.nation",
    act_privilege: "city.privilege",
    act_welfare: "2801",
    act_limit_time_activity: "city.limited",
    act_month_invest: "city.invest",
    act_recharge_first: "city.firstPay",
    act_sevent_day_target: "city.sevenGoals",
    act_sevent_day_gift: "city.sevenGifts",
    act_new_server_limit_activity: "city.newServer",
    act_day_first_recharge: "930010046",
    act_hero_arrive: "990000241",
    act_limit_gift: "city.pack",
    act_mid_autumn: "city.autumn",
    act_happy_month: "city.happyMonth",
    act_clan_gvg: "42040",
    act_clan_boss: "city.guildBoss",
    act_festival_gift: "city.festive",
    act_sevent_day_christmass_gift: "city.christmasWeek",
    act_develop_gift_activity: "city.growthPack",
    main_champion: "4324",
    act_new_year: "city.newYear",
    act_limit_time_server: "city.launch",
    main_champion_cross: "city.crossChamp",
    act_mystery_box: "city.mystery",
    act_adven_note: "city.journal",
    act_secret_treasure: "city.treasure",
    act_seven_artifact: "930010084",
    act_supre_gift: "city.supreme",
    act_appreciate_moon: "city.moon",
    act_halloween: "city.halloween",
    act_black_friday: "city.blackFriday",
    act_christmas: "city.christmas",
    act_war_order: "city.pass",
    act_spring: "city.spring",
};
/** 能对上现有页面的 atom。其余走 PanelNav.openChild(atom)，由占位页或真服 Toast 接住。 */
const ROUTES: {
    [atom: string]: CityAtomRoute;
} = {
    main_summon: { panel: "summon", via: "tab" },
    main_smith_shop: { panel: "smith", via: "tab" },
    main_hero_palace: { panel: "main_hero_palace", via: "open" },
    main_shop: { panel: "shop", via: "open" },
    main_black_market: { panel: "main_black_market", via: "open" },
    main_altar: { panel: "main_altar", via: "open" },
    main_pub_task: { panel: "cafe", via: "open" },
    main_blessingpool: { panel: "main_blessingpool", via: "open" },
    main_pvp: { panel: "arena", via: "open" },
    main_fantasy_tower: { panel: "tower", via: "open" },
    main_prophet_tree: { panel: "main_prophet_tree", via: "open" },
    act_sevent_day_target: { panel: "goal7", via: "open" },
    act_sevent_day_gift: { panel: "login7", via: "open" },
    act_sevent_day_christmass_gift: { panel: "login7", via: "open" },
    act_welfare: { panel: "gift", via: "open" },
    act_recharge_first: { panel: "gift", via: "open" },
    act_day_first_recharge: { panel: "gift", via: "open" },
    act_supre_gift: { panel: "gift", via: "open" },
    act_develop_gift_activity: { panel: "gift", via: "open" },
    act_festival_gift: { panel: "gift", via: "open" },
    act_limit_time_activity: { panel: "limited", via: "open" },
    act_limit_gift: { panel: "limited", via: "open" },
    act_new_server_limit_activity: { panel: "limited", via: "open" },
};
/** 主城布局计算工具：把位置、按钮与特效配置转为节点描述，计算视差、入口路由和锁定状态，不实例化页面。 */
export class CityMapLayoutUtils {
    /** 纯展示或数据转换入口，无需创建工具类实例。 */
    private constructor() { }

    /** 返回主城建筑的展示名称，未知建筑保留配置键便于定位。 */
    public static cityAtomLabel(atom: string): string {
        const key = LABELS[atom];
        return key ? GlobalI18n.instance.t(key) : atom;
    }

    /** 返回已知建筑入口路由，尚未实现的入口返回null。 */
    public static cityAtomRoute(atom: string): CityAtomRoute | null {
        return ROUTES[atom] || null;
    }

    /** 按配置及角色等级判断入口是否锁定，未登记路由保持锁定。 */
    public static cityAtomLocked(atom: string, level: number, openDay: number, db: GateSnapshot | null): boolean {
        const route = CityMapLayoutUtils.cityAtomRoute(atom);
        if (!route) {
            return false;
        }
        const entry = CityNavigationUtils.findNavEntry(route.panel);
        if (!entry) {
            return false;
        }
        return !CityNavigationUtils.entryAccess(entry, level, openDay, db).open;
    }

    /** 生成主城建筑图标候选路径，不加载或修改资源。 */
    public static buildingIconCandidates(atom: string): string[] {
        return [GameAssetPathUtils.cityIcon("main-city_icon-" + atom)];
    }

    /** config path 是老 plist 名。解帧文件是 main-city_<文件名>；没有就改用 icon-<atom>。 */
    public static activityIconCandidates(atom: string, configPath: string | undefined): string[] {
        const out: string[] = [];
        const base = CityMapLayoutUtils.fileBase(configPath || "");
        if (base) {
            out.push(GameAssetPathUtils.cityIcon("main-city_" + base));
        }
        const byAtom = GameAssetPathUtils.cityIcon("main-city_icon-" + atom);
        if (out.indexOf(byAtom) < 0) {
            out.push(byAtom);
        }
        return out;
    }

    /** 按图层、分片及版本生成主城地图帧路径。 */
    public static mapFramePath(layer: number, piece: number, variant: number): string {
        return "maps/ui/map-bg-city-" + layer + "-" + piece + "-" + variant;
    }

    /** 将地图配置的逻辑名转换为公共特效帧前缀，不改动配置中的 para。 */
    public static effectFrameStem(para: string | undefined): string | null {
        const prefix = "eff_main_city_";
        if (!para || para.indexOf(prefix) !== 0) {
            return null;
        }
        return GameAssetPathUtils.cityEffectStem(para.slice(prefix.length));
    }

    /**
     * 按序号探到的帧。0 没有但 1 有（云从 1 起）就从 1 开始。
     * 中间缺一张就停，不把后面的洞接上。
     */
    public static takeFrameRun<T>(probed: ReadonlyArray<T | null | undefined>): T[] {
        let start = 0;
        const firstMissing = probed[0] === null || probed[0] === undefined;
        if (firstMissing && probed.length > 1 && probed[1]) {
            start = 1;
        }
        const out: T[] = [];
        for (let i = start; i < probed.length; i++) {
            const frame = probed[i];
            if (frame === null || frame === undefined) {
                break;
            }
            out.push(frame);
        }
        return out;
    }

    /** 首帧路径，兼容旧调用。 */
    public static effectFramePath(para: string | undefined): string | null {
        const stem = CityMapLayoutUtils.effectFrameStem(para);
        if (!stem) {
            return null;
        }
        return stem + "-0";
    }

    /** 读取已核实地图分片尺寸，未知分片使用明确的默认尺寸。 */
    public static frameSize(layer: number, piece: number, variant: number): FrameSize {
        const found = FRAME_SIZE[layer + "-" + piece + "-" + variant];
        if (found) {
            return found;
        }
        return { w: 100, h: 100 };
    }

    /**
     * 近景第二张（树/柱）的右锚，速度沿用视差近景。
     * 近景比内容走得快。右锚若按设计宽 640 钉在内容右缘，比 2:1 更窄的视口拖到最右时，
     * 树会停在视口里面，树缘和视口之间露出天空和远景。
     * 按当前视口把右缘收到视口外。近景盒子不夹，建筑仍挂在原来的父节点上。
     */
    public static foregroundPiece2X(viewW: number, mapW: number, speed: number, scale?: number): number {
        const s = scale !== undefined && scale > 0 ? scale : 1;
        const contentW = Math.max(mapW * s, viewW > 0 ? viewW : 0);
        const minScroll = Math.min(0, viewW - contentW);
        const layerX = minScroll * (speed - 1);
        const viewRight = -minScroll + viewW;
        return (viewRight + CITY_EDGE_BLEED - layerX) / s;
    }

    /** 根据滚动量和视差系数计算图层局部横坐标。 */
    public static layerAnchorX(scroll: number, ratio: number, ox: number): number {
        return scroll * (ratio - 1) + ox;
    }

    /**
     * 远景贴图比内容窄，按中线摆时拖到最左会露出页面底色。
     * 层比视口宽就把贴图缘收到视口外。近景 ratio>1 的盒子故意比两张板宽，不在这里夹。
     */
    public static layerCoverX(scroll: number, ratio: number, ox: number, ax: number, width: number, scale: number, viewW: number): number {
        const x = CityMapLayoutUtils.layerAnchorX(scroll, ratio, ox);
        if (ratio > 1) {
            return x;
        }
        const visualW = width * (scale > 0 ? scale : 1);
        if (!(visualW > 0) || !(viewW > 0)) {
            return x;
        }
        const viewLeft = -scroll;
        const viewRight = viewLeft + viewW;
        const leftOf = (anchorX: number) => anchorX - ax * visualW;
        let next = x;
        const left = leftOf(next);
        if (left > viewLeft) {
            next -= left - viewLeft;
        }
        const right = leftOf(next) + visualW;
        if (right < viewRight) {
            next += viewRight - right;
        }
        return next;
    }

    /** 将主城位置、按钮和特效配置转换为只读布局描述，不实例化节点。 */
    public static buildCityMapLayout(pos: MainCityPosFileData | null, btn: MainCityBtnFileData | null, effect: MainCityEffectFileData | null, options?: {
        viewW?: number;
        viewH?: number;
        variant?: number;
    }): CityMapLayout {
        const viewW = options && options.viewW ? options.viewW : CITY_VIEW_W;
        const viewH = options && options.viewH ? options.viewH : CITY_VIEW_H;
        const variant = options && options.variant ? options.variant : CITY_MAP_VARIANT;
        const mapScale = viewH / CITY_MAP_H;
        // 逻辑宽是多层长图（约 1500）。视口更宽时内容至少铺满视口，避免两侧空出。
        const contentW = Math.max(CITY_MAP_W * mapScale, viewW);
        const minScroll = Math.min(0, viewW - contentW);
        const maxScroll = 0;
        // scroll 0 是内容左缘贴视口左缘。初始停在中间。
        let scroll = -(contentW - viewW) * 0.5;
        if (scroll < minScroll) {
            scroll = minScroll;
        }
        if (scroll > maxScroll) {
            scroll = maxScroll;
        }
        const speeds = CITY_PARALLAX_SPEEDS;
        const mid = CITY_MAP_W * 0.5 * mapScale;
        const plate = (layer: number, piece: number): FrameSize => CityMapLayoutUtils.frameSize(layer, piece, variant);
        const b11 = plate(1, 1);
        const b12 = plate(1, 2);
        const b21 = plate(2, 1);
        const b31 = plate(3, 1);
        const b41 = plate(4, 1);
        const skyScale = mapScale * 1.2;
        const nodes: CityMapNodeData[] = [
            CityMapLayoutUtils.layerNode("spr_map_bg4", speeds[3], mid, viewH, 0.5, 1, b41.w, b41.h, skyScale),
            CityMapLayoutUtils.layerNode("spr_map_bg3", speeds[2], mid, 390, 0.5, 0, b31.w, b31.h, mapScale),
            CityMapLayoutUtils.layerNode("spr_map_bg2", speeds[1], mid, 0, 0.5, 0, b21.w, b21.h, mapScale),
            CityMapLayoutUtils.layerNode("spr_map_bg1", speeds[0], 0, 0, 0, 0, CITY_MAP_W, CITY_MAP_H, mapScale),
            CityMapLayoutUtils.spriteNode("spr_map_bg4_1", "spr_map_bg4", b41.w * 0.5, b41.h * 0.5, 0.5, 0.5, b41.w, b41.h, CityMapLayoutUtils.mapFramePath(4, 1, variant)),
            CityMapLayoutUtils.spriteNode("spr_map_bg3_1", "spr_map_bg3", b31.w * 0.5, b31.h * 0.5, 0.5, 0.5, b31.w, b31.h, CityMapLayoutUtils.mapFramePath(3, 1, variant)),
            CityMapLayoutUtils.spriteNode("spr_map_bg2_1", "spr_map_bg2", b21.w * 0.5, b21.h * 0.5, 0.5, 0.5, b21.w, b21.h, CityMapLayoutUtils.mapFramePath(2, 1, variant)),
            CityMapLayoutUtils.spriteNode("spr_map_bg1_1", "spr_map_bg1", 0, 0, 0, 0, b11.w, b11.h, CityMapLayoutUtils.mapFramePath(1, 1, variant)),
            CityMapLayoutUtils.spriteNode("spr_map_bg1_2", "spr_map_bg1",
            // 右缘跟当前视口走。设计宽 640 只是视口的一种，窄屏不能沿用那一个锚点。
            CityMapLayoutUtils.foregroundPiece2X(viewW, CITY_MAP_W, speeds[0], mapScale), 0, 1, 0, b12.w, b12.h, CityMapLayoutUtils.mapFramePath(1, 2, variant)),
        ];
        const buildings: CitySpotData[] = [];
        const rows = pos && Array.isArray(pos.main) ? pos.main : [];
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (!row || !row.atom) {
                continue;
            }
            buildings.push({
                atom: row.atom,
                label: CityMapLayoutUtils.cityAtomLabel(row.atom),
                parent: CityMapLayoutUtils.parentForZ(row.zorder),
                x: row.x,
                y: row.y,
                scale: 0.9,
                icons: CityMapLayoutUtils.buildingIconCandidates(row.atom),
            });
        }
        const effects: CityEffectSpotData[] = [];
        const effectRows = effect && Array.isArray(effect.maincityeffect) ? effect.maincityeffect : [];
        for (let i = 0; i < effectRows.length; i++) {
            const row = effectRows[i];
            if (!row || !row.parent) {
                continue;
            }
            const kind = (row.type || "anim").toLowerCase();
            const isSpine = kind === "spine";
            effects.push({
                name: row.para || "effect-" + row.idx,
                parent: row.parent,
                x: row.x,
                y: row.y,
                frame: isSpine ? null : CityMapLayoutUtils.effectFramePath(row.para),
                kind: isSpine ? "spine" : "anim",
                spine: isSpine && row.para ? row.para : null,
            });
        }
        // 这 33 个点只留给布局自检。CityMap 不再把它们挂到画面上，避免叠在 ActGroup 上。
        const activities = CityMapLayoutUtils.placeActivities(btn, viewW);
        return {
            viewW,
            viewH,
            mapScale,
            contentW,
            scroll,
            minScroll,
            maxScroll,
            nodes,
            buildings,
            effects,
            activities,
        };
    }

    /** 按名称查找生成的主城节点描述，未找到返回null。 */
    public static findCityNode(layout: CityMapLayout, name: string): CityMapNodeData | null {
        for (let i = 0; i < layout.nodes.length; i++) {
            if (layout.nodes[i].name === name) {
                return layout.nodes[i];
            }
        }
        return null;
    }

    /** 按配置优先级及可用宽度生成活动入口布局，不改变配置原表。 */
    private static placeActivities(btn: MainCityBtnFileData | null, viewW: number): CityActivitySpotData[] {
        const raw = btn && btn.act ? btn.act : {};
        const rows: MainCityActRow[] = [];
        const keys = Object.keys(raw);
        for (let i = 0; i < keys.length; i++) {
            const row = raw[keys[i]];
            if (!row || !row.atom) {
                continue;
            }
            rows.push(row);
        }
        rows.sort((a, b) => a.idx - b.idx);
        const icon = 34;
        const gap = 4;
        const cell = icon + gap;
        const cols = Math.max(1, Math.floor((viewW - 24) / cell));
        const top = 470;
        const spots: CityActivitySpotData[] = [];
        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const col = i % cols;
            const line = Math.floor(i / cols);
            const count = Math.min(cols, rows.length - line * cols);
            const span = count * cell - gap;
            const x0 = -span / 2 + icon / 2;
            spots.push({
                atom: row.atom,
                label: CityMapLayoutUtils.cityAtomLabel(row.atom),
                x: x0 + col * cell,
                y: top - line * cell,
                icons: CityMapLayoutUtils.activityIconCandidates(row.atom, row.path),
            });
        }
        return spots;
    }

    /** 根据旧层级值选择对应地图图层，未知值使用默认前景层。 */
    private static parentForZ(zorder: number): string {
        if (zorder === 1) {
            return "spr_map_bg1_1";
        }
        if (zorder === 3) {
            return "spr_map_bg3";
        }
        if (zorder === 4) {
            return "spr_map_bg4";
        }
        return "spr_map_bg2";
    }

    /** 生成带视差参数的图层描述，供现有主城节点布局读取。 */
    private static layerNode(name: string, ratio: number, ox: number, oy: number, ax: number, ay: number, w: number, h: number, scale: number): CityMapNodeData {
        return {
            name,
            parent: null,
            x: 0,
            y: oy,
            ax,
            ay,
            w,
            h,
            scale,
            parallax: { ratio, ox, oy },
        };
    }

    /** 生成地图贴图节点描述，保持配置的父级、锚点和尺寸。 */
    private static spriteNode(name: string, parent: string, x: number, y: number, ax: number, ay: number, w: number, h: number, frame: string): CityMapNodeData {
        return { name, parent, x, y, ax, ay, w, h, scale: 1, frame };
    }

    /** 提取资源文件的无扩展名部分，供主城配置匹配使用。 */
    private static fileBase(path: string): string {
        const slash = path.lastIndexOf("/");
        const name = slash >= 0 ? path.slice(slash + 1) : path;
        const dot = name.lastIndexOf(".");
        if (dot <= 0) {
            return name;
        }
        return name.slice(0, dot);
    }
}
/**
 * 近景右板要比视口多探出这么多。
 * 树图右缘有大约 18px 的透明缺口，只贴齐视口仍会露出后面的天空和远景。
 */
export const CITY_EDGE_BLEED = 32;
