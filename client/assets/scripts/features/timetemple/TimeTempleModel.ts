/** 时光神殿会话只保存服务端选将限制和单个英雄的回退报价。背包、名册继续使用统一资产快照。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { TimeTempleOverview, TimeTemplePreview } from "./data/TimeTempleData";

export class TimeTempleModel extends BaseModel {
    public static readonly instance = new TimeTempleModel();
    private state: TimeTempleOverview | null = null;
    private quote: TimeTemplePreview | null = null;

    public get overview(): TimeTempleOverview | null { return this.state; }
    public get preview(): TimeTemplePreview | null { return this.quote; }

    /** 重读占用时同步作废旧报价。 */
    public replace(overview: TimeTempleOverview): void {
        this.state = overview;
        this.quote = null;
        this.incrementVersion();
    }

    /** 报价随源英雄、占用或资产版本变化失效。 */
    public setPreview(quote: TimeTemplePreview | null): void {
        this.quote = quote;
        this.incrementVersion();
    }

    /** 关窗或换号丢弃查询缓存。 */
    protected onReset(): void {
        this.state = null;
        this.quote = null;
    }
}
