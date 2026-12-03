/**
 * 主城入口定义与门槛查询：底栏读取CITY_BAR，地图按动态路由查询入口。
 * 入口门槛从已安装的 ProjectConfigStore 读取；底栏导航与页面返回由应用层处理。
 */
import { EntryGateUtils } from "./EntryGateUtils";
import { ProjectConfigStore } from "./ProjectConfigStore";
import { GlobalConfig } from "./GlobalConfig";
import type { OpenConditionRow, SystemGateRow } from "./GlobalConfig";
/**
 * 主城底栏和「玩法」列表。
 * gateId 对齐 opencondition.id；serverGateKey 对齐 system_gate.key。
 * 都不填表示随时可进（主城、玩法目录本身）。
 */
export interface NavEntry {
    id: string;
    title: string;
    gateId?: string;
    serverGateKey?: string;
    blurb: string;
}
/**
 * 导航根。召唤、铁匠铺、玩法仍算根页，方便从建筑和「玩法」列表进。
 * 画在底栏上的是 CITY_BAR，不是这一组。
 */
const BOTTOM_TABS: NavEntry[] = [
    { id: "city", title: "主城", blurb: "主城" },
    { id: "hero", title: "英雄", gateId: "main_hero", blurb: "英雄列表、详情与升级" },
    { id: "summon", title: "召唤", gateId: "main_summon", blurb: "普通免费首抽" },
    { id: "smith", title: "铁匠铺", gateId: "main_smith_shop", blurb: "合成装备与宝石，查看精灵和神装" },
    { id: "plays", title: "玩法", blurb: "按主线等级或开服天开启" },
];
/**
 * 主城底栏七格：主城、英雄、背包、战斗、副本、公会、VIP。
 * 「副本」的图文件名仍是 skin（lbl-skin / spr-skin），字是副本。
 * 最右一格使用日服皇冠和 VIP 字，旧入口标识 fetter 进入契约任务。
 * 战斗在正中，略大、略高。不使用日文文案。
 */
export const CITY_BAR: NavEntry[] = [
    { id: "city", title: "主城", blurb: "主城" },
    { id: "hero", title: "英雄", gateId: "main_hero", blurb: "英雄列表、详情与升级" },
    { id: "bag", title: "背包", gateId: "bag", blurb: "强化石、英雄碎片，以及可使用的金币袋和经验药水" },
    { id: "battle", title: "战斗", blurb: "主线战斗" },
    { id: "dungeon", title: "副本", gateId: "main_mission_hall", blurb: "副本大厅" },
    { id: "clan", title: "公会", gateId: "main_clan", blurb: "查找、创建与加入公会" },
    { id: "fetter", title: "VIP", gateId: "main_fetter", blurb: "VIP" },
];
/** 主城入口与门槛的纯查询；实际页面栈仍由应用导航持有。 */
export class CityNavigationUtils {
    /** 仅通过静态入口使用，禁止创建无意义的工具实例。 */
    private constructor() {
    }

