/**
 * 读写当前设备的音频、聊天收听和竞技场演出开关，沿用已发布的存储键与布尔编码。
 * 设置保存在 Cocos 本地存储中。存储受限时，各项选择在本次运行内继续生效。
 */
import { sys } from "cc";
import { GameLog } from "./GameLog";

export class DevicePreference {
    /** 背景音乐默认开启，沿用设置窗写入的布尔文本。 */
    public static readonly music = new DevicePreference("mxzg.audio.music", true, "true", "false");

    /** 短音效默认开启，沿用设置窗写入的布尔文本。 */
    public static readonly effects = new DevicePreference("mxzg.audio.effects", true, "true", "false");

    /** 全服聊天默认关闭，以数字字符保存设备的收听选择。 */
    public static readonly globalChat = new DevicePreference("mxzg.remake.chat.global.enabled", false, "1", "0");

    /** 竞技场默认播放挑战演出，跳过资格另由竞技场模块判断。 */
    public static readonly arenaSkipBattle = new DevicePreference("mxzg.arena.skipBattle", false, "1", "0");

    /** 最近从设备读到或由玩家设置的值，首次访问前为空。 */
    private value: boolean | undefined;

    /** 写入失败时优先使用内存中的选择，下次成功写入后恢复从设备读取。 */
    private memoryOnly = false;

    /**
     * 定义一个现有的设备设置。
     * @param key 客户端历史存储键。
     * @param defaultValue 设置缺失或编码无法识别时使用的原默认值。
     * @param enabledValue 开启时写入的文本。
     * @param disabledValue 关闭时写入的文本。
     */
    private constructor(
        private readonly key: string,
        private readonly defaultValue: boolean,
        private readonly enabledValue: string,
        private readonly disabledValue: string,
    ) {
    }

    /** 返回当前运行的值，仅首次访问读取设备，供频繁播放的音频入口使用。 */
    public get current(): boolean {
        return this.value ?? this.read();
    }

    /** 读取设备最新设置，读取失败时沿用本次运行的选择或原默认值。 */
    public read(): boolean {
        if (!this.memoryOnly) {
            try {
                const saved = sys.localStorage.getItem(this.key);
                this.value = this.defaultValue ? saved !== this.disabledValue : saved === this.enabledValue;
            } catch (error) {
                GameLog.shared.warnOnce("PLATFORM", "DevicePreference", "READ_" + this.key,
                    `读取本机设置 ${this.key} 失败，使用当前选择。${String(error)}`);
            }
        }
        return this.value ??= this.defaultValue;
    }

    /** 立即应用选择并尝试持久化，设备拒绝写入时保留内存值供本次运行使用。 */
    public write(enabled: boolean): void {
        this.value = enabled;
        try {
            sys.localStorage.setItem(this.key, enabled ? this.enabledValue : this.disabledValue);
            this.memoryOnly = false;
        } catch (error) {
            this.memoryOnly = true;
            GameLog.shared.warnOnce("PLATFORM", "DevicePreference", "WRITE_" + this.key,
                `保存本机设置 ${this.key} 失败，本次运行仍然生效。${String(error)}`);
        }
    }
}
