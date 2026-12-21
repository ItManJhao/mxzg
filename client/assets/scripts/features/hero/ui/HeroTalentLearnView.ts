/** 英雄详情空槽打开的领悟窗。只保留当前选中的技能，候选与库存随权威快照刷新。 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { HeroTalentArgs, HeroTalentCandidate } from "../data/HeroTalentData";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroTalentController } from "../HeroTalentController";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroTalentEvent } from "../utils/HeroTalentEvent";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";
import { HeroTalentLearnCell } from "./HeroTalentLearnCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-talent-learn",
    prefab: "bundles/module/hero/prefabs/HeroTalentLearnView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroTalentLearnView")
export class HeroTalentLearnView extends BaseView<HeroTalentArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private candidates!: SuperScroll;
    @property(Button) private stoneButton!: Button;
    @property(Node) private stoneIcon!: Node;
    @property(Label) private stoneName!: Label;
    @property(I18nText) private amount!: I18nText;
    @property(Button) private action!: Button;
    @property(I18nText) private actionText!: I18nText;
    private selected?: HeroTalentCandidate;

    /** 跟随本次英雄和槽位。关闭即撤销监听，控制器仍可独立完成请求。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.action, this.submit);
        this.onClick(this.stoneButton, this.showStone);
        this.bindScroll(this.candidates, this.renderCandidate, this.select);
        const refresh = this.createRefreshListener(this.refresh);
        this.onEvent(HeroRosterEvent.Updated, refresh);
        this.onEvent(BagEvent.BagUpdate, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        this.onEvent(HeroTalentEvent.Completed, result => {
            if (result.heroId === this.args!.heroId && result.slot === this.args!.slot && result.operation === "LEARN") {
                this.close();
            }
        });
        this.refresh();
    }

    /** 重排时按技能保留选择。名册先于操作回执到达时，已占用的槽位也立即关闭。 */
    private refresh(): void {
        const { heroId, slot } = this.args!;
        const hero = HeroRosterModel.instance.snapshot.heroes.find(item => item.id === heroId);
        if (!hero || hero.star < HeroTalentUtils.unlockStars[slot - 1] || HeroTalentUtils.slot(hero, slot)) {
            this.close();
            return;
        }
        const rows = HeroTalentUtils.candidates(hero);
        this.selected = rows.find(row => !row.learned && row.skillType === this.selected?.skillType)
            ?? rows.find(row => !row.learned);
        this.candidates.list.setData(rows);
        this.renderAction();
    }

    private renderCandidate(node: Node, row: HeroTalentCandidate): void {
        node.getComponent(HeroTalentLearnCell)!.show(row, this.selected === row);
    }

    private select(row: HeroTalentCandidate): void {
        this.selected = row;
        this.candidates.list.refresh();
        this.renderAction();
    }

    /** 按当前选择展示消耗。缺石时同一个按钮变为技能店入口。 */
    private renderAction(): void {
        const row = this.selected!;
        GlobalRes.setSprite(this.stoneIcon, GameAssetPathUtils.item(row.stoneItemId));
        this.stoneName.string = BagItemCatalog.face(row.stoneItemId, 1).title;
        this.amount.setKey("heroTalent.dialog.amount", row.owned, row.stoneCount);
        this.actionText.setKey(row.owned < row.stoneCount ? "heroTalent.dialog.shop" : "heroTalent.dialog.learn");
    }

    private showStone(): void {
        const face = BagItemCatalog.face(this.selected!.stoneItemId, 1);
        void GlobalUI.instance.openChild(this, BagInfoView, { source: "description", face })
            .catch(() => { /* 由 GlobalUI 统一提示。 */ });
    }

    private submit(): void {
        const controller = HeroTalentController.instance;
        const row = this.selected!;
        if (controller.busy || row.learned) {
            return;
        }
        const { heroId, slot, openShop } = this.args!;
        if (row.owned < row.stoneCount) {
            this.close();
            openShop();
            return;
        }
        controller.learn(heroId, slot, row.skillType);
    }
}
