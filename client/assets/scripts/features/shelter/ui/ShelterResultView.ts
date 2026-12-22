/** 单挑战果窗。只读已校验的本场战报，不从棋盘读取下场续战血量或上限。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { BattleDetailArgs } from "../../battle/data/BattleViewData";
import { BattleStatisticsUtils } from "../../battle/utils/BattleStatisticsUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

interface ResultArgs extends BattleDetailArgs {
    readonly onClosed: () => void;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-result",
    prefab: "bundles/module/shelter/prefabs/ShelterResultView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterResultView")
export class ShelterResultView extends BaseView<ResultArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private result!: I18nText;
    @property(I18nText) private notice!: I18nText;
    @property([Node]) private faces: Node[] = [];
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private health: I18nText[] = [];
    @property([I18nText]) private stats: I18nText[] = [];
    @property(Button) private report!: Button;
    @property(I18nText) private reportLabel!: I18nText;
    @property(Button) private confirm!: Button;
    private showingStats = false;

    /** 胜败与统计共用同一份战报名册，关闭统计后仍回到本次结果。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.90);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.confirm, this.close);
        this.onClick(this.report, () => this.showStats(!this.showingStats));
        this.showStats(false);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
    }

    /** 关闭或取消时通知所属演出撤下战场。 */
    public onClose(): void {
        this.args?.onClosed();
    }

    /** 在同一面板切换，统计只占用原说明区，保留确认与关闭入口。 */
    private showStats(visible: boolean): void {
        this.showingStats = visible;
        this.notice.node.active = !visible;
        this.reportLabel.setKey(visible ? "shelter.backResult" : "shelter.report");
        for (const row of this.stats) {
            row.node.active = visible;
        }
    }

    /** 优先用冻结头像和星级；若本场中途上限改变，两端分别展示当时的上限。 */
    private render(): void {
        const { won, units } = this.args!;
        this.result.setKey(won ? "shelter.won" : "shelter.lost");
        this.notice.setKey(won ? "shelter.victory" : "shelter.defeat");
        for (const unit of units) {
            const index = unit.faction - 1;
            const hero = HeroCatalog.find(unit.templateId);
            GlobalRes.setSprite(this.faces[index], BattleStatisticsUtils.portrait(unit) ?? hero?.icon);
            this.names[index].setKey("shelter.unit",
                hero?.name ?? GlobalI18n.instance.t("battle.heroId", unit.templateId), unit.star ?? "", unit.level);
            this.stats[index].setKey("shelter.stats",
                unit.totalDamage ?? "—", unit.totalTakenDamage ?? "—", unit.totalRecovery ?? "—");
            const finalMax = unit.finalMaxHp ?? unit.maxHp;
            if (finalMax === unit.maxHp) {
                this.health[index].setKey("shelter.resultHp", unit.initialHp, unit.finalHp, finalMax);
            } else {
                this.health[index].setKey("shelter.resultHpChanged", unit.initialHp, unit.maxHp, unit.finalHp, finalMax);
            }
        }
    }
}
