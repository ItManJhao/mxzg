/** 给既有 Button 增加节流、音效与禁用表现，点击回调由调用方持有退订。 */
import { _decorator, Button, Color, Component, Label, Sprite } from "cc";
import { GlobalLog } from "../../core/GlobalLog";

const { ccclass, property } = _decorator;

@ccclass("UIButton")
export class UIButton extends Component {
    private static clickSound: (() => void) | null = null;

    @property throttleMs = 300;
    @property playSound = true;
    @property([Sprite]) grayTargets: Sprite[] = [];
    @property([Label]) textTargets: Label[] = [];
    @property(Color) disabledTextColor: Color | null = null;

    private button: Button | null = null;
    private disabled = false;
    private listening = false;
    private lastClick = -Infinity;
    private readonly listeners = new Set<() => void>();
    private readonly spriteGray = new Map<Sprite, boolean>();
    private readonly labelColors = new Map<Label, Color>();

    /** 由应用层注入点击音效，传 null 清除旧装配。 */
    public static configureClickSound(handler: (() => void) | null): void {
        UIButton.clickSound = handler;
    }

    /** 注册点击回调，使用可重复调用的函数退订。 */
    public onClick(listener: () => void, target?: object): () => void {
        const invoke = () => listener.call(target);
        this.listeners.add(invoke);
        return () => { this.listeners.delete(invoke); };
    }

    /** 切换交互与禁用外观，恢复时取回各目标原本的灰度和颜色。 */
    public setDisabled(disabled: boolean): void {
        if (disabled && !this.disabled) {
            this.rememberStyle();
        }
        const button = this.button ?? this.node.getComponent(Button);
        if (button?.isValid) {
            button.interactable = !disabled;
        }
        if (this.disabled === disabled) {
            return;
        }
        this.disabled = disabled;
        if (disabled) {
            this.applyDisabledStyle();
        } else {
            this.restoreStyle();
        }
    }

    protected onLoad(): void {
        this.button = this.node.getComponent(Button);
    }

    protected onEnable(): void {
        this.listening = true;
        this.lastClick = -Infinity;
        this.node.on(Button.EventType.CLICK, this.handleClick);
    }

    protected onDisable(): void {
        this.detach();
    }

    protected onDestroy(): void {
        this.detach();
        this.listeners.clear();
        this.restoreStyle();
    }

    private readonly handleClick = (): void => {
        if (!this.listening || !this.button?.isValid || !this.button.interactable || this.disabled) {
            return;
        }
        const now = globalThis.performance?.now() ?? Date.now();
        if (this.throttleMs > 0 && now - this.lastClick < this.throttleMs) {
            return;
        }
        this.lastClick = now;
        if (this.playSound) {
            try {
                UIButton.clickSound?.();
            } catch (error) {
                GlobalLog.shared.warnOnce("FRAMEWORK", "UIButton", "CLICK_SOUND", "点击音效播放失败：" + String(error));
            }
        }
        for (const listener of [...this.listeners]) {
            if (this.listening && this.node.isValid && this.listeners.has(listener)) {
                listener();
            }
        }
    };

    /** 在 Button 原生过渡改变外观之前保留当前状态。 */
    private rememberStyle(): void {
        const sprites = this.grayTargets.length ? this.grayTargets : this.node.getComponentsInChildren(Sprite);
        for (const sprite of new Set(sprites)) {
            if (sprite?.isValid) {
                this.spriteGray.set(sprite, sprite.grayscale);
            }
        }
        if (this.disabledTextColor) {
            const labels = this.textTargets.length ? this.textTargets : this.node.getComponentsInChildren(Label);
            for (const label of new Set(labels)) {
                if (label?.isValid) {
                    const original = label.color;
                    this.labelColors.set(label, new Color(original.r, original.g, original.b, original.a));
                }
            }
        }
    }

    private applyDisabledStyle(): void {
        for (const sprite of this.spriteGray.keys()) {
            if (sprite.isValid) {
                sprite.grayscale = true;
            }
        }
        const color = this.disabledTextColor;
        if (color) {
            for (const label of this.labelColors.keys()) {
                if (label.isValid) {
                    label.color = color;
                }
            }
        }
    }

    private restoreStyle(): void {
        for (const [sprite, grayscale] of this.spriteGray) {
            if (sprite.isValid) {
                sprite.grayscale = grayscale;
            }
        }
        for (const [label, color] of this.labelColors) {
            if (label.isValid) {
                label.color = color;
            }
        }
        this.spriteGray.clear();
        this.labelColors.clear();
    }

    private detach(): void {
        this.listening = false;
        if (this.node?.isValid) {
            this.node.off(Button.EventType.CLICK, this.handleClick);
        }
    }
}
