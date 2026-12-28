/** 英雄实例换装。列表和满级预览只维护本窗选择，实际等级和穿戴均来自快照。 */
import { _decorator, Button, Node } from "cc";
import { HERO_FASHION_RULES } from "../../../game/config/HeroFashionRules.generated";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { BagModel } from "../../bag/BagModel";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroFashionEvent } from "../utils/HeroFashionEvent";
import { HeroFashionCell } from "./HeroFashionCell";
import { HeroFashionShopView } from "./HeroFashionShopView";
import { HeroFashionUtils } from "../utils/HeroFashionUtils";
import { HeroFashionDialog } from "./HeroFashionDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-fashion",
    prefab: "bundles/module/fashion/prefabs/HeroFashionView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroFashionView")
export class HeroFashionView extends HeroFashionDialog<{ heroId: string }> {
    @property(SuperScroll) private board!: SuperScroll;
    @property(Button) private shop!: Button;
    @property(Button) private toggle!: Button;
    @property(Button) private stall!: Button;
    @property(Node) private stage!: Node;
    @property(Node) private face!: Node;
    @property(Node) private stats!: Node;
    @property(I18nText) private nameText!: I18nText;
    @property(I18nText) private description!: I18nText;
    @property(I18nText) private level!: I18nText;
    @property(I18nText) private toggleText!: I18nText;
    @property(I18nText) private hint!: I18nText;
    @property(I18nText) private balance!: I18nText;
    @property(I18nText) private leftText!: I18nText;
    @property(I18nText) private rightText!: I18nText;
    @property([I18nText]) private attributes: I18nText[] = [];
    @property(UIButton) private left!: UIButton;
    @property(UIButton) private right!: UIButton;
    private template = 0;
    private chosen = 0;
    private maxPreview = false;
    private expires = 0;

    private get hero() {
        return HeroRosterModel.instance.snapshot.heroes.find(row => row.id === this.args!.heroId);
    }

    /** 默认看已穿款或首款开放皮肤。原皮固定排在列表第一位。 */
    public onOpen(): void {
        const hero = this.hero;
        const first = hero && HeroFashionUtils.forTemplate(hero.templateId)[0];
        if (!hero || !first) {
            this.close();
            return;
        }
        this.template = hero.templateId;
        this.chosen = hero.fashionId || first.fashionId;
        this.bindScroll<{ id: number }>(this.board, (node, row) => {
            node.getComponent(HeroFashionCell)!.show(row.id, hero.templateId, this.chosen, this.hero?.fashionId ?? 0);
        }, row => {
            this.chosen = row.id;
            this.maxPreview = false;
            this.render();
        });
        this.onClick(this.shop, () => HeroFashionShopView.request(this));
        this.onClick(this.toggle, () => {
            this.maxPreview = !this.maxPreview;
            this.render();
        });
        this.onClick(this.stall, () => this.market(100800));
        this.onClick(this.left.node, () => this.action(false));
        this.onClick(this.right.node, () => this.action(true));
        this.schedule(this.tick, 1);
        this.ownListener(() => this.unschedule(this.tick));
        this.show(() => this.render());
    }

    /** 切页前关闭浮窗，避免货架被遮挡。 */
    private market(shopType: 100800 | 101500): void {
        this.close();
        GlobalEvent.instance.emit(HeroFashionEvent.STALL, shopType);
    }

    private tick(): void {
        if (this.expires) {
            const now = GlobalClock.instance.nowSeconds();
            this.hint.setKey("fashion.time", now === null ? "--" : HeroFashionUtils.remaining(this.expires, now));
        }
    }

