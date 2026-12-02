/**
 * 按调用方提供的键和编码保存设备上的布尔偏好。
 * Cocos 本地存储受限时，当前选择保留在本次运行中。
 */
import { sys } from "cc";
import { GlobalLog } from "./GlobalLog";

export class DevicePreference {
    /** 最近从设备读到或由玩家设置的值，首次访问前为空。 */
    private value: boolean | undefined;

    /** 写入失败时优先使用内存中的选择，下次成功写入后恢复从设备读取。 */
    private memoryOnly = false;

    /**
     * 定义一个设备设置。
     * @param key 调用方分配的存储键。
     * @param defaultValue 设置缺失或编码无法识别时使用的默认值。
     * @param enabledValue 开启时写入的文本。
     * @param disabledValue 关闭时写入的文本。
     */
    public constructor(
        private readonly key: string,
        private readonly defaultValue: boolean,
        private readonly enabledValue: string,
        private readonly disabledValue: string,
    ) {
    }

    /** 返回当前运行的值，仅首次访问读取设备，供高频读取入口使用。 */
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
                GlobalLog.shared.warnOnce("PLATFORM", "DevicePreference", "READ_" + this.key,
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
            GlobalLog.shared.warnOnce("PLATFORM", "DevicePreference", "WRITE_" + this.key,
                `保存本机设置 ${this.key} 失败，本次运行仍然生效。${String(error)}`);
        }
    }
}
