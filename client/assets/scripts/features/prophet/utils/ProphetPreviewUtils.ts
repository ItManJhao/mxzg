/** 放大镜仅显示所选池的下一次抽取。首抽优先级、保底阈值、权重分母与服务端一致。 */
import { PROPHET_PREVIEW } from "../data/ProphetPreviewData";

export class ProphetPreviewUtils {
    private constructor() {}

    /** 服务端池号从 1 开始，幸运值在抽取前达到阈值才进入保底段。 */
    public static stage(pool: number, firstDrawAvailable: boolean, miss: number) {
        const config = PROPHET_PREVIEW[pool - 1];
        const phase = firstDrawAvailable ? "first" : miss >= config.guarantee ? "guaranteed" : "ordinary";
        return { ...config[phase], title: "prophet.preview." + phase, guarantee: config.guarantee };
    }

    /** 仅在展示时舍入，保留最多四位小数。 */
    public static percent(weight: number, totalWeight: number): string {
        return Number((100 * weight / totalWeight).toFixed(4)) + "%";
    }
}
