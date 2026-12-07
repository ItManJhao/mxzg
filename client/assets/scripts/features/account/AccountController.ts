/**
 * 账号会话服务：统一登录、恢复、失效和退出。
 * 本机开发账号名用于登录页预填，令牌仍由服务端校验。
 */
import type { ISessionStore } from "./data/AccountControllerData";
import type { RoleProfile } from "./data/AccountModelData";
import type { AccountSession, IAccountGateway, LoginResult } from "./data/AccountRuntimeData";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import type { GameFrame } from "../../game/protocol/GameProtocolCodecUtils";
import { SessionChanged } from "../../kernel/framework/SessionChanged";
import { AccountModel } from "./AccountModel";
import { AccountApi } from "./AccountApi";
import { SocketFailure } from "../../kernel/network/GlobalSocket";

const DEVELOPMENT_ACCOUNT_PATTERN = /^[a-z0-9_-]{3,32}$/;

export class AccountController {
    /** 应用安装的统一状态交付口，接纳身份与资产提交处于同一通知批次。 */
    onInitialized: ((frame: GameFrame) => void) | null = null;
    /** 每次登录、恢复或退出时递增，区分同一账号的不同登录过程。 */
    private operation = 0;
    /** 场景退出后停止受理登录、恢复和迟到的操作，保留持久凭证供下次启动。 */
    private disposed = false;
    /** 已接纳的登录凭证，退出或失效时清空。 */
    private session: AccountSession | null = null;
    /** 当前页可预填的开发账号名，主动清除本机会话时置空。 */
    private rememberedAccount = "";

    /**
     * 初始化本次应用的账号会话和登录页预填。
     * @param model 持有已同步的角色与登录状态。
     * @param api 校验登录、恢复和业务调用的账号通道。
     * @param store 保存当前开发入口的凭证和最近账号。
     * @param now 返回用于本地检查令牌有效期的 Unix 毫秒。
     */
    constructor(private readonly model: AccountModel, private readonly api: IAccountGateway,
        private readonly store: ISessionStore, private readonly now: () => number = Date.now) {
        this.safely(() => {
            const account = this.store.readAccount?.();
            if (account && DEVELOPMENT_ACCOUNT_PATTERN.test(account)) {
                this.rememberedAccount = account;
            }
        });
    }

    /** 以可恢复凭证或本机账号预填，首次使用或主动退出后直接保存一个开发游客号。 */
    public initializeDevelopmentAccount(): string {
        const session = this.readRestorableSession();
        if (session && Date.parse(session.expiresAt) > this.now()) {
            this.rememberAccount(session.account, true);
        } else if (!this.rememberedAccount) {
            this.rememberAccount(AccountController.generateGuestAccount(), false);
        }
        return this.accountName;
    }

    /** 返回实际登录账号或最近使用的账号名，供登录页预填。 */
    get accountName(): string {
        return this.session?.account || this.rememberedAccount;
    }

    /** 当前是否持有登录凭证，角色资料仍可能在恢复中。 */
    get hasSession(): boolean {
        return !!this.session;
    }

    /** 返回同步完成的角色资料；等待登录或退出后返回 null。 */
    public get currentRole(): Readonly<RoleProfile> | null {
        const state = this.model.snapshot;
        return this.disposed || state.busy ? null : state.role;
    }

