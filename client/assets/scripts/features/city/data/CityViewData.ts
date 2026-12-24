/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */

export interface TabState {
    /** 对应 CITY_BAR 的导航标识。 */
    readonly id: string;
    /** 导航文案；固定字图由预制体提供，不从此字段拼装节点。 */
    readonly text: string;
    /** 宿主已经计算的选中／开放／锁定状态。 */
    readonly state: "selected" | "open" | "locked";
    /** 正整数等级门槛；小于等于 1 或缺失时隐藏门槛文字。 */
    readonly lockLevel?: number;
}

export interface CityChromeOpenArgs {
    /** 把实际按钮选择交给主城宿主。 */
    readonly onTab: (id: string) => void;
    /** 把活动、邮件、排行等意图交给主城宿主，不在顶栏开业务窗口。 */
    readonly actions: {
        readonly openActivity: () => void;
        /** 打开独立的超值首充窗口。 */
        readonly openFirstRecharge?: () => void;
        readonly openDailyPurchase?: () => void;
        /** 打开有有效报价的限时礼包。 */
        readonly openTriggerGift?: () => void;
        readonly openHeroAdvice?: () => void;
        readonly openHeroPass?: () => void;
        readonly openAdventureDiary?: () => void;
        readonly openSevenDayLogin?: () => void;
        readonly openSevenDayTarget?: () => void;
        /** 由福利入口打开双月卡窗口。 */
        readonly openMonthCard?: () => void;
        /** 打开独立的月度基金分组。 */
        readonly openMonthFund?: () => void;
        /** 打开商业化壳中的特权页。 */
        readonly openPrivilegeShop?: () => void;
        /** 转交主城世界首领活动入口。 */
        readonly openWorldBoss?: () => void;
        /** 转交活动日打开公会战的意图。 */
        readonly openGuildWar?: () => void;
        /** 打开本服录像馆。 */
        readonly openVideo: () => void;
        readonly openMore: () => void;
        readonly openMail: () => void;
        /** 打开好友、礼物、申请和黑名单。 */
        readonly openFriend?: () => void;
        /** 打开每日和成就的共用窗口。 */
        readonly openQuest?: () => void;
        /** 打开主城的本服和跨服排行榜。 */
        readonly openRanking?: () => void;
        /** 轻点聊天浮标时打开当前区服世界频道。 */
        readonly openChat?: () => void;
    };
}