    /** 返回主城入口共用的两张已安装配置表；任一表尚未就绪时返回 null。 */
    public static readCityGates(): GateSnapshot | null {
        if (ProjectConfigStore.instance.status(GlobalConfig.OpenCondition).state !== "ready"
            || ProjectConfigStore.instance.status(GlobalConfig.SystemGate).state !== "ready") {
            return null;
        }
        return {
            opencondition: ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition),
            systemGate: ProjectConfigStore.instance.getConfig(GlobalConfig.SystemGate),
        };
    }

    /** 从已安装配置取得底栏入口条件，锁标和导航用同一行。 */
    public static bottomGate(id: string): OpenConditionRow | undefined {
        const gateId = CITY_BAR.find(entry => entry.id === id)?.gateId;
        if (!gateId || ProjectConfigStore.instance.status(GlobalConfig.OpenCondition).state !== "ready") {
            return undefined;
        }
        return ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, gateId);
    }

    /** 按主城动态路由id查找入口定义；不存在时返回null，不创建页面。 */
    public static findNavEntry(id: string): NavEntry | null {
        for (let i = 0; i < BOTTOM_TABS.length; i++) {
            if (BOTTOM_TABS[i].id === id) {
                return BOTTOM_TABS[i];
            }
        }
        for (let i = 0; i < PLAY_ENTRIES.length; i++) {
            if (PLAY_ENTRIES[i].id === id) {
                return PLAY_ENTRIES[i];
            }
        }
        for (let i = 0; i < CITY_BAR.length; i++) {
            if (CITY_BAR[i].id === id) {
                return CITY_BAR[i];
            }
        }
        return null;
    }

    /**
     * 未开启时仍显示按钮。hint 给 Toast。
     * 表里没有对应 id 时当作已开启，避免样例表缺行就把入口卡死。
     * 配置还没加载、又写了 gate 时先锁上。
     */
    public static entryAccess(entry: NavEntry, level: number, openDay: number, db: GateSnapshot | null): EntryAccess {
        if (!entry.gateId && !entry.serverGateKey) {
            return { open: true, hint: "" };
        }
        if (!db) {
            return { open: false, hint: entry.title + "未开启，配置未加载" };
        }
        const reasons: string[] = [];
        let blocked = false;
        if (entry.gateId) {
            const row = CityNavigationUtils.findOpen(db.opencondition, entry.gateId);
            if (row && !EntryGateUtils.isEntryOpen(row, level, openDay)) {
                blocked = true;
                if (row.condition_type === 1 && level < row.level) {
                    reasons.push("主线达到 Lv" + row.level);
                }
                if (row.open_server_day > 0 && openDay < row.open_server_day) {
                    reasons.push("开服第" + row.open_server_day + "天");
                }
            }
        }
        if (entry.serverGateKey) {
            const gate = CityNavigationUtils.findGate(db.systemGate, entry.serverGateKey);
            if (gate && !EntryGateUtils.isServerGateOpen(gate, openDay)) {
                blocked = true;
                const text = "开服第" + gate.open_server_day + "天";
                if (reasons.indexOf(text) < 0) {
                    reasons.push(text);
                }
            }
        }
        if (!blocked) {
            return { open: true, hint: "" };
        }
        if (reasons.length === 0) {
            reasons.push("尚未达到开启条件");
        }
        return { open: false, hint: entry.title + "未开启，需要" + reasons.join("、") };
    }

    /** 按入口id取得门槛行；配置中不存在时返回null。 */
    private static findOpen(rows: readonly OpenConditionRow[], id: string): OpenConditionRow | null {
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].id === id) {
                return rows[i];
            }
        }
        return null;
    }

    /** 按服务器门槛键取得配置行；不存在时返回null。 */
    private static findGate(rows: readonly SystemGateRow[], key: string): SystemGateRow | null {
        for (let i = 0; i < rows.length; i++) {
            if (rows[i].key === key) {
                return rows[i];
            }
        }
        return null;
    }
}
/** 不放底栏的系统。背包在这里，避免底栏塞不下。 */
const PLAY_ENTRIES: NavEntry[] = [
    { id: "idle", title: "挂机", blurb: "时长、收益预览、快速作战。主城按钮也能进" },
    {
        id: "login7",
        title: "七日登录",
        blurb: "按角色登录天领七日奖励。新号第1天可进，主城按钮也能进",
    },
    {
        id: "goal7",
        title: "七日目标",
        blurb: "任务进度、前往和领奖。第7日通关第70关仍锁着，主城按钮也能进",
    },
    {
        id: "shop",
        title: "商店",
        blurb: "用金币或钻石买强化石、小金币袋和经验药水。新号可进，主城按钮也能进",
    },
    {
        id: "gift",
        title: "礼包",
        blurb: "升级有礼、每日礼包、首充和累充。模拟充值，不走真实支付。主城按钮也能进",
    },
    {
        id: "limited",
        title: "限时活动",
        blurb: "限时兑换、点石成金和限时礼包。主城按钮也能进",
    },
    { id: "bag", title: "背包", gateId: "bag", blurb: "强化石、英雄碎片，以及可使用的金币袋和经验药水" },
    { id: "fetter", title: "VIP", gateId: "main_fetter", blurb: "VIP" },
    { id: "mail", title: "邮件", gateId: "mail", blurb: "系统欢迎、开服补给和公告。主城按钮也能进" },
    { id: "arena", title: "竞技场", gateId: "main_pvp", blurb: "积分、固定对手、一键挑战。主线 Lv8" },
    { id: "main_black_market", title: "黑市", gateId: "main_black_market", blurb: "购买道具和兑换商品，限购按货架周期更新" },
    { id: "main_altar", title: "祭坛", gateId: "main_altar", blurb: "遣散英雄、兑换灵魂石碎片商品与英雄重生" },
    { id: "main_blessingpool", title: "许愿所", gateId: "main_blessingpool", blurb: "参与常规与高级祈福，领取幸运值奖励并兑换四叶草商品" },
    { id: "cafe", title: "咖啡馆", gateId: "main_pub_task", blurb: "派遣英雄完成酒馆任务，领取任务奖励。" },
    { id: "daily", title: "日常副本", gateId: "main_mission", blurb: "金币副本。看剩余次数和奖励预览，主线 Lv15 开启" },
    { id: "tower", title: "幻境之塔", gateId: "main_fantasy_tower", blurb: "当前层与挑战。胜利给金币和强化石，主线 Lv16 开启" },
    {
        id: "magic",
        title: "幻魔塔",
        gateId: "magic_tower",
        serverGateKey: "magic_tower_open_day",
        blurb: "幻魔塔按开服天开启",
    },
];
export interface GateSnapshot {
    opencondition: readonly OpenConditionRow[];
    systemGate: readonly SystemGateRow[];
}
export interface EntryAccess {
    open: boolean;
    hint: string;
}
