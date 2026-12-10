/** 将当前语种文本写入已有 Label 或 RichText，监听仅在节点启用期生效。 */
import { _decorator, Component, Label, RichText } from "cc";
import { GlobalI18n, type I18nFontData } from "../../config/GlobalI18n";

const { ccclass, property } = _decorator;

@ccclass("I18nText")
export class I18nText extends Component {
    @property
    langKey = "";

    @property
    shrink = false;

    private target: Label | RichText | null = null;
    private stop?: () => void;
    private values: Array<string | number> = [];
    private applyFont?: (font?: I18nFontData) => void;

    /** 保留预制体上的文字组件，避免响应语种变化时查找已销毁节点。 */
    protected onLoad(): void {
        this.target = this.node.getComponent(Label) ?? this.node.getComponent(RichText);
        if (this.target) {
            this.applyFont = this.rememberFont(this.target);
        }
    }

    /** 恢复显示时按当前语种重绘。 */
    protected onEnable(): void {
        this.stop = GlobalI18n.instance.subscribe(() => this.refresh());
        this.refresh();
    }

    /** 节点隐藏或销毁时撤销订阅。 */
    protected onDisable(): void { this.release(); }
    protected onDestroy(): void { this.release(); }

    /** 设置动态文案与参数，切换语种时用同一参数重新格式化。 */
    public setKey(key: string, ...values: Array<string | number>): void {
        this.langKey = key;
        this.values = values;
        this.refresh();
    }

    private refresh(): void {
        const i18n = GlobalI18n.instance;
        const target = this.target;
        if (!target?.isValid || !i18n.locale) {
            return;
        }
        if (this.langKey) {
            target.string = i18n.t(this.langKey, ...this.values);
        }
        this.applyFont?.(i18n.font);
        if (this.shrink && target instanceof Label) {
            target.overflow = Label.Overflow.SHRINK;
        }
    }

    /** 系统字体清除 Label 的预制体字体引用，切回原策略时需恢复。 */
    private rememberFont<T>(target: { font: T; useSystemFont: boolean; fontFamily: string }): (font?: I18nFontData) => void {
        const preset = { asset: target.font, system: target.useSystemFont, family: target.fontFamily };
        return font => {
            if (font?.useSystemFont) {
                target.useSystemFont = true;
                target.fontFamily = font.family ?? preset.family;
            } else {
                target.useSystemFont = preset.system;
                if (!preset.system) {
                    target.font = preset.asset;
                }
                target.fontFamily = preset.family;
            }
        };
    }

    private release(): void {
        this.stop?.();
        this.stop = undefined;
    }
}
