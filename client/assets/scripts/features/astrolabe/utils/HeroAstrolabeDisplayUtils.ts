/** 星盘双页映射与属性展示。门槛提示读取快照，点亮资格由服务端决定。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { RulesView } from "../../common/ui/RulesView";
import type { HeroAstrolabeState } from "../data/HeroAstrolabeData";
import { ASTROLABE } from "../data/HeroAstrolabeTable";

export class HeroAstrolabeDisplayUtils {
    private constructor() {}

    public static openRules(owner: BaseView): void {
        const lang = GlobalI18n.instance;
        void GlobalUI.instance.openChild(owner, RulesView, {
            title: lang.t("astrolabe.title"), message: lang.t("astrolabe.rules", lang.t("708004")),
        }).catch(() => {});
    }

    public static nodeIndex(page: number, slot: number): number {
        return (page - 1) * 15 + slot;
    }

    public static pageHint(state: HeroAstrolabeState, page: number): boolean {
        return state.canLight && Math.floor(state.litNodes.length / 15) + 1 === page;
    }

    public static attribute(type: number, value: number): string {
        const fixed = type === 220 || type === 223 || type === 101;
        return GlobalI18n.instance.t(`astrolabe.attr${type}`, fixed ? value : value / 100);
    }

    /** 只按点亮记录汇总展示，区分指定系与全队加成。 */
    public static summary(state: HeroAstrolabeState, element: number): string {
        const totals = new Map<number, number>();
        for (const node of state.litNodes) {
            const attrs = node.skillId ? ASTROLABE.skills[node.skillId - 1].attributes
                : ASTROLABE.nodes[node.nodeIndex - 1].attributes;
            for (const stat of attrs) {
                if (stat.element === element) {
                    totals.set(stat.type, (totals.get(stat.type) ?? 0) + stat.value);
                }
            }
        }
        const labels = Array.from(totals, ([type, value]) => this.attribute(type, value));
        if (!element && labels.length > 2) {
            return labels.slice(0, 2).join("  ") + "\n" + labels.slice(2).join("  ");
        }
        return labels.join("  ");
    }
}
