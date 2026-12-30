/**
 * 本项目连接装配策略：提供 Protobuf 编解码、推送接纳、回执归属和失败文案。
 * 登录与自动重连沿用同一份策略，角色和在途请求由连接管理。
 */
import { GameProtocolCodecUtils, GAME_SOCKET_PROTOCOL } from "../protocol/GameProtocolCodecUtils";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { GameFrame, SocketOptions } from "../../kernel/network/GlobalSocket";
import { Protocol } from "../protocol/Protocol";

/** 共用同一提示的拒绝码由协议别名归到同一份译文。 */
const FAILURE_ALIASES = new Map([
    ["MARKET_REWARD_UNAVAILABLE", "GOD_EQUIPMENT_SHOP_PRODUCT_MISSING"],
    ["BLESSING_PURCHASE_LIMIT", "MARKET_LIMIT"],
    ["BLACK_MARKET_PRODUCT_MISSING", "MARKET_PRODUCT_MISSING"],
    ["BLACK_MARKET_LIMIT", "MARKET_LIMIT"],
    ["SMITH_INSUFFICIENT_GOLD", "INSUFFICIENT_GOLD"],
    ["GUILD_WAR_LINEUP_CHANGED", "GUILD_WAR_ROUND_CHANGED"],
    ["GUILD_WAR_REQUEST_CONFLICT", "GUILD_WAR_ROUND_CHANGED"],
    ["GUILD_WAR_REQUEST_INVALID", "GUILD_WAR_ORDER_INVALID"],
    ["GUILD_WAR_CHEST_REQUEST_INVALID", "GUILD_WAR_CHEST_POSITION_INVALID"],
    ["GUILD_DONATION_CHANGED", "GUILD_SHOP_MEMBERSHIP_CHANGED"],
    ["GUILD_SHOP_REQUEST_INVALID", "GUILD_REQUEST_INVALID"],
    ["GUILD_DONATION_REQUEST_INVALID", "GUILD_REQUEST_INVALID"],
    ["GUILD_DONATION_REQUEST_CONFLICT", "GUILD_SHOP_REQUEST_REUSED"],
    ["GUILD_TECHNOLOGY_DIAMONDS_INSUFFICIENT", "SUMMON_DIAMONDS_INSUFFICIENT"],
    ["GUILD_TECHNOLOGY_REQUEST_CONFLICT", "GUILD_TECHNOLOGY_REQUEST_INVALID"],
    ["GUILD_DUNGEON_DIAMONDS_INSUFFICIENT", "SUMMON_DIAMONDS_INSUFFICIENT"],
    ["GUILD_DUNGEON_REQUEST_INVALID", "GUILD_DUNGEON_REQUEST_CONFLICT"],
    ["GUILD_WORLD_BOSS_FORMATION_INVALID", "GUILD_DUNGEON_FORMATION_INVALID"],
    ["GUILD_WORLD_BOSS_BATTLE_UNAVAILABLE", "GUILD_DUNGEON_BATTLE_UNAVAILABLE"],
    ["GUILD_WORLD_BOSS_REQUEST_INVALID", "GUILD_WORLD_BOSS_REQUEST_CONFLICT"],
    ["QUEST_REQUEST_CONFLICT", "QUEST_REQUEST_INVALID"],
    ["RANK_INVALID", "RANK_REQUEST_CONFLICT"],
    ["MAIL_REQUEST_CONFLICT", "MAIL_INVALID"],
    ["FRIEND_REQUEST_CONFLICT", "FRIEND_INVALID"],
    ["CHAT_INVALID", "CHAT_REQUEST_CONFLICT"],
    ["DREAMLAND_STATE_CHANGED", "DREAMLAND_PHASE"],
    ["RAINBOW_REQUEST_CONFLICT", "RAINBOW_REQUEST_INVALID"],
    ["TRIAL_REQUEST_CONFLICT", "TRIAL_REQUEST_INVALID"],
    ["TRIAL_SHOP_REQUEST_REUSED", "TRIAL_SHOP_REQUEST_INVALID"],
]);

