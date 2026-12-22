/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { DailyDungeonKind } from "../../../game/protocol/Protocol";
import type { AccountModel } from "../../account/AccountModel";
import type { DailyDungeonItem } from "./DungeonModelData";
import type { SpriteFrame } from "cc";

/** 一张已按当前角色等级装配的大厅卡；后续开放横幅没有副本入口。 */
export interface DungeonHallCardData {
    readonly art: SpriteFrame;
    readonly titleKey?: string;
    readonly description: string;
    readonly lockText: string;
    /** 支持提醒的已开放入口路径；其他卡片及预告均不订阅。 */
    readonly reminderPath?: string;
    readonly rewards: readonly { readonly item_type: number; readonly item_num: number }[];
}

/** 当前主城提供的角色快照和已接通玩法入口。 */
export interface DungeonHallArgs {
    readonly account: AccountModel;
    /** 日常副本入口打开共用关卡页，默认展示金币。 */
    readonly openDailyDungeon: () => void;
    /** 永恒梦境入口打开独立进度与挑战页。 */
    readonly openDreamland: () => void;
    /** 勇者试炼入口请求本日试炼进度，并按服务器状态打开难度窗或地图。 */
    readonly openTrial: () => void;
    /** 彩虹圣殿入口打开当前区服实时神位。 */
    readonly openRainbow: () => void;
    /** 按本服开放表进入月神庇护所。 */
    readonly openShelter: () => void;
}

/** 当前列表条目的服务端状态经过页面投影后用于绘制，回调由页面处理。 */
export interface GoldDungeonStageDisplay {
    readonly title: string;
    readonly ribbon: number;
    readonly unlocked: boolean;
    readonly cleared: boolean;
    readonly canChallenge: boolean;
    readonly condition: string;
    readonly action: string;
    readonly price: number;
    readonly affordable: boolean;
    readonly rewards: readonly DailyDungeonItem[];
}

/** 主城导航交付返回动作，页面自身不保存页面栈。 */
export interface GoldDungeonArgs {
    /** 当前角色等级供已锁关卡显示对应的旧提示。 */
    readonly account: AccountModel;
    readonly backToHall: () => void;
    readonly initialKind?: DailyDungeonKind;
}
