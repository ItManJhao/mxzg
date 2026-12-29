/** 双域共用说明窗，主窗展示规则，详情展示首领四个技能及本服实测效果。 */
import { _decorator, Button, Node } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { HadesReward } from "../data/HadesData";
import { HadesDialog } from "./HadesDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades-info",
    prefab: "bundles/module/hades/prefabs/HadesInfoView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HadesInfoView")
export class HadesInfoView extends HadesDialog<number | undefined> {
    @property(I18nText) private heading!: I18nText;
    @property([I18nText]) private descriptions: I18nText[] = [];
    @property([Node]) private icons: Node[] = [];
    @property(Button) private okay!: Button;

    /** 传入守军模板时依原版顺序列出技能，普通攻击不计入四个技能。 */
    public onOpen(templateId?: number): void {
        this.showPanel();
        this.onClick(this.okay, this.close);
        if (templateId) {
            this.heading.setKey("hades.skills");
            this.icons.forEach((icon, index) => {
                const skill = templateId * 10 + index + 1;
                GlobalRes.setSprite(icon, GameAssetPathUtils.skill(skill));
                this.descriptions[index].setKey("hades.skill" + skill);
            });
            return;
        }
        this.heading.setKey("hades.rules");
        const costs: readonly (readonly HadesReward[])[] = HADES_RULES.sweepCosts;
        const paid = costs.findIndex(row => row.some(fee => fee.itemId === 900002));
        const diamonds = costs[paid].find(fee => fee.itemId === 900002)!.quantity;
        this.descriptions[0].setKey("hades.rule1");
        this.descriptions[1].setKey("hades.rule2", HADES_RULES.roundLimit);
        this.descriptions[2].setKey("hades.rule3");
        this.descriptions[3].setKey("hades.rule4", costs.length, paid + 1, diamonds);
        const symbols = [906201, HADES_RULES.floors[0].cost.itemId, 904201, 900002];
        this.icons.forEach((icon, index) => GlobalRes.setSprite(icon, GameAssetPathUtils.item(symbols[index])));
    }
}
