/**
 * 将已核对的旧版策划文案与展示参数组合，供阵营光环、精灵技能冷却和 VIP 权益使用。
 * 调用方负责查语言表、换算单位和处理富文本；此处只按模板顺序插入显示值。
 */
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
