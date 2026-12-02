/**
 * 将时长转换为界面文字。各页面根据已校准的服务器时间计算剩余秒数，并处理到期或未同步状态。
 */
export class GlobalTimeUtils {
    /** 界面直接调用静态方法格式化时长。 */
    private constructor() {
    }

    /**
     * 将有限的秒数向下取整，负值显示为零，输出至少两位的总小时以及两位的分、秒。
     * 跨日时继续累计小时，例如一周显示为 168:00:00。
     */
    public static formatHoursMinutesSeconds(seconds: number): string {
        const totalSeconds = Math.max(0, Math.floor(seconds));
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor(totalSeconds / 60) % 60;
        return [hours, minutes, totalSeconds % 60]
            .map(part => String(part).padStart(2, "0"))
            .join(":");
    }
}
