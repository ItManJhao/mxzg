/** 请求、回执与操作契约，供模块逻辑和装配入口共享。 */
import type { AccountSession } from "./AccountRuntimeData";

export interface ISessionStore {
    /** 读取当前浏览器存储中的登录凭证。 */
    read(): AccountSession | null;

    /** 恢复旧凭证时传原令牌，浏览器已保存其他令牌则跳过本次写入。 */
    write(session: AccountSession, expectedToken?: string): void;

    /** 自动失效时只清对应令牌。省略令牌表示用户主动清理。 */
    clear(expectedToken?: string): void;

    /** 读取当前开发入口用于登录页预填的账号名。 */
    readAccount?(): string | null;
    /** 保存生成的游客号或最近成功登录的账号名。 */
    writeAccount?(account: string): void;
    /** 用户主动清除本机会话时一并删除账号提示。 */
    clearAccount?(): void;
}

/** 服务端发放的称号记录，结束时间 -1 为永久、0 为回收、正数为 Unix 秒。 */
export interface OwnedRoleTitleData {
    readonly idx: number;
    readonly endTimeSeconds: number;
}

/** 服务端交付当前角色的装饰资格，个人空间窗口按需显示。 */
export interface RoleDecorationsData {
    /** 服务端当前可用头像 ID，含有效期内的皮肤头像。 */
    readonly headIds: readonly number[];
    /** 已激活的头像框及期限，-1 表示永久。 */
    readonly borders: readonly { readonly id: number; readonly expiresAtSeconds: number }[];
    /** 累计充值，100 单位等于 1 pt。 */
    readonly totalRecharge: number;
    /** 聊天是否展示已满足充值条件的贵重标记。 */
    readonly showPeerage: boolean;
}

export interface GameServer {
    readonly id: string;
    readonly regionId: string;
    readonly regionName: string;
    readonly name: string;
    readonly enabled: boolean;
    /** 尚未收到此个人服的第一次探测结果时为 true，此时不能选择或进入。 */
    readonly checking?: boolean;
    /** 由内网目录登记的个人服地址。省略时由目录所在实例处理登录。 */
    readonly socketUrl?: string;
}
