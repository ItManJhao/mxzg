/** 主线里程碑提示复用旧文案的富文本颜色转换，调用方持有显示状态。 */
export class HeroTalkUtils {
    /** 纯规则工具不持有页面。 */
    private constructor() {}

    /** 将旧 XML 字色标签转换为 Creator RichText 支持的颜色标签。 */
    public static richText(text: string): string {
        return text.replace(/<font\s+color=['"]([^'"]+)['"]>/g, '<color=$1>').replace(/<\/font>/g, '</color>');
    }
}
