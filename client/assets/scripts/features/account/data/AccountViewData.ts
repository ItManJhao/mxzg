/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { AccountModel } from "../AccountModel";
import type { RoleController } from "../RoleController";
import type { ServerSelectionController } from "../ServerSelectionController";
import type { RoleProfileView } from "../ui/RoleProfileView";
import type { GameServer } from "./AccountControllerData";
import type { AccountState } from "./AccountModelData";
import type { DecorationTab } from "./AccountUtilityData";

export interface IAccountActions {
    login(account: string): void;

    /** 清除旧会话并在输入框显示新的测试账号。 */
    randomAccount(): void;

    chooseServer?(): void;

    chooseLanguage?(): void;
}

export interface IAccountView {
    bind(actions: IAccountActions): () => void;

    /** 展示账号状态，所选区服不可用时单独禁用开始游戏。 */
    render(state: AccountState, canEnter: boolean): void;

    renderServer?(server: GameServer | null): void;

    /** 打开属于当前登录页的选服窗口。 */
    openServerPicker?(selection: ServerSelectionController): void;

    /** 展示进入游戏时的页面错误。 */
    showNotice(message: string): void;

    prepareAccount?(account: string): void;
}

/** 预制体复用格的渲染输入，图片与文案均已由父窗口投影。 */
export interface RoleChoiceCellData {
    readonly id: number;
    readonly name: string;
    readonly icon: string | readonly string[];
    readonly detail: string;
    readonly status: string;
    readonly dim: boolean;
    readonly selected: boolean;
    readonly tab: DecorationTab;
    readonly star?: number;
    readonly tag?: string;
    readonly condition?: string;
}

/** 由个人空间指定首个页签，切换在同一实例内完成。 */
export interface RolePersonalChoiceArgs {
    /** 进窗定位的外层页签。 */
    readonly mode: DecorationTab;
    /** 当前资料和已使用装饰的权威快照。 */
    readonly account: AccountModel;
    /** 负责装饰资格、使用和激活协议。 */
    readonly role: RoleController;
    /** 离开个人空间并进入充值商城。 */
    readonly openRechargeShop: () => void;
}

/** 应用层注入唯一账号状态与既有操作，不携带凭证或另存角色快照。 */
export interface RoleProfileOpenArgs {
    /** 唯一角色资料来源，打开订阅、关闭退订。 */
    model: AccountModel;
    /** 角色的形象、称号与改名操作入口。 */
    controller: RoleController;
    /** 区服目录显示名，调用方找不到时传同一角色的区服 ID。 */
    serverName: string;
    /** 用户明确点击退出时交回账号服务。 */
    logout: () => void;
    /** 语言偏好由应用保存并重载入口场景。 */
    changeLanguage?: (locale: string) => void;
    /** 复用主城顶栏的充值入口。 */
    openRechargeShop: () => void;
    /** 应用允许调试入口时注入，资料页检测到徽章手势后调用。 */
    onOpenGm?: (owner: RoleProfileView) => void;
}

/** 由角色资料提供的区服名称和账号切换入口。 */
export interface RoleSettingsOpenArgs {
    /** 当前登录角色的区服显示名，目录缺行时可呈现真实区服 ID。 */
    readonly serverName: string;
    /** 用户选择切换账号后调用，沿用账号层的退出流程。 */
    readonly logout: () => void;
    readonly changeLanguage?: (locale: string) => void;
}
