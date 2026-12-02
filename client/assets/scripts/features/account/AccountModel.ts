/** 账号与角色唯一只读状态：凭证由 AccountController 持有，RoleController 提交权威角色，订阅者刷新界面。 */
import type { AccountState } from "./data/AccountModelData";
import { EventDispatcher } from "../../framework/EventDispatcher";

/** The account feature's single source of UI data. Tokens never enter view state. */
export class AccountModel {
    private state: AccountState = Object.freeze({ busy: false, role: null, error: "" });
    private readonly listeners = new Set<(state: AccountState) => void>();

    get snapshot(): AccountState {
        return this.state;
    }

    subscribe(listener: (state: AccountState) => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    /** 原子替换账号与角色，复制并冻结基础资料及冒险点；缺失扩展覆盖旧值，不沿用上次快照。 */
    replace(state: AccountState): void {
        this.state = Object.freeze({
            ...state,
            role: state.role ? Object.freeze({
                ...state.role,
                ...(state.role.basics ? { basics: Object.freeze({ ...state.role.basics }) } : {}),
                ...(state.role.tavernPoints ? {
                    tavernPoints: Object.freeze({ ...state.role.tavernPoints }),
                } : {}),
            }) : null,
        });
        EventDispatcher.publishNotification(this.notify);
    }

    private notify = (): void => {
        for (const listener of Array.from(this.listeners)) listener(this.state);
    };
}
