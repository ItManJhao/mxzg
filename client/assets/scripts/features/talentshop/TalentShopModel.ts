/** 技能店本次会话的唯一货架。控制器整批提交，页面只读取排序后的商品和刷新状态。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { TalentShopState } from "./data/TalentShopData";

export class TalentShopModel extends BaseModel {
    public static readonly instance = new TalentShopModel();
    private state: TalentShopState | null = null;

    public get snapshot(): TalentShopState | null {
        return this.state;
    }

    /** 按配置 ID 展示，保留服务端格位以区分同石双价，并且不改写回包。 */
    public replace(state: TalentShopState): void {
        this.state = { ...state, items: Array.from(state.items).sort((a, b) => a.configId - b.configId) };
        this.incrementVersion();
    }

    /** 清除旧角色的商品、版本和次数。 */
    protected onReset(): void {
        this.state = null;
    }
}
