/** 计算、查询和展示数据契约，供模块逻辑和装配入口共享。 */
/** 旧功能预告的纯显示结果；缺少名称或说明时保留明确缺失，不编造配置内容。 */
export interface RoleUpgradeFeatureData {
    /** 原功能原子标识，用于已有home图片路径和缺失日志，不是页面导航命令。 */
    readonly atom: string;
    /** 严格高于历史升级后等级的下一个门槛，不代表功能已开放。 */
    readonly level: number;
    /** 真实名称语言；null表示配置缺失。 */
    readonly name: string | null;
    /** 真实说明语言；null表示配置缺失。 */
    readonly description: string | null;
    /** 旧47576的Cocos颜色文本；null表示语言缺失。 */
    readonly condition: string | null;
}
