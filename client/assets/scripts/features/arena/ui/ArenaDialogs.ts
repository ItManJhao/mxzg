/** 竞技场子窗口入口，沿用共享布阵和商店数量选择，业务保存仍由竞技场控制器负责。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import type { MainFormation } from "../../hero/data/HeroSnapshotData";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { FormationView } from "../../hero/ui/FormationView";
import { ArenaController } from "../ArenaController";
import { ArenaModel } from "../ArenaModel";
import { ArenaShopView } from "./ArenaShopView";

export class ArenaDialogs {
    /** 子窗口操作是静态入口。 */
    private constructor() {}

    /** 权威防守阵容到达后打开编辑，关闭父窗会自动取消子窗。 */
    public static async openDefense(parent: BaseView): Promise<void> {
        const controller = ArenaController.instance;
        if (!(await controller.fetchDefense()) || !parent.isValid || !parent.node.activeInHierarchy) {
            return;
        }
        await GlobalUI.instance.openChild(parent, FormationView, {
            title: GlobalI18n.instance.t("arena.defenseFormation"),
            formation: {
                read: () => this.readDefense(),
                save: (draft, complete) => controller.saveDefense(draft, complete),
            },
            complete: () => { /* 保留原挑战页，不因为编辑阵容自动出战。 */ },
        }).catch(error => this.reportOpen(error, "arena.defenseFormation"));
    }

    /** 竞技币目录与购买进度交给商店窗口显示。 */
    public static openShop(parent: BaseView): void {
        void GlobalUI.instance.openChild(parent, ArenaShopView)
            .catch(error => this.reportOpen(error, "arena.shop"));
    }

    /** 共用主阵型解锁快照，站位、版本和保存结果取专用防守阵容。 */
    private static readDefense(): MainFormation | null {
        const main = HeroRosterModel.instance.snapshot.mainFormation;
        const defense = ArenaModel.instance.defense;
        if (!main || !defense) {
            return null;
        }
        const options = main.options?.map(row => ({
            formationId: row.formationId,
            openPositions: row.openPositions.filter(position => position !== 9),
        }));
        return {
            ...main,
            version: defense.version,
            formationId: defense.formationId,
            slots: defense.slots,
            assistanceUnlocked: false,
            options,
        };
    }

    /** 框架已报告或被父窗取消的打开操作无需再次提示。 */
    private static reportOpen(error: unknown, titleKey: string): void {
        if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(i18n.t("arena.openFailed", i18n.t(titleKey)));
        }
    }
}
