/** 本轮锁队窗。草稿只存在本窗，一键选择与手动点选共用模板互斥规则。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterPortrait } from "./ShelterPortrait";
import { ShelterRosterCell } from "./ShelterRosterCell";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-team",
    prefab: "bundles/module/shelter/prefabs/ShelterTeamSelectView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterTeamSelectView")
export class ShelterTeamSelectView extends ShelterDialog {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private roster!: SuperScroll;
    @property([Button]) private filters: Button[] = [];
    @property([Node]) private tabs: Node[] = [];
    @property([ShelterPortrait]) private lineup: ShelterPortrait[] = [];
    @property(I18nText) private power!: I18nText;
    @property(I18nText) private note!: I18nText;
    @property(UIButton) private auto!: UIButton;
    @property(UIButton) private lock!: UIButton;

    private element = 0;
    private picked: OwnedHeroData[] = [];

    /** 只通过锁队回执关闭，错误时保留原草稿。 */
    public onOpen(): void {
        this.filters.forEach((button, index) => this.onClick(button, () => {
            this.element = index;
            this.render();
        }));
        this.lineup.forEach((cell, i) => this.onClick(cell.node, () => {
            this.picked.splice(i, 1);
            this.render();
        }));
        this.onClick(this.auto.node, () => {
            this.picked = Display.recommend(this.heroes());
            this.render();
        });
        this.onClick(this.lock.node, this.confirm);
        this.onEvent(ShelterEvent.Settled, receipt => {
            if (receipt.operation === "LOCK_TEAM") {
                this.close();
            }
        });
        this.onEvent(HeroRosterEvent.Updated, () => {
            const roster = this.heroes();
            this.picked = this.picked.map(item => roster.find(hero => hero.id === item.id))
                .filter((hero): hero is OwnedHeroData => !!hero);
            this.render();
        });
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    private heroes(): OwnedHeroData[] {
        return Display.roster(HeroRosterModel.instance.snapshot.heroes);
    }

    /** 切换元素只过滤候选，不会改变底部已选顺序。 */
    private render(): void {
        if (this.state.teamLocked && !this.controller.busy) {
            this.close();
            return;
        }
        const heroes = this.heroes().filter(hero => !this.element || HeroCatalog.find(hero.templateId)?.elem === this.element);
        this.tabs.forEach((node, i) => node.active = this.element === i);
        this.roster.list.setData(heroes, (node: Node, hero: OwnedHeroData) => {
            node.getComponent(ShelterRosterCell)!.show(hero, this.picked, () => this.toggle(hero));
        });
        this.lineup.forEach((cell, i) => {
            const unit = this.picked[i];
            cell.node.active = !!unit;
            if (unit) {
                cell.show(unit);
            }
        });
        const total = this.picked.reduce((sum, hero) => sum + (hero.panelStats?.power ?? 0), 0);
        this.power.setKey("shelter.total", this.picked.length, LocalizedNumberUtils.formatCompact(total));
        this.note.setKey(heroes.length ? "shelter.teamNote" : "shelter.emptyHeroes");
        this.auto.setDisabled(this.controller.busy || !this.heroes().length);
        this.lock.setDisabled(this.controller.busy || this.state.teamLocked || !this.picked.length);
    }

    private toggle(hero: OwnedHeroData): void {
        const i = this.picked.findIndex(value => value.id === hero.id);
        if (i !== -1) {
            this.picked.splice(i, 1);
        } else if (this.picked.length === 6) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("shelter.full"));
            return;
        } else if (!this.picked.some(other => other.templateId === hero.templateId)) {
            this.picked.push(hero);
        }
        this.render();
    }

    /** 保留确认时的顺序，取消确认不会自动下发。 */
    private confirm(): void {
        const ids = this.picked.map(hero => hero.id);
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("shelter.team"),
            message: i18n.t("shelter.confirmTeam", ids.length),
            onConfirm: () => this.controller.lockTeam(ids),
        }).catch(() => {});
    }
}
