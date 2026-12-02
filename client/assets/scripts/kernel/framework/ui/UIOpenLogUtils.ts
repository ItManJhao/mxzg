/**
 * 界面打开耗时日志：由 GlobalUI 在页面 whenReady 完成后调用。
 * 起点和页面生命周期归 GlobalUI，本文件只格式化日志，不再保存另一套计时状态。
 */
import { GlobalLog } from "../../core/GlobalLog";
/** 统一界面完成日志格式，不保存第二份页面计时状态。 */
export class UIOpenLogUtils {
    /** 仅通过静态入口使用，禁止创建无意义的工具实例。 */
    private constructor() {
    }

    /** 从预制体路径取显示名称，去掉目录和 .prefab 后缀。 */
    private static prefabBaseName(path: string): string {
        const name = path.split("/").pop() || path;
        return name.replace(/\.prefab$/, "");
    }

    /** 记录一次成功打开；耗时截至 whenReady 兑现，不包含后续按需贴图完成。 */
    public static logViewReady(viewName: string, prefabPath: string, started: number, tag = "GlobalUI"): void {
        const prefab = UIOpenLogUtils.prefabBaseName(prefabPath);
        const elapsedMs = Math.max(0, Math.round(GlobalLog.monoNow() - started));
        GlobalLog.shared.openView(viewName || prefab || "(none)", prefab || "(none)", { ms: elapsedMs, tag });
    }
}
