/** 按顺序将显示参数填入配置文案占位符，数据读取与单位换算由调用方负责。 */
export class ConfigTextUtils {
    /** 静态文案转换无需保存配置或玩家状态。 */
    private constructor() {}

    /**
     * %s、%d、%g 按顺序取参，[1] 等按位置取参；%% 输出百分号。
     * 缺参保留占位，参数原文不会再参与替换。
     */
    public static format(template: string, ...values: (string | number)[]): string {
        let index = 0;
        return template.replace(/%[%sdg]|\[([1-9]\d*)\]/g, (token, position?: string) => {
            if (token === "%%") {
                return "%";
            }
            const value = values[position === undefined ? index++ : Number(position) - 1];
            return value === undefined ? token : String(value);
        });
    }
}
