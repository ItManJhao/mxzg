/** 当前角色的持有女神和培养报价，由协议控制器更新，换号时失效。 */
import { BaseModel } from "../../framework/BaseModel";
import type { GoddessState } from "../../platform/Protocol";

declare module "../../framework/EventDispatcher" {
    interface EventPayloads {
        "goddess.updated": undefined;
    }
}

export class GoddessModel extends BaseModel {
    /** 应用装配及各女神窗口共享的唯一快照。 */
    public static readonly instance = new GoddessModel();
    /** 状态或在途操作变化时刷新养成窗和布阵选择器。 */
    public static readonly Updated = "goddess.updated";
    /** 最近接纳的服务端状态，首次打开或换号时为空。 */
    private value: GoddessState | null = null;

    /** 返回当前角色的只读状态。 */
    public get snapshot(): GoddessState | null {
        return this.value;
    }

    /** 接纳当前版本，丢弃比本地已接纳状态更旧的培养回包。 */
    public update(value: GoddessState): void {
        if (this.value && (this.value.version > value.version || this.value.vipLevel > value.vipLevel)) {
            return;
        }
        this.value = Object.freeze({
            ...value,
            goddesses: Object.freeze(value.goddesses.map(row => Object.freeze({ ...row }))),
            training: Object.freeze(value.training.map(quote => Object.freeze({
                ...quote,
                costs: Object.freeze(quote.costs.map(cost => Object.freeze({ ...cost }))),
            }))),
        });
        this.incrementVersion();
    }

    /** 换号时清除原角色的持有和培养。 */
    protected onReset(): void {
        this.value = null;
    }
}
