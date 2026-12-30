/** 会话装配：创建统一账号Model、WS连接、选服与凭证服务；接纳连接前校验角色及冒险点。
 * 不打开页面、不建立模块副本，不以普通库存补齐旧快照缺失的冒险点。 */
import { MainChapterModel } from "../../features/battle/MainChapterModel";
import {sys} from "cc";
import {PREVIEW} from "cc/env";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { AccountApi } from "../../features/account/AccountApi";
import {AccountModel} from "../../features/account/AccountModel";
import {AccountController} from "../../features/account/AccountController";
import {ServerSelectionController} from "../../features/account/ServerSelectionController";
import { BagItemDataUtils } from "../../features/bag/utils/BagItemDataUtils";
import { GAME_SOCKET_PROTOCOL } from "../protocol/GameProtocolCodecUtils";
import type { GameFrame } from "../protocol/GameProtocolCodecUtils";
import { GameProtocolLogUtils } from "../protocol/GameProtocolLogUtils";
import {GlobalSocket} from "../../kernel/network/GlobalSocket";
import { Protocol } from "../protocol/Protocol";
import { IsolatedSocketPreviewUtils } from "./IsolatedSocketPreviewUtils";
import { MAIN_SOCKET_OPTIONS } from "./MainSocketOptionsUtils";

/** 开发令牌继续使用旧存储键，兼容已保存的会话。 */
const SESSION_KEY = "mxzg.remake.developmentSession";

/** 开发账号名按当前目录入口隔离，令牌失效时可独立保留。 */
const ACCOUNT_HINT_PREFIX = "mxzg.remake.lastDevelopmentAccount:";

/** 同一次应用启动共用的账号、连接与选服服务。 */
export interface ApplicationAccount {
    /** 当前登录与角色状态，供页面订阅和模块装配使用。 */
    model: AccountModel;
    /** 本次应用的唯一游戏连接。 */
    socket: GlobalSocket;
    /** 负责凭证、登录和会话有效性判断。 */
    controller: AccountController;
    /** 查询可用区服并记住选择。 */
    servers: ServerSelectionController;
    /** 当前环境的持久存储命名空间，用于恢复同一角色的原操作。 */
    storageNamespace: string;
}

export class AccountComposition {
    private constructor() {
    }

    /** 装配固定目录、按区服路由的游戏连接及会话存储；接纳连接前校验角色快照。 */
    public static async create(socketUrl: string): Promise<ApplicationAccount> {
        const model = new AccountModel();
        const connection = await IsolatedSocketPreviewUtils.isolatedSocketPreview(socketUrl, sys.localStorage);

        const socket = new GlobalSocket(connection.socketUrl, {
            ...MAIN_SOCKET_OPTIONS,
            // 与服务端单连接接收窗口一致，包含登录、鉴权和心跳。
            requestsPerSecond: 32,
            create: url => new WebSocket(url, GAME_SOCKET_PROTOCOL),
            clock: GlobalClock.instance,
            onReceive: PREVIEW ? frame => {
                const message = GameProtocolLogUtils.formatServerFrame(frame);
                if (message) GlobalLog.shared.classified("APP", "debug", "WS接收", message);
            } : undefined,
            validateSnapshot: value => {
                if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("恢复数据无效");
                const snapshot = value as Record<string, unknown>;
                MainChapterModel.readState(snapshot.mainChapter, Number(snapshot.revision));
                AccountApi.readSnapshotRole(snapshot);
                BagItemDataUtils.readBagItems(snapshot.inventory);
                BagItemDataUtils.readTimedItems(snapshot.timedInventory);
                if (!Number.isSafeInteger(snapshot.revision) || Number(snapshot.revision) < 0) throw new Error("状态版本无效");
            },
        });
        const storage = connection.storage;
        let savedServer: string | null = null;
        try {
            savedServer = storage.getItem("mxzg.remake.selectedServer");
        } catch {
        }
        const servers = new ServerSelectionController(socket, id => storage.setItem("mxzg.remake.selectedServer", id), savedServer);
        const api = new AccountApi(socket, id => servers.socketUrlFor(id));
        const accountKey = ACCOUNT_HINT_PREFIX + socket.directoryUrl;
        /** 丢弃格式损坏的凭证，仅在存储仍是同一记录时清理。 */
        const readStoredSession = () => {
            const saved = storage.getItem(SESSION_KEY);
            if (!saved) {
                return null;
            }
            try {
                return AccountApi.readSession(JSON.parse(saved));
            } catch {
                if (storage.getItem(SESSION_KEY) === saved) {
                    storage.removeItem(SESSION_KEY);
                }
                return null;
            }
        };
        /** 登录前目录只知道入口地址，具体区服的绑定仍在恢复时核对。 */
        const readSessionForDirectory = () => {
            const session = readStoredSession();
            if (!session) {
                return null;
            }
            const belongsToDirectory = session.route
                ? session.route.directoryUrl === socket.directoryUrl
                : AccountComposition.canRestoreLegacySession(connection.socketUrl);
            return belongsToDirectory ? session : null;
        };
        const controller = new AccountController(model, api, {
            read: readSessionForDirectory,
            write: (session, expectedToken) => {
                if (expectedToken === undefined || readSessionForDirectory()?.accessToken === expectedToken) {
                    storage.setItem(SESSION_KEY, JSON.stringify(session));
                }
            },
            clear: expectedToken => {
                const session = readSessionForDirectory();
                if (session && (expectedToken === undefined || session.accessToken === expectedToken)) {
                    storage.removeItem(SESSION_KEY);
                }
            },
            readAccount: () => storage.getItem(accountKey),
            writeAccount: name => storage.setItem(accountKey, name),
            clearAccount: () => storage.removeItem(accountKey),
        });
        controller.initializeDevelopmentAccount();
        return {model, socket, controller, servers, storageNamespace: connection.storageNamespace};
    }

