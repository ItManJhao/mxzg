/** 主城与召唤共用的四签攻略窗。评分归 Model，当前英雄、展开项和属性选择只在显示期保留。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RulesView } from "../../common/ui/RulesView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { AdviceResourceData, HeroAdviceViewArgs } from "../data/HeroAdviceData";
import { HeroAdviceController } from "../HeroAdviceController";
import { HeroAdviceModel } from "../HeroAdviceModel";
import { HeroAdviceEvent } from "../utils/HeroAdviceEvent";
import { HeroAdviceUtils } from "../utils/HeroAdviceUtils";
import { AdviceActionCell } from "./AdviceActionCell";
import { AdviceCardRow } from "./AdviceCardRow";
import { AdviceLineupCell } from "./AdviceLineupCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-advice",
    prefab: "bundles/module/advice/prefabs/HeroAdviceView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAdviceView")
export class HeroAdviceView extends BaseView<HeroAdviceViewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private rulesButton!: Button;
    @property(UITabGroup) private tabs!: UITabGroup;
    @property([Node]) private pages: Node[] = [];
    @property([Button]) private slots: Button[] = [];
    @property([Sprite]) private portraits: Sprite[] = [];
    @property([Label]) private levels: Label[] = [];
    @property([Label]) private stars: Label[] = [];
    @property([Node]) private highlights: Node[] = [];
    @property(Node) private empty!: Node;
    @property(Button) private formation!: Button;
    @property(Node) private summary!: Node;
    @property(Label) private heroName!: Label;
    @property(Label) private total!: Label;
    @property(Sprite) private fill!: Sprite;
    @property(SuperScroll) private strength!: SuperScroll;
    @property(SuperScroll) private sources!: SuperScroll;
    @property(UITabGroup) private elements!: UITabGroup;
    @property(SuperScroll) private cards!: SuperScroll;
    @property(SuperScroll) private lineups!: SuperScroll;

    private selected = 0;
    private readonly expanded = new Set<AdviceResourceData>();

    /** 页面不缓存。只绑定一次交互，重复打开可重新定位。 */
    public onCreate(): void {
        this.bindPanelScale(this.panel);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.rulesButton, this.openGuide);
        this.onClick(this.formation, () => this.go("formation"));
        this.slots.forEach((button, i) => this.onClick(button, () => this.selectHero(i)));
        this.ownListener(this.tabs.onChange(key => this.showTab(Number(key))));
        this.ownListener(this.elements.onChange(key => this.showCards(Number(key))));
        this.onEvent(HeroAdviceEvent.Updated, () => this.renderParty());
    }

    public onOpen(args: HeroAdviceViewArgs): void {
        this.tabs.select(String(args.tab), false);
        this.showTab(args.tab);
        HeroAdviceController.instance.setVisible(true);
    }

    public onClose(): void {
        HeroAdviceController.instance.setVisible(false);
    }

    /** 子窗归属当前攻略，关闭后回到原来的页签和滚动位置。 */
    private openGuide(): void {
        const i18n = GlobalI18n.instance;
        const message = ["advice.helpScore", "advice.helpSource", "advice.helpCards", "advice.helpTeams"]
            .map(key => i18n.t(key)).join("\n\n");
        void GlobalUI.instance.openChild(this, RulesView, { title: i18n.t("advice.guide"), message })
            .catch(() => { /* 加载错误由 GlobalUI 提示。 */ });
    }

    private readonly preview = (id: number): void => this.args!.preview(this, id);

    /** 导航前释放弹窗，避免挡住目标页面或未开放提示。 */
    private go(target: string): void {
        const { navigate } = this.args!;
        this.close();
        navigate(target);
    }

    private showTab(index: number): void {
        this.pages.forEach((page, i) => { page.active = index === i; });
        if (index === 1) {
            this.showSources();
        } else if (index === 2) {
            this.showCards(Number(this.elements.selectedKey || 1));
        } else if (index === 3) {
            this.lineups.list.setData(HeroAdviceUtils.lineups(), (node, row) => {
                node.getComponent(AdviceLineupCell)!.render(row, this.args!.owns, this.preview);
            });
        }
    }

    /** 仅已返回的空阵显示引导，查询期间保留暗槽。 */
    private renderParty(): void {
        const heroes = HeroAdviceModel.instance.heroes!;
        this.empty.active = heroes.length === 0;
        this.summary.active = heroes.length > 0;
        this.strength.node.active = heroes.length > 0;
        this.slots.forEach((slot, i) => {
            const hero = heroes[i];
            slot.interactable = !!hero;
            this.highlights[i].active = false;
            this.portraits[i].node.active = !!hero;
            if (hero) {
                GlobalRes.setSprite(this.portraits[i].node, HeroCatalog.find(hero.templateId)!.icon);
                this.levels[i].string = String(hero.level);
                this.stars[i].string = "★".repeat(hero.star);
            }
        });
        if (heroes.length) {
            this.selectHero(Math.min(this.selected, heroes.length - 1));
        }
    }

    /** 所有主阵成员在一帧中返回，换选时同步重绘七维。 */
    private selectHero(index: number): void {
        const hero = HeroAdviceModel.instance.heroes![index];
        this.selected = index;
        this.highlights.forEach((node, i) => { node.active = i === index; });
        this.heroName.string = HeroCatalog.find(hero.templateId)!.name;
        const score = HeroAdviceUtils.score(hero, "totalScore");
        this.total.string = score.text;
        this.fill.fillRange = score.ratio;
        this.strength.list.setData(HeroAdviceUtils.strength(hero), (node, { row, score }) => {
            node.getComponent(AdviceActionCell)!.render(row, GameAssetPathUtils.chrome(row.icon),
                "advice.go", () => this.go(row.jump_info.event_arg), score);
        });
    }

    /** 资源行与展开的来源共用列表，重绘不重置浏览位置。 */
    private showSources(): void {
        this.sources.list.setData(HeroAdviceUtils.resources(this.expanded), (node, row) => {
            const cell = node.getComponent(AdviceActionCell)!;
            const icon = BagItemCatalog.face(row.item, 1).icon;
            if ("jump_info" in row) {
                cell.render(row, icon, "advice.go", () => this.go(row.jump_info.event_arg));
                return;
            }
            const open = this.expanded.has(row);
            cell.render(row, icon, open ? "advice.fold" : "advice.open", () => {
                if (open) {
                    this.expanded.delete(row);
                } else {
                    this.expanded.add(row);
                }
                this.showSources();
            });
        });
    }

    /** 阶段标题附在对应首行上，后续行只占卡片高度。 */
    private showCards(element: number): void {
        const rows = HeroAdviceUtils.cards(element);
        this.cards.list.setData(rows, (node, row) => node.getComponent(AdviceCardRow)!.render(row, this.preview),
            rows.map(row => row.heading ? 250 : 206));
        this.cards.scrollToTop(0);
    }
}