    /** 同一对按钮的标题与操作使用同一份状态投影，绝不自动改选另一张券。 */
    private actions(): Array<{ key: string; run?: () => void } | undefined> {
        const row = HeroFashionUtils.definition(this.chosen);
        const owned = this.controller.model.find(this.chosen);
        const hero = this.hero!;
        const wearing = (hero.fashionId ?? 0) === this.chosen;
        const equip = {
            key: wearing ? "remove" : "equip",
            run: () => this.controller.equip(hero.id, wearing ? 0 : this.chosen),
        };
        if (!row) {
            return [undefined, wearing ? { key: "worn" } : { ...equip, key: "restore" }];
        }
        const permanent = row.tickets.find(item => !item.seconds)!;
        const trial = row.tickets.find(item => item.seconds)!;
        const permanentAction = BagModel.instance.quantity(permanent.itemId)
            ? { key: owned ? "convert" : "activatePermanent", run: () => this.activate(permanent.itemId) }
            : HERO_FASHION_RULES.shops.some(item => item.fashionId === row.fashionId)
                ? { key: "shop", run: () => HeroFashionShopView.request(this) } : undefined;
        if (!owned) {
            const experience = BagModel.instance.quantity(trial.itemId)
                ? { key: "activateTrial", run: () => this.activate(trial.itemId) }
                : { key: "trialMarket", run: () => this.market(101500) };
            return [experience, permanentAction];
        }
        if (owned.endTimeSeconds) {
            return [equip, permanentAction];
        }
        const upgrade = owned.level === 10 ? { key: "max" }
            : { key: "upgrade", run: () => this.controller.upgrade(row.fashionId, owned.level) };
        return [equip, upgrade];
    }

    private action(right: boolean): void {
        if (!this.controller.busy && this.hero) {
            this.actions()[right ? 1 : 0]?.run?.();
        }
    }

    /** 剩余时长每秒只改一个文本，过期查询统一由控制器处理。 */
    private render(): void {
        const hero = this.hero;
        if (!hero || hero.templateId !== this.template) {
            this.close();
            return;
        }
        const rows = HeroFashionUtils.forTemplate(hero.templateId).map(row => ({ id: row.fashionId as number }));
        rows.unshift({ id: 0 });
        this.board.list.setData(rows);
        this.preview(this.stage, this.face, this.chosen || hero.templateId);
        const row = HeroFashionUtils.definition(this.chosen);
        const owned = this.controller.model.find(this.chosen);
        this.nameText.setKey(row ? String(row.nameKey) : "fashion.original");
        this.description.setKey(row ? String(row.descriptionKey) : "fashion.base", HeroCatalog.find(hero.templateId)!.name);
        this.stats.active = !!row;
        this.expires = owned?.endTimeSeconds ?? 0;
        if (row) {
            const current = owned?.level ?? 0;
            const compare = !this.maxPreview && !!owned && !this.expires && current < 10;
            const level = this.maxPreview ? 10 : current;
            this.level.setKey(this.maxPreview ? "fashion.preview" : "fashion.level", level);
            this.toggleText.setKey(this.maxPreview ? "fashion.back" : "fashion.showMax");
            HeroFashionUtils.attributes(this.chosen, level, compare).forEach(({ code, value }, index) => {
                this.attributes[index].setKey("fashion.stat" + code, value);
            });
        }
        if (this.expires) {
            this.tick();
        } else {
            this.hint.setKey(!row ? "fashion.originalHint" : owned ? "fashion.permanent" : "fashion.inactive");
        }
        this.stall.node.active = !!row;
        this.balance.node.active = !!row;
        if (row) {
            const count = BagModel.instance.quantity(HERO_FASHION_RULES.fragmentId);
            const cost = owned && !this.expires ? row.levels[owned.level].cost : 0;
            this.balance.setKey(cost ? "fashion.cost" : "fashion.stock", count, cost);
        }
        const actions = this.actions();
        [this.left, this.right].forEach((button, index) => {
            const action = actions[index];
            button.node.active = !!action;
            if (action) {
                [this.leftText, this.rightText][index].setKey("fashion." + action.key);
                button.setDisabled(!action.run || this.controller.busy || !this.controller.model.state);
            }
        });
    }
}
