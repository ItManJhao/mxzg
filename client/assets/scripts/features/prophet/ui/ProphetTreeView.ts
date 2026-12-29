/** 先知之树双页。窗口只保存球位、阵营和未提交的选择，重登后双光台从服务端挂起记录恢复。 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import type { AltarCandidateData } from "../../altar/data/AltarData";
import { AltarHeroCell } from "../../altar/ui/AltarHeroCell";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { TavernEvent } from "../../tavern/utils/TavernEvent";
import { ProphetController } from "../ProphetController";
import { ProphetModel } from "../ProphetModel";
import { PROPHET_DRAW_COST, PROPHET_PREVIEW, PROPHET_SWAP_COST } from "../data/ProphetPreviewData";
import { ProphetEvent } from "../utils/ProphetEvent";
import { ProphetTreeUtils } from "../utils/ProphetTreeUtils";
import { ProphetPreviewView } from "./ProphetPreviewView";
import { ProphetShopView } from "./ProphetShopView";

const { ccclass, property } = _decorator;
const controller = ProphetController.instance;

@UIRegistry.view({
    id: "prophet-tree",
    prefab: "bundles/module/prophet/prefabs/ProphetTreeView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("ProphetTreeView")
export class ProphetTreeView extends BaseView {
    @property(UITransform) private _layout!: UITransform;
    @property(UITransform) private _background!: UITransform;
    @property(Button) private _back!: Button;
    @property(Button) private _rules!: Button;
    @property(Button) private _shop!: Button;
    @property(UITabGroup) private _tabs!: UITabGroup;
    @property([Label]) private _balances: Label[] = [];
    @property(Node) private _summon!: Node;
    @property([Button]) private _orbs: Button[] = [];
    @property([Button]) private _lenses: Button[] = [];
    @property([Sprite]) private _rings: Sprite[] = [];
    @property([SpriteFrame]) private _frames: SpriteFrame[] = [];
    @property(Label) private _luck!: Label;
    @property(Sprite) private _fill!: Sprite;
    @property(Node) private _glow!: Node;
    @property(Button) private _help!: Button;
    @property(Button) private _draw!: Button;
    @property(Label) private _drawLabel!: Label;
    @property(Node) private _swap!: Node;
    @property([Node]) private _rearLights: Node[] = [];
    @property([Node]) private _frontLights: Node[] = [];
    @property([Node]) private _heroes: Node[] = [];
    @property([Label]) private _names: Label[] = [];
    @property(Button) private _begin!: Button;
    @property(Label) private _quote!: Label;
    @property(Label) private _prompt!: Label;
    @property(Button) private _accept!: Button;
    @property(Button) private _discard!: Button;
    @property([Button]) private _elements: Button[] = [];
    @property([Node]) private _marks: Node[] = [];
    @property(SuperScroll) private _list!: SuperScroll;

    private pool = 4;
    private rotation = 0;
    private time = 0;
    private element = 0;
    private nextRelease = Infinity;
    private selected = "";
    private pendingId = "";
    private readonly portraits: number[] = [];

    /** 光台后光与前景粒子分居角色两侧，各自持有独立的渲染节点。 */
    public onBind(): void {
        const spine = BattleSpineService.instance;
        const light = { loop: true, legacyPmaTexture: true };
        this._rearLights.forEach(node => spine.mountNamedSpine(node, "prophet-tree-effect-1", "stand", light));
        this._frontLights.forEach(node => spine.mountNamedSpine(node, "prophet-tree-effect-2", "stand", light));
        spine.mountNamedSpine(this._glow, "jindutiao", "stand", { loop: true });
    }

    public onOpen(): void {
        this.bindPanelScale(this._layout, 1, 0.88, box => this._background.setContentSize(box.width, box.height));
        this.onClick(this._back, this.close);
        this.onClick(this._rules, () => this.rules(this._swap.active ? "swapRules" : "summonRules"));
        this.onClick(this._help, () => this.rules("luckRules"));
        this.onClick(this._shop, () => void GlobalUI.instance.openChild(this, ProphetShopView).catch(() => {}));
        this.ownListener(this._tabs.onChange(() => this.render()));
        this._orbs.forEach((button, index) => this.onClick(button, () => this.rotate(index + 1)));
        this._lenses.forEach((button, index) => this.onClick(button, () => this.preview(index + 1)));
        this.onClick(this._draw, () => controller.draw(this.pool));
        this._elements.forEach((button, index) => this.onClick(button, () => {
            this.element = index;
            this.renderSwap();
        }));
        this.bindScroll(this._list, this.renderHero, this.selectHero);
        this.onClick(this._begin, this.begin);
        this.onClick(this._accept, () => controller.swapResolve(this.pendingId, "ACCEPT"));
        this.onClick(this._discard, this.discard);
        this.onEvent(ProphetEvent.Updated, this.render);
        this.onEvent(TavernEvent.DispatchUpdated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.balances);
        this.onEvent(HeroRosterEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.positionOrbs();
        controller.setVisible(true);
        this.render();
    }

    /** 关闭不提交任何置换决定。 */
    public onClose(): void {
        controller.setVisible(false);
    }

    private balances(): void {
        this._balances.forEach((label, i) => {
            label.string = LocalizedNumberUtils.formatCompact(BagModel.instance.quantity(900601 + i));
        });
    }

    /** 新挂起首次出现时切页，后续资产推送不打断玩家切签。 */
    private render(): void {
        const state = ProphetModel.instance.snapshot;
        const pending = state?.pending?.beginRequestId ?? "";
        if (pending !== this.pendingId) {
            this.pendingId = pending;
            this.selected = "";
            if (pending) {
                this._tabs.select("swap", false);
            }
        }
        this.balances();
        this._swap.active = this._tabs.selectedKey === "swap";
        this._summon.active = !this._swap.active;
        if (this._swap.active) {
            this.renderSwap();
            return;
        }
        const miss = state?.poolMiss[this.pool - 1] ?? 0;
        const limit = PROPHET_PREVIEW[this.pool - 1].guarantee;
        this._luck.string = miss + "/" + limit;
        this._fill.fillRange = miss / limit;
        this._glow.active = miss >= 25;
        this._drawLabel.string = GlobalI18n.instance.t("prophet.draw", PROPHET_DRAW_COST);
        this._draw.interactable = !!state && !controller.busy && !this.rotation;
    }

    /** 用四分之一圈作单位转到最近的前景位。只在移动时刷新深度顺序。 */
    private rotate(pool: number): void {
        if (controller.busy || this.rotation || pool === this.pool) {
            return;
        }
        this.rotation = (pool - this.pool + 5) % 4 - 1;
        this.pool = pool;
        this._draw.interactable = false;
    }

    protected update(dt: number): void {
        if (!this._summon.active) {
            if (this.nextRelease < Infinity && (GlobalClock.instance.nowSeconds() ?? 0) >= this.nextRelease) {
                this.renderSwap();
            }
            return;
        }
        if (this.rotation) {
            this.rotation = Math.sign(this.rotation) * Math.max(0, Math.abs(this.rotation) - dt * 3.5);
            this.positionOrbs();
            if (!this.rotation) {
                this.render();
            }
        }
        const frame = Math.floor(this.time * 12);
        this.time += dt;
        if (Math.floor(this.time * 12) !== frame) {
            const next = this._frames[Math.floor(this.time * 12) % this._frames.length];
            this._rings.forEach(sprite => { sprite.spriteFrame = next; });
        }
    }

    private positionOrbs(): void {
        const ordered = this._orbs.map((button, i) => {
            const orb = button.node.parent!;
            const angle = (i + 1 - this.pool + this.rotation) * Math.PI / 2;
            const depth = Math.cos(angle);
            const scale = 0.77 + depth * 0.23;
            orb.setPosition(200 * Math.sin(angle), -87 * depth, 0);
            orb.setScale(scale, scale, 1);
            return orb;
        });
        ordered.sort((a, b) => b.position.y - a.position.y).forEach((orb, i) => orb.setSiblingIndex(i));
    }

    private preview(pool: number): void {
        const state = ProphetModel.instance.snapshot;
        if (state && !this.rotation && !controller.busy) {
            void GlobalUI.instance.openChild(this, ProphetPreviewView, {
                pool, firstDrawAvailable: state.firstDrawAvailable, miss: state.poolMiss[pool - 1],
            }).catch(() => {});
        }
    }

    private rules(key: string): void {
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, RulesView, {
            title: i18n.t(key === "luckRules" ? "prophet.luck" : "prophet.rulesTitle"),
            message: i18n.t("prophet." + key),
        }).catch(() => {});
    }

    /** 选择只生成本地报价。发起后的两座台均以持久回执为准。 */
    private renderSwap(): void {
        const state = ProphetModel.instance.snapshot;
        const pending = state?.pending;
        this.nextRelease = ProphetTreeUtils.nextRelease();
        const rows = ProphetTreeUtils.candidates(this.element);
        const hero = rows.find(row => row.hero.id === this.selected && !row.blocked)?.hero;
        this.selected = hero?.id ?? "";
        this.portrait(0, pending?.sourceTemplateId ?? hero?.templateId ?? 0);
        this.portrait(1, pending?.targetTemplateId ?? 0);
        this._accept.node.active = this._discard.node.active = !!pending;
        this._accept.interactable = this._discard.interactable = !controller.busy;
        this._prompt.node.active = !pending && !hero;
        this._begin.node.active = !pending && !!hero;
        this._begin.interactable = !!state && !controller.busy;
        if (hero) {
            this._quote.string = GlobalI18n.instance.t("prophet.swap", PROPHET_SWAP_COST[hero.star]);
        }
        this._marks.forEach((mark, i) => { mark.active = i === this.element; });
        this._list.list.setData(rows);
    }

    private portrait(side: number, id: number): void {
        const label = this._names[side];
        label.node.parent!.active = !!id;
        label.string = id ? HeroCatalog.find(id)!.name : "";
        if (this.portraits[side] === id) {
            return;
        }
        this.portraits[side] = id;
        const host = this._heroes[side];
        host.destroyAllChildren();
        if (id) {
            BattleSpineService.instance.mountBattleSpine(host, String(id), () => {}, { seatY: 0, scale: 0.68 });
        }
    }

    private renderHero(node: Node, row: AltarCandidateData): void {
        const current = ProphetModel.instance.snapshot?.pending?.sourceInstanceId ?? this.selected;
        node.getComponent(AltarHeroCell)!.render(row, row.hero.id === current, !this.pendingId && !controller.busy);
    }

    private selectHero(row: AltarCandidateData): void {
        if (!this.pendingId && !controller.busy && AltarHeroCell.canSelect(row)) {
            this.selected = row.hero.id;
            this.renderSwap();
        }
    }

    private begin(): void {
        const row = ProphetTreeUtils.candidates(this.element).find(item => item.hero.id === this.selected);
        if (row && !row.blocked) {
            controller.swapBegin(row.hero);
        }
    }

    /** 确认窗捕获原申请号，迟到的点击不得放弃新一笔置换。 */
    private discard(): void {
        const begin = this.pendingId;
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("prophet.discardTitle"), message: i18n.t("prophet.discardBody"),
            confirmText: i18n.t("prophet.abandon"), cancelText: i18n.t("prophet.keep"),
            onConfirm: () => controller.swapResolve(begin, "DISCARD"),
        }).catch(() => {});
    }
}
