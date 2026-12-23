/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { GateSnapshot } from "../../../game/config/CityNavigationUtils";

export interface TabState {
    /** 对应 CITY_BAR 的导航标识。 */
    readonly id: string;
    /** 导航文案；固定字图由预制体提供，不从此字段拼装节点。 */
    readonly text: string;
    /** 宿主已经计算的选中／开放／锁定状态。 */
    readonly state: "selected" | "open" | "locked";
    /** 正整数等级门槛；小于等于 1 或缺失时隐藏门槛文字。 */
    readonly lockLevel?: number;
}

export interface CityChromeOpenArgs {
    /** 把实际按钮选择交给主城宿主。 */
    readonly onTab: (id: string) => void;
    /** 把活动、邮件、排行等意图交给主城宿主，不在顶栏开业务窗口。 */
    readonly actions: {
        readonly openActivity: () => void;
        /** 打开独立的超值首充窗口。 */
        readonly openFirstRecharge?: () => void;
        readonly openDailyPurchase?: () => void;
        /** 打开有有效报价的限时礼包。 */
        readonly openTriggerGift?: () => void;
        readonly openHeroAdvice?: () => void;
        readonly openHeroPass?: () => void;
        readonly openAdventureDiary?: () => void;
        readonly openSevenDayLogin?: () => void;
        readonly openSevenDayTarget?: () => void;
        /** 由福利入口打开双月卡窗口。 */
        readonly openMonthCard?: () => void;
        /** 打开独立的月度基金分组。 */
        readonly openMonthFund?: () => void;
        /** 打开商业化壳中的特权页。 */
        readonly openPrivilegeShop?: () => void;
        /** 转交主城世界首领活动入口。 */
        readonly openWorldBoss?: () => void;
        /** 转交活动日打开公会战的意图。 */
        readonly openGuildWar?: () => void;
        /** 打开本服录像馆。 */
        readonly openVideo: () => void;
        readonly openMore: () => void;
        readonly openMail: () => void;
        /** 打开好友、礼物、申请和黑名单。 */
        readonly openFriend?: () => void;
        /** 打开每日和成就的共用窗口。 */
        readonly openQuest?: () => void;
        /** 打开主城的本服和跨服排行榜。 */
        readonly openRanking?: () => void;
        /** 轻点聊天浮标时打开当前区服世界频道。 */
        readonly openChat?: () => void;
    };
}

export interface ICityEffectHandle {
    stop(): void;
}

export interface CityHubOpenArgs {
    /** 建筑入口点击交回主城宿主处理，不在地图中组织业务请求。 */
    onAtom: (atom: string) => void;
    /** 主线入口点击交回主城宿主，沿既有主线页面流程打开。 */
    onMainline: () => void;
    /** 宿主提供当前角色等级及开放条件查询，不复制角色状态。 */
    query: ICityMapQuery;
}

export interface MainCityPosRow {
    idx: number;
    atom: string;
    zorder: number;
    x: number;
    y: number;
}

export interface MainCityPosFileData {
    main?: readonly MainCityPosRow[];
}

export interface MainCityActRow {
    idx: number;
    atom: string;
    path?: string;
    type?: number;
    row?: number;
    col?: number;
}

export interface MainCityBtnFileData {
    act?: {
        [atom: string]: MainCityActRow;
    };
}

export interface MainCityEffectRow {
    idx: number;
    type?: string;
    para?: string;
    parent?: string;
    x: number;
    y: number;
    z?: number;
}

export interface MainCityEffectFileData {
    maincityeffect?: readonly MainCityEffectRow[];
}

export interface CityMapNodeData {
    name: string;
    /** 空表示挂在视差容器上。 */
    parent: string | null;
    x: number;
    y: number;
    ax: number;
    ay: number;
    w: number;
    h: number;
    scale: number;
    /** resources 路径，不含 /spriteFrame。 */
    frame?: string;
    parallax?: {
        ratio: number;
        ox: number;
        oy: number;
    };
}

export interface CitySpotData {
    atom: string;
    label: string;
    /** 建筑位置随此视差层变化，绘制仍归预制体入口层。 */
    parent: string;
    x: number;
    y: number;
    /** 相对入口层的图标比例，独立于背景图的缩放。 */
    scale: number;
    /** 按顺序试，缺图就换下一张。 */
    icons: string[];
}

export interface CityEffectSpotData {
    name: string;
    parent: string;
    x: number;
    y: number;
    /** 动画型首帧路径；spine 型为 null */
    frame: string | null;
    /** anim | spine */
    kind: string;
    /** spine 资源 stem（bundles/resources/spine/<stem>），仅 kind=spine */
    spine: string | null;
}

export interface CityActivitySpotData {
    atom: string;
    label: string;
    /** 画面中心为原点，不跟地图滚动。 */
    x: number;
    y: number;
    icons: string[];
}

export interface CityMapLayout {
    viewW: number;
    viewH: number;
    mapScale: number;
    contentW: number;
    scroll: number;
    minScroll: number;
    maxScroll: number;
    nodes: CityMapNodeData[];
    buildings: CitySpotData[];
    effects: CityEffectSpotData[];
    activities: CityActivitySpotData[];
}

export interface CityAtomRoute {
    panel: string;
    /** tab：走底栏那条 onTab；open：走已有的 openChild / open*。 */
    via: "tab" | "open";
}

export interface ICityMapQuery {
    level(): number;
    openDay(): number;
    db(): GateSnapshot | null;
}

/** 近景到远景。近的跟手更快。 */
export const CITY_PARALLAX_SPEEDS = [1.3, 1, 0.82, 0.63];

/**
 * 脊柱播失败时改播的序列。dx 图集里的光球和 portrait 帧同是 96×90。
 * chuanghu 只有 27×40 的一张附件，没有对应序列。
 * spr-cloud、main-city-effect_6、main-city-effect_15 不在 maincityeffect 表里，不另摆位置。
 */
export const CITY_SPINE_FRAME_FALLBACK: {
    [stem: string]: string;
} = {
    dx: GameAssetPathUtils.cityEffectStem("portrait"),
};
