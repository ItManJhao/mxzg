/** 模块运行入口和协作契约，供模块逻辑和装配入口共享。 */
import type { GameFrame } from "../../../game/protocol/GameProtocolCodecUtils";
import type { RoleProfile } from "./AccountModelData";

/** 本机保存的凭证归属。只有区服目录与游戏地址仍匹配时，才可把凭证发给对应实例。 */
export interface AccountRoute {
    /** 登录时获取清单的可信入口。 */
    readonly directoryUrl: string;
    /** 签发凭证的具体游戏实例地址。 */
    readonly socketUrl: string;
    /** 服务端登录首包确认的区服编号。 */
    readonly serverId: string;
}

export interface AccountSession {
    accessToken: string;
    expiresAt: string;
    account?: string;
    /** 新版凭证记录原始实例；旧版共享服凭证可在受信任的原入口迁移。 */
    route?: AccountRoute;
}

export interface LoginResult {
    session: AccountSession;
    role: RoleProfile;
}

export interface IAccountGateway {
    developmentLogin(account: string, serverId?: string): Promise<LoginResult>;
    currentRole(token: string, route?: AccountRoute): Promise<RoleProfile>;
    /** 核对目录里的区服仍指向会话创建时的地址。 */
    matchesRoute?(route: AccountRoute): boolean;
    /** 取得当前目录的地址，用于把旧共享服凭证升级到明确的实例绑定。 */
    routeFor?(serverId: string): AccountRoute;
    /** 本次连接完整状态，由应用交给模块 onNotify。 */
    initialization?(): GameFrame | null;
    disconnect?(): void;
    assertReady?(token: string): void;
}
