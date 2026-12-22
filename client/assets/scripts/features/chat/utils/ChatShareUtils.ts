/** 聊天分享卡仅按服务器摘要和本地语种投影，胜负由录像馆按查看权限另行读取。 */
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { ChatMessage, ChatShareCard } from "../data/ChatData";

export class ChatShareUtils {
    private constructor() { }

    /** 未达等级、其他频道及无分享凭据的普通正文都不生成可点卡片。 */
    public static card(message: ChatMessage, viewerLevel: number, minimumLevel: number): ChatShareCard | undefined {
        if (viewerLevel < minimumLevel || (message.channel !== "world" && message.channel !== "guild")) {
            return undefined;
        }
        return message.share;
    }

    /** 动态标题使用本服分类或当前语种英雄名，不展示服务端的占位正文。 */
    public static caption(share: ChatShareCard): string {
        if (share.shareType === "VIDEO") {
            return GlobalI18n.instance.t(share.videoType === 1 ? "chat.shareArena" : "chat.sharePlunder");
        }
        return ProjectConfigStore.instance.getConfig(GlobalConfig.Language, share.templateId)?.value
            ?? GlobalI18n.instance.t("hero.detail.unknownTemplate", share.templateId);
    }

    /** 服务端 won 恒从进攻方视角表示，不随发卡人或阅读者切换。 */
    public static verdict(won: boolean): string {
        return GlobalI18n.instance.t(won ? "chat.shareWin" : "chat.shareLoss");
    }
}
