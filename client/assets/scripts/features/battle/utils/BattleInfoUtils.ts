/**
 * 主线 BattleInfo 的已核实展示规则，供播放器与回归检查共用。
 * 依据旧 BattleReportBaseLayer、BattleData 和 battletype；不读取账号、不授予 VIP 权限或结算奖励。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";

export class BattleInfoUtils {
    /** 旧 BattleController 在每次普攻或技能完成后留出的战斗时钟秒数。 */
    public static readonly attackIntervalSeconds = 0.5;

    /** 纯展示规则不允许实例化。 */
    private constructor() {}

    /** 旧战报默认档实际为1.5倍；另外两档未恢复权威羁绊状态，暂不开放。 */
    public static defaultTimeScale(): number {
        return 1.5;
    }

    /** 明示下一档的旧条件及当前缺口，不将未知VIP状态解释为已解锁。 */
    public static speedLockedNotice(): string {
        return GlobalI18n.instance.t("battle.speedRequirement");
    }

    /** 将最下排脚底留在回合栏上方。长屏额外空间由上下均分，短屏不抬出顶部。 */
    public static chapterFieldOffset(height: number, scale: number): number {
        // 最下排脚底距原点约 290，回合栏上沿距底部 560，顶部血条与增益预留 300。
        const bottom = 560 + 290 * scale - height / 2;
        const top = height / 2 - 100 - 300 * scale;
        return Math.max(0, Math.min(top, Math.max(bottom, 180 * scale)));
    }

    /** 按640设计宽等比收窄，宽屏保持原尺寸；留出左右各12设计像素。 */
    public static contentScale(width: number): number {
        return Math.min(1, Math.max(0.1, (width - 24) / 640));
    }
}