interface ReceiptOwner {
    roleId?: string;
    receipt?: ReceiptOwner;
    receipts?: readonly ReceiptOwner[];
    actual?: ReceiptOwner;
    notice?: ReceiptOwner;
    rewardNotice?: ReceiptOwner;
    rewards?: ReceiptOwner;
    state?: ReceiptOwner;
    status?: ReceiptOwner;
    claim?: ReceiptOwner;
    assetRevision?: number;
    own?: ReceiptOwner;
    ranking?: { own: ReceiptOwner };
    personal?: ReceiptOwner;
    message?: ReceiptOwner;
    kind?: string;
    id?: string;
}

interface VersionedClaimOwner extends ReceiptOwner {
    rewards: ReceiptOwner;
    assetVersion: number;
}

export class MainSocketOptionsUtils {
    private constructor() {
    }

    /** 通知角色必须匹配当前会话，其他已登记事件按当前连接交付。 */
    public static validatePush(frame: GameFrame, roleId: string): boolean {
        switch (frame.name) {
            case Protocol.GUILD_UPDATED:
            case Protocol.QUEST_CHANGED:
            case Protocol.MAIL_CHANGED:
            case Protocol.FRIEND_CHANGED:
            case Protocol.CHAT_CHANGED:
            case Protocol.COMMERCE_FIRST_RECHARGE_CHANGED:
            case Protocol.COMMERCE_MONTH_CARD_CHANGED:
            case Protocol.COMMERCE_PRIVILEGE_CHANGED:
            case Protocol.COMMERCE_FUND_CHANGED:
                return true;
            case Protocol.COMMERCE_HERO_PASS_CHANGED:
            case Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED:
            case Protocol.COMMERCE_TRIGGER_GIFT_CHANGED: {
                const body = frame.body as ReceiptOwner;
                if (body.roleId !== roleId || body.status?.roleId !== roleId) {
                    throw new SocketFailure("INVALID_MESSAGE");
                }
                return true;
            }
            case Protocol.COMMERCE_DAILY_PURCHASE_CHANGED:
            case Protocol.COMMERCE_PACKS_CHANGED:
            case Protocol.RETENTION_CHANGED:
            case Protocol.SEVEN_DAY_TARGET_CHANGED:
            case Protocol.ONLINE_REWARD_CHANGED:
            case Protocol.SHELTER_CHANGED:
            case Protocol.REWARD_GRANTED:
            case Protocol.COMMERCE_ORDER_FULFILLED:
                const body = frame.body as ReceiptOwner;
                if (body.roleId !== roleId || (body.status && body.status.roleId !== roleId)
                    || (body.notice && body.notice.roleId !== roleId)) {
                    throw new SocketFailure("INVALID_MESSAGE");
                }
                return true;
            default:
                return false;
        }
    }

