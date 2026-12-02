/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { AccountModel } from "../../account/AccountModel";

/** 由主页提供稳定的挑战目标和子窗导航。 */
export interface RainbowChallengeArgs {
    /** 当前详情绑定的神位 ID，刷新时按此 ID 读取最新占位。 */
    readonly seatId: number;
    /** 当前登录角色的持久 ID，仅用于判断该座是否由本人占有。 */
    readonly roleId: string;
    /** 转交按已选进化次数继续出阵的意图。 */
    readonly prepareFight: (seatId: number, evolution: number) => void;
    /** 打开神位的战报列表。 */
    readonly openHistory: () => void;
    /** 转交竞技场资格入口。 */
    readonly openArena: () => void;
}

/** 一个神位的只读记录，点击后让页面打开共同的回放宿主。 */
export interface RainbowHistoryArgs {
    /** 查询历史时使用的权威座次 ID。 */
    readonly seatId: number;
    /** 点击某一条实际场次后转交给主页。 */
    readonly replay: (battleId: string, stillOpen: () => boolean) => void;
}

/** 应用持有的导航和当前角色身份读取。 */
export interface RainbowViewArgs {
    /** 角色 ID 仅用于本人神位标记，资格及隔离由服务器与认证层处理。 */
    readonly account: AccountModel;
    /** 返回副本大厅并保持底栏选中。 */
    readonly backToHall: () => void;
    /** 打开主城实际竞技场弹窗。 */
    readonly openArena: () => void;
}
