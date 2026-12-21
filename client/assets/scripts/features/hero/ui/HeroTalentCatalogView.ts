/** 英雄详情的只读天赋预览，按等级切换图鉴，说明窗随图鉴关闭。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import type { HeroTalentData } from "../data/HeroTalentData";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";
import { HeroSkillView } from "./HeroSkillView";
import { HeroTalentCatalogCell } from "./HeroTalentCatalogCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-talent-catalog",
    prefab: "bundles/module/hero/prefabs/HeroTalentCatalogView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroTalentCatalogView")
export class HeroTalentCatalogView extends BaseView<void> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(UITabGroup) private levels!: UITabGroup;
    @property(SuperScroll) private skills!: SuperScroll;

    /** 只提供有效天赋等级，切级回首行，切换语言保留浏览位置。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.bindScroll(this.skills, this.renderSkill, this.showDetail);
        this.ownListener(this.levels.onChange(key => this.selectLevel(key)));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.skills.list.refresh()));
        this.levels.select("1", false);
        this.selectLevel("1");
    }

    private selectLevel(key: string): void {
        this.skills.list.setData(HeroTalentUtils.catalog(Number(key)));
        this.skills.toStart();
    }

    private renderSkill(node: Node, row: HeroTalentData): void {
        node.getComponent(HeroTalentCatalogCell)!.show(row);
    }

    /** 复用英雄技能的只读入口，按本次点选的等级提供说明。 */
    private showDetail(row: HeroTalentData): void {
        void GlobalUI.instance.openChild(this, HeroSkillView, {
            slot: 0,
            readonlyFace: {
                slot: 0,
                available: true,
                id: row.skillType,
                level: row.level,
                unlockStage: null,
                name: HeroTalentUtils.skillName(row),
                description: HeroTalentUtils.description(row),
                icon: GameAssetPathUtils.skill(row.skillType + row.level - 1),
            },
        }).catch(() => { /* 由 GlobalUI 统一提示。 */ });
    }
}
