/**
 * 项目设备偏好：保留已发布的存储键、布尔编码和默认值。
 * 设置窗、聊天和竞技场共用各自的设备实例，切换角色后仍保留选择。
 */
import { sys } from "cc";
import { DevicePreference } from "../../kernel/core/DevicePreference";
import { GlobalLog } from "../../kernel/core/GlobalLog";

const LANGUAGE_KEY = "mxzg.language";

export class GamePreferences {
    /** 存储受限时，在本次应用运行内继续使用玩家选择。 */
    private static temporaryLanguage: string | undefined;

    private constructor() {
    }

    public static readonly music = new DevicePreference("mxzg.audio.music", true, "true", "false");

    public static readonly effects = new DevicePreference("mxzg.audio.effects", true, "true", "false");

    public static readonly globalChat = new DevicePreference("mxzg.remake.chat.global.enabled", false, "1", "0");

    public static readonly arenaSkipBattle = new DevicePreference("mxzg.arena.skipBattle", false, "1", "0");

    /** 保存每个角色已经实际展示的现金奖励回执，避免重启游戏后又弹一次。 */
    public static readonly commerceRewards = {
        has(roleId: string, receiptId: string): boolean {
            return GamePreferences.readCommerceRewards(roleId).includes(receiptId);
        },
        remember(roleId: string, receiptId: string): void {
            const seen = GamePreferences.readCommerceRewards(roleId);
            if (!seen.includes(receiptId)) {
                try {
                    sys.localStorage.setItem("mxzg.commerce.rewards." + roleId, seen.concat(receiptId).slice(-100).join(","));
                } catch (error) {
                    GlobalLog.shared.warnOnce("PLATFORM", "GamePreferences", "COMMERCE_REWARD_STORAGE", String(error));
                }
            }
        },
    };

    private static readCommerceRewards(roleId: string): string[] {
        try {
            return (sys.localStorage.getItem("mxzg.commerce.rewards." + roleId) ?? "").split(",");
        } catch {
            return [];
        }
    }

    /** 空串表示跟随设备。角色资料没有此设备设置的写权限。 */
    public static readonly language = {
        read(): string {
            try {
                return GamePreferences.temporaryLanguage ?? sys.localStorage.getItem(LANGUAGE_KEY) ?? "";
            } catch {
                return GamePreferences.temporaryLanguage ?? "";
            }
        },
        write(locale: string): void {
            try {
                sys.localStorage.setItem(LANGUAGE_KEY, locale);
                GamePreferences.temporaryLanguage = undefined;
            } catch (error) {
                GamePreferences.temporaryLanguage = locale;
                GlobalLog.shared.warnOnce("PLATFORM", "GamePreferences", "LANGUAGE_STORAGE", "语言选择使用本次运行内存：" + String(error));
            }
        },
    };
}
