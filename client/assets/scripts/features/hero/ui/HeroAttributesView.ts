/** 英雄属性明细，读取唯一名册快照并沿用旧属性图标。未接入的加成只记录范围。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";

/** 现有面板中的四项服务端实际数值，与旧属性编号一一对应。 */
const attributes = [[220, "atk"], [223, "hp"], [224, "def"], [101, "spd"]] as const;
const { ccclass, property } = _decorator;

/** 一行权威属性展示，编号用于同源文本和图标。 */
interface AttributeRow {
    readonly id: number;
    readonly value: number;
}

@UIRegistry.view({
    id: "hero-attributes",
    prefab: "bundles/module/hero/prefabs/HeroAttributesView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAttributesView")
export class HeroAttributesView extends BaseView<{ heroId: string }> {
    /** 按可见区域等比缩放的旧版属性面板。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 点击后关闭属性说明并返回英雄。 */
    @property(Button) closeButton: Button | null = null;
    /** 只包含服务端实际下发数值的属性列表。 */
    @property(SuperScroll) list: SuperScroll | null = null;
    /** 标识当前数据与正式服全量加成的差距。 */
    @property(Label) coverageLabel: Label | null = null;

    /** 上屏时订阅英雄和列表节点，子节点销毁后关窗仍会清理英雄订阅。 */
    public onOpen(args: { heroId: string }): void {
        if (!args?.heroId || !this.panel || !this.closeButton || !this.list || !this.coverageLabel) {
            throw new Error("英雄属性窗缺少参数或预制体绑定");
        }
        const close = this.closeButton.node;
        this.bindScroll(this.list, this.renderRow);
        this.onClick(close, this.close);
        this.ownListener(() => {
            GlobalEvent.instance.offTarget(this);
        });
        this.bindPanelScale(this.panel!, 0.94, 0.9);
        GlobalEvent.instance.on(HeroRosterEvent.Updated, this, this.refresh);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        this.refresh();
    }

    /** 读取选中英雄的服务器面板，装备变更到达后同步更新。 */
    private refresh(): void {
        const hero = HeroRosterModel.instance.snapshot.heroes.find(row => row.id === this.args?.heroId);
        const stats = hero?.panelStats;
        if (!stats) {
            this.close();
            return;
        }
        this.coverageLabel!.node.active = !stats.complete;
        this.list!.list.setData(attributes.map(([id, field]) => ({ id, value: stats.values[field] })));
    }

    /** 使用原属性名称和图标绘制当前虚拟行。 */
    private renderRow(node: Node, row: AttributeRow): void {
        const label = node.getChildByName("Text")?.getComponent(Label);
        const icon = node.getChildByName("Icon");
        if (!label || !icon) {
            throw new Error("英雄属性行缺少图标和文字");
        }
        const name = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 2150000 + row.id)?.value;
        label.string = GlobalI18n.instance.t("hero.detail.attributeLine", name ?? row.id, row.value);
        GlobalRes.setSprite(icon, GameAssetPathUtils.ui("hero", `hero-info-2_spr-attribute-${row.id}`));
    }
}
