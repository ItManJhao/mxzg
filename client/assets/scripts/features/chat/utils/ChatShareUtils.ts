/** 聊天分享卡仅按服务器摘要和本地语种投影，胜负由录像馆按查看权限另行读取。 */
import { EntryGateUtils } from "../../../game/config/EntryGateUtils";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { ChatMessage, ChatShareCard } from "../data/ChatData";

export class ChatShareUtils {
    private constructor() { }

    /** 世界等级随名册快照交付，未同步时不提前开放英雄分享。 */
    public static get worldLevel(): number {
        return HeroRosterModel.instance.snapshot.godEquipment?.worldLevel ?? 0;
    }

    /** 聊天发言、发卡与读卡都受系统表的普通发言等级约束。 */
    public static get sendLevel(): number {
        const system = ProjectConfigStore.instance.getFileByPath("config/system") as {
            readonly rows: readonly { readonly key: string; readonly value: unknown }[];
        };
        const level = system.rows.find(row => row.key === "chat_unlock_main_level")?.value;
        if (typeof level !== "number" || !Number.isInteger(level) || level <= 0) {
            throw new Error("聊天发言等级配置不完整");
        }
        return level;
    }

    /** 世界 2、公会 3 各读自己的原表行，叠加普通发言等级，不修改原始配置。 */
    public static heroGate(channel: 2 | 3) {
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition,
            channel === 2 ? "main_chat_world_share" : "main_chat_clan_share");
        const level = Math.max(gate.level, this.sendLevel);
        return level === gate.level ? gate : { ...gate, level };
    }

    public static heroOpen(channel: 2 | 3, level: number, world = this.worldLevel): boolean {
        const gate = this.heroGate(channel);
        return world >= (gate.world_level ?? 0) && EntryGateUtils.isEntryOpen(gate, level, 0);
    }

    /** 仅战报发卡和读卡同时要求录像馆和普通发言权限。 */
    public static videoOpen(level: number): boolean {
        const gate = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, "main_video_studio");
        return level >= this.sendLevel && EntryGateUtils.isEntryOpen(gate, level, 0);
    }

    /** 任一门槛跨越时重读旧消息，避免升级缺卡或降级后仍持有旧镜像。 */
    public static accessChanged(before: number, beforeWorld: number, level: number, world: number): boolean {
        return this.videoOpen(before) !== this.videoOpen(level)
            || this.heroOpen(2, before, beforeWorld) !== this.heroOpen(2, level, world)
            || this.heroOpen(3, before, beforeWorld) !== this.heroOpen(3, level, world);
    }

    /** 未达对应等级、其他频道及无分享凭据的普通正文都不生成可点卡片。 */
    public static card(message: ChatMessage, viewerLevel: number): ChatShareCard | undefined {
        if (!message.share || (message.channel !== "world" && message.channel !== "guild")) {
            return undefined;
        }
        const open = message.share.shareType === "VIDEO" ? this.videoOpen(viewerLevel)
            : this.heroOpen(message.channel === "world" ? 2 : 3, viewerLevel);
        return open ? message.share : undefined;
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
