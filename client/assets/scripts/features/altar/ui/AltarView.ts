/** 祭坛主窗持有界面选择草稿，切换遣散/重生页签，并将交易交给祭坛控制器。 */
import { _decorator, AudioSource, Button, Color, Label, Node, UITransform } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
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
    @property(Button) private _sacrificeTab!: Button;
    @property(Button) private _rebornTab!: Button;
    @property([Node]) private _tabMarks: Node[] = [];
    @property([Label]) private _tabCaptions: Label[] = [];
    @property(Node) private _sacrificePanel!: Node;
    @property(Node) private _rebornPanel!: Node;
    @property([Button]) private _elementButtons: Button[] = [];
    @property([Node]) private _elementMarks: Node[] = [];
    @property(Label) private _available!: Label;
    @property(Label) private _selectedCount!: Label;
    @property(SuperScroll) private _heroes!: SuperScroll;
    @property(Button) private _auto!: Button;
    @property(Button) private _sacrifice!: Button;
    @property(Node) private _leafWallet!: Node;
    @property(Label) private _leafQuantity!: Label;
    @property(Button) private _leafSource!: Button;
    @property([AltarItemCell]) private _shards: AltarItemCell[] = [];
    @property(AltarHeroCell) private _rebornHero!: AltarHeroCell;
    @property(Node) private _rebornPlus!: Node;
    @property(Button) private _pickHero!: Button;
    @property(Button) private _reborn!: Button;
    @property(Label) private _rebornCost!: Label;
    @property(Node) private _rebornCostIcon!: Node;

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
        this.onClick(this._sacrificeTab, () => this.showTab("sacrifice"));
        this.onClick(this._rebornTab, () => this.showTab("reborn"));
        this._elementButtons.forEach((button, element) => this.onClick(button, () => this.selectElement(element)));
        this.onClick(this._auto, this.autoSelect);
        this.onClick(this._sacrifice, this.openSacrifice);
        this.onClick(this._leafSource, () => GlobalUI.instance.toast("暂未开放"));
        this.onClick(this._pickHero, this.openRebornPicker);
        this.onClick(this._reborn, this.submitReborn);
        this.onEvent(AltarEvent.Updated, this.render);
        this.onEvent(AltarEvent.Sacrificed, () => {
            this.heroIds = [];
            this.render();
        });
        this.onEvent(AltarEvent.Reborn, () => {
            this.rebornHeroId = null;
            this.render();
        });
        AltarController.instance.setVisible(true);
        this.tab = "sacrifice";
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
    private showTab(tab: NonNullable<AltarViewArgs["tab"]>): void {
        if (tab === "reborn" && AltarController.instance.roleLevel < ALTAR_REBORN_LEVEL) {
            GlobalUI.instance.toast("角色达到30级开放英雄重生");
        } else {
            this.tab = tab;
        }
        const sacrifice = this.tab === "sacrifice";
        const activeTab = sacrifice ? 0 : 1;
        this._tabMarks.forEach((mark, index) => {
            const active = index === activeTab;
            mark.active = active;
            this._tabCaptions[index].color = active ? ACTIVE_TAB_CAPTION : INACTIVE_TAB_CAPTION;
        });
        this._sacrificePanel.active = sacrifice;
        this._rebornPanel.active = !sacrifice;
        this._shop.node.active = sacrifice;
        this._leafWallet.active = !sacrifice;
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
        this._available.string = "可遣散英雄：" + (controller.protectionReady ? count : "…");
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
        this._shards.forEach((cell, index) => cell.render(quote?.shards[index] ?? null));
        this._rebornHero.render(hero ?? null, false, !controller.busy);
        this._rebornPlus.active = !hero;
        this._leafQuantity.string = String(controller.balance(ALTAR_REBORN_LEAF_ITEM_ID));
        this._rebornCost.string = quote ? quote.cost[0].quantity + " 重生" : "重生";
        this._rebornCostIcon.active = !!quote;
        this._reborn.interactable = controller.protectionReady && !controller.busy;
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

    /** 渲染器每次接受当前复用条目，锁定与占用直接禁用按钮。 */
    private renderHero(node: Node, row: AltarCandidateData): void {
        const controller = AltarController.instance;
        node.getComponent(AltarHeroCell)!.render(row, this.heroIds.includes(row.hero.id),
            controller.protectionReady && !controller.busy);
    }

    /** 单击进入或退出本批选择，达到上限时保留当前列表。 */
    private selectHero(row: AltarCandidateData): void {
        const controller = AltarController.instance;
        if (row.blocked || controller.busy || !controller.protectionReady) {
            return;
        }
        const next = AltarPreviewUtils.toggleSelection(this.heroIds, row.hero.id, controller.rosterCount);
        if (next.length === this.heroIds.length) {
            GlobalUI.instance.toast(this.heroIds.length >= ALTAR_MAX_SELECTION ? "单次最多遣散10名英雄" : "至少保留1名英雄");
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
        this._selectedCount.string = "已选英雄：" + this.heroIds.length + "/" + ALTAR_MAX_SELECTION;
    }

    /** 无选择时直接提示，有草稿时打开真实返还确认窗。 */
    private openSacrifice(): void {
        if (!this.heroIds.length) {
            GlobalUI.instance.toast("请选择英雄");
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
            title: sacrifice ? "遣散说明" : "重生说明",
            message: sacrifice
                ? "每次最多遣散10名英雄，可获得灵魂石碎片及相应养成材料。已锁定、在主线阵容或竞技场防守阵容中、在酒馆执行任务的英雄无法遣散。至少保留1名英雄。"
                : "仅7星或8星英雄可消耗重生之叶进行重生，获得英雄碎片并取回相应养成材料。已锁定或占用中的英雄无法重生，至少保留1名英雄。",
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
            GlobalUI.instance.toast("请选择英雄");
            return;
        }
        if (controller.balance(ALTAR_REBORN_LEAF_ITEM_ID) < quote.cost[0].quantity) {
            GlobalUI.instance.toast("重生之叶不足");
            return;
        }
        controller.reborn(heroId);
    }
}
