/** 公会目录、成员和审批列表的唯一客户端状态，由查询与变更回包整份替换。 */
import type { GuildDonationState, GuildHistoryState, GuildShopState, GuildState } from "./data/GuildModelData";
import type { GuildRankingState } from "./data/GuildRankingData";

export class GuildModel {
    /** 应用与公会页面共用的状态实例。 */
    public static readonly instance = new GuildModel();

    /** 创建与入会后编辑共用的公告 UTF-16 长度上限，最终由服务端校验。 */
    public static readonly noticeLimit = 301;

    /** 最近一次通过协议校验的公会数据，换角色时释放。 */
    private state: GuildState | null = null;
    /** 通过服务端确认的周货架；离开当前公会或切换角色时清除。 */
    private shopState: GuildShopState | null = null;
    /** 通过服务端确认的日捐献投影；离开当前公会或切换角色时清除。 */
    private donationState: GuildDonationState | null = null;
    /** 当前区服排行与本人公会名次；公会身份变化时使本人行失效。 */
    private rankingState: GuildRankingState | null = null;
    /** 只保留当前公会的原始事件，切换语言时重新生成文本。 */
    private historyState: GuildHistoryState | null = null;

    /** 返回一次服务端读写产生的完整公会状态。 */
    public get snapshot(): GuildState | null {
        return this.state;
    }

    /** 返回已校验的周货架，空值表示还未取得有效结果。 */
    public get shop(): GuildShopState | null {
        return this.shopState;
    }

    /** 返回已校验的捐献投影，供大厅提醒和子窗读取。 */
    public get donation(): GuildDonationState | null {
        return this.donationState;
    }

    /** 返回已校验的本服排行榜，空值表示还未查询或已清理。 */
    public get ranking(): GuildRankingState | null {
        return this.rankingState;
    }

    public get history(): GuildHistoryState | null {
        return this.historyState;
    }

    /** 用查询或兑换回包替换当前周货架，清理时传 null。 */
    public replaceShop(state: GuildShopState | null): void {
        this.shopState = state;
    }

    /** 用查询或操作回包替换当前捐献状态，清理时传 null。 */
    public replaceDonation(state: GuildDonationState | null): void {
        this.donationState = state;
    }

    /** 提交本服排行榜与当前角色公会的名次，清理时传 null。 */
    public replaceRanking(state: GuildRankingState | null): void {
        this.rankingState = state;
    }

    /** 替换最近一次历史查询结果，退出公会或换号时清空。 */
    public replaceHistory(state: GuildHistoryState | null): void {
        this.historyState = state;
    }

    /** 按服务端名单判断当前角色是否是现任会长。 */
    public static canApprove(state: GuildState | null, roleId: string | undefined): boolean {
        return !!state?.guild && state.members.some(member => member.leader && member.id === roleId);
    }

    /** 提交已校验的回包，或在离开账号时清空。 */
    public replace(state: GuildState | null): void {
        this.state = state;
    }
}
