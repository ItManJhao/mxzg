/** 英雄名册展示工具：把唯一Model和静态配置投影为列表，不查询服务器、不修改英雄数据。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroRosterState } from "../data/HeroModelData";
import type { HeroCellModelData, HeroListModelData } from "../data/HeroViewData";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { HeroCatalog } from "./HeroCatalog";
import type { OwnedHeroData } from "../data/HeroSnapshotData";

/** 只负责名册展示规则；实例身份、顺序和服务器容量均从真实数据读取。 */
export class HeroRosterUtils {
    /** 纯工具类不创建实例。 */
    private constructor() {}

    /** 已保存的主线上阵英雄优先，再按星级、等级和模板 ID 降序排列。 */
    public static compareOwned(left: OwnedHeroData, right: OwnedHeroData): number {
        return Number(right.deployed === true) - Number(left.deployed === true)
            || right.star - left.star || right.level - left.level || right.templateId - left.templateId;
    }

    /** 按元素筛选并排序名册；模板按需读取同一配置仓库，只复制当前列表投影，不保存配置索引。 */
    public static present(state: HeroRosterState, elem: number, config: ProjectConfigStore = ProjectConfigStore.instance): HeroListModelData {
        const cells: HeroCellModelData[] = [];
        if (state.status === "ready") {
            const sorted = state.heroes.slice().sort(HeroRosterUtils.compareOwned);
            for (const hero of sorted) {
                const template = HeroCatalog.find(hero.templateId, config);
                if (!template) {
                    GlobalLog.shared.warnOnce("MODULE", "HeroRosterUtils", "TEMPLATE_MISSING:" + hero.templateId,
                        "英雄列表缺少展示模板：" + hero.templateId + "；保留实例并显示缺失占位");
                }
                if (elem && template?.elem !== elem) {
                    continue;
                }
                cells.push({
                    kind: "owned",
                    instanceId: hero.id,
                    fashionId: hero.fashionId,
                    resonance: hero.resonance,
                    name: template?.name || GlobalI18n.instance.t("hero.detail.unknownTemplate", hero.templateId),
                    showName: false,
                    face: template?.icon || null,
                    elem: template?.elem || null,
                    level: hero.level,
                    stars: hero.star,
                    locked: hero.locked === true,
                    deployed: hero.deployed === true,
                });
            }
        }
        let emptyText = "";
        if (state.status === "idle" || state.status === "loading") {
            emptyText = GlobalI18n.instance.t("hero.detail.loading");
        } else if (state.status === "error") {
            emptyText = GlobalI18n.instance.t("hero.detail.rosterError");
        } else if (!state.heroes.length) {
            emptyText = GlobalI18n.instance.t("hero.detail.emptyRoster");
        } else if (!cells.length) {
            emptyText = GlobalI18n.instance.t("hero.detail.emptyFilter");
        }
        return {
            synced: state.status === "ready",
            mode: "roster",
            cells,
            emptyText,
            capacityLine: state.status === "ready"
                ? GlobalI18n.instance.t("hero.detail.capacity", state.heroes.length, state.rosterInfo?.capacity ?? "—")
                : GlobalI18n.instance.t("hero.detail.capacityUnknown"),
        };
    }
}
