/** 按当前语种显示服务端公告，兼容仍无参数的已发布旧公告。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { ChatMessage } from "../data/ChatData";

const templates = new Map<number, { key: string; count: number; legacy?: RegExp }>([
    [1, { key: "chat.notice.createGuild", count: 2,
        legacy: /^((?:(?!创建了)[^\r\n])+)创建了((?:(?!创建了)[^\r\n])+)公会，实力宏厚，赶紧前往加入吧！$/ }],
    [2, { key: "chat.notice.joinGuild", count: 1,
        legacy: /^([^\r\n]+)加入了公会大家庭，公会实力得到大幅度提升！欢迎欢迎！$/ }],
    [5, { key: "chat.notice.guildWarWin", count: 0,
        legacy: /^凭借全体成员的出色表现，获得了本轮公会战的最终胜利，希望再接再厉！$/ }],
    [171, { key: "chat.notice.chapterClear", count: 2,
        legacy: /^([^\r\n]+)成功通关主线副本(\d+)关，领取了强力五星英雄，真是让人羡慕！$/ }],
    [172, { key: "chat.notice.towerClear", count: 2,
        legacy: /^([^\r\n]+)成功通关幻境之塔(\d+)层，领取了强力五星英雄，真是让人羡慕！$/ }],
    // 新殿堂公告从首次发布就提供昵称和名次，缺参时保留服务端正文。
    [181, { key: "chat.notice.heroPalaceFire", count: 2 }],
    [182, { key: "chat.notice.heroPalaceWater", count: 2 }],
    [183, { key: "chat.notice.heroPalaceWood", count: 2 }],
    [184, { key: "chat.notice.heroPalaceLight", count: 2 }],
    [185, { key: "chat.notice.heroPalaceDark", count: 2 }],
    [186, { key: "chat.notice.heroPalaceAll", count: 2 }],
]);

export class ChatNoticeUtils {
    private constructor() { }

    /** 玩家正文保持原样，结构化参数优先，未知或歧义公告沿用原文。 */
    public static displayText(message: ChatMessage): string {
        const template = message.roleId ? undefined : templates.get(message.noticeId ?? 0);
        if (!template) {
            return message.text;
        }
        const args = message.noticeArgs?.length ? message.noticeArgs : template.legacy?.exec(message.text)?.slice(1);
        return args?.length === template.count ? GlobalI18n.instance.t(template.key, ...args) : message.text;
    }
}
