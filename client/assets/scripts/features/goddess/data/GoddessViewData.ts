/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { GoddessState } from "../../../game/protocol/Protocol";
import type { AccountModel } from "../../account/AccountModel";

/** 女神列表使用服务器目录条目的完整状态。 */
export type GoddessListEntry = GoddessState["goddesses"][number];

/** 来自已打开的布阵草稿。 */
export interface GoddessSelectArgs {
    /** 本页暂选的女神编号，0 表示空槽。 */
    readonly selected: number;
    /** 向父页提交已拥有女神的编号，关闭或重复选择不触发。 */
    readonly choose: (type: number) => void;
}

export interface GoddessViewArgs {
    /** 应用使用的唯一角色模型，用于显示金币等培养花费的实时余额。 */
    readonly account: AccountModel;
}
