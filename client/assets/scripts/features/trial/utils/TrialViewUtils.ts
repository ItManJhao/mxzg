/**
 * 勇者试炼共用的头像和弹窗适配。
 * 预制体持有节点与样式；这里只接收调用方提供的展示数据。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { Node, UITransform } from "cc";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { HeroIconCellView } from "../../hero/ui/HeroIconCellView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

export class TrialViewUtils {
    /** 静态方法不持有页面或角色引用。 */
    private constructor() {}

    /** 按完整设计面板缩放，保持原版列表、头像和按钮的相对尺寸。 */
    public static fit(root: Node, panel: UITransform): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(root);
        const scale = Math.min(1, (box.width - 18) / panel.width, (box.height - 18) / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 将来源不同的角色按同一头像规范展示，没有守军的阵位保持空格。 */
    public static hero(node: Node, unit?: Readonly<{ templateId: number; level: number; star: number; element?: number }>): void {
        const cell = node.getComponent(HeroIconCellView)!;
        const face = unit && HeroCatalog.find(unit.templateId);
        if (unit) {
            cell.show({ kind: "catalog", name: face?.name ?? GlobalI18n.instance.t("trial.hero", unit.templateId), showName: false,
                face: face?.icon ?? null, elem: unit.element ?? face?.elem ?? null,
                level: unit.level, stars: unit.star, locked: false, deployed: false });
        } else {
            cell.show({ kind: "empty", name: "", showName: false, face: null, elem: null,
                level: null, stars: 0, locked: false, deployed: false });
        }
        cell.button!.enabled = false;
    }
}
