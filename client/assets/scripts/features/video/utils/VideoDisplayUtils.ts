/** 录像馆列表与分享卡片共用的显示规则。分类号与胜负以服务器记录为准。 */
export class VideoDisplayUtils {
    private constructor() {}

    /** 公共榜与个人条目沿用同一组分类名。 */
    public static typeKey(type: number): string {
        return type === 1 ? "video.arena" : "video.plunder";
    }

    /** 以区服时区显示对战时间，入参单位为秒。 */
    public static time(seconds: number, locale: string): string {
        return new Intl.DateTimeFormat(locale || "zh-Hans", {
            timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", hour12: false,
        }).format(new Date(seconds * 1000));
    }

    /** won 对应传入的一方，防守方使用进攻方结果的反值。 */
    public static resultKey(won: boolean): string {
        return won ? "video.win" : "video.lose";
    }

    /** 只有收藏列表中的 entryId 可用来取消收藏。 */
    public static actionKey(favorites: boolean, kept: boolean): string {
        if (favorites) {
            return "video.unkeep";
        }
        return kept ? "video.kept" : "video.keep";
    }
}
