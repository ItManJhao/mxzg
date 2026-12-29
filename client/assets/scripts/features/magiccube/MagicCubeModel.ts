/** 魔方只保留当前角色已同步的供奉与槽位，关闭主窗、断线或换号时清空。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { MagicCubeState } from "./data/MagicCubeData";

export class MagicCubeModel extends BaseModel {
    public static readonly instance = new MagicCubeModel();
    private current: MagicCubeState | null = null;

    public get state(): MagicCubeState | null { return this.current; }

    /** 认证控制器核对资产版本后整体替换，禁止在客户端模拟扣费或重排供奉。 */
    public replace(state: MagicCubeState): void {
        this.current = state;
        this.incrementVersion();
    }

    protected onReset(): void {
        this.current = null;
    }
}
