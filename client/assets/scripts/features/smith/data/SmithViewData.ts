/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
/** 列表行的显示数据，使用配置 ID，独立实例选择另由列表携带。 */
export interface SmithItemFaceData {
    readonly itemId: number;
    readonly quantity: number;
    readonly selected?: boolean;
    readonly ready?: boolean;
    readonly stars?: number;
    /** 宝石法阵自带底座时显示裸图标和星级，隐藏通用物品品质边框。 */
    readonly plainIcon?: boolean;
}

/** 选格的字符串键始终保留为持久实例 ID。 */
export interface SmithPickerChoice extends SmithItemFaceData {
    readonly instanceId: string;
    readonly group?: number;
}
