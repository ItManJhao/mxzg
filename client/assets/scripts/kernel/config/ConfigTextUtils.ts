/** 按顺序将显示参数填入配置文案占位符，数据读取与单位换算由调用方负责。 */
export class ConfigTextUtils {
    /** 静态文案转换无需保存配置或玩家状态。 */
    private constructor() {}

    /**
     * 按顺序填入 %s、%d 和 VIP 小时使用的 %g；%% 显示一个百分号，不占参数。
     * 参数保持原样，故名称中的百分号和替换符都作为文字。缺参时保留原占位，多余参数忽略。
     */
    public static format(template: string, ...values: (string | number)[]): string {
        let index = 0;
        return template.replace(/%[%sdg]/g, token => {
            if (token === "%%") {
                return "%";
            }
            if (index >= values.length) {
                return token;
            }
            return String(values[index++]);
        });
    }
}
