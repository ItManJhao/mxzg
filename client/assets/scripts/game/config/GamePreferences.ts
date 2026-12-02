/**
 * 项目设备偏好：保留已发布的存储键、布尔编码和默认值。
 * 设置窗、聊天和竞技场共用各自的设备实例，切换角色后仍保留选择。
 */
import { DevicePreference } from "../../kernel/core/DevicePreference";

export class GamePreferences {
    private constructor() {
    }

    public static readonly music = new DevicePreference("mxzg.audio.music", true, "true", "false");

    public static readonly effects = new DevicePreference("mxzg.audio.effects", true, "true", "false");

    public static readonly globalChat = new DevicePreference("mxzg.remake.chat.global.enabled", false, "1", "0");

    public static readonly arenaSkipBattle = new DevicePreference("mxzg.arena.skipBattle", false, "1", "0");
}
