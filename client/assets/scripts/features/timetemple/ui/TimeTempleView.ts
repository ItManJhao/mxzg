/** 时光神殿双签主窗。只维护本次选将草稿，置换取同源配方，回退只展示服务端报价。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { TimeTempleArgs, TimeTempleOrder, TimeTempleTab } from "../data/TimeTempleData";
import { TimeTempleEvent } from "../utils/TimeTempleEvent";
import { TimeTempleUtils } from "../utils/TimeTempleUtils";
import { TimeTempleDialog } from "./TimeTempleDialog";
import { TimeTemplePickerView } from "./TimeTemplePickerView";

const { ccclass, property } = _decorator;
const watchId = 901807;

@UIRegistry.view({
    id: "time-temple",
    prefab: "bundles/module/timetemple/prefabs/TimeTempleView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TimeTempleView")
export class TimeTempleView extends TimeTempleDialog<TimeTempleArgs> {
    @property([Button]) private tabs: Button[] = [];
    @property([Node]) private marks: Node[] = [];
    @property([Node]) private groups: Node[] = [];
    @property([Node]) private backLights: Node[] = [];
    @property([Node]) private frontLights: Node[] = [];
    @property(Node) private circle!: Node;
    @property([Button]) private choices: Button[] = [];
    @property([Node]) private portraits: Node[] = [];
    @property([Node]) private emptyFaces: Node[] = [];
    @property([I18nText]) private captions: I18nText[] = [];
    @property(I18nText) private requirement!: I18nText;
    @property(I18nText) private materials!: I18nText;
    @property(I18nText) private outcome!: I18nText;
    @property(I18nText) private rewardHint!: I18nText;
    @property([Node]) private cells: Node[] = [];
    @property([Node]) private frames: Node[] = [];
    @property([Node]) private icons: Node[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property(Button) private watch!: Button;
    @property(Node) private watchIcon!: Node;
    @property(I18nText) private balance!: I18nText;
    @property(Button) private submit!: Button;
    @property(I18nText) private action!: I18nText;

    private tab: TimeTempleTab = "switch";
    private sourceId = "";
    private target = 0;
    private ids: string[] = [];

    /** 光台前后景分别挂在头像两侧。两签沿用旧动画及预乘纹理。 */
    public onBind(): void {
        const spine = BattleSpineService.instance;
        const light = { loop: true, legacyPmaTexture: true };
        this.backLights.forEach(host => spine.mountNamedSpine(host, "prophet-tree-effect-1", "stand", light));
        this.frontLights.forEach(host => spine.mountNamedSpine(host, "prophet-tree-effect-2", "stand", light));
        spine.mountNamedSpine(this.circle, "zhihuanfazhen", "idle", light);
    }

    /** 物品来源可直接进入回退签。关窗取消只读请求，已消费的原单由控制器继续确认。 */
    public onOpen(): void {
        this.tab = this.args?.tab ?? "switch";
        this.controller.setVisible(true);
        this.ownListener(() => this.controller.setVisible(false));
        this.tabs.forEach((button, index) => this.onClick(button, () => {
            const tab = index ? "rollback" : "switch";
            if (this.tab !== tab) {
                this.tab = tab;
                this.clear();
                this.controller.requestPreview("");
                this.render();
            }
        }));
        this.choices.forEach((choice, index) => this.onClick(choice, () => this.pick(index === 1)));
        this.cells.forEach((cell, index) => this.onClick(cell, () => this.inspect(index)));
        const watch = BagItemCatalog.face(watchId, 1);
        GlobalRes.setSprite(this.watchIcon, [watch.icon, watch.fallback]);
        this.onClick(this.watch, () => {
            // 黑市是页面，须先退出独立模态，避免遮挡切换后的货架。
            this.close();
            GlobalEvent.instance.emit(TimeTempleEvent.WATCH, undefined);
        });
        this.onClick(this.submit, () => this.confirm());
        this.onEvent(TimeTempleEvent.SETTLED, () => this.clear());
        this.show(() => this.render());
    }

    private clear(): void {
        this.sourceId = "";
        this.target = 0;
        this.ids = [];
    }

    /** 先选源，再选目标及其材料，回退则按实例重取降级报价。 */
    private pick(target: boolean): void {
        if (target && !this.sourceId) {
            this.toast("timeTemple.pickSource");
            return;
        }
        if (!this.controller.model.overview) {
            this.controller.requestPreview(this.tab === "rollback" ? this.sourceId : "");
            return;
        }
        void GlobalUI.instance.openChild(this, TimeTemplePickerView, {
            tab: this.tab,
            sourceId: target ? this.sourceId : "",
            target: target ? this.target : 0,
            materialIds: this.ids,
            choose: row => {
                if (target) {
                    this.target = row.templateId;
                    this.ids = row.materialIds!;
                } else {
                    this.clear();
                    this.sourceId = row.id;
                    if (this.tab === "rollback") {
                        this.controller.requestPreview(row.id);
                    }
                }
                this.render();
            },
        }).catch(() => {});
    }

    /** 资产变化后重核服务端可选清单；已失效的源或材料不再带入确认。 */
    private render(): void {
        const exchange = this.tab === "switch";
        this.groups.forEach((node, index) => {
            node.active = this.marks[index].active = exchange === (index === 0);
        });
        const { overview, preview } = this.controller.model;
        const heroes = this.heroes;
        if (overview && this.sourceId) {
            const entry = overview.sources.find(row => row.heroId === this.sourceId);
            if (!entry || (exchange ? entry.switchBlock : entry.rollbackBlock)) {
                this.clear();
            } else if (this.ids.some(id => !overview.materialIds.includes(id))) {
                this.ids = [];
                this.target = 0;
            }
        }
        const source = heroes.find(row => row.id === this.sourceId);
        const recipe = source && TimeTempleUtils.recipe(source);
        if (exchange) {
            this.portrait(0, source?.templateId, source);
            this.portrait(1, this.target, source);
            if (recipe) {
                this.requirement.setKey("timeTemple.required", recipe.count);
                this.materials.setKey("timeTemple.selected", this.ids.length, recipe.count);
            } else {
                this.requirement.setKey("timeTemple.switchHint");
                this.materials.setKey("timeTemple.groups");
            }
        } else {
            this.portrait(2, source?.templateId, source);
            if (source && preview?.heroId === source.id) {
                this.outcome.setKey("timeTemple.after", preview.level);
            } else {
                this.outcome.setKey(source ? "timeTemple.loading" : "timeTemple.rollbackHint");
            }
            this.rewardHint.setKey(preview ? "timeTemple.refunds" : "timeTemple.noPreview");
            this.cells.forEach((cell, index) => {
                const item = preview?.rewards[index];
                cell.active = !!item;
                if (item) {
                    const face = BagItemCatalog.face(item.itemId, item.quantity);
                    GlobalRes.setSprite(this.frames[index], face.frame);
                    GlobalRes.setSprite(this.icons[index], [face.icon, face.fallback]);
                    this.amounts[index].setKey("timeTemple.quantity", item.quantity);
                }
            });
        }
        const cost = exchange ? recipe?.watchCost : preview?.watchCost;
        const owned = BagModel.instance.quantity(watchId);
        if (cost === undefined) {
            this.balance.setKey("timeTemple.stock", owned);
        } else {
            this.balance.setKey(owned < cost ? "timeTemple.short" : "timeTemple.cost", owned, cost);
        }
        this.action.setKey(exchange ? "timeTemple.switch" : "timeTemple.rollback");
    }

    private portrait(index: number, templateId?: number, source?: OwnedHeroData): void {
        this.emptyFaces[index].active = !templateId;
        this.portraits[index].active = !!templateId;
        if (templateId && source) {
            const hero = HeroCatalog.find(templateId);
            GlobalRes.setSprite(this.portraits[index], hero?.icon);
            this.captions[index].setKey("timeTemple.hero", hero?.name ?? "", source.star, source.level);
        } else {
            this.captions[index].setKey(index === 1 ? "timeTemple.target" : "timeTemple.source");
        }
    }

    private inspect(index: number): void {
        const item = this.controller.model.preview?.rewards[index];
        if (item) {
            void GlobalUI.instance.openChild(this, BagInfoView, {
                source: "description", face: BagItemCatalog.face(item.itemId, item.quantity),
            }).catch(() => {});
        }
    }

    /** 二次确认使用打开时的选择与报价，等待期间发生资产变化则要求重新确认。 */
    private confirm(): void {
        const { overview, preview } = this.controller.model;
        const source = this.heroes.find(row => row.id === this.sourceId);
        const exchange = this.tab === "switch";
        if (!source || (exchange && !this.target)) {
            this.pick(!!source);
            return;
        }
        if (this.controller.busy) {
            return;
        }
        if (!overview || (!exchange && preview?.heroId !== source.id)) {
            this.controller.requestPreview(exchange ? "" : source.id);
            return;
        }
        const cost = exchange ? TimeTempleUtils.recipe(source)!.watchCost : preview!.watchCost;
        if (BagModel.instance.quantity(watchId) < cost) {
            this.toast("socket.failure.TIME_TEMPLE_WATCH");
            return;
        }
        const order: TimeTempleOrder = {
            heroId: source.id,
            expectedTemplateId: source.templateId,
            expectedStar: source.star,
            expectedEvolutionLevel: source.evolution?.level ?? 0,
            expectedLevel: source.level,
            targetTemplateId: this.target,
            materialIds: this.ids.slice(),
            expectedWatchCost: cost,
        };
        const i18n = GlobalI18n.instance;
        const title = i18n.t(exchange ? "timeTemple.switch" : "timeTemple.rollback");
        const name = HeroCatalog.find(source.templateId)!.name;
        const message = exchange
            ? i18n.t("timeTemple.confirmSwitch", name, HeroCatalog.find(this.target)!.name, cost, this.ids.length)
            : i18n.t("timeTemple.confirmRollback", name, preview!.level, cost);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title, message, confirmText: title,
            onConfirm: () => {
                if (this.visible && overview === this.controller.model.overview) {
                    this.controller.submit(order);
                } else if (this.visible) {
                    this.toast("socket.failure.TIME_TEMPLE_CHANGED");
                }
            },
        }).catch(() => {});
    }
}
