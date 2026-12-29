/** 祭坛主窗持有界面选择草稿，切换遣散/重生页签，并将交易交给祭坛控制器。 */
import { _decorator, AudioSource, Button, Color, Label, Node, UITransform } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { PriceButton } from "../../common/ui/PriceButton";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { RulesView } from "../../common/ui/RulesView";
import { AltarController } from "../AltarController";
import { ALTAR_MAX_SELECTION, ALTAR_REBORN_LEAF_ITEM_ID, ALTAR_REBORN_LEVEL, type AltarCandidateData,
    type AltarViewArgs } from "../data/AltarData";
import { AltarEvent } from "../utils/AltarEvent";
import { AltarPreviewUtils } from "../utils/AltarPreviewUtils";
import { AltarConfirmView } from "./AltarConfirmView";
import { AltarHeroCell } from "./AltarHeroCell";
import { AltarItemCell } from "./AltarItemCell";
import { AltarRebornPickerView } from "./AltarRebornPickerView";
import { AltarShopView } from "./AltarShopView";

const { ccclass, property } = _decorator;
const ACTIVE_TAB_CAPTION = new Color(255, 248, 225);
const INACTIVE_TAB_CAPTION = new Color(196, 212, 230);

@UIRegistry.view({
    id: "altar",
    prefab: "bundles/module/altar/prefabs/AltarView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("AltarView")
export class AltarView extends BaseView<AltarViewArgs> {
    @property(UITransform) private _panel!: UITransform;
    @property(Node) private _portraitHost!: Node;
    @property([AudioSource]) private _voices: AudioSource[] = [];
    @property(Button) private _back!: Button;
    @property(Button) private _rules!: Button;
    @property(Button) private _shop!: Button;
    @property(UITabGroup) private _tabs!: UITabGroup;
    @property(UIStateSwitch) private _panels!: UIStateSwitch;
    @property([Label]) private _tabCaptions: Label[] = [];
    @property([Button]) private _elementButtons: Button[] = [];
    @property([Node]) private _elementMarks: Node[] = [];
    @property(Label) private _available!: Label;
    @property(Label) private _selectedCount!: Label;
    @property(SuperScroll) private _heroes!: SuperScroll;
    @property(Button) private _auto!: Button;
    @property(Button) private _sacrifice!: Button;
    @property(Label) private _leafQuantity!: Label;
    @property(Button) private _leafSource!: Button;
    @property(RewardStrip) private _shards!: RewardStrip;
    @property(AltarHeroCell) private _rebornHero!: AltarHeroCell;
    @property(Node) private _rebornPlus!: Node;
    @property(Button) private _pickHero!: Button;
    @property(PriceButton) private _reborn!: PriceButton;

    private tab: NonNullable<AltarViewArgs["tab"]> = "sacrifice";
    private element = 0;
    private heroIds: readonly string[] = [];
    private rebornHeroId: string | null = null;

    /** 使用已有 Spine 资源池挂载祭坛立绘，位置和水平翻转由 Prefab 保存。 */
    public onBind(): void {
        BattleSpineService.instance.mountNamedSpine(this._portraitHost, "heishi", "act", { loop: true });
    }

    /** 开窗重置页面草稿并恢复角色货架，监听及音效都只在当前显示期生效。 */
    public onOpen(args?: AltarViewArgs): void {
        this.element = 0;
        this.heroIds = [];
        this.rebornHeroId = null;
        this.bindPanelScale(this._panel);
        this.bindScroll(this._heroes, this.renderHero, this.selectHero);
        this.onClick(this._back, this.close);
        this.onClick(this._rules, this.openRules);
        this.onClick(this._shop, this.openShop);
        this._tabs.setLocked("reborn", AltarController.instance.roleLevel < ALTAR_REBORN_LEVEL);
        this.ownListener(this._tabs.onChange(key => this.showTab(key === "reborn" ? "reborn" : "sacrifice")));
        this._tabs.onLockedClick = () => this.showTab("reborn");
        this.ownListener(() => {
            if (this._tabs?.isValid) {
                this._tabs.onLockedClick = undefined;
            }
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this._elementButtons.forEach((button, element) => this.onClick(button, () => this.selectElement(element)));
        this.onClick(this._auto, this.autoSelect);
        this.onClick(this._sacrifice, this.openSacrifice);
        this.onClick(this._leafSource, () => GlobalUI.instance.toast(GlobalI18n.instance.t("altar.unavailable")));
        this.onClick(this._pickHero, this.openRebornPicker);
        this.onEvent(AltarEvent.Updated, () => {
            this._tabs.setLocked("reborn", AltarController.instance.roleLevel < ALTAR_REBORN_LEVEL);
            this.render();
        });
        this.onEvent(AltarEvent.Sacrificed, () => {
            this.heroIds = [];
            this.render();
        });
        this.onEvent(AltarEvent.Reborn, () => {
            this.rebornHeroId = null;
            this.render();
        });
        AltarController.instance.setVisible(true);
        this.showTab(args?.tab ?? "sacrifice");
        const voice = this._voices[Math.floor(Math.random() * this._voices.length)];
        if (voice) {
            AudioPreferences.playEffect(voice);
        }
    }

    /** 结束本地展示和音效，已提交的交易仍由角色会话接收。 */
    public onClose(): void {
        AltarController.instance.setVisible(false);
        this._voices.forEach(source => {
            if (source.isValid) {
                source.stop();
            }
        });
    }

    /** 30级前保留当前页签并提示开放条件。 */
    private showTab(requested: NonNullable<AltarViewArgs["tab"]>): void {
        const locked = requested === "reborn" && AltarController.instance.roleLevel < ALTAR_REBORN_LEVEL;
        if (locked) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("altar.rebornUnlock", ALTAR_REBORN_LEVEL));
        }
        const tab = locked ? "sacrifice" : requested;
        if (!this._tabs.select(tab, false)) {
            return;
        }
        this.tab = tab;
        this._panels.setState(tab);
        const activeTab = tab === "sacrifice" ? 0 : 1;
        this._tabCaptions.forEach((caption, index) => {
            caption.color = index === activeTab ? ACTIVE_TAB_CAPTION : INACTIVE_TAB_CAPTION;
        });
        this.render();
    }

    /** 显示当前页签，刷新中的保护名册暂时禁用英雄选择。 */
    private render(): void {
        if (this.tab === "sacrifice") {
            this.renderSacrifice();
        } else {
            this.renderReborn();
        }
    }

    /** 同步普通名册与服务端占用状态，只保留仍可遣散的已有勾选。 */
    private renderSacrifice(): void {
        const controller = AltarController.instance;
        const candidates = controller.candidates(this.element);
        if (controller.protectionReady) {
            const allowed = new Set(candidates.filter(row => !row.blocked).map(row => row.hero.id));
            this.heroIds = this.heroIds.filter(id => allowed.has(id));
        }
        this._elementMarks.forEach((mark, index) => { mark.active = index === this.element; });
        const count = controller.rosterCount > 1 ? candidates.filter(row => !row.blocked).length : 0;
        this._available.string = GlobalI18n.instance.t("altar.available", controller.protectionReady ? count : "…");
        this.renderSelection();
        this._auto.interactable = controller.protectionReady && !controller.busy;
        this._sacrifice.interactable = controller.protectionReady && !controller.busy;
        this._heroes.list.setData(candidates);
    }

    /** 重生展示按已选英雄当前模板和星级读取两项碎片及所需叶子。 */
    private renderReborn(): void {
        const controller = AltarController.instance;
        const hero = controller.rosterCount > 1
            ? controller.rebornCandidates().find(row => row.hero.id === this.rebornHeroId && !row.blocked)
            : undefined;
        if (!hero && controller.protectionReady) {
            this.rebornHeroId = null;
        }
        const quote = hero ? controller.previewReborn(hero.hero.id) : null;
        this._shards.configure(quote?.shards ?? [], undefined, (node, row) => node.getComponent(AltarItemCell)!.render(row));
        this._rebornHero.render(hero ?? null, false, !controller.busy);
        this._rebornPlus.active = !hero;
        const leaves = controller.balance(ALTAR_REBORN_LEAF_ITEM_ID);
        this._leafQuantity.string = String(leaves);
        const disabled = !controller.protectionReady || controller.busy;
        const cost = quote?.cost[0];
        this._reborn.configure(cost ? {
            kind: "currency", itemId: cost.itemId, amount: cost.quantity, affordable: leaves >= cost.quantity,
            amountText: GlobalI18n.instance.t("altar.rebornPrice", cost.quantity), disabled,
        } : { kind: "free", textKey: "altar.reborn", disabled }, () => this.submitReborn());
    }

    /** 切换筛选立即丢弃本批选择，滚动从新元素第一行开始。 */
    private selectElement(element: number): void {
        const choice = AltarPreviewUtils.selectElement(this.element, element, this.heroIds);
        if (choice.element !== this.element) {
            this.element = choice.element;
            this.heroIds = choice.heroIds;
            this.renderSacrifice();
            this._heroes.toStart();
        }
    }

    /** 渲染器每次接受当前复用条目，共鸣占用保留原因提示。 */
    private renderHero(node: Node, row: AltarCandidateData): void {
        const controller = AltarController.instance;
        node.getComponent(AltarHeroCell)!.render(row, this.heroIds.includes(row.hero.id),
            controller.protectionReady && !controller.busy);
    }

    /** 单击进入或退出本批选择，达到上限时保留当前列表。 */
    private selectHero(row: AltarCandidateData): void {
        const controller = AltarController.instance;
        if (controller.busy || !controller.protectionReady || !AltarHeroCell.canSelect(row)) {
            return;
        }
        const next = AltarPreviewUtils.toggleSelection(this.heroIds, row.hero.id, controller.rosterCount);
        if (next.length === this.heroIds.length) {
            const i18n = GlobalI18n.instance;
            GlobalUI.instance.toast(this.heroIds.length >= ALTAR_MAX_SELECTION
                ? i18n.t("altar.selectionLimit", ALTAR_MAX_SELECTION) : i18n.t("altar.keepHero"));
            return;
        }
        this.heroIds = next;
        this.renderSelection();
        this._heroes.list.refreshVisible(true);
    }

    /** 已经选满时保持草稿，其余情况按当前候选升序重新自动选择。 */
    private autoSelect(): void {
        const controller = AltarController.instance;
        const available = Math.min(ALTAR_MAX_SELECTION, controller.rosterCount - 1);
        if (this.heroIds.length >= available) {
            return;
        }
        this.heroIds = AltarPreviewUtils.autoSelect(controller.candidates(this.element), controller.rosterCount);
        this.renderSelection();
        this._heroes.list.refreshVisible(true);
    }

    /** 更新遣散页底部选择统计。 */
    private renderSelection(): void {
        this._selectedCount.string = GlobalI18n.instance.t("altar.selected", this.heroIds.length, ALTAR_MAX_SELECTION);
    }

    /** 无选择时直接提示，有草稿时打开真实返还确认窗。 */
    private openSacrifice(): void {
        if (!this.heroIds.length) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("altar.selectHeroPrompt"));
            return;
        }
        void GlobalUI.instance.openChild(this, AltarConfirmView, { heroIds: [...this.heroIds] }).catch(() => {});
    }

    /** 商店开启后沿父页回调返回遣散，不创建第二个祭坛窗口。 */
    private openShop(): void {
        AltarController.instance.reloadVisible();
        void GlobalUI.instance.openChild(this, AltarShopView, { onSacrifice: () => this.showTab("sacrifice") }).catch(() => {});
    }

    /** 打开当前页签对应的通用规则说明。 */
    private openRules(): void {
        const sacrifice = this.tab === "sacrifice";
        void GlobalUI.instance.openChild(this, RulesView, {
            title: GlobalI18n.instance.t(sacrifice ? "altar.sacrificeRulesTitle" : "altar.rebornRulesTitle"),
            message: sacrifice ? GlobalI18n.instance.t("altar.sacrificeRulesBody", ALTAR_MAX_SELECTION)
                : GlobalI18n.instance.t("altar.rebornRulesBody"),
        }).catch(() => {});
    }

    /** 选择窗单选确认后，将持久英雄 ID 放回当前页签草稿。 */
    private openRebornPicker(): void {
        void GlobalUI.instance.openChild(this, AltarRebornPickerView, {
            selectedHeroId: this.rebornHeroId,
            onPick: heroId => {
                this.rebornHeroId = heroId;
                this.renderReborn();
            },
        }).catch(() => {});
    }

    /** 先反馈选择及叶子不足，再发起服务端权威交易。 */
    private submitReborn(): void {
        const controller = AltarController.instance;
        const heroId = this.rebornHeroId;
        const quote = heroId ? controller.previewReborn(heroId) : null;
        if (!heroId || !quote) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("altar.selectHeroPrompt"));
            return;
        }
        if (controller.balance(ALTAR_REBORN_LEAF_ITEM_ID) < quote.cost[0].quantity) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("altar.rebornLeafShort"));
            return;
        }
        controller.reborn(heroId);
    }
}
