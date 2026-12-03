/** 登录与系统设置共用的语言选择窗，确认后仅交付选中的设备语种。 */
import { _decorator, Button, Color, Label } from "cc";
import { GlobalI18n, type I18nLocaleSpec } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GameLocalizedLabels } from "../../../game/config/GameLocalizedLabels";

const { ccclass, property } = _decorator;
const SELECTED_TEXT = new Color(67, 22, 17);

@UIRegistry.view({
    id: "language-picker",
    prefab: "bundles/module/login/prefabs/LanguagePickerView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("LanguagePickerView")
export class LanguagePickerView extends BaseView<(locale: string) => void> {
    @property(Label) private title: Label | null = null;
    @property(Button) private closeButton: Button | null = null;
    @property([Button]) private buttons: Button[] = [];
    @property([Label]) private labels: Label[] = [];

    /** 锁语启动继续显示当前语种，并拦截会被锁语覆盖的设备设置。 */
    public static openFor(owner: BaseView<unknown>, change: (locale: string) => void): void {
        const i18n = GlobalI18n.instance;
        if (i18n.locked) {
            GlobalUI.instance.toast(i18n.t("ui.language.locked"));
            return;
        }
        void GlobalUI.instance.openChild(owner, LanguagePickerView, change).catch(() => {
            // 资源失败由共用窗口入口提示。
        });
    }

    /** 四个本机原生语名使用系统字形，当前语种保留一眼可识别的选中标记。 */
    public onOpen(change?: (locale: string) => void): void {
        if (!change) {
            throw new Error("LanguagePickerView 缺少语种变更入口");
        }
        const i18n = GlobalI18n.instance;
        GameLocalizedLabels.paint(this.title, "ui.language");
        this.onClick(this.closeButton!, this.close);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => ViewportLayoutUtils.fitVisibleRoot(this.node)));
        for (const [index, button] of this.buttons.entries()) {
            const spec = i18n.locales[index];
            button.node.active = !!spec;
            if (!spec) {
                continue;
            }
            const selected = spec.locale === i18n.locale;
            const label = this.labels[index];
            label.useSystemFont = true;
            label.string = (selected ? "✓ " : "") + spec.label;
            label.color = selected ? SELECTED_TEXT : Color.WHITE;
            button.interactable = !selected;
            if (!selected) {
                this.onClick(button, () => this.confirm(spec, change));
            }
        }
    }

    /** 从当前页面确认一次，关闭选择窗后由应用保存偏好和重载场景。 */
    private confirm(spec: I18nLocaleSpec, change: (locale: string) => void): void {
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("ui.language"),
            message: i18n.t("ui.language.confirm", spec.label),
            confirmText: i18n.t("ui.confirm"),
            cancelText: i18n.t("ui.cancel"),
            onConfirm: () => {
                this.close();
                change(spec.locale);
            },
        }).catch(() => {
            // 资源失败由共用窗口入口提示。
        });
    }
}