    /** 在回执交付前核对当前连接角色，包括历史回执、到账明细、个人排行和本人聊天消息。 */
    public static validateResponse(frame: GameFrame, roleId: string): void {
        const body = frame.body as ReceiptOwner;
        const growthGiftWrite = frame.name === Protocol.GROWTH_GIFT_BUY || frame.name === Protocol.GROWTH_GIFT_DAILY_CLAIM;
        const heroPalaceWrite = frame.name === Protocol.HERO_PALACE_WORSHIP || frame.name === Protocol.HERO_PALACE_CLAIM;
        const astrolabeWrite = frame.name === Protocol.ASTROLABE_DRAW_ELEMENT || frame.name === Protocol.ASTROLABE_ACTIVATE
            || frame.name === Protocol.ASTROLABE_LIGHT || frame.name === Protocol.ASTROLABE_RESET;
        const talentWrite = frame.name === Protocol.HERO_TALENT_LEARN || frame.name === Protocol.HERO_TALENT_UPGRADE
            || frame.name === Protocol.HERO_TALENT_FORGET;
        const talentShopWrite = frame.name === Protocol.TALENT_SHOP_REFRESH || frame.name === Protocol.TALENT_SHOP_BUY;
        const timeTemple = frame.name === Protocol.TIME_TEMPLE_OVERVIEW || frame.name === Protocol.TIME_TEMPLE_ROLLBACK_PREVIEW
            || frame.name === Protocol.TIME_TEMPLE_ROLLBACK || frame.name === Protocol.TIME_TEMPLE_SWITCH;
        const heroFashion = frame.name === Protocol.HERO_FASHION_STATE || frame.name === Protocol.HERO_FASHION_ACTIVATE
            || frame.name === Protocol.HERO_FASHION_EQUIP || frame.name === Protocol.HERO_FASHION_UPGRADE
            || frame.name === Protocol.HERO_FASHION_DECOMPOSE;
        const magicCubeWrite = frame.name === Protocol.MAGIC_CUBE_PLACE || frame.name === Protocol.MAGIC_CUBE_REMOVE
            || frame.name === Protocol.MAGIC_CUBE_UNLOCK || frame.name === Protocol.MAGIC_CUBE_CLEAR_COOLDOWN;
        const magicCube = frame.name === Protocol.MAGIC_CUBE_STATE || magicCubeWrite;
        const goddessFashionWrite = frame.name === Protocol.GODDESS_FASHION_SMELT
            || frame.name === Protocol.GODDESS_FASHION_ACTIVATE || frame.name === Protocol.GODDESS_FASHION_CLAIM_TASK
            || frame.name === Protocol.GODDESS_FASHION_EQUIP;
        const goddessFashion = frame.name === Protocol.GODDESS_FASHION_STATE || goddessFashionWrite;
        // 冥域、浮空岛与时空魔塔的写回执仅在冻结状态携带角色和版本，榜单另核对本人条目。
        const nestedState = frame.name === Protocol.HADES_CHALLENGE || frame.name === Protocol.HADES_SWEEP
            || frame.name === Protocol.FLOATING_CHALLENGE || frame.name === Protocol.FLOATING_BUY_COUNT
            || frame.name === Protocol.TIME_TOWER_CHALLENGE;
        if (nestedState || frame.name === Protocol.HADES_INFO || frame.name === Protocol.FLOATING_INFO
            || frame.name === Protocol.TIME_TOWER_INFO) {
            const state = nestedState ? body.state : body;
            if (state?.roleId !== roleId || state.assetRevision === undefined || state.assetRevision < 0) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
            }
        }
        if ((frame.name === Protocol.HADES_RANK || frame.name === Protocol.FLOATING_RANK || frame.name === Protocol.TIME_TOWER_RANK)
            && (body.roleId !== roleId || body.own?.roleId !== roleId)) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if ((timeTemple || heroFashion || magicCube || goddessFashion)
            && (body.assetRevision === undefined || body.assetRevision < 0)) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        const dragonWrite = frame.name === Protocol.DRAGON_SHOP_BUY
            || frame.name === Protocol.DRAGON_LEVEL_UP
            || frame.name === Protocol.DRAGON_ROOM_UPGRADE
            || frame.name === Protocol.DRAGON_IDENTIFY_START
            || frame.name === Protocol.DRAGON_IDENTIFY_SPEED
            || frame.name === Protocol.DRAGON_IDENTIFY_FINISH
            || frame.name === Protocol.DRAGON_RELIC_EQUIP
            || frame.name === Protocol.DRAGON_RELIC_SWAP
            || frame.name === Protocol.DRAGON_RELIC_UPGRADE
            || frame.name === Protocol.DRAGON_RELIC_DISMANTLE;
        const ruinsWrite = frame.name === Protocol.RUINS_CHALLENGE || frame.name === Protocol.RUINS_SWEEP
            || frame.name === Protocol.RUINS_CLAIM_STAR_REWARD || frame.name === Protocol.RUINS_BUY_COUNT;
        const shelterGrant = frame.name === Protocol.SHELTER_CLAIM_KILL_REWARD || frame.name === Protocol.SHELTER_SHOP_BUY;
        const shelterWrite = shelterGrant || frame.name === Protocol.SHELTER_LOCK_TEAM || frame.name === Protocol.SHELTER_CHALLENGE
            || frame.name === Protocol.SHELTER_FLIP_GRID || frame.name === Protocol.SHELTER_COLLECT_GRID
            || frame.name === Protocol.SHELTER_NEXT_FLOOR || frame.name === Protocol.SHELTER_USE_ITEM;
        if (((frame.name === Protocol.HERO_ADVICE_STATUS
                || frame.name === Protocol.HERO_PALACE_STATUS || heroPalaceWrite
                || frame.name === Protocol.ASTROLABE_STATUS || astrolabeWrite
                || talentWrite || talentShopWrite || frame.name === Protocol.TALENT_SHOP_STATUS
                || frame.name === Protocol.VIDEO_HALL || frame.name === Protocol.VIDEO_PERSONAL
                || frame.name === Protocol.VIDEO_REPLAY || frame.name === Protocol.HERO_SHARE_DETAIL
                || frame.name === Protocol.VIDEO_KEEP || frame.name === Protocol.VIDEO_UNKEEP
                || frame.name === Protocol.VIDEO_SHARE || frame.name === Protocol.HERO_SHARE
                || frame.name === Protocol.HERO_GOD_EQUIPMENT_WASH
                || frame.name === Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE
                || frame.name === Protocol.HERO_GOD_EQUIPMENT_RECYCLE
                || frame.name === Protocol.HERO_COMMENT_LIST || frame.name === Protocol.HERO_COMMENT_LIKE_HERO
                || timeTemple || heroFashion || magicCube || goddessFashion
                || dragonWrite || frame.name === Protocol.DRAGON_STATUS
                || frame.name === Protocol.HERO_AWAKEN_SELECT
                || frame.name === Protocol.HERO_COMMENT_POST || frame.name === Protocol.HERO_COMMENT_VOTE
                || ruinsWrite || frame.name === Protocol.RUINS_STATE || frame.name === Protocol.RUINS_RANK
                || shelterWrite || frame.name === Protocol.SHELTER_STATE || frame.name === Protocol.SHELTER_RANK
                || frame.name === Protocol.GROWTH_GIFT_STATUS || growthGiftWrite
                || frame.name === Protocol.SECRET_SHOP_LIST
                || frame.name === Protocol.SECRET_SHOP_BUY
                || frame.name === Protocol.HERO_PRAYER_STATUS
                || frame.name === Protocol.HERO_PRAYER_DRAW
                || frame.name === Protocol.ONLINE_REWARD_STATUS
                || frame.name === Protocol.ONLINE_REWARD_CLAIM
                || frame.name === Protocol.COMMERCE_HERO_PASS_STATUS
                || frame.name === Protocol.COMMERCE_ADVENTURE_DIARY_STATUS) && body.roleId !== roleId)
            || ((frame.name === Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD
                || frame.name === Protocol.COMMERCE_HERO_PASS_CLAIM_TASK
                || frame.name === Protocol.COMMERCE_HERO_PASS_BUY_LEVELS
                || frame.name === Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM)
                && (body.roleId !== roleId || body.status?.roleId !== roleId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        const receipt = body.receipt ?? body;
        if ((frame.name === Protocol.GODDESS_TRAIN || frame.name === Protocol.COMMERCE_TRIGGER_GIFT_STATUS
            || receipt.roleId !== undefined)
            && receipt.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if (frame.name === Protocol.COMMERCE_ORDER_SYNC && body.receipts!.some(entry =>
            entry.roleId !== roleId || (entry.notice && entry.notice.roleId !== roleId))) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if ((growthGiftWrite || heroPalaceWrite || astrolabeWrite || shelterGrant
            || frame.name === Protocol.HERO_TALENT_FORGET || frame.name === Protocol.TALENT_SHOP_BUY
            || frame.name === Protocol.HERO_PRAYER_DRAW || frame.name === Protocol.SECRET_SHOP_BUY
            || receipt.actual !== undefined) && receipt.actual?.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameAwardOwner"));
        }
        const fundClaim = frame.name === Protocol.COMMERCE_FUND_CLAIM;
        const choiceUse = frame.name === Protocol.BAG_CHOICE_USE;
        const versionedClaim = fundClaim || frame.name === Protocol.COMMERCE_MONTH_CARD_CLAIM
            ? body as VersionedClaimOwner : undefined;
        const privilege = frame.name === Protocol.COMMERCE_PRIVILEGE_BUY || frame.name === Protocol.COMMERCE_PRIVILEGE_CLAIM;
        const notice = receipt.notice ?? body.rewardNotice ?? (privilege || choiceUse ? body.rewards : versionedClaim?.rewards);
        if (notice && notice.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameNoticeOwner"));
        }
        const tavern = frame.name === Protocol.TAVERN_DISPATCH_REFRESH
            || frame.name === Protocol.TAVERN_DISPATCH_START || frame.name === Protocol.TAVERN_DISPATCH_CLAIM;
        if (frame.name === Protocol.HERO_COMMENT_POST && body.state?.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if ((tavern || ruinsWrite || dragonWrite || magicCubeWrite || goddessFashionWrite)
            && (body.state?.roleId !== roleId || body.state.assetRevision !== body.assetRevision)) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameTavernState"));
        }
        const altarShop = frame.name === Protocol.ALTAR_SHOP_BUY || frame.name === Protocol.ALTAR_SHOP_REFRESH;
        const blessingShop = frame.name === Protocol.BLESSING_SHOP_BUY || frame.name === Protocol.BLESSING_SHOP_REFRESH;
        if (blessingShop && body.state!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameCloverOwner"));
        }
        if (altarShop && body.state!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameAltarOwner"));
        }
        const altar = altarShop || frame.name === Protocol.ALTAR_SACRIFICE || frame.name === Protocol.ALTAR_REBORN;
        const blessing = blessingShop || frame.name === Protocol.BLESSING_DRAW || frame.name === Protocol.BLESSING_LUCKY_CLAIM;
        if (notice && (altar || blessing || tavern || frame.name === Protocol.CHAPTER_QUICK_BATTLE_CLAIM
            || frame.name === Protocol.VIP_CLAIM || frame.name === Protocol.COMMERCE_FIRST_RECHARGE_CLAIM || privilege || choiceUse)
            && notice.assetRevision !== body.assetRevision) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameAwardRevision"));
        }
        if (body.status?.roleId !== undefined && body.status.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        const prophet = frame.name === Protocol.PROPHET_DRAW || frame.name === Protocol.PROPHET_SWAP_BEGIN
            || frame.name === Protocol.PROPHET_SWAP_RESOLVE;
        if ((fundClaim || prophet || growthGiftWrite || heroPalaceWrite || astrolabeWrite || talentShopWrite || frame.name === Protocol.SECRET_SHOP_BUY
            || frame.name === Protocol.ONLINE_REWARD_CLAIM || shelterWrite) && body.state?.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if (versionedClaim && versionedClaim.rewards.assetRevision !== versionedClaim.assetVersion) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameAwardRevision"));
        }
        if (frame.name === Protocol.GUILD_WAR_REWARD_CLAIM && body.claim!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameGuildWarOwner"));
        }
        if ((frame.name === Protocol.SHELTER_RANK || frame.name === Protocol.RUINS_RANK) && body.own?.id !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameReceiptOwner"));
        }
        if (frame.name === Protocol.ARENA_RANKING || frame.name === Protocol.ARENA_LIKE) {
            const ranking = frame.name === Protocol.ARENA_LIKE ? body.ranking! : body;
            if (ranking.own!.roleId !== roleId) {
                throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameArenaOwner"));
            }
        }
        if (frame.name === Protocol.GUILD_DUNGEON_RANKING && body.personal!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameGuildDungeonOwner"));
        }
        if (frame.name === Protocol.GUILD_WORLD_BOSS_RANKING && body.kind === "PERSONAL"
            && body.personal!.id !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameWorldBossOwner"));
        }
        if (frame.name === Protocol.CHAT_SEND && body.message!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", GlobalI18n.instance.t("socket.failure.frameChatOwner"));
        }
    }

    /** 将玩法拒绝码转换为玩家提示；通用连接提示由 WebSocket 客户端提供。 */
    public static formatFailure(code: string): string | undefined {
        const i18n = GlobalI18n.instance;
        return i18n.text("shop.failure." + code) ?? i18n.text("socket.failure." + (FAILURE_ALIASES.get(code) ?? code));
    }
}

/** 实际应用和项目协议测试共用同一份装配，保持线协议与角色隔离一致。 */
export const MAIN_SOCKET_OPTIONS: Pick<SocketOptions,
    "protocol" | "codec" | "validatePush" | "validateResponse" | "formatFailure"> = {
    protocol: GAME_SOCKET_PROTOCOL,
    codec: GameProtocolCodecUtils,
    validatePush: MainSocketOptionsUtils.validatePush,
    validateResponse: MainSocketOptionsUtils.validateResponse,
    formatFailure: MainSocketOptionsUtils.formatFailure,
};
