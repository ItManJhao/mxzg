/**
 * 角色操作通道回归。使用真实账号服务和操作通道，将网络回复精确延迟到登录或切页之后，
 * 检查真实账号切换与断线响应的交付行为。
 */
import type { AccountSession, IAccountGateway } from "../assets/scripts/features/account/data/AccountRuntimeData";
import { strict as assert } from "node:assert";
import { mock } from "node:test";
import { sys } from "cc";
import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { AccountApi } from "../assets/scripts/features/account/AccountApi";
import { AccountController } from "../assets/scripts/features/account/AccountController";
import { SessionChanged } from "../assets/scripts/kernel/framework/SessionChanged";
import type { GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { SocketFailure, type GlobalSocket } from "../assets/scripts/kernel/network/GlobalSocket";
import { Protocol, type RoleOperationProtocol } from "../assets/scripts/game/protocol/Protocol";

/** 明确控制发包和解锁时机，避免按毫秒等待猜测并发次序。 */
function gate(): { wait: Promise<void>; open: () => void } {
    let open!: () => void;
    const wait = new Promise<void>(resolve => { open = resolve; });
    return { wait, open };
}

/** 收到的成功帧已经过传输解码，此处只关心回执交付给谁。 */
function success(name: RoleOperationProtocol, body: unknown): GameFrame {
    return { version: 1, kind: "response", name, ok: true, id: "test", body };
}

/** 两次登录可得相同令牌；切换测试必须依赖真实登录轮次隔离。 */
function fixture() {
    const model = new AccountModel();
    const service = new AccountController(model, {
        developmentLogin: async (account, serverId) => ({
            session: { accessToken: "same-test-token", expiresAt: "2099-01-01T00:00:00Z" },
            role: { id: account, serverId, nickname: account, level: 1, gold: 0, diamonds: 0 },
        }),
        currentRole: async () => { throw new Error("测试用独立登录切换角色"); },
    }, { read: () => null, write: () => {}, clear: () => {} });
    const sent: RoleOperationProtocol[] = [];
    const socket = {
        requestFrame: async (_token: string, name: RoleOperationProtocol, _body: unknown): Promise<GameFrame> => {
            sent.push(name);
            return success(name, { found: false });
        },
    };
    const ops = new AccountOperations(service, socket as unknown as GlobalSocket);
    return { model, service, sent, ops, socket };
}

/** 回包晚于换号或同账号重新登录时，由账号层终止原请求。 */
async function filtersLateCompletion(kind: "success" | "reject", account: string): Promise<void> {
    const { service, model, ops, socket } = fixture();
    assert(await service.login("alpha", "world-1"));
    const issued = gate();
    const answer = gate();
    socket.requestFrame = async (_token, name) => {
        issued.open();
        await answer.wait;
        if (kind === "reject") {
            throw new SocketFailure("UNAUTHENTICATED");
        }
        return success(name, { roleId: "alpha" });
    };
    const pending = ops.request(Protocol.HERO_FIRST_SUMMON, {});
    await issued.wait;
    assert(await service.login(account, "world-1"));
    answer.open();
    await assert.rejects(pending, SessionChanged);
    assert.equal(model.snapshot.role?.id, account);
    assert(service.hasSession);
}

/** 业务合法拒绝应保留具体错误；跨角色回执由真实二进制连接专项覆盖。 */
async function deliversBusinessFailure(): Promise<void> {
    const { service, ops, socket } = fixture();
    assert(await service.login("alpha", "world-1"));
    const failure = new SocketFailure("SUMMON_CAPACITY_FULL");
    socket.requestFrame = async () => { throw failure; };
    await assert.rejects(ops.request(Protocol.HERO_FIRST_SUMMON, {}),
        (error: unknown) => error === failure);
}

/** 迟到的通知处理在同一登录可交付；重新登录同一账号或销毁场景时，成功和失败均结束。 */
async function checksEventDelivery(): Promise<void> {
    for (const change of ["none", "relogin", "dispose"] as const) {
        for (const reject of [true, false]) {
            const { service } = fixture();
            assert(await service.login("alpha", "world-1"));
            const pending = gate();
            const delivered: string[] = [];
            const work = service.deliverWhileCurrent(async () => {
                await pending.wait;
                if (reject) {
                    throw new Error("通知等待失败");
                }
                return "success";
            }, value => delivered.push(value), () => delivered.push("failure"));
            if (change === "relogin") {
                await service.login("beta", "world-1");
                await service.login("alpha", "world-1");
            } else if (change === "dispose") {
                service.dispose();
                assert.equal(await service.restore(), false);
                assert.equal(await service.login("beta", "world-1"), false);
            }
            pending.open();
            await work;
            assert.deepEqual(delivered, change === "none" ? [reject ? "failure" : "success"] : []);
        }
    }
}

/** 首包被拒绝时不保存或发布角色，网络中断仍可用原凭证重试，订阅者重入退出也不能复活原登录。 */
async function requiresAcceptedInitialState(): Promise<void> {
    const model = new AccountModel();
    const role = { id: "alpha", serverId: "world-1", nickname: "alpha", level: 1, gold: 0, diamonds: 0 };
    const session: AccountSession = { accessToken: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z", account: "alpha" };
    const stored: { session: AccountSession | null; writes: number } = { session: null, writes: 0 };
    let offline = false;
    const api: IAccountGateway = {
        developmentLogin: async () => ({ session, role }),
        currentRole: async () => {
            if (offline) {
                throw new SocketFailure("DISCONNECTED");
            }
            return role;
        },
        initialization: () => ({ version: 1, kind: "response", name: Protocol.SESSION_AUTHENTICATE, ok: true, body: {} }),
    };
    const service = new AccountController(model, api, {
        read: () => stored.session,
        write: value => {
            stored.session = value;
            stored.writes++;
        },
        clear: () => { stored.session = null; },
    });
    let published = 0;
    const stop = model.subscribe(state => {
        if (state.role) {
            published++;
        }
    });
    try {
        service.onInitialized = () => { throw new Error("首包校验失败"); };
        assert.equal(await service.login("alpha"), false);
        assert.equal(service.hasSession, false);
        assert.equal(model.snapshot.role, null);
        assert.match(model.snapshot.error, /首包校验失败/);
        assert.equal(stored.session, null);
        assert.equal(stored.writes, 0);
        assert.equal(published, 0);

        stored.session = session;
        offline = true;
        assert.equal(await service.restore(), false);
        assert.equal(stored.session, session, "临时断线应保留已保存的凭证");
        offline = false;
        assert.equal(await service.restore(), false);
        assert.equal(service.hasSession, false);
        assert.equal(stored.session, null, "首包内容被拒绝，下一次冷启动不应自动接纳该凭证");
        assert.equal(published, 0);

        stored.session = session;
        service.onInitialized = null;
        assert(await service.restore(), "已恢复的网络和正确资料应允许重试登录");
        assert.equal(published, 1);
        const stopOnLogin = model.subscribe(state => {
            if (state.role) {
                service.logout();
            }
        });
        try {
            assert.equal(await service.login("alpha"), false);
            assert.equal(service.hasSession, false);
            assert.equal(stored.session, null, "订阅者退出后不能写回刚结束的登录");
        } finally {
            stopOnLogin();
        }
    } finally {
        stop();
        service.dispose();
    }
}

/** 模拟同源两个页面共用的持久记录，删除或刷新会话时核对记录原来的令牌。 */
function sharedAccountStorage() {
    let session: AccountSession | null = null;
    let account = "";
    return {
        read: (): AccountSession | null => session,
        write(value: AccountSession, expectedToken?: string): void {
            if (expectedToken === undefined || session?.accessToken === expectedToken) {
                session = value;
            }
        },
        clear(expectedToken?: string): void {
            if (expectedToken === undefined || session?.accessToken === expectedToken) {
                session = null;
            }
        },
        readAccount: (): string => account,
        writeAccount: (value: string): void => { account = value; },
        clearAccount: (): void => { account = ""; },
    };
}

/** 令牌失效和刷新页面后只预填账号，手动退出才清除预填记录。 */
async function remembersAccountAfterExpiration(): Promise<void> {
    const storage = sharedAccountStorage();
    const staleSession: AccountSession = { accessToken: "a".repeat(43), expiresAt: "2000-01-01T00:00:00Z" };
    const role = { id: "alpha", serverId: "world-1", nickname: "测试角色", level: 1, gold: 0, diamonds: 0 };
    let attempts = 0;
    const api: IAccountGateway = {
        developmentLogin: async () => {
            attempts++;
            return { session: { ...staleSession, expiresAt: "2099-01-01T00:00:00Z" }, role };
        },
        currentRole: async () => { throw new SocketFailure("UNAUTHENTICATED"); },
    };
    const makeController = () => new AccountController(new AccountModel(), api, storage);
    const first = makeController();
    assert(await first.login(" Alpha ", role.serverId));
    assert.equal(storage.readAccount(), "alpha");
    first.dispose();

    storage.write({ ...storage.read()!, expiresAt: staleSession.expiresAt });
    const expiredPage = makeController();
    assert.equal(await expiredPage.restore(), false);
    assert.equal(expiredPage.hasSession, false);
    assert.equal(expiredPage.currentRole, null);
    assert.equal(expiredPage.accountName, "alpha");
    assert.equal(storage.read(), null);
    expiredPage.dispose();

    const reloadedPage = makeController();
    assert.equal(await reloadedPage.restore(), false);
    assert.equal(reloadedPage.accountName, "alpha", "冷启动无凭证时仍须预填上次成功登录的账号");
    assert.equal(attempts, 1, "账号提示不是授权，不自动重新登录");
    reloadedPage.logout();
    assert.equal(reloadedPage.accountName, "");
    assert.equal(storage.readAccount(), "");
    reloadedPage.dispose();
}

/** 旧页面收到身份拒绝，或其旧凭证在等待恢复时被拒绝，均不能删掉另一页面保存的新凭证。 */
async function protectsOtherTabsSession(): Promise<void> {
    for (const mode of ["kick", "restore", "restore-success"] as const) {
        const storage = sharedAccountStorage();
        const oldSession: AccountSession = { accessToken: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z" };
        const newSession: AccountSession = { ...oldSession, accessToken: "b".repeat(43) };
        const role = { id: "alpha", serverId: "world-1", nickname: "测试角色", level: 1, gold: 0, diamonds: 0 };
        const restoreCalled = gate();
        const rejectRestore = gate();
        const first = new AccountController(new AccountModel(), {
            developmentLogin: async () => ({ session: oldSession, role }),
            currentRole: async () => {
                restoreCalled.open();
                await rejectRestore.wait;
                if (mode === "restore") {
                    throw new SocketFailure("UNAUTHENTICATED");
                }
                return role;
            },
        }, storage);
        const latest = new AccountController(new AccountModel(), {
            developmentLogin: async () => ({ session: newSession, role }),
            currentRole: async () => role,
        }, storage);
        try {
            assert(await first.login("alpha", role.serverId));
            const restore = mode === "kick" ? null : first.restore();
            if (restore) {
                await restoreCalled.wait;
            }
            assert(await latest.login("alpha", role.serverId));
            if (restore) {
                rejectRestore.open();
                assert.equal(await restore, mode === "restore-success");
            } else {
                first.rejectSession(oldSession.accessToken, "账号已在其他连接登录，请重新登录");
            }
            assert.equal(first.hasSession, mode === "restore-success");
            assert.equal(storage.read()?.accessToken, newSession.accessToken);
            assert.equal(storage.readAccount(), "alpha");
        } finally {
            rejectRestore.open();
            first.dispose();
            latest.dispose();
        }
    }
}

/** 新标签页可用同一持久令牌重新鉴权，旧标签页被接管时不能清掉共用的凭证。 */
async function preservesCacheWhenSameTokenMovesToNewTab(): Promise<void> {
    const storage = sharedAccountStorage();
    const session: AccountSession = { accessToken: "a".repeat(43), expiresAt: "2099-01-01T00:00:00Z" };
    const role = { id: "alpha", serverId: "world-1", nickname: "测试角色", level: 1, gold: 0, diamonds: 0 };
    const api: IAccountGateway = {
        developmentLogin: async () => ({ session, role }),
        currentRole: async () => role,
    };
    const previous = new AccountController(new AccountModel(), api, storage);
    const next = new AccountController(new AccountModel(), api, storage);
    try {
        assert(await previous.login("alpha", role.serverId));
        previous.rejectSession(session.accessToken, "账号已在其他连接登录，请重新登录", "SESSION_REPLACED");
        assert.equal(previous.hasSession, false);
        assert.equal(storage.read()?.accessToken, session.accessToken, "顶号通知可能先于新标签页收到鉴权首包");
        assert(await next.restore());
        assert.equal(next.currentRole?.id, role.id);
    } finally {
        previous.dispose();
        next.dispose();
    }
}

/** 用真实账号装配读写同源存储，只替换 Cocos 存储实现及登录鉴权回包。 */
async function checksCompositionPersistence(): Promise<void> {
    const directory = "wss://shared.test/api/v1/game/socket";
    const serverId = "local-1";
    const previousStorage = Object.getOwnPropertyDescriptor(sys, "localStorage");
    const values = new Map<string, string>();
    Object.defineProperty(sys, "localStorage", {
        configurable: true,
        value: {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => { values.set(key, value); },
            removeItem: (key: string) => { values.delete(key); },
        },
    });
    /** 测试账号与区服固定，后续换号凭证会带来不同的权威角色。 */
    const role = (account: string) => ({ id: account, serverId, nickname: "测试角色", level: 1, gold: 0, diamonds: 0 });
    const previousToken = "a".repeat(43);
    const nextToken = "b".repeat(43);
    const gatewayLogin = mock.method(AccountApi.prototype, "developmentLogin", async (account: string) => ({
        session: {
            accessToken: account === "alpha" ? previousToken : nextToken,
            expiresAt: "2099-01-01T00:00:00Z",
            route: { directoryUrl: directory, socketUrl: directory, serverId },
        },
        role: role(account),
    }));
    const gatewayRestore = mock.method(AccountApi.prototype, "currentRole", async (token: string) =>
        role(token === previousToken ? "alpha" : "beta"));
    const controllers: AccountController[] = [];
    /** 每次装配代表一个新页面，只有持久存储跨页面保留。 */
    const page = async () => {
        const { controller } = await AccountComposition.create(directory);
        controllers.push(controller);
        return controller;
    };
    try {
        const first = await page();
        assert(await first.login("alpha", serverId));
        const next = await page();
        assert(await next.login("beta", serverId));
        first.rejectSession(previousToken, "登录已失效，请重新登录", "UNAUTHENTICATED");

        const reloaded = await page();
        assert(await reloaded.restore(), "旧页面的失效消息不能删除真实持久存储中的新凭证");
        assert.equal(reloaded.currentRole?.id, "beta");
        assert.equal(reloaded.accountName, "beta");
        reloaded.rejectSession(nextToken, "登录已失效，请重新登录", "UNAUTHENTICATED");
        const withHint = await page();
        assert.equal(await withHint.restore(), false, "仅缓存账号名时不能建立授权会话");
        assert.equal(withHint.accountName, "beta");
        assert.equal(gatewayRestore.mock.callCount(), 1);
        withHint.logout();
        assert.equal((await page()).accountName, "");
    } finally {
        for (const controller of controllers) {
            controller.dispose();
        }
        gatewayLogin.mock.restore();
        gatewayRestore.mock.restore();
        if (previousStorage) {
            Object.defineProperty(sys, "localStorage", previousStorage);
        } else {
            Reflect.deleteProperty(sys, "localStorage");
        }
    }
}

/** 顺序执行账号交付检查，每例都有独立账号状态。 */
async function main(): Promise<void> {
    await requiresAcceptedInitialState();
    await remembersAccountAfterExpiration();
    await protectsOtherTabsSession();
    await preservesCacheWhenSameTokenMovesToNewTab();
    await checksCompositionPersistence();
    for (const account of ["alpha", "beta"]) {
        await filtersLateCompletion("success", account);
        await filtersLateCompletion("reject", account);
    }
    await deliversBusinessFailure();
    await checksEventDelivery();
    console.log("角色操作：账号预填、凭证缓存、标签页接管、换号、迟到回包和账号归属通过");
}

// 未兑现的 Promise 不会自行维持 Node 进程；阻断后续阶段的回归也必须以失败结束。
const deadline = setTimeout(() => { console.error("角色操作检查未完成"); process.exit(1); }, 8000);
void main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => clearTimeout(deadline));
