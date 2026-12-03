/** 品牌启动与账号窗设置已序列化的文字和当前语种字体。 */
import { Label, type Button } from "cc";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";

export class GameLocalizedLabels {
    private constructor() {}

    /** 语种就绪才替换预制体原文；支持窗口尚未接入翻译的离线预览。 */
    public static paint(label: Label | null | undefined, key: string): void {
        const value = GlobalI18n.instance.text(key);
        if (label && value !== undefined) {
            label.string = value;
            this.font(label);
        }
    }

    /** 读现有登录和设置按钮的文本子节点，不改变其静态布局。 */
    public static caption(button: Button | null, key: string, child = "Caption"): void {
        const label = button?.node?.getChildByName(child)?.getComponent(Label);
        this.paint(label, key);
        if (label && GlobalI18n.instance.locale && GlobalI18n.instance.locale !== "zh-Hans") {
            label.overflow = Label.Overflow.SHRINK;
        }
    }

    /** 沿用语种清单配置，原预制体位图字体对非覆盖字形使用设备回退。 */
    public static font(label: Label | null | undefined): void {
        const font = GlobalI18n.instance.font;
        if (label && font?.useSystemFont) {
            label.useSystemFont = true;
            if (font.family) {
                label.fontFamily = font.family;
            }
        }
    }
}