    /** 老版本没有保存签发地址，仅允许原 H5 同源入口或既有本机回环开发服迁移旧凭证。 */
    private static canRestoreLegacySession(socketUrl: string): boolean {
        if (typeof location === "undefined") {
            return false;
        }
        const endpoint = new URL(socketUrl);
        if (endpoint.protocol === "ws:" && (endpoint.hostname === "127.0.0.1" || endpoint.hostname === "localhost")) {
            return (location.hostname === "127.0.0.1" || location.hostname === "localhost")
                && endpoint.port === "18080" && endpoint.pathname === "/api/v1/game/socket";
        }
        return location.protocol === "https:" && endpoint.protocol === "wss:" && endpoint.host === location.host
            && endpoint.pathname === "/api/v1/game/socket";
    }

    /**
     * 把登录首包、在线推送和重连鉴权接到同一个状态入口，定向交付邮件、好友和聊天事件。掉线暂停玩法计时并报告连接状态，
     * 服务端拒绝凭证才通知账号服务结束会话。返回的清理函数随模块卸载解除全部连接回调。
     */
    public static bind(
        account: Pick<ApplicationAccount, "model" | "socket" | "controller">,
        acceptState: (frame: GameFrame) => void,
        acceptReward: (frame: GameFrame) => void,
        showConnectionNotice: (message: string) => void,
        acceptGuildUpdate: ((frame: GameFrame) => void) | null = null,
        acceptQuestChange: ((frame: GameFrame) => void) | null = null,
        acceptSocialChange: ((frame: GameFrame) => void) | null = null,
        acceptCommerceChange: ((frame: GameFrame) => void) | null = null,
        pauseSession?: () => void,
        acceptShelterChange?: (frame: GameFrame) => void,
    ): () => void {
        const {model, socket, controller} = account;
        let disconnected = false;
        controller.onInitialized = acceptState;
        socket.onState = acceptState;
        socket.onPush = frame => {
            switch (frame.name) {
                case Protocol.REWARD_GRANTED:
                    // 奖励允许早于快照到达，由奖励模块等待资产版本提交。
                    acceptReward(frame);
                    break;
                case Protocol.COMMERCE_ORDER_FULFILLED:
                case Protocol.COMMERCE_FIRST_RECHARGE_CHANGED:
                case Protocol.COMMERCE_MONTH_CARD_CHANGED:
                case Protocol.COMMERCE_PRIVILEGE_CHANGED:
                case Protocol.COMMERCE_FUND_CHANGED:
                case Protocol.COMMERCE_DAILY_PURCHASE_CHANGED:
                case Protocol.COMMERCE_PACKS_CHANGED:
                case Protocol.COMMERCE_TRIGGER_GIFT_CHANGED:
                case Protocol.COMMERCE_HERO_PASS_CHANGED:
                case Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED:
                case Protocol.RETENTION_CHANGED:
                case Protocol.SEVEN_DAY_TARGET_CHANGED:
                case Protocol.ONLINE_REWARD_CHANGED:
                    acceptCommerceChange?.(frame);
                    break;
                case Protocol.SHELTER_CHANGED:
                    acceptShelterChange?.(frame);
                    break;
                case Protocol.GUILD_UPDATED:
                    acceptGuildUpdate?.(frame);
                    break;
                case Protocol.QUEST_CHANGED:
                    acceptQuestChange?.(frame);
                    break;
                case Protocol.MAIL_CHANGED:
                case Protocol.FRIEND_CHANGED:
                case Protocol.CHAT_CHANGED:
                    acceptSocialChange?.(frame);
                    break;
            }
        };
        socket.onRejected = (token, message, code) => controller.rejectSession(token, message, code);
        socket.onReady = () => {
            if (disconnected) {
                showConnectionNotice("");
                disconnected = false;
            }
            if (model.snapshot.role && !model.snapshot.busy && socket.latestState) {
                acceptState(socket.latestState);
            }
        };
        socket.onDisconnected = message => {
            pauseSession?.();
            if (model.snapshot.role && !model.snapshot.busy) {
                disconnected = true;
                showConnectionNotice(message);
            }
        };
        return () => {
            controller.onInitialized = null;
            socket.onState = null;
            socket.onPush = null;
            socket.onRejected = null;
            socket.onReady = null;
            socket.onDisconnected = null;
        };
    }
}
