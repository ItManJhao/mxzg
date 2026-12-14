/** CommonPanel2 的标题与交互。静态嵌套页直接绑定母版按钮，动态调用方用 configure 接管交互。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { CommonDialogArgs } from "../data/CommonComponentData";
import { RulesView } from "./RulesView";

const { ccclass, property } = _decorator;

@ccclass("CommonDialogShell")
export class CommonDialogShell extends Component {
    @property(Node) contentSlot!: Node;
    @property(Label) titleLabel!: Label;
    @property(I18nText) titleTranslation!: I18nText;
    @property(UIButton) closeButton!: UIButton;
    @property(UIButton) rulesButton!: UIButton;

    private args?: CommonDialogArgs;
    private stops: (() => void)[] = [];

    /** 设定标题和规则说明，保留外壳原有内容容器及宿主布局。 */
    public configure(args: CommonDialogArgs): void {
        this.args = args;
        this.titleTranslation.langKey = args.titleKey === undefined ? "" : String(args.titleKey);
        this.titleLabel.string = args.titleKey === undefined ? args.titleText ?? "" : GlobalI18n.instance.t(args.titleKey);
        this.rulesButton.node.active = args.ruleKey !== undefined;
        if (this.enabledInHierarchy) {
            this.bindActions();
        }
    }

    /** 只在外壳可见时响应按钮。 */
    protected onEnable(): void {
        if (this.args) {
            this.bindActions();
        }
    }

    private bindActions(): void {
        if (this.stops.length) {
            return;
        }
        this.stops = [
            this.closeButton.onClick(() => this.args?.onClose()),
            this.rulesButton.onClick(() => this.showRules()),
        ];
    }

    protected onDisable(): void {
        for (const stop of this.stops?.splice(0) ?? []) {
            stop();
        }
    }

    protected onDestroy(): void {
        this.onDisable();
        this.args = undefined;
    }

    /** 关联宿主页面的关窗生命周期，同时允许独立挂载外壳。 */
    private showRules(): void {
        const key = this.args?.ruleKey;
        if (key === undefined) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const args = { title: i18n.t("commonUi.rules"), message: i18n.t(key).replace(/\\n/g, "\n") };
        let owner: BaseView | null = null;
        for (let parent: Node | null = this.node; parent && !owner; parent = parent.parent) {
            owner = parent.getComponent(BaseView);
        }
        const ui = GlobalUI.instance;
        const open = owner ? ui.openChild(owner, RulesView, args) : ui.open(RulesView, args);
        void open.catch(error => {
            if (this.isValid && this.enabledInHierarchy) {
                GlobalLog.shared.classified("MODULE", "warn", "CommonDialogShell", "规则说明打开失败：" + String(error));
            }
        });
    }
}
