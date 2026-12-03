/** 使用已校准的服务器时间更新标签，倒计时和语言订阅仅在组件显示期运行。 */
import { _decorator, Component, Label } from "cc";
import { GlobalI18n, type I18nKey } from "../../config/GlobalI18n";
import { GlobalClock } from "../../core/GlobalClock";
import { GlobalTimeUtils } from "../../core/GlobalTimeUtils";

const { ccclass, property } = _decorator;
const DAY_SECONDS = 86400;

export interface CountdownOptions {
    readonly mode?: "hms" | "dhms";
    readonly formatKey?: I18nKey;
    readonly prefixKey?: I18nKey;
    readonly expiredKey?: I18nKey;
    readonly onExpire?: () => void;
}

interface CountdownRun {
    readonly target: number;
    readonly options: Omit<CountdownOptions, "onExpire">;
    expired: boolean;
    onExpire?: () => void;
}

@ccclass("CountdownLabel")
export class CountdownLabel extends Component {
    @property(Label) label: Label | null = null;

    private active = false;
    private run?: CountdownRun;
    private stopLanguage?: () => void;

    /** 启动或替换目标，目标单位为服务器 Unix 秒。 */
    public startUntil(targetEpochSeconds: number, options: CountdownOptions = {}): void {
        const previous = this.run;
        if (previous?.target === targetEpochSeconds && previous.options.mode === options.mode
            && previous.options.prefixKey === options.prefixKey && previous.options.formatKey === options.formatKey
            && previous.options.expiredKey === options.expiredKey && previous.onExpire === options.onExpire) {
            return;
        }
        this.stop();
        const { onExpire, ...display } = options;
        this.run = { target: targetEpochSeconds, options: display, expired: false, onExpire };
        this.attach();
    }

    /** 取消定时、语言监听及尚未触发的到期回调。 */
    public stop(): void {
        if (!this.run) {
            return;
        }
        this.run = undefined;
        this.unschedule(this.refresh);
        this.stopLanguage?.();
        this.stopLanguage = undefined;
    }

    protected onEnable(): void {
        this.active = true;
        this.attach();
    }

    protected onDisable(): void {
        this.active = false;
        this.stop();
    }

    protected onDestroy(): void {
        this.onDisable();
    }

    private attach(): void {
        if (this.active && this.run) {
            this.stopLanguage = GlobalI18n.instance.subscribe(this.refresh);
            this.schedule(this.refresh, 1);
            this.refresh();
        }
    }

    private readonly refresh = (): void => {
        const run = this.run;
        if (!this.active || !run || !this.node.isValid) {
            return;
        }
        const now = GlobalClock.instance.nowSeconds();
        const seconds = run.expired ? 0 : now === null ? null : Math.max(0, run.target - now);
        const i18n = GlobalI18n.instance;
        const label = this.label ?? this.node.getComponent(Label);
        if (label?.isValid) {
            const { prefixKey, formatKey, expiredKey, mode } = run.options;
            const time = seconds === null ? "--:--:--" : this.format(seconds, mode);
            const prefix = prefixKey === undefined ? "" : i18n.t(prefixKey);
            const value = formatKey === undefined ? [prefix, time].filter(Boolean).join(" ") : i18n.t(formatKey, time);
            label.string = seconds === 0 && expiredKey !== undefined ? i18n.t(expiredKey) : value;
        }
        if (seconds === 0 && !run.expired) {
            run.expired = true;
            this.unschedule(this.refresh);
            const emit = run.onExpire;
            run.onExpire = undefined;
            emit?.();
        }
    };

    private format(seconds: number, mode: CountdownOptions["mode"]): string {
        const days = Math.floor(seconds / DAY_SECONDS);
        if (mode !== "dhms" || days === 0) {
            return GlobalTimeUtils.formatHoursMinutesSeconds(seconds);
        }
        const i18n = GlobalI18n.instance;
        const dayKey = "common.countdown.days";
        const dayText = i18n.text(dayKey) ? i18n.t(dayKey, days) : `${days}d`;
        return dayText + " " + GlobalTimeUtils.formatHoursMinutesSeconds(seconds % DAY_SECONDS);
    }
}
