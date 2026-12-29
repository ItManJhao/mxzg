/** 以打开时的权威进度冻结本次报价，确认时由控制器复核报价与日界。 */
import { _decorator, Button, Node } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { HadesReward } from "../data/HadesData";
import { HadesRulesUtils as Rules } from "../utils/HadesRulesUtils";
import { HadesDialog } from "./HadesDialog";
import { HadesItemSlot } from "./HadesItemSlot";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades-sweep",
    prefab: "bundles/module/hades/prefabs/HadesSweepView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HadesSweepView")
export class HadesSweepView extends HadesDialog<number> {
    @property(I18nText) private rangeText!: I18nText;
    @property([HadesItemSlot]) private pool: HadesItemSlot[] = [];
    @property(I18nText) private attempt!: I18nText;
    @property([Node]) private tickets: Node[] = [];
    @property([I18nText]) private costs: I18nText[] = [];
    @property(Node) private diamond!: Node;
    @property(I18nText) private amount!: I18nText;
    @property(I18nText) private free!: I18nText;
    @property(Button) private cancel!: Button;
    @property(Button) private confirm!: Button;

    /** 只接收域号，不读取详情窗当前预览层和难度。 */
    public onOpen(domain: number): void {
        const state = this.controller.state!;
        const { sweepCount, maxSweepCount, resetAtSeconds } = state;
        const passFloor = this.controller.passFloor(domain);
        const fees: readonly HadesReward[] = HADES_RULES.sweepCosts[sweepCount];
        if (!fees || !passFloor) {
            this.close();
            return;
        }
        // 日切或重连正在补读时保留原报价，待控制器能复核后才允许确认。
        this.showPanel(() => {
            this.confirm.interactable = !this.controller.busy;
        });
        this.onClick(this.cancel, this.close);
        this.onClick(this.confirm, () => {
            this.close();
            this.controller.sweep(domain, sweepCount, passFloor, resetAtSeconds);
        });
        const i18n = GlobalI18n.instance;
        this.rangeText.setKey("hades.quoteRange", i18n.t("hades.domain" + domain), passFloor);
        this.attempt.setKey("hades.attempt", sweepCount + 1, maxSweepCount);
        const rewards = Rules.sweepRewards(domain, passFloor);
        this.bindRewards(this.pool);
        this.pool.forEach((slot, index) => slot.show(rewards[index]));
        this.tickets.forEach((icon, index) => {
            const fee = fees[index];
            GlobalRes.setSprite(icon, GameAssetPathUtils.item(fee.itemId));
            this.costs[index].setKey("hades.cost", i18n.t("hades.ticket" + (index + 1)), fee.quantity);
        });
        const extra = fees.find(fee => fee.itemId === 900002);
        this.diamond.active = !!extra;
        this.free.node.active = !extra;
        if (extra) {
            this.amount.setKey("hades.diamonds", extra.quantity);
        }
    }
}
