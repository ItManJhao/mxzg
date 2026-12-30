/** 邮件相对时间和信封状态图，供列表与详情使用同一规则。 */
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { MailDetail, MailEntry } from "../data/MailData";

export class MailDisplayUtils {
    /** 保持邮件展示格式无状态。 */
    private constructor() {
    }

    /** 顺序对应预制体中的未读、已读、未读带附件、已读带附件图。 */
    public static frameIndex(entry: MailEntry): number {
        return (entry.hasAttachments && !entry.claimed ? 2 : 0) + (entry.read ? 1 : 0);
    }

    /** 模板按当前设备语种填充，历史邮件仍展示保存的原文。 */
    public static title(entry: MailEntry): string {
        return entry.titleLangId ? GlobalI18n.instance.t(entry.titleLangId, ...(entry.templateParams ?? [])) : entry.title;
    }

    /** 文案在显示时解析，打开旧回执也沿用切换后的语种。 */
    public static content(detail: MailDetail): string {
        // 旧模板描述击退首领，实际按本服达标档和个人正伤投递。沿用服务端冻结的档位参数。
        if (detail.contentLangId === 990000562) {
            return GlobalI18n.instance.t("floating.damageMail", ...(detail.templateParams ?? []));
        }
        return detail.contentLangId ? GlobalI18n.instance.t(detail.contentLangId, ...(detail.templateParams ?? [])) : detail.content;
    }

    /** 按服务端相对时间显示来信时间；同步前不猜测客户端时间。 */
    public static age(createdAt: number): string {
        const now = GlobalClock.instance.nowSeconds();
        if (now === null) {
            return "";
        }
        const seconds = Math.max(0, now - createdAt);
        if (seconds >= 86400) {
            return GlobalI18n.instance.t("mail.age.days", Math.floor(seconds / 86400));
        }
        if (seconds >= 3600) {
            return GlobalI18n.instance.t("mail.age.hours", Math.floor(seconds / 3600));
        }
        if (seconds >= 60) {
            return GlobalI18n.instance.t("mail.age.minutes", Math.floor(seconds / 60));
        }
        return GlobalI18n.instance.t("mail.age.seconds", seconds);
    }
}
