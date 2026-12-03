/**
 * 本项目连接装配策略：提供 Protobuf 编解码、推送接纳、回执归属和失败文案。
 * 登录与自动重连沿用同一份策略，角色和在途请求由连接管理。
 */
import { GameProtocolCodecUtils, GAME_SOCKET_PROTOCOL } from "../protocol/GameProtocolCodecUtils";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { SocketFailure } from "../../kernel/network/GlobalSocket";
import type { GameFrame, SocketOptions } from "../../kernel/network/GlobalSocket";
import { Protocol } from "../protocol/Protocol";

interface ReceiptOwner {
    roleId?: string;
    receipt?: ReceiptOwner;
    actual?: ReceiptOwner;
    notice?: ReceiptOwner;
    rewardNotice?: ReceiptOwner;
    state?: ReceiptOwner;
    claim?: ReceiptOwner;
    assetRevision?: number;
    own?: ReceiptOwner;
    ranking?: { own: ReceiptOwner };
    personal?: ReceiptOwner;
    message?: ReceiptOwner;
    kind?: string;
    id?: string;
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
                return true;
            case Protocol.REWARD_GRANTED:
                if ((frame.body as { roleId: string }).roleId !== roleId) {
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
        const receipt = body.receipt ?? body;
        if (receipt.roleId !== undefined && receipt.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "回执不属于当前角色");
        }
        if (receipt.actual !== undefined && receipt.actual.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "奖励明细不属于当前角色");
        }
        const notice = body.notice ?? body.rewardNotice;
        if (notice && notice.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "奖励不属于当前角色");
        }
        const tavern = frame.name === Protocol.TAVERN_DISPATCH_REFRESH
            || frame.name === Protocol.TAVERN_DISPATCH_START || frame.name === Protocol.TAVERN_DISPATCH_CLAIM;
        if (tavern && (body.state!.roleId !== roleId || body.state!.assetRevision !== body.assetRevision)) {
            throw new SocketFailure("INVALID_MESSAGE", "酒馆状态与当前回执的角色或资产版本不一致");
        }
        const altarShop = frame.name === Protocol.ALTAR_SHOP_BUY || frame.name === Protocol.ALTAR_SHOP_REFRESH;
        const blessingShop = frame.name === Protocol.BLESSING_SHOP_BUY || frame.name === Protocol.BLESSING_SHOP_REFRESH;
        if (blessingShop && body.state!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "四叶草商店货架不属于当前角色");
        }
        if (altarShop && body.state!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "祭坛货架不属于当前角色");
        }
        const altar = altarShop || frame.name === Protocol.ALTAR_SACRIFICE || frame.name === Protocol.ALTAR_REBORN;
        const blessing = blessingShop || frame.name === Protocol.BLESSING_DRAW || frame.name === Protocol.BLESSING_LUCKY_CLAIM;
        if (notice && (altar || blessing || tavern || frame.name === Protocol.CHAPTER_QUICK_BATTLE_CLAIM || frame.name === Protocol.VIP_CLAIM)
            && notice.assetRevision !== body.assetRevision) {
            throw new SocketFailure("INVALID_MESSAGE", "奖励资产版本与回执不一致");
        }
        if (frame.name === Protocol.GUILD_WAR_REWARD_CLAIM && body.claim!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "公会战宝箱回执不属于当前角色");
        }
        if (frame.name === Protocol.ARENA_RANKING || frame.name === Protocol.ARENA_LIKE) {
            const ranking = frame.name === Protocol.ARENA_LIKE ? body.ranking! : body;
            if (ranking.own!.roleId !== roleId) {
                throw new SocketFailure("INVALID_MESSAGE", "竞技场个人名次不属于当前角色");
            }
        }
        if (frame.name === Protocol.GUILD_DUNGEON_RANKING && body.personal!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "公会副本个人名次不属于当前角色");
        }
        if (frame.name === Protocol.GUILD_WORLD_BOSS_RANKING && body.kind === "PERSONAL"
            && body.personal!.id !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "世界首领个人名次不属于当前角色");
        }
        if (frame.name === Protocol.CHAT_SEND && body.message!.roleId !== roleId) {
            throw new SocketFailure("INVALID_MESSAGE", "聊天发送回执不属于当前角色");
        }
    }

    /** 将玩法拒绝码转换为玩家提示；通用连接提示由 WebSocket 客户端提供。 */
    public static formatFailure(code: string): string | undefined {
        const localized = GlobalI18n.instance.text(`shop.failure.${code}`);
        if (localized) {
            return localized;
        }
        switch (code) {
            case "GM_DISABLED": return "服务端开发GM未开启";
            case "GM_INVALID": return "GM发放参数无效，请检查配置和整数数量";
            case "GM_INVALID_HERO": return "英雄配置无效，或单次发放超过20名";
            case "GM_CAPACITY_FULL": return "英雄名册容量不足，请减少发放数量";
            case "GM_UNKNOWN_ITEM": return "该道具配置不存在，请重新选择";
            case "GM_UNSUPPORTED_ITEM_TYPE": return "该精灵尚未恢复真实实例生成，暂不能发放";
            case "GM_SPIRIT_LIMIT": return "精灵单次最多发放1000只，请减少数量";
            case "GM_TIMED_LIMIT": return "期限道具单次最多发放100件，请减少数量";
            case "GM_REQUEST_CONFLICT": return "同一 GM 请求的参数发生变化，请重新确认";
            case "GM_INVALID_LEVEL": return "角色等级超出策划配置范围";
            case "GM_INVALID_CHAPTER": return "请输入当前开放范围内的主线关卡";
            case "GM_CHAPTER_PENDING": return "请先完成当前主线战斗的结算";
            case "GM_INVALID_TIME": return "服务器时间无效，请检查输入";
            case "CHAPTER_UNAVAILABLE": return "主线条件不满足、阵容技能尚未支持或战报不可用，请检查阵容与进度";
            case "BATTLE_EMPTY": return "请先保存非空主线阵容";
            case "BATTLE_UNSUPPORTED": return "当前阵容包含尚未支持的技能或助战，请调整阵容";
            case "BATTLE_INVALID": return "只读试战关卡参数无效，请检查全局关卡编号";
            case "SUMMON_ALREADY_COMPLETED": return "普通免费首抽已完成";
            case "SUMMON_CAPACITY_FULL": return "英雄名册已满，无法召唤";
            case "SUMMON_TICKET_INSUFFICIENT": return "普通召唤券不足";
            case "SUMMON_FRIENDSHIP_INSUFFICIENT": return "友情点不足";
            case "SUMMON_DIAMONDS_INSUFFICIENT": return "钻石不足";
            case "SUMMON_DIAMOND_CONFIRM_REQUIRED": return "召唤消耗已变化，请重新确认";
            case "SUMMON_POINTS_INSUFFICIENT": return "召唤积分不足";
            case "SUMMON_POINTS_RECHARGE_REQUIRED": return "尚未达到积分召唤条件";
            case "SUMMON_REQUEST_CONFLICT": return "召唤请求已变更，请重新操作";
            case "SUMMON_INVALID": return "召唤参数无效";
            case "SUMMON_BUSY": return "召唤正在确认，请稍后重试";
            case "ROLE_NAME_INVALID": return "名字格式不正确，请重新输入";
            case "ROLE_NAME_EXISTS": return "这个名字已被使用，请换一个";
            case "ROLE_NAME_ALREADY_CONFIRMED": return "角色已经完成首次命名";
            case "ROLE_NAME_UNAVAILABLE": return "暂时无法获取随机名，请重试或手动输入";
            case "ROLE_NAME_SAME": return "新名字与当前名字相同";
            case "ROLE_NAME_NOT_CONFIRMED": return "请先完成首次命名";
            case "ROLE_RENAME_COST_NOT_ENOUGH": return "改名所需材料不足";
            case "ROLE_RENAME_PAYMENT_INVALID": return "改名消耗已变化，请重新确认";
            case "ROLE_IMAGE_UNAVAILABLE": return "该形象尚未解锁";
            case "ROLE_HEAD_UNAVAILABLE": return "该头像尚未解锁";
            case "ROLE_BORDER_UNAVAILABLE": return "该头像框尚未激活或已过期";
            case "ROLE_BORDER_COST_NOT_ENOUGH": return "激活头像框所需道具不足";
            case "WELCOME_GIFT_UNAVAILABLE": return "当前角色没有可领取的新手赠礼";
            case "FIRST_REWARD_INVALID": return "通关奖励的关卡编号无效";
            case "FIRST_REWARD_UNKNOWN": return "该关卡的通关奖励暂未开放";
            case "FIRST_REWARD_NOT_REACHED": return "请先通关对应关卡";
            case "FIRST_REWARD_BUSY": return "通关奖励正在确认，请稍后重试";
            case "INVALID_UPGRADE_REQUEST": return "英雄升级参数无效";
            case "INVALID_EQUIPMENT_REQUEST": return "装备操作参数无效，请重新选择";
            case "EQUIPMENT_NOT_AVAILABLE": return "该装备数量不足或已不可用";
            case "HERO_EQUIPMENT_CHANGED": return "英雄装备已变化，请按当前槽位重新操作";
            case "HERO_EQUIPMENT_BUSY": return "装备操作正在确认，请稍后重试";
            case "HERO_NOT_FOUND": return "英雄资料已变化，请重新打开详情";
            case "HERO_LOCK_BUSY": return "角色数据正忙，请稍后设置英雄锁定状态";
            case "HERO_LEVEL_CHANGED": return "英雄等级已变化，请按当前等级重新升级";
            case "HERO_STAGE_CHANGED": return "英雄阶级已变化，请按当前阶级重新进阶";
            case "HERO_STAGE_LEVEL": return "英雄等级未达到进阶要求";
            case "HERO_STAGE_STAR": return "英雄星级未达到进阶要求";
            case "HERO_STAGE_LIMIT": return "已达最高强化阶级";
            case "HERO_GROWTH_BUSY": return "培养操作正在确认，请稍后重试";
            case "INVALID_HERO_STAR_REQUEST": return "升星参数无效，请重新选择";
            case "HERO_STAR_CHANGED": return "英雄星级已变化，请重新选择素材";
            case "HERO_STAR_LIMIT": return "当前英雄已达最高星级";
            case "HERO_STAR_LEVEL": return "尚未达到升星等级条件";
            case "HERO_STAR_ROSTER": return "未达到升星所需高星英雄数量";
            case "HERO_STAR_MATERIALS": return "所选材料不符合配方";
            case "HERO_STAR_MATERIAL_UNAVAILABLE": return "所选英雄已不可作为材料";
            case "INSUFFICIENT_HERO_STAR_ITEMS": return "升星所需道具不足";
            case "INVALID_HERO_JEWEL_REQUEST": return "宝石操作参数无效，请重新选择";
            case "HERO_JEWEL_INVALID": return "宝石配置或部位无效";
            case "HERO_JEWEL_SLOT_LOCKED": return "英雄星级尚未解锁该宝石槽";
            case "HERO_JEWEL_CHANGED": return "该槽宝石已变化，请重新选择";
            case "HERO_JEWEL_RECIPE_INVALID": return "当前宝石没有可用合成配方";
            case "HERO_JEWEL_NOT_AVAILABLE": return "所需宝石材料不足";
            case "HERO_JEWEL_PREVIEW_CHANGED": return "材料已变化，请重新确认一键合成";
            case "GOD_EQUIPMENT_CHANGE_INVALID": return "神装穿卸参数无效";
            case "GOD_EQUIPMENT_NOT_FOUND": return "该神装已不在背包";
            case "GOD_EQUIPMENT_CHANGED": return "神装槽状态已变化，请重新选择";
            case "GOD_EQUIPMENT_ALREADY_WORN": return "该神装已被其他英雄穿戴";
            case "GOD_EQUIPMENT_ROLE_LEVEL": return "角色达到 70 级解锁神装";
            case "GOD_EQUIPMENT_WORLD_LEVEL": return "所在区服世界等级尚未解锁神装";
            case "GOD_EQUIPMENT_HERO_STAR": return "英雄达到 6 星可穿戴神装";
            case "GOD_EQUIPMENT_DRAW_INVALID": return "探宝参数无效";
            case "GOD_EQUIPMENT_DRAW_PRICE_CHANGED": return "探宝价格已变化，请重新确认";
            case "GOD_EQUIPMENT_SHOP_REQUEST_INVALID": return "神装商店购买数量无效";
            case "GOD_EQUIPMENT_SHOP_RESET": return "神装商店已刷新，请重新选择";
            case "GOD_EQUIPMENT_SHOP_PRODUCT_MISSING": return "该商品暂不可购买";
            case "GOD_EQUIPMENT_SHOP_LIMIT": return "该商品已达到今日限购数量";
            case "GOD_EQUIPMENT_SHOP_INSUFFICIENT": return "神装碎片不足";
            case "INVALID_HERO_ARTIFACT_REQUEST": return "圣器操作参数无效";
            case "ARTIFACT_NOT_FOUND": return "该圣器已不在当前部位或背包";
            case "ARTIFACT_SLOT_CHANGED": return "圣器佩戴状态已变化，请重新选择";
            case "ARTIFACT_SLOT_NOT_ACTIVATABLE": return "该部位未达到激活条件或已激活";
            case "ARTIFACT_SLOT_NOT_ACTIVE": return "请先激活该圣器部位";
            case "ARTIFACT_TRANSFORM_TARGET_CHANGED": return "圣器转换目标已变化";
            case "ARTIFACT_UPGRADE_HERO_UNAVAILABLE": return "升星素材英雄已不可用";
            case "ARTIFACT_UPGRADE_MATERIALS": return "圣器升星素材与配方不符";
            case "ARTIFACT_UPGRADE_TARGET_CHANGED": return "圣器升星目标已变化";
            case "INSUFFICIENT_ARTIFACT_ITEMS": return "圣器操作所需钻石或道具不足";
            case "INSUFFICIENT_HERO_STAGE_STONE": return "英雄进阶石不足";
            case "LEVEL_LIMIT": return "已达到当前强化阶段的等级上限";
            case "INSUFFICIENT_GOLD": return "金币不足";
            case "INSUFFICIENT_HERO_EXP": return "英雄经验不足";
            case "HERO_UPGRADE_BUSY": return "英雄升级正在确认，请稍后重试";
            case "FRAGMENT_INVALID": return "碎片合成参数无效";
            case "FRAGMENT_UNSUPPORTED": return "该碎片暂不支持合成";
            case "FRAGMENT_INSUFFICIENT": return "碎片数量不足";
            case "FRAGMENT_CAPACITY_FULL": return "英雄名册剩余位置不足";
            case "FRAGMENT_LEVEL_REQUIRED": return "角色等级未达到合成要求";
            case "FRAGMENT_REQUEST_CONFLICT": return "合成请求与原参数冲突，请重新确认";
            case "FRAGMENT_BUSY": return "碎片合成正在确认，请稍后重试";
            case "MARKET_LOCKED": return "市场尚未开放，请先提升角色等级";
            case "MARKET_SHELF_CHANGED": return "货架已变化，请按当前商品重新操作";
            case "MARKET_PRODUCT_MISSING": return "商品已不在当前货架";
            case "MARKET_REWARD_UNAVAILABLE": return "该商品暂不可购买";
            case "MARKET_LIMIT": return "已达到该商品的购买上限";
            case "MARKET_REFRESH_LIMIT": return "今日付费刷新次数已用完";
            case "MARKET_INSUFFICIENT": return "购买或刷新所需的货币不足";
            case "BLESSING_LOCKED": return "角色等级未达到祈福池开放条件";
            case "BLESSING_VIP_REQUIRED": return "常规十连祈福需女神 VIP 3";
            case "BLESSING_INVALID_POOL": return "请选择当前开放的祈福池";
            case "BLESSING_INVALID_DRAW_COUNT": return "请选择单抽或十连";
            case "BLESSING_STALE_POOL": return "祈福盘面已更新，请重新操作";
            case "BLESSING_INSUFFICIENT_CURRENCY": return "祈福操作所需货币不足";
            case "BLESSING_LUCKY_UNAVAILABLE": return "该幸运档奖励暂不可领取";
            case "BLESSING_LUCKY_NOT_REACHED": return "幸运值尚未达标";
            case "BLESSING_LUCKY_CLAIMED": return "本轮幸运奖励已领取";
            case "BLESSING_STALE_SHELF": return "四叶草商店货架已更新，请重新选择";
            case "BLESSING_PRODUCT_UNAVAILABLE": return "该商品不在当前四叶草商店货架";
            case "BLESSING_PURCHASE_LIMIT": return "已达到该商品的购买上限";
            case "BLESSING_REQUEST_CONFLICT": return "祈福操作与原请求冲突，请重新确认";
            case "ALTAR_LOCKED": return "角色等级未达到祭坛开放条件";
            case "ALTAR_INVALID_HERO": return "请选择当前角色的有效英雄";
            case "ALTAR_HERO_PROTECTED": return "锁定或占用中的英雄不可操作";
            case "ALTAR_LAST_HERO": return "至少保留一名英雄";
            case "ALTAR_REBORN_UNAVAILABLE": return "该英雄无法重生";
            case "ALTAR_INSUFFICIENT_CURRENCY": return "灵魂石碎片不足";
            case "ALTAR_INSUFFICIENT_LEAVES": return "重生之叶不足";
            case "ALTAR_STALE_SHELF": return "祭坛货架已更新，请重新选择";
            case "ALTAR_PRODUCT_UNAVAILABLE": return "该商品不在当前祭坛货架";
            case "ALTAR_PURCHASE_LIMIT": return "已达到祭坛商品的购买上限";
            case "ALTAR_REFRESH_LIMIT": return "祭坛商店刷新次数已达上限";
            case "ALTAR_REQUEST_CONFLICT": return "操作请求与原参数冲突，请重新确认";
            case "INVALID_MARKET_REQUEST": return "市场操作参数无效，请重新选择";
            case "INVALID_BLACK_MARKET_REQUEST": return "商店操作参数无效，请重新选择";
            case "BLACK_MARKET_LOCKED": return "该商店尚未解锁";
            case "BLACK_MARKET_UNAVAILABLE": return "该商店暂未开放兑换";
            case "BLACK_MARKET_PRODUCT_MISSING": return "商品已不在当前货架";
            case "BLACK_MARKET_CLERGY_REQUIRED": return "神职等级不足，暂不可购买";
            case "BLACK_MARKET_LIMIT": return "已达到该商品的购买上限";
            case "BLACK_MARKET_INSUFFICIENT": return "购买所需的货币不足";
            case "BLACK_MARKET_SHELF_CHANGED": return "货架已更新，请重新选择商品";
            case "INVALID_SMITH_REQUEST": return "合成参数无效，请重新选择";
            case "SMITH_LOCKED": return "角色达到 5 级开启铁匠铺";
            case "SMITH_QUICK_LOCKED": return "角色达到 25 级或已充值后开启装备一键合成";
            case "SMITH_RECIPE_INVALID": return "该装备没有合成配方";
            case "SMITH_INSUFFICIENT_GOLD": return "金币不足";
            case "SMITH_INSUFFICIENT_MATERIAL": return "装备合成材料不足";
            case "SMITH_EMPTY": return "没有可合成的装备";
            case "SMITH_PREVIEW_CHANGED": return "库存已变化，请重新预览合成";
            case "GUILD_LOCKED": return "角色达到18级后开放公会";
            case "GUILD_INSUFFICIENT": return "创建公会所需的钻石不足";
            case "GUILD_RECHARGE_REQUIRED": return "尚未达到创建公会的累计充值条件";
            case "GUILD_NAME_INVALID": return "公会名称不符合要求";
            case "GUILD_DESCRIPTION_INVALID": return "公会公告不符合要求";
            case "GUILD_NAME_TAKEN": return "公会名称已被使用";
            case "GUILD_NOT_FOUND": return "该公会已不存在";
            case "GUILD_ALREADY_MEMBER": return "你已加入公会";
            case "GUILD_NOT_MEMBER": return "你尚未加入公会";
            case "GUILD_FULL": return "公会人数已满";
            case "GUILD_COOLDOWN": return "退出公会后需等待两小时才能申请";
            case "GUILD_FORBIDDEN": return "你没有此公会操作权限";
            case "GUILD_LEADER_CANNOT_LEAVE": return "会长不能在仍有其他成员时退出公会";
            case "GUILD_APPLICATION_MISSING": return "该入会申请已处理或失效";
            case "GUILD_REQUEST_CONFLICT": return "操作已发生变化，请刷新公会状态";
            case "GUILD_DEPUTY_LIMIT": return "副会长人数已达本级上限";
            case "GUILD_MEMBER_POSITION_CHANGED": return "成员或职位已变化，请刷新公会状态";
            case "GUILD_REQUEST_INVALID": return "公会操作参数无效";
            case "GUILD_WAR_FORMATION_INVALID": return "请选择有效的出战英雄和阵型";
            case "GUILD_WAR_HERO_LEVEL": return "出战英雄须达到公会战要求的等级";
            case "GUILD_WAR_NOT_ELIGIBLE": return "你未进入本轮公会战名册";
            case "GUILD_WAR_ADJUST_FORBIDDEN": return "当前时段没有调整该队伍的权限";
            case "GUILD_WAR_ORDER_UNCHANGED": return "出战顺序未变化";
            case "GUILD_WAR_TEAM_NOT_FOUND": return "该成员尚未提交出战阵容";
            case "GUILD_WAR_PHASE": return "本轮公会战已进入下一阶段";
            case "GUILD_WAR_ROUND_CHANGED":
            case "GUILD_WAR_LINEUP_CHANGED":
            case "GUILD_WAR_REQUEST_CONFLICT": return "公会战路序已刷新，请重新确认";
            case "GUILD_WAR_ORDER_INVALID":
            case "GUILD_WAR_REQUEST_INVALID": return "公会战操作参数无效";
            case "GUILD_WAR_LEAVE_LOCKED": return "本轮公会战期间不能退出已配对的公会";
            case "GUILD_WAR_BATTLE_INVALID": return "公会战战况参数无效";
            case "GUILD_WAR_BATTLE_NOT_FOUND": return "本会暂时没有可查看的公会战记录";
            case "GUILD_WAR_CHEST_EXPIRED": return "本轮战果宝箱已过领取时间";
            case "GUILD_WAR_CHEST_NOT_ELIGIBLE": return "本轮出战成员可开启战果宝箱";
            case "GUILD_WAR_CHEST_ALREADY_CLAIMED": return "你已领取本轮战果宝箱";
            case "GUILD_WAR_CHEST_OCCUPIED": return "该宝箱已被其他成员开启，请另选一个";
            case "GUILD_WAR_CHEST_REQUEST_CONFLICT": return "战果宝箱状态已变化，请重新查看";
            case "GUILD_WAR_CHEST_POSITION_INVALID":
            case "GUILD_WAR_CHEST_REQUEST_INVALID": return "战果宝箱位置无效";
            case "GUILD_SHOP_MEMBERSHIP_CHANGED":
            case "GUILD_DONATION_CHANGED": return "公会成员关系已变化，请重新打开窗口";
            case "GUILD_SHOP_RESET": return "公会商店已刷新，请重新确认兑换";
            case "GUILD_SHOP_PRODUCT_UNAVAILABLE": return "该公会商店商品暂未开放";
            case "GUILD_SHOP_LIMIT": return "已达到商品的每周兑换上限";
            case "GUILD_SHOP_INSUFFICIENT": return "公会勋章不足";
            case "GUILD_SHOP_REQUEST_INVALID":
            case "GUILD_DONATION_REQUEST_INVALID": return "公会操作参数无效";
            case "GUILD_SHOP_REQUEST_REUSED":
            case "GUILD_DONATION_REQUEST_CONFLICT": return "操作已变化，请重新打开窗口";
            case "GUILD_DONATION_RESET": return "已进入新的捐献周期，请重新确认";
            case "GUILD_DONATION_ALREADY_DONATED": return "今天已完成公会捐献";
            case "GUILD_DONATION_INSUFFICIENT": return "今天所选档位的捐献材料不足";
            case "GUILD_DONATION_CHEST_LOCKED": return "公会今日贡献尚未达到该宝箱要求";
            case "GUILD_DONATION_CHEST_CLAIMED": return "今天已领取该公会宝箱";
            case "GUILD_TECHNOLOGY_MAX": return "该职业科技已全部点亮";
            case "GUILD_TECHNOLOGY_STAGE_GAP": return "请先提升其他职业科技等级";
            case "GUILD_TECHNOLOGY_COST_INSUFFICIENT": return "公会贡献或金币不足";
            case "GUILD_TECHNOLOGY_DIAMONDS_INSUFFICIENT": return "钻石不足";
            case "GUILD_TECHNOLOGY_NOT_TRAINED": return "该职业还没有点亮的科技";
            case "GUILD_TECHNOLOGY_CHANGED": return "科技进度已更新，请重新确认";
            case "GUILD_TECHNOLOGY_REQUEST_INVALID":
            case "GUILD_TECHNOLOGY_REQUEST_CONFLICT": return "科技操作已失效，请重新确认";
            case "GUILD_DUNGEON_CHANGED": return "公会首领状态已更新，请确认后挑战";
            case "GUILD_DUNGEON_ATTEMPTS": return "今日公会副本挑战次数已用完";
            case "GUILD_DUNGEON_FORMATION_EMPTY": return "请先保存公会副本阵容";
            case "GUILD_DUNGEON_FORMATION_CHANGED": return "公会副本阵容已更新，请重新确认";
            case "GUILD_DUNGEON_FORMATION_INVALID": return "请选择符合阵型要求的英雄";
            case "GUILD_DUNGEON_BOSS_CLOSED": return "当前首领暂未开放挑战";
            case "GUILD_DUNGEON_BATTLE_UNAVAILABLE": return "战斗准备失败，请稍后重试";
            case "GUILD_DUNGEON_PURCHASE_CHANGED": return "挑战次数或价格已变化，请重新确认";
            case "GUILD_DUNGEON_PURCHASE_LIMIT": return "今日可购买次数已用完";
            case "GUILD_DUNGEON_ATTEMPTS_AVAILABLE": return "请先使用剩余挑战次数";
            case "GUILD_DUNGEON_DIAMONDS_INSUFFICIENT": return "钻石不足";
            case "GUILD_DUNGEON_REQUEST_CONFLICT":
            case "GUILD_DUNGEON_REQUEST_INVALID": return "公会副本操作已失效，请重新确认";
            case "GUILD_WORLD_BOSS_LOCKED": return "世界首领尚未达到开放条件";
            case "GUILD_WORLD_BOSS_PHASE": return "当前活动阶段无法进行该操作";
            case "GUILD_WORLD_BOSS_ROUND_CHANGED": return "世界首领活动已换轮，请重新确认";
            case "GUILD_WORLD_BOSS_FORMATION_INVALID": return "请选择符合阵型要求的英雄";
            case "GUILD_WORLD_BOSS_FORMATION_CHANGED": return "世界首领阵容已更新，请重新确认";
            case "GUILD_WORLD_BOSS_FORMATION_EMPTY": return "请先保存世界首领阵容";
            case "GUILD_WORLD_BOSS_HERO_LEVEL": return "选择达到世界首领出战等级的英雄";
            case "GUILD_WORLD_BOSS_ATTEMPTS": return "当前阶段的剩余次数已用完";
            case "GUILD_WORLD_BOSS_COOLDOWN": return "等待冷却结束后再试";
            case "GUILD_WORLD_BOSS_OPPONENT_CHANGED": return "掠夺对象的状态已更新，请重新选择";
            case "GUILD_WORLD_BOSS_REPLAY_MISSING": return "该掠夺战报已失效";
            case "GUILD_WORLD_BOSS_BATTLE_UNAVAILABLE": return "战斗准备失败，请稍后重试";
            case "GUILD_WORLD_BOSS_REQUEST_CONFLICT":
            case "GUILD_WORLD_BOSS_REQUEST_INVALID": return "世界首领操作已失效，请重新确认";
            case "QUEST_RESET": return "每日任务已刷新，请重新确认";
            case "QUEST_NOT_FOUND": return "该任务奖励已刷新";
            case "QUEST_NOT_COMPLETE": return "尚未达到领取条件";
            case "QUEST_ALREADY_CLAIMED": return "该奖励已领取";
            case "QUEST_REQUEST_INVALID":
            case "QUEST_REQUEST_CONFLICT": return "任务操作已变化，请重试";
            case "RANK_LOCKED": return "排行榜尚未开放";
            case "RANK_CROSS_LOCKED": return "跨服排行榜尚未开放";
            case "RANK_LIKE_RESET": return "排行榜已刷新，请重新点赞";
            case "RANK_ALREADY_LIKED": return "今天已为该榜点赞";
            case "RANK_LEADER_CHANGED": return "榜首已变化，请查看最新排行榜";
            case "RANK_REQUEST_CONFLICT":
            case "RANK_INVALID": return "排行榜操作已变化，请重试";
            case "MAIL_NOT_FOUND": return "该邮件已删除或过期";
            case "MAIL_ALREADY_CLAIMED": return "该邮件附件已领取";
            case "MAIL_DELETE_BLOCKED": return "请先阅读邮件并领取附件";
            case "MAIL_FULL": return "邮件箱已满";
            case "MAIL_INVALID":
            case "MAIL_REQUEST_CONFLICT": return "邮件操作已变化，请重试";
            case "FRIEND_NOT_FOUND": return "找不到该玩家";
            case "FRIEND_ALREADY": return "对方已是好友";
            case "FRIEND_BLOCKED": return "当前无法向对方发起好友操作";
            case "FRIEND_LIMIT": return "你的好友数量已达上限";
            case "FRIEND_TARGET_LIMIT": return "对方好友数量已达上限";
            case "FRIEND_APPLICATION_MISSING": return "该好友申请已处理";
            case "FRIEND_RELATION_MISSING": return "该好友关系已变化";
            case "FRIEND_BLOCK_LIMIT": return "黑名单数量已达上限";
            case "FRIEND_ALREADY_BLOCKED": return "对方已在黑名单中";
            case "FRIEND_NOT_BLOCKED": return "对方已解除拉黑";
            case "FRIEND_SEND_LIMIT": return "今日赠送次数已用完";
            case "FRIEND_ALREADY_SENT": return "今天已向对方赠送";
            case "FRIEND_NO_GIFTS": return "暂无可领取的礼物";
            case "FRIEND_DAY_CHANGED": return "友情礼物已跨日刷新，请重试";
            case "FRIEND_INVALID":
            case "FRIEND_REQUEST_CONFLICT": return "好友操作已变化，请重试";
            case "CHAT_LEVEL_REQUIRED": return "尚未达到当前频道的发言等级";
            case "CHAT_CHANNEL_UNAVAILABLE": return "当前无法访问此聊天频道或会话";
            case "CHAT_READ_ONLY": return "系统频道仅显示公告";
            case "CHAT_RATE_LIMIT": return "发送太快，请稍后再试";
            case "CHAT_CONTENT_TOO_LONG": return "消息过长，请缩短后重试";
            case "CHAT_CONTENT_RESTRICTED": return "消息含有无法发送的内容";
            case "CHAT_REQUEST_EXPIRED": return "原发送已超出历史保留范围";
            case "CHAT_REQUEST_CONFLICT":
            case "CHAT_INVALID": return "聊天操作无法完成，请重新确认";
            case "VIP_REQUEST_INVALID": return "VIP 任务参数无效";
            case "VIP_REQUEST_CONFLICT": return "VIP 任务操作已变化，请重新选择";
            case "VIP_TASK_TIER": return "当前档位无法领取该任务";
            case "VIP_TASK_UNAVAILABLE": return "该任务相关玩法尚未开放";
            case "VIP_TASK_NOT_REACHED": return "任务进度尚未达成";
            case "VIP_TASK_CLAIMED": return "该任务奖励已领取";
            case "DUNGEON_LEVEL": return "角色等级未达到副本开启条件";
            case "DUNGEON_STAGE": return "该副本关卡尚未开放";
            case "DUNGEON_PREVIOUS_STAGE": return "请先通关当前副本的上一关";
            case "DUNGEON_POWER": return "历史主线阵容最高战力未达到副本要求";
            case "DUNGEON_COUNT": return "今日副本次数已用完";
            case "DUNGEON_SWEEP_LOCKED": return "首次挑战胜利后可清扫";
            case "DUNGEON_COST_CHANGED": return "挑战费用已变化，请重新确认";
            case "DUNGEON_DIAMONDS": return "挑战所需钻石不足";
            case "DUNGEON_FORMATION": return "请先保存可出战的主线阵容";
            case "DUNGEON_BATTLE_UNAVAILABLE": return "当前阵容的技能尚不能用于此副本，请检查上阵英雄";
            case "DUNGEON_REQUEST_INVALID": return "副本操作参数无效，请重新选择";
            case "DUNGEON_REQUEST_CONFLICT": return "副本操作与原请求不一致，请重新确认";
            case "TOWER_LEVEL": return "角色达到16级后开放幻境之塔";
            case "TOWER_FLOOR": return "请挑战当前未通关楼层";
            case "TOWER_ENERGY": return "幻境之塔精力不足";
            case "TOWER_FORMATION_EMPTY": return "请先保存幻境之塔阵容";
            case "TOWER_FORMATION_CHANGED": return "阵容已变化，请重新打开出阵";
            case "TOWER_FORMATION_INVALID": return "幻境阵容不可用，请重新选将";
            case "TOWER_BATTLE_UNAVAILABLE": return "当前阵容无法进行幻境战斗";
            case "TOWER_SWEEP_FLOOR": return "只能扫荡已通关的最高楼层";
            case "TOWER_SWEEP_LIMIT": return "今日幻境扫荡次数已用完";
            case "TOWER_COST_CHANGED": return "扫荡费用已变化，请重新确认";
            case "TOWER_DIAMONDS": return "扫荡所需钻石不足";
            case "TOWER_MILESTONE_LOCKED": return "通关对应楼层后可领取";
            case "TOWER_MILESTONE_CLAIMED": return "该楼层奖励已领取";
            case "TOWER_REQUEST_INVALID": return "幻境操作参数无效，请重新选择";
            case "TOWER_REQUEST_CONFLICT": return "幻境操作与原请求不一致，请重新确认";
            case "DREAMLAND_LEVEL": return "角色达到25级后开放永恒梦境";
            case "DREAMLAND_FLOOR_UNAVAILABLE": return "当前楼层暂未开放";
            case "DREAMLAND_FORMATION_EMPTY": return "请先选择出战英雄";
            case "DREAMLAND_FORMATION_INVALID": return "梦境阵容不可用，请重新选将";
            case "DREAMLAND_BATTLE_UNAVAILABLE": return "当前阵容无法进行梦境战斗，请检查上阵英雄";
            case "DREAMLAND_BUFF_INVALID": return "可选增益已变化，请重新选择";
            case "DREAMLAND_PHASE":
            case "DREAMLAND_STATE_CHANGED": return "梦境进度已变化，正在同步";
            case "DREAMLAND_MILESTONE_LOCKED": return "通关对应楼层后可领取当前首通奖励";
            case "DREAMLAND_MILESTONE_CLAIMED": return "该首通奖励已领取";
            case "DREAMLAND_ASSIST_ALREADY_DISPATCHED": return "今日已派遣英雄";
            case "DREAMLAND_ASSIST_OWN_HERO": return "请选择自己拥有的英雄";
            case "DREAMLAND_ASSIST_UNAVAILABLE": return "该好友英雄当前不可借用，请重新选择";
            case "DREAMLAND_ASSIST_POWER": return "该英雄超出当前助战战力上限";
            case "DREAMLAND_REQUEST_INVALID": return "梦境操作参数无效，请重新选择";
            case "DREAMLAND_REQUEST_CONFLICT": return "梦境操作与原请求不一致，请重新确认";
            case "TRIAL_LEVEL": return "角色达到30级后开放勇者试炼";
            case "RAINBOW_LEVEL": return "角色达到35级后开放彩虹圣殿";
            case "RAINBOW_RANK": return "竞技场排名未达到挑战条件";
            case "RAINBOW_HOLDING": return "你已占据该神位";
            case "RAINBOW_COOLDOWN": return "挑战正在冷却中";
            case "RAINBOW_FORMATION_EMPTY": return "请先保存彩虹圣殿出战阵容";
            case "RAINBOW_FORMATION_CHANGED": return "圣殿阵容已更新，请重新确认";
            case "RAINBOW_FORMATION_INVALID": return "请选择可出战的圣殿英雄";
            case "RAINBOW_BATTLE_UNAVAILABLE": return "该神位守军目前无法挑战";
            case "RAINBOW_REPLAY_MISSING": return "该挑战记录已过期";
            case "RAINBOW_SEAT": return "该神位已失效，请重新打开彩虹圣殿";
            case "RAINBOW_REQUEST_INVALID":
            case "RAINBOW_REQUEST_CONFLICT": return "圣殿操作已失效，请重新确认";
            case "TRIAL_DIFFICULTY_ALREADY_SELECTED": return "今日已选择难度";
            case "TRIAL_DIFFICULTY_LOCKED": return "需要通关上一难度并达到对应战力";
            case "TRIAL_DIFFICULTY_UNAVAILABLE": return "该难度的守军规则尚未开放";
            case "TRIAL_FORMATION_INVALID": return "请选择满足要求的试炼英雄";
            case "TRIAL_NO_LIVING_HERO": return "试炼阵容中没有可出战的英雄";
            case "TRIAL_NODE_LOCKED": return "请先完成前面的关卡";
            case "TRIAL_CHEST_CLAIMED": return "该试炼宝箱已领取";
            case "TRIAL_BATTLE_UNAVAILABLE": return "当前战斗无法开始，请稍后重试";
            case "TRIAL_OPPONENT_UNAVAILABLE": return "当前试炼守军的战斗规则尚未开放";
            case "TRIAL_REVIVE_UNAVAILABLE": return "当前无法复活英雄";
            case "TRIAL_ASSIST_POWER": return "该英雄超出试炼助战战力上限";
            case "TRIAL_ASSIST_UNAVAILABLE": return "该支援当前不可操作，请重新选择";
            case "TRIAL_STATE_CHANGED": return "试炼进度已更新，请重新操作";
            case "TRIAL_CLOCK_REGRESSED": return "试炼刷新时间异常，请稍后重试";
            case "TRIAL_REQUEST_INVALID":
            case "TRIAL_REQUEST_CONFLICT": return "试炼操作已失效，请重新确认";
            case "TRIAL_SHOP_INSUFFICIENT": return "试炼之血不足";
            case "TRIAL_SHOP_LIMIT": return "该商品已达到本周限购";
            case "TRIAL_SHOP_OFFER_UNAVAILABLE": return "该试炼商品当前无法兑换";
            case "TRIAL_SHOP_RESET": return "试炼商店已刷新，请重新选择";
            case "TRIAL_SHOP_REQUEST_INVALID":
            case "TRIAL_SHOP_REQUEST_REUSED": return "试炼兑换请求已失效，请重新确认";
            case "ARENA_LEVEL": return "角色达到8级后开放竞技场";
            case "ARENA_OPPONENT": return "对手已变化，请重新选择";
            case "ARENA_TICKETS": return "免费次数已用完，竞技场门票不足";
            case "ARENA_DIAMONDS": return "购买竞技场门票所需的钻石不足";
            case "ARENA_BATTLE_UNAVAILABLE": return "请保存可出战的主线阵容后再挑战";
            case "ARENA_REPORT": return "该竞技场战报不可用";
            case "ARENA_FORMATION_INVALID": return "防守阵容包含无效格位或不可用英雄";
            case "ARENA_FORMATION_CHANGED": return "防守阵容已变化，请关闭并重新编辑";
            case "ARENA_SEASON_CHANGED": return "赛季已变更，请刷新后再领取";
            case "ARENA_CHEST": return "该竞技场宝箱不可用";
            case "ARENA_CHEST_CLAIMED": return "该宝箱已领取";
            case "ARENA_CHEST_COUNT": return "本赛季挑战次数不足";
            case "ARENA_LIKE_DAY": return "点赞日期已变化，请刷新榜单";
            case "ARENA_LIKE_TARGET": return "该玩家当前不可点赞";
            case "ARENA_LIKED": return "今天已经为该玩家点过赞";
            case "ARENA_LIKE_COUNT": return "今天的点赞次数已用完";
            case "ARENA_SHOP_REQUEST": return "竞技商店兑换参数无效";
            case "ARENA_SHOP_REFRESH": return "商店已刷新，请重新确认商品";
            case "ARENA_SHOP_OFFER": return "该商品当前不可兑换";
            case "ARENA_SHOP_LIMIT": return "已超过本周兑换数量";
            case "ARENA_SHOP_CURRENCY": return "竞技币不足";
            case "ARENA_REQUEST_INVALID": return "竞技场操作参数无效，请重新选择";
            case "ARENA_REQUEST_CONFLICT": return "竞技场操作与原请求不一致，请重新确认";
            case "IDEMPOTENCY_CONFLICT": return "操作与原请求不一致，请重新确认";
            default: return undefined;
        }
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
