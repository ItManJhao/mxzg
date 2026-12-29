/** 玩法目录与主城聚合红点共用的显示门槛。配置和等级只读，导航仍由主城负责。 */
import { EntryGateUtils } from "../../../game/config/EntryGateUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { CITY_DIRECTORY, type CityDirectoryEntry } from "../data/CityDirectoryData";

export class CityDirectoryUtils {
    private constructor() {}

    /** 世界等级取已同步资产，目录与远古战场、魔方开窗共用。 */
    public static worldLevel(): number {
        return HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
    }

    /** 与主城导航一致，尚无可信开服日时按 0 处理，不按设备时间推算。 */
    public static access(entry: CityDirectoryEntry, level: number, openDay = 0) {
        const gate = ProjectConfigStore.instance.getConfig(GlobalConfig.OpenCondition, entry.gateId);
        const i18n = GlobalI18n.instance;
        const title = i18n.t(entry.titleKey);
        if (!gate) {
            return { open: false, title, status: i18n.t("city.needCondition"), hint: i18n.t("city.pending", title) };
        }
        if ((entry.id === "main_magic_cube" || entry.id === "ancient-battlefield")
            && CityDirectoryUtils.worldLevel() < (gate.world_level ?? 0)) {
            return {
                open: false, title, status: i18n.t("city.needCondition"),
                hint: entry.id === "main_magic_cube" ? i18n.t("socket.failure.MAGIC_CUBE_LOCKED")
                    : i18n.t("heroGrowth.god.worldGate", gate.world_level),
            };
        }
        if (EntryGateUtils.isEntryOpen(gate, level, openDay)) {
            return { open: true, title, status: i18n.t("city.directory.open"), hint: "" };
        }
        if (gate.condition_type === 1 && level < gate.level) {
            return {
                open: false, title, status: i18n.t("city.directory.level", gate.level),
                hint: i18n.t("city.levelGate", gate.level, title),
            };
        }
        return {
            open: false, title, status: i18n.t("city.directory.day", gate.open_server_day),
            hint: i18n.t("city.locked", title, i18n.t("city.needDay", gate.open_server_day)),
        };
    }

    /** 必须逐项过滤锁态，不能用包含无关分支的主城总红点替代。 */
    public static hasReminder(level: number): boolean {
        return CITY_DIRECTORY.some(entry => entry.redDot && GlobalRedDot.instance.isVisible(entry.redDot)
            && CityDirectoryUtils.access(entry, level).open);
    }
}
