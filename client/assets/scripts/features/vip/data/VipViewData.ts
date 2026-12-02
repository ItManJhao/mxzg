/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
/** 一项权益的显示数据，不等于运行时权益已经接通。 */
export interface VipBenefitDisplay {
    /** 允许的颜色标签已由页面转换为 Cocos RichText。 */
    readonly text: string;
    /** 下一行开始数值加成区时，在本行下沿显示金色分隔线。 */
    readonly groupSeparator: boolean;
}

/** 由 VIP 页面投影给当前格子的任务文案和可用操作。 */
export interface VipTaskDisplay {
    /** 当前绑定的策划任务编号。 */
    readonly id: number;
    /** 配置任务条件和实际进度，旧配置的条件高亮已转换为 RichText 文字标签。 */
    readonly description: string;
    /** 旧任务卡展示的第一项实际奖励配置。 */
    readonly reward: { readonly itemId: number; readonly quantity: number };
    /** 已领取或当前没有进度来源时显示的状态。 */
    readonly status: string;
    /** 领取或前往，可操作时才显示按钮。 */
    readonly actionText: string;
    /** 当前任务满足领取条件时显示红点。 */
    readonly claimable: boolean;
    /** 已接通跳转对应的主城功能入口，无法跳转为 null。 */
    readonly destination: string | null;
}

/** 主城导航保持当前账号和底栏状态，VIP 只转交任务前往的入口。 */
export interface VipViewArgs {
    /** 接收已映射的当前主城功能入口。 */
    readonly openFeature?: (id: string) => boolean;
}
