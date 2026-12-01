/**
 * 为预览和根页面加载失败日志读取当前 Cocos 宿主的显示环境。
 * 这些值仅用于本机排查，窗口尺寸按需读取，以反映转屏和调整窗口后的结果。
 */
import { screen, sys } from "cc";

export class DeviceInfoUtils {
    /** 显示诊断按需读取引擎，无需创建实例。 */
    private constructor() {}

    /** 返回引擎报告的平台、操作系统、系统语言和窗口物理像素，无法取得的字段为 null。 */
    public static snapshot() {
        return {
            platform: sys.platform || null,
            os: sys.os || null,
            language: sys.languageCode || null,
            windowPixels: this.readWindowPixels(),
        };
    }

    /** 在窗口尚未就绪或宿主不提供尺寸时保留其他诊断字段，确保加载失败仍能进入重试。 */
    private static readWindowPixels(): { width: number; height: number } | null {
        try {
            const { width, height } = screen.windowSize;
            if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
                return { width, height };
            }
        } catch {
            // 部分宿主在画布创建前读取窗口尺寸会抛错，此时没有可供诊断的物理尺寸。
        }
        return null;
    }
}
