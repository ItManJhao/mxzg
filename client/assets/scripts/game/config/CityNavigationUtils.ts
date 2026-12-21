/**
 * 主城入口定义与门槛查询：底栏读取CITY_BAR，地图按动态路由查询入口。
 * 入口门槛从已安装的 ProjectConfigStore 读取；底栏导航与页面返回由应用层处理。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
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
type NavSpec = Omit<NavEntry, "title" | "blurb"> & { titleKey: string; blurbKey: string };

const BOTTOM_TABS: NavSpec[] = [
    { id: "city", titleKey: "city.city", blurbKey: "city.city" },
    { id: "hero", titleKey: "city.hero", gateId: "main_hero", blurbKey: "city.description.hero" },
    { id: "summon", titleKey: "2807", gateId: "main_summon", blurbKey: "city.description.summon" },
    { id: "smith", titleKey: "4308", gateId: "main_smith_shop", blurbKey: "city.description.smith" },
    { id: "plays", titleKey: "city.plays", blurbKey: "city.description.plays" },
];
/**
 * 主城底栏七格：主城、英雄、背包、战斗、副本、公会、VIP。
 * 「副本」的图文件名仍是 skin（lbl-skin / spr-skin），字是副本。
 * 最右一格使用日服皇冠和 VIP 字，旧入口标识 fetter 进入契约任务。
 * 战斗在正中，略大、略高。不使用日文文案。
 */
export const CITY_BAR: NavSpec[] = [
    { id: "city", titleKey: "city.city", blurbKey: "city.city" },
    { id: "hero", titleKey: "city.hero", gateId: "main_hero", blurbKey: "city.description.hero" },
    { id: "bag", titleKey: "city.bag", gateId: "bag", blurbKey: "city.description.bag" },
    { id: "battle", titleKey: "city.battle", blurbKey: "city.description.battle" },
    { id: "dungeon", titleKey: "city.dungeon", gateId: "main_mission_hall", blurbKey: "city.hall" },
    { id: "clan", titleKey: "city.clan", gateId: "main_clan", blurbKey: "city.description.clan" },
    { id: "fetter", titleKey: "city.fetter", gateId: "main_fetter", blurbKey: "city.fetter" },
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
        const entry = BOTTOM_TABS.find(item => item.id === id) ?? PLAY_ENTRIES.find(item => item.id === id)
            ?? CITY_BAR.find(item => item.id === id);
        if (entry) {
            return { ...entry, title: GlobalI18n.instance.t(entry.titleKey), blurb: GlobalI18n.instance.t(entry.blurbKey) };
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
            return { open: false, hint: GlobalI18n.instance.t("city.gateConfig", entry.title) };
        }
        const reasons: string[] = [];
        let blocked = false;
        if (entry.gateId) {
            const row = CityNavigationUtils.findOpen(db.opencondition, entry.gateId);
            if (row && !EntryGateUtils.isEntryOpen(row, level, openDay)) {
                blocked = true;
                if (row.condition_type === 1 && level < row.level) {
                    reasons.push(GlobalI18n.instance.t("city.needLevel", row.level));
                }
                if (row.open_server_day > 0 && openDay < row.open_server_day) {
                    reasons.push(GlobalI18n.instance.t("city.needDay", row.open_server_day));
                }
            }
        }
        if (entry.serverGateKey) {
            const gate = CityNavigationUtils.findGate(db.systemGate, entry.serverGateKey);
            if (gate && !EntryGateUtils.isServerGateOpen(gate, openDay)) {
                blocked = true;
                const text = GlobalI18n.instance.t("city.needDay", gate.open_server_day);
                if (reasons.indexOf(text) < 0) {
                    reasons.push(text);
                }
            }
        }
        if (!blocked) {
            return { open: true, hint: "" };
        }
        if (reasons.length === 0) {
            reasons.push(GlobalI18n.instance.t("city.needCondition"));
        }
        return { open: false, hint: GlobalI18n.instance.t("city.locked", entry.title, reasons.join(GlobalI18n.instance.t("city.listSeparator"))) };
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
const PLAY_ENTRIES: NavSpec[] = [
    { id: "idle", titleKey: "city.idle", blurbKey: "city.description.idle" },
    {
        id: "login7",
        titleKey: "city.login7",
        blurbKey: "city.description.login7",
    },
    {
        id: "goal7",
        titleKey: "city.sevenGoals",
        blurbKey: "city.description.goal7",
    },
    {
        id: "shop",
        titleKey: "4307",
        blurbKey: "city.description.shop",
    },
    {
        id: "gift",
        titleKey: "city.gifts",
        blurbKey: "city.description.gift",
    },
    {
        id: "limited",
        titleKey: "city.limited",
        blurbKey: "city.description.limited",
    },
    { id: "bag", titleKey: "city.bag", gateId: "bag", blurbKey: "city.description.bag" },
    { id: "fetter", titleKey: "city.fetter", gateId: "main_fetter", blurbKey: "city.fetter" },
    { id: "mail", titleKey: "city.mail", gateId: "mail", blurbKey: "city.description.mail" },
    { id: "arena", titleKey: "4313", gateId: "main_pvp", blurbKey: "city.description.arena" },
    { id: "main_black_market", titleKey: "4322", gateId: "main_black_market", blurbKey: "city.description.blackmarket" },
    { id: "main_altar", titleKey: "4310", gateId: "main_altar", blurbKey: "city.description.altar" },
    { id: "main_hero_palace", titleKey: "4327", gateId: "main_hero_palace", blurbKey: "heroPalace.description" },
    { id: "main_prophet_tree", titleKey: "4311", gateId: "main_prophet_tree", blurbKey: "city.description.prophet" },
    { id: "main_blessingpool", titleKey: "city.blessing", gateId: "main_blessingpool", blurbKey: "city.description.blessingpool" },
    { id: "cafe", titleKey: "4309", gateId: "main_pub_task", blurbKey: "city.description.tavern" },
    { id: "daily", titleKey: "city.daily", gateId: "main_mission", blurbKey: "city.description.daily" },
    { id: "tower", titleKey: "4316", gateId: "main_fantasy_tower", blurbKey: "city.description.tower" },
    {
        id: "magic",
        titleKey: "city.demonTower",
        gateId: "magic_tower",
        serverGateKey: "magic_tower_open_day",
        blurbKey: "city.description.demonTower",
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