    /** 通知或业务回执须属于当前已就绪角色，缺少归属或不匹配时整笔拒绝交付。 */
    public requireRoleOwner(roleId: unknown): void {
        const role = this.currentRole;
        if (!role || role.id !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("login.failure.roleOwner"));
        }
    }

    /** 共享服沿用既有持久键；个人服按实例地址和区服隔离同号角色的待确认操作。 */
    public openRoleJournal<T>(journal: { forRole(serverKey: string, roleId: string): Promise<T> }): Promise<T> {
        const role = this.currentRole;
        if (!role?.serverId) {
            return Promise.reject(new SessionChanged());
        }
        const route = this.session?.route;
        const serverKey = route && route.socketUrl !== route.directoryUrl
            ? JSON.stringify([route.socketUrl, role.serverId])
            : role.serverId;
        return journal.forRole(serverKey, role.id);
    }

    /** 进入所选账号和区服，仅在账号、区服及其当前连接地址一致时复用角色。 */
    public async enterServer(account: string, serverId: string | undefined, entered: () => void): Promise<void> {
        if (this.disposed) {
            return;
        }
        const role = this.currentRole;
        const requestedAccount = account.trim().toLowerCase() || this.accountName;
        const route = this.session?.route;
        if (role && requestedAccount === this.accountName && (!serverId || (role.serverId || "local-1") === serverId)
            && (!route || this.api.matchesRoute?.(route) !== false)) {
            entered();
            return;
        }
        const login = this.login(requestedAccount, serverId);
        const operation = this.operation;
        if (await login && operation === this.operation) {
            entered();
        }
    }

    /** 清理旧传输后开始显式登录。仅当首包与角色状态共同提交且仍为本次登录时返回成功。 */
    async login(account: string, serverId?: string): Promise<boolean> {
        if (this.disposed) {
            return false;
        }
        const normalized = account.trim().toLowerCase();
        const operation = ++this.operation;
        // 显式登录失败后保留登录页，不能恢复刚退出的账号。
        this.session = null;
        this.api.disconnect?.();
        this.safely(() => this.store.clear());
        if (!DEVELOPMENT_ACCOUNT_PATTERN.test(normalized)) {
            this.model.replace({ busy: false, role: null, error: GlobalI18n.instance.t("login.account.invalid") });
            return false;
        }
        this.model.replace({ busy: true, role: null, error: "" });
        try {
            const result = await this.api.developmentLogin(normalized, serverId);
            if (operation !== this.operation) return false;
            return this.accept({ ...result, session: { ...result.session, account: normalized } }, operation);
        } catch (error) {
            return this.fail(operation, error);
        }
    }

    /** 恢复签发实例的凭证；临时失败可重试，失效时仍可预填缓存的开发账号名。 */
    async restore(): Promise<boolean> {
        if (this.disposed) {
            return false;
        }
        const operation = ++this.operation;
        let session = this.readRestorableSession();
        if (!session) {
            this.invalidate("");
            return false;
        }
        if (Date.parse(session.expiresAt) <= this.now()) {
            this.expire(session.accessToken);
            return false;
        }
        this.rememberAccount(session.account, true);
        this.model.replace({ busy: true, role: null, error: "" });
        try {
            const role = await this.api.currentRole(session.accessToken, session.route);
            if (operation !== this.operation) return false;
            if (!session.route && role.serverId && this.api.routeFor) {
                const route = this.api.routeFor(role.serverId);
                if (route.socketUrl !== route.directoryUrl) {
                    throw new SocketFailure("UNAUTHENTICATED", GlobalI18n.instance.t("login.failure.migrated"));
                }
                session = { ...session, route };
            }
            return this.accept({ session, role }, operation, session.accessToken);
        } catch (error) {
            if (operation !== this.operation) return false;
            if (this.isUnauthorized(error)) {
                this.session = null;
                if (error.code !== "SESSION_REPLACED") {
                    const rejectedToken = session.accessToken;
                    this.safely(() => this.store.clear(rejectedToken));
                }
            }
            return this.fail(operation, error);
        }
    }

    /** 主动退出时清除本机会话和账号提示。 */
    logout(): void {
        if (this.disposed) {
            return;
        }
        this.rememberedAccount = "";
        this.safely(() => this.store.clear());
        this.safely(() => this.store.clearAccount?.());
        this.invalidate("");
    }

    /** 退出旧账号并作废其在途操作，生成并立即保存不同于原账号的新游客号。 */
    public randomizeAccount(): string {
        if (this.disposed) {
            return this.accountName;
        }
        const previous = this.accountName;
        this.logout();
        const account = AccountController.generateGuestAccount(previous);
        this.rememberAccount(account, false);
        return account;
    }

    /** 场景退出时结束本次登录及连接，保留已保存的凭证供下次启动恢复。 */
    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.operation++;
        this.session = null;
        this.onInitialized = null;
        this.api.disconnect?.();
    }

    /** 结束当前被拒连接。顶号可能由另一个页面使用同一有效令牌恢复，不能删除其缓存。 */
    rejectSession(token: string, message: string, code = "UNAUTHENTICATED"): void {
        if (this.session?.accessToken !== token) return;
        this.invalidate(GlobalI18n.instance.text("login.failure." + code) ?? message, code === "SESSION_REPLACED" ? undefined : token);
    }

    /** 结束本页会话；有明确失效的令牌时，再清除浏览器中的对应记录。 */
    private invalidate(error: string, rejectedToken?: string): void {
        this.operation++;
        this.session = null;
        this.api.disconnect?.();
        if (rejectedToken) {
            this.safely(() => this.store.clear(rejectedToken));
        }
        this.model.replace({ busy: false, role: null, error });
    }

    /** 认证并隔离旧回包；多步操作在每次追加发送前可再次确认发起时的会话。 */
    async authenticated<T>(request: (token: string, ensureCurrent: () => void) => Promise<T>): Promise<T> {
        const session = this.session;
        const operation = this.operation;
        if (!session || !this.currentRole) {
            throw new SessionChanged();
        }
        if (Date.parse(session.expiresAt) <= this.now()) {
            this.expire(session.accessToken);
            throw new SocketFailure("UNAUTHENTICATED", GlobalI18n.instance.t("login.failure.UNAUTHENTICATED"));
        }
        const current = () => operation === this.operation && session === this.session;
        try {
            this.api.assertReady?.(session.accessToken);
            const value = await request(session.accessToken, () => {
                if (!current()) {
                    throw new SessionChanged();
                }
            });
            if (!current()) throw new SessionChanged();
            if (Date.parse(session.expiresAt) <= this.now()) {
                throw new SocketFailure("UNAUTHENTICATED", GlobalI18n.instance.t("login.failure.UNAUTHENTICATED"));
            }
            return value;
        } catch (error) {
            // 切号期间才返回的鉴权错误只能结束原操作。
            if (!current()) throw new SessionChanged();
            if (this.isUnauthorized(error)) {
                if (error.code === "SESSION_REPLACED") {
                    this.invalidate(error.message);
                } else {
                    this.expire(session.accessToken);
                }
            }
            throw error;
        }
    }

    /**
     * 应用层统一交付业务请求：只向发起请求的当前身份交付成功或失败。
     * 换号、退出或身份失效后两种结果均静默结束，不让模块恢复旧请求状态；
     * 普通断网仍交付失败，模块可保留原幂等请求。关窗不改变身份，不取消交付。
     */
    async deliverAuthenticated<T>(request: (token: string) => Promise<T>,
        received: (value: T) => void, failed: (error: unknown) => void): Promise<void> {
        return this.deliverWhileCurrent(() => this.authenticated(request), received, failed);
    }

    /** 将成功或失败交给启动这项工作的登录会话；同角色断线恢复仍可完成已收到的通知。 */
    public async deliverWhileCurrent<T>(
        task: () => Promise<T>,
        received: (value: T) => void,
        failed: (error: unknown) => void,
    ): Promise<void> {
        if (this.disposed) {
            return;
        }
        const operation = this.operation;
        const session = this.session;
        const current = () => operation === this.operation && session === this.session;
        try {
            const value = await task();
            if (current()) {
                received(value);
            }
        } catch (error) {
            if (current()) {
                failed(error);
            }
        }
    }

    /** 长连接身份失效语义，网络超时不触发账号清理。 */
    private isUnauthorized(error: unknown): error is SocketFailure {
        return error instanceof SocketFailure && error.unauthorized;
    }

    /** 已过期的令牌仅从所属会话清除，登录页保留最近成功登录的账号。 */
    private expire(token: string): void {
        this.invalidate(GlobalI18n.instance.t("login.failure.UNAUTHENTICATED"), token);
    }

    /** 存储损坏或不可访问时没有可用于恢复的凭证。 */
    private readRestorableSession(): AccountSession | null {
        try {
            const session = this.session ?? this.store.read();
            return session ? AccountApi.readSession(session) : null;
        } catch {
            return null;
        }
    }

    /** 保存开发账号提示；恢复时避免覆盖已有合法记录。 */
    private rememberAccount(account: string | undefined, restoring: boolean): void {
        if (!account) {
            return;
        }
        this.rememberedAccount = account;
        this.safely(() => {
            if (!restoring || !DEVELOPMENT_ACCOUNT_PATTERN.test(this.store.readAccount?.() ?? "")) {
                this.store.writeAccount?.(account);
            }
        });
    }

    /** 优先使用系统随机源；旧预览环境生成的账号名也只用于区分测试角色。 */
    private static generateGuestAccount(previous = ""): string {
        const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
        let samples: Uint16Array | undefined;
        try {
            samples = globalThis.crypto?.getRandomValues(new Uint16Array(8));
        } catch {
            // 原生预览未提供可用的 Web Crypto 时仍允许测试登录。
        }
        samples ??= Uint16Array.from({ length: 8 }, () => Math.floor(Math.random() * 65536));
        const characters = Array.from(samples, value => alphabet[value % alphabet.length]);
        if (`guest_${characters.join("")}` === previous) {
            characters[7] = alphabet[(samples[7] + 1) % alphabet.length];
        }
        return `guest_${characters.join("")}`;
    }

    /** 首包和模块数据在同一批次提交；恢复时只更新仍为原令牌的持久记录。 */
    private accept(result: LoginResult, operation: number, restoredToken?: string): boolean {
        GlobalEvent.batchNotifications(() => {
            try {
                // 各模块提交首包时需要当前角色，订阅者在批次结束后才能看到最终结果。
                this.session = result.session;
                this.model.replace({ busy: false, role: result.role, error: "" });
                const frame = this.api.initialization?.();
                if (frame) {
                    this.onInitialized?.(frame);
                }
                if (operation === this.operation) {
                    this.rememberAccount(result.session.account, restoredToken !== undefined);
                    this.safely(() => this.store.write(result.session, restoredToken));
                }
            } catch (error) {
                if (operation === this.operation) {
                    this.session = null;
                    if (restoredToken) {
                        this.safely(() => this.store.clear(restoredToken));
                    }
                    this.fail(operation, error);
                }
            }
        });
        // 订阅者可以在收到完整首包时立即退出或开始另一次登录。
        return operation === this.operation && this.session === result.session;
    }

    /** 仅当前登录失败可结束传输；保留可恢复凭证，但不在登录页后台自动重连。 */
    private fail(operation: number, error: unknown): false {
        if (operation === this.operation) {
            this.api.disconnect?.();
            this.model.replace({
                busy: false, role: null,
                error: this.loginFailure(error)
            });
        }
        return false;
    }

    /** 登录使用与连接原因匹配的启动文案，语种未就绪时保留既有反馈。 */
    private loginFailure(error: unknown): string {
        const i18n = GlobalI18n.instance;
        if (error instanceof SocketFailure) {
            const message = i18n.text("login.failure." + error.code);
            if (message) {
                return message;
            }
            if (error.interrupted) {
                return i18n.text("login.failure.connection") ?? error.message;
            }
        }
        return error instanceof Error ? error.message : i18n.t("login.failure.generic");
    }

    /** 本地存储不可用时仍保留已接纳的在线状态。 */
    private safely(action: () => void): void {
        try {
            action();
        } catch { /* Storage denial must not discard a valid live session. */
        }
    }
}
