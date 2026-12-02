/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
/** 装饰窗导航顺序与原装饰窗一致。 */
export type DecorationTab = "head" | "border" | "image" | "honor" | "title";

/** 头像或头像框的一格，选中时只保留当前显示操作。 */
export interface RolePortraitChoice {
    readonly id: number;
    readonly name: string;
    readonly icon: string;
    readonly hint: string;
    readonly available: boolean;
    readonly canActivate: boolean;
}

/** 贵重标记一行的权威充值进度及原配置属性。 */
export interface RoleHonorChoice {
    readonly id: number;
    readonly name: string;
    readonly icon: string;
    readonly bonus: string;
    readonly progress: string;
    readonly unlocked: boolean;
}

/** 形象窗口一条可预览的候选，只有权威解锁列表中的 ID 可以换用。 */
export interface RoleImageChoice {
    readonly id: number;
    readonly name: string;
    readonly star: number;
    readonly modelId: number;
    readonly icon: readonly string[];
    readonly condition: string;
    readonly bonus: string;
}

/** 称号卡的显示内容和来源提示。 */
export interface RoleTitleChoice {
    readonly id: number;
    readonly name: string;
    readonly icon: string;
    readonly condition: string;
    readonly bonus: string;
    readonly availability: string;
    readonly tag: string;
    readonly status: "permanent" | "active" | "locked" | "expired" | "unknown";
    readonly priority: number;
}
