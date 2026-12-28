/**
 * 背包页面：展示 BagModel 当前角色库存及英雄名册中的待穿神装，处理分类、详情与物品操作。
 * Prefab 保存静态布局；页面关闭清理目标事件和按钮，模块库存独立存活。
 * 短期缓存实例由 GlobalUI 管理，重开重新读取当前库存及开放门槛。
 */
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { HeroFashionVoucherView } from "../../fashion/ui/HeroFashionVoucherView";
import { HeroFashionUtils } from "../../fashion/utils/HeroFashionUtils";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BagItemAction, BagOpenArgs } from "../data/BagViewData";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";

import { _decorator, Button, director, Director, Label, Layers, Node, Prefab, SpriteFrame, UITransform } from "cc";
import { BAG_TABS, type BagTabKind } from "../data/BagTabKind";
import { GlobalErrorUtils } from "../../../kernel/core/GlobalErrorUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BagUtils } from "../utils/BagUtils";
import { BagModel } from "../BagModel";
import type { BagListItem } from "../data/BagItemData";
import { BagEvent } from "../utils/BagEvent";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";

import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { BagItemView } from "./BagItemView";
import { BagTabView } from "./BagTabView";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { BagInfoView } from "./BagInfoView";
import { BagChoiceView } from "./BagChoiceView";
import { SpiritInfoView } from "./SpiritInfoView";
import { EquipmentInfoView } from "./EquipmentInfoView";
import { HeroPieceComposeView } from "./HeroPieceComposeView";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { DragonModel } from "../../dragon/DragonModel";
import { DragonEvent } from "../../dragon/utils/DragonEvent";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroGodEquipmentController } from "../../hero/HeroGodEquipmentController";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { HeroGodEquipmentDrawNavigation } from "../../hero/ui/HeroGodEquipmentDrawNavigation";
import { BagGodEquipmentFilterView } from "./BagGodEquipmentFilterView";
import { BagGodEquipmentInfoView } from "./BagGodEquipmentInfoView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";

const { ccclass, property } = _decorator;


/** 背包数据与选中态展示；通用 SuperContent 负责列表布局。 */
@UIRegistry.view({
    id: "bag",
    openFailedKey: "bag.openFailed",
    prefab: "bundles/module/bag/prefabs/BagView",
    layer: UILayer.Page,
    cache: true,
    allowMultiple: false,
})
@ccclass("BagView")
export class BagView extends BaseView<BagOpenArgs> {
    /** 店员骨骼名，页面显示和模块准备共用；不属于玩家英雄立绘。 */
    public static readonly shopkeeperSkeleton = "shangcheng";

    /** Prefab 绑定的 SuperScroll，负责格子复用与滚动；缺失时拒绝打开。 */
    @property(SuperScroll)
    bagScroll: SuperScroll | null = null;

    /** 动态页签由公共组件独占点击，关闭时释放变化订阅。 */
    @property(UITabGroup) tabGroup: UITabGroup | null = null;
    /** 空分类保留可点击空槽，同时显示当前语种的空态。 */
    @property(UIStateSwitch) categoryState: UIStateSwitch | null = null;
    /** 仅神装分类显示，点击进入现有探宝流程。 */
    @property(Button) obtainGodButton: Button | null = null;
    @property(Button) batchRecycleButton: Button | null = null;

    /** 页签实例的父节点，由 Prefab 绑定。 */
    @property(Node)
    tabContent: Node | null = null;

    /** 店员气泡节点，显示同步提示时激活。 */
    @property(Node)
    bubble: Node | null = null;

    /** 店员提示文本，按同步状态和库存是否为空更新。 */
    @property(Label)
    talk: Label | null = null;

    /** 店员 Spine 挂载节点，每个页面实例只装配一次。 */
    @property(Node)
    portrait: Node | null = null;

    /** 页面关闭按钮，打开时绑定，页面监听释放时解绑。 */
    @property(Button)
    btnClose: Button | null = null;

    /** 分类页签预制体，缺失时拒绝打开。 */
    @property(Prefab)
    tabPrefab: Prefab | null = null;

    /** 显示分类；打开参数可覆盖默认道具分类，点击页签只改变展示。 */
    private tab: BagTabKind = "item";
    /** 当前选中的格子key（堆叠、期限或精灵实例）；条目消失、离开当前分类或关页后清空。 */
    private pickedId: string | null = null;
    /** 本页最近选择的详情类型；同类交框架更新参数，换类型或关闭时只取消本页孩子。 */
    private infoKind: "fashion" | "item" | "equip" | "spirit" | "godEquip" | BagItemAction | null = null;
    /** 最近一次详情选择的本地意图引用；换选择或关闭即失效，旧失败不能清除新的选中项。 */
    private infoIntent: object | null = null;
    /** 下次需隐藏过期格子的服务器秒，无期限格子时为无穷大。 */
    private nextExpiry = Infinity;
    /** 本页创建的分类组件，刷新时同步选中态，随页面节点销毁。 */
    private tabs: BagTabView[] = [];
    /** 碎片页签的可选定位节点，缓存重开时重新绑定红点。 */
    private pieceDotAnchor: Node | null = null;
    /** 当前显示期的碎片页签红点，关闭后释放并清空。 */
    private pieceDotBinding: RedDotBinding | null = null;
    /** 神装与圣物独立开关，门槛变化才重新绑定页签。 */
    private visibleTabs: BagTabKind[] = [];
    /** 是否已执行首次打开；后续 onOpen 只刷新已有内容。 */
    private opened = false;
    /** 店员骨骼就绪后才显示与之对应的气泡。 */
    private portraitOn = false;
    /** 同一缓存实例的在途店员装配，快速重开不会重复挂载。 */
    private portraitLoading: Promise<void> | null = null;
    /** 首屏格子第一次绘制可直接使用已加载图标；当前显示期结束后清空。 */
    private readonly firstScreenIcons = new Map<string, SpriteFrame>();
    /** 下次绘制是否需回到顶部；换分类或关页时设置，首次打开默认复位，执行后清除。 */
    private resetScroll = true;
    /** 等待节点激活的帧回调；显示成功、销毁或关页时解除并清空。 */
    private shownWatch: (() => void) | null = null;
    /** 页面是否已关闭；为 true 时阻止后续刷新与异步展示。 */
    private closed = false;
    /** 关闭按钮是否已绑定；监听释放时重置。 */
    private closeBound = false;
    /** 当前打开周期是否已登记列表事件；关闭统一释放后恢复false，防止缓存重开重复登记。 */
    private listBound = false;
    /** 当前分类没有可见物品时为true，空槽允许点击显示原空包提示；每次绘制重新计算。 */
    private emptyTab = true;

    /** 收到库存汇总通知后读取当前 Model；已关闭界面不再刷新。 */
    refreshFromModel(): void {
        if (!this.closed) this.refreshGrid();
    }

    /** 同步状态变化仅更新提示，不重复提交库存或重绘列表。 */
    private onSyncStateChanged(): void {
        if (!this.closed) {
            this.writeTalk();
            this.refreshCategoryState();
        }
    }

    /** 同步完成后才显示空分类提示，断线或切换角色时收起。 */
    private refreshCategoryState(): void {
        const state = BagModel.instance.snapshot;
        const ready = state.status === "ready" && (this.tab !== "spirit" || state.spiritSynced);
        this.categoryState!.setState(this.emptyTab && ready ? "empty" : "items");
        if (this.obtainGodButton) {
            this.obtainGodButton.node.active = this.tab === "godEquip";
        }
        if (this.batchRecycleButton) {
            this.batchRecycleButton.node.active = this.tab === "godEquip";
        }
    }

    /** 每次打开重新登记库存与碎片红点监听，无参数仍默认道具分类。 */
    onOpen(args?: BagOpenArgs): void {
        this.closed = false;
        this.args = args;
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refreshFromModel);
        GlobalEvent.instance.on(BagEvent.BagSyncStateChanged, this, this.onSyncStateChanged);
        this.bindClose();
        this.bindList();
        this.tab = args?.tab || "item";
        if (this.opened) {
            this.bindPieceDot();
            this.refreshGrid();
            if (!this.portraitOn) {
                void this.dressPortrait();
            }
            return;
        }
        this.opened = true;
        this.beginOpen();
        void this.initialize();
    }

    /** 清空选中与滚动状态，关闭详情与帧等待；全局事件由 BaseView 按目标清理。 */
    onClose(): void {
        this.closed = true;
        this.pickedId = null;
        this.resetScroll = true;
        this.failOpen(new Error("页面已关"));
        this.dismissInfo();
        this.clearShownWatch();
    }

    /** 校验业务控件并绑定展示；配置由统一仓库直接查询，布局和居中由Prefab维护。 */
    private async initialize(): Promise<void> {
        try {
            this.validateBindings();
            ViewportLayoutUtils.bindVisibleRefresh(this.node, () => {
                // 闲置缓存仍保留节点；屏幕变化时不布局隐藏页，重新显示再适配。
                if (!this.closed && this.node.activeInHierarchy) {
                    ViewportLayoutUtils.fitVisibleRoot(this.node);
                }
            });
            // GlobalUI 在 whenReady 之后切页；首屏美术与立绘一起准备，避免先显示空白格和悬空气泡。
            await Promise.all([this.dressPortrait(), this.prepareVisibleIcons()]);
            if (this.closed || !this.node || !this.node.isValid) {
                this.failOpen(new Error("页面已关"));
                return;
            }
            this.refreshGrid();
            this.finishOpen();
        } catch (err) {
            GlobalLog.shared.classified("MODULE", "warn", "Bag", "背包没有挂上 " + GlobalErrorUtils.messageOf(err));
            this.failOpen(err instanceof Error ? err : new Error(GlobalErrorUtils.messageOf(err)));
        }
    }

    /** 挂载且激活后按当前屏幕适配并刷新最新库存；闲置重开也重新计算布局。 */
    private refreshGrid(): void {
        if (this.closed) return;
        if (!this.node || !this.node.isValid || !this.bagScroll || !this.tabPrefab) return;
        if (!this.node.activeInHierarchy) {
            this.watchShown();
            return;
        }
        ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.syncTabs();
        this.paint();
    }

    /** 等待节点激活，注册唯一帧回调；激活后先解除等待再刷新。 */
    private watchShown(): void {
        if (this.shownWatch) return;
        const retry = () => {
            if (!this.node || !this.node.isValid) {
                this.clearShownWatch();
                return;
            }
            if (!this.node.activeInHierarchy) return;
            this.clearShownWatch();
            this.refreshGrid();
        };
        this.shownWatch = retry;
        director.on(Director.EVENT_AFTER_UPDATE, retry);
        this.node.once(Node.EventType.NODE_DESTROYED, () => this.clearShownWatch());
    }

    /** 解除等待页面激活的帧监听，重复调用安全。 */
    private clearShownWatch(): void {
        if (!this.shownWatch) return;
        director.off(Director.EVENT_AFTER_UPDATE, this.shownWatch);
        this.shownWatch = null;
    }

    /** 校验 BagView 和格子资源绑定，缺失时报告资源路径与字段。 */
    private validateBindings(): void {
        const path = "assets/bundles/module/bag/prefabs/BagView.prefab / BagView: ";
        for (const [field, value] of Object.entries({
            bagScroll: this.bagScroll, tabContent: this.tabContent,
            tabPrefab: this.tabPrefab
        })) {
            if (!value) throw new Error(path + "缺失绑定 " + field);
        }
        this.bagScroll!.validateBindings();
        const cell = this.bagScroll!.list.cellPrefab!.data as Node;
        const component = cell.getComponent(BagItemView);
        if (!component) throw new Error(path + "bagScroll.Content.SuperContent.cellPrefab [" + cell.name + "] 缺少 BagItemView");
        component.validateBindings();
    }

    /** 登记一次关闭按钮回调；子节点先销毁时仍重置绑定状态。 */
    private bindClose(): void {
        if (!this.btnClose || this.closeBound) return;
        this.closeBound = true;
        const close = () => this.close();
        const node = this.btnClose.node;
        this.onClick(node, close);
        this.ownListener(() => {
            this.closeBound = false;
        });
    }

    /** 每个打开周期登记渲染和选择；复用格子只替换数据，不持有本页回调。 */
    private bindList(): void {
        if (!this.bagScroll || this.listBound) {
            return;
        }
        this.listBound = true;
        this.onEvent(HeroRosterEvent.Updated, this.refreshFromModel);
        this.onEvent(DragonEvent.UPDATED, this.refreshFromModel);
        if (this.obtainGodButton) {
            this.onClick(this.obtainGodButton, () => HeroGodEquipmentDrawNavigation.open(this));
        }
        if (this.batchRecycleButton) {
            this.onClick(this.batchRecycleButton, () => {
                void GlobalUI.instance.openChild(this, BagGodEquipmentFilterView)
                    .catch(() => { /* 框架统一反馈打开失败。 */ });
            });
        }
        this.ownListener(this.tabGroup!.onChange(key => {
            this.tab = key as BagTabKind;
            this.resetScroll = true;
            this.refreshGrid();
        }));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refreshGrid()));
        this.bindScroll(this.bagScroll, this.onRender, this.onSelect);
        this.ownListener(() => {
            this.listBound = false;
        });
    }

    /** 先准备首屏真实物品的图标，资源由当前显示期持有；未导入的图交给格子的占位回退。 */
    private async prepareVisibleIcons(): Promise<void> {
        const config = ProjectConfigStore.instance;
        const icons = new Set<string>();
        for (const item of this.visibleItems().slice(0, BagUtils.slotCount(0))) {
            const path = BagItemCatalog.iconSource(config.getConfig(GlobalConfig.Item, item.itemId));
            if (path) {
                icons.add(path);
            }
        }
        if (!icons.size) {
            return;
        }
        const scope = ResourceAssetsUtils.createAssetScope();
        this.ownListener(() => {
            this.firstScreenIcons.clear();
            scope.dispose();
        });
        await Promise.all(Array.from(icons, async path => {
            try {
                const frame = await scope.load(ResourceAssetsUtils.sprite(path));
                if (!this.closed) {
                    this.firstScreenIcons.set(path, frame);
                }
            } catch {
                // 预取失败时，格子仍会沿正常路径加载图标。
            }
        }));
    }

    /** 在既有节点装配旧版 act 动画；失败让页面照常打开，下次重开再试。 */
    private dressPortrait(): Promise<void> {
        if (this.portraitLoading) {
            return this.portraitLoading;
        }
        const host = this.portrait;
        if (!host) {
            GlobalLog.shared.classified("MODULE", "warn", "Bag", "BagView 没有店员挂点");
            return Promise.resolve();
        }
        const loading = new Promise<void>(resolve => {
            BattleSpineService.instance.mountNamedSpine(host, BagView.shopkeeperSkeleton, "act", {
                onReady: () => {
                    this.portraitOn = true;
                    resolve();
                    if (!this.closed) {
                        this.writeTalk();
                    }
                },
                onFail: resolve,
            });
        });
        const release = () => {
            this.portraitLoading = null;
        };
        this.portraitLoading = loading.then(release, error => {
            release();
            throw error;
        });
        return this.portraitLoading;
    }

    /** 显示库存同步结果，欢迎语直接读语言映射；精灵未同步仍明确提示，不补查库存。 */
    private writeTalk(): void {
        if (this.bubble) this.bubble.active = this.portraitOn;
        if (!this.talk) return;
        this.talk.node.active = this.portraitOn;
        const state = BagModel.instance.snapshot;
        this.talk.string = state.status === "idle" ? GlobalI18n.instance.t("bag.unsynced")
            : this.tab === "spirit" && !state.spiritSynced ? GlobalI18n.instance.t("bag.spiritsUnsynced")
            : state.items.length || state.timedItems.length || state.spiritItems.length
                ? ProjectConfigStore.instance.getConfig(GlobalConfig.Language, 5788)?.value || GlobalI18n.instance.t("bag.welcome") : GlobalI18n.instance.t("bag.empty");
    }

    /** 开放圣龙或库存中已有圣物时显示圣物签，避免名册迟到影响库存可见性。 */
    private syncTabs(): void {
        const god = HeroGodEquipmentController.instance.gate() === null;
        const relic = DragonModel.instance.state?.open || BagItemCatalog.hasRelic(BagModel.instance.snapshot.items);
        const visible = BAG_TABS.map(tab => tab.id)
            .filter(id => (id !== "godEquip" || god) && (id !== "relic" || relic));
        if (!visible.includes(this.tab)) {
            this.tab = "item";
            this.resetScroll = true;
        }
        if (visible.length === this.visibleTabs.length && visible.every((id, i) => this.visibleTabs[i] === id)) {
            return;
        }
        this.visibleTabs = visible;
        this.buildTabs(relic ? 6 : god ? 5 : 4);
        const [start, gap, scale] = visible.length === 6 ? [47, 90, 0.86]
            : visible.length === 5 ? [56, 108, 1] : [64, 120, 1];
        for (const [index, tab] of this.tabs.entries()) {
            const position = visible.indexOf(BAG_TABS[index].id);
            tab.node.active = position >= 0;
            tab.node.setScale(scale, 1, 1);
            tab.node.setPosition(start + position * gap, -24, 0);
        }
        this.tabGroup!.configure(this.tabs.filter(tab => tab.node.active).map((tab, index) => ({
            key: visible[index], button: tab.button,
        })), this.tab);
    }

    /** 首次可用时装配页签，缓存窗在后续门槛变化时复用节点。 */
    private buildTabs(count: number): void {
        for (let i = this.tabs.length; i < count; i++) {
            const spec = BAG_TABS[i];
            const node = PrefabLoader.spawnPrefab(this.tabPrefab!, this.tabContent!);
            const tab = node.getComponent(BagTabView);
            if (!tab) {
                throw new Error("BagTabButton 上没有 BagTabView");
            }
            this.adoptLayer(node, this.tabContent!.layer || Layers.Enum.UI_2D);
            tab.setTitle(spec.titleKey);
            if (spec.id === "shard") {
                this.pieceDotAnchor = tab.pieceDotAnchor;
                this.bindPieceDot();
            }
            this.tabs.push(tab);
        }
    }

    /** 把碎片汇总红点绑定到当前显示期，关页时销毁并退订。 */
    private bindPieceDot(): void {
        if (this.pieceDotAnchor && !this.pieceDotBinding) {
            const binding = RedDotBinding.atAnchor(this.pieceDotAnchor, GameRedDotKey.BAG_PIECES);
            this.pieceDotBinding = binding;
            this.ownListener(() => {
                binding.dispose();
                this.pieceDotBinding = null;
            });
        }
    }

    /** 读取 Model 绘制页签与格子，处理选中失效及滚动复位；详情独立监听库存变化。 */
    private paint(): void {
        this.writeTalk();
        this.tabGroup!.select(this.tab, false);
        for (let i = 0; i < this.tabs.length; i++) {
            this.tabs[i].setSelected(BAG_TABS[i].id === this.tab);
        }
        const list = this.bagScroll!.list;
        const rows = this.visibleItems();
        this.emptyTab = rows.length === 0;
        this.refreshCategoryState();
        const picked = rows.find(item => item.key === this.pickedId);
        this.nextExpiry = rows.reduce((next, item) => Math.min(next, item.expiresAtSeconds ?? Infinity), Infinity);
        if (!picked) {
            this.pickedId = null;
            this.dismissInfo();
        }
        // 空槽补齐属于背包展示规则，通用列表只接收条目，不决定业务槽数。
        const entries = Array.from({ length: BagUtils.slotCount(rows.length) }, (_, index) => rows[index] || null);
        list.setData(entries);
        if (this.resetScroll) {
            this.bagScroll!.toStart();
            this.resetScroll = false;
        }
    }

    /** 每次复用按当前碎片配置绘制红点和完成度，空格会清除前一项的显示。 */
    private onRender(node: Node, item: BagListItem | null): void {
        if (this.closed) {
            return;
        }
        const cell = node.getComponent(BagItemView);
        if (!cell) {
            throw new Error("BagItemView预制体缺少物品格组件");
        }
        const selected = item !== null && item.key === this.pickedId;
        const canCompose = this.tab === "shard" && item !== null
            && GlobalRedDot.instance.isVisible(GameRedDotKey.bagPiece(item.itemId));
        const god = item?.godEquipment;
        const face = god ? BagItemCatalog.godEquipmentFace(god) : item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined;
        cell.show(item, selected, face, item !== null || this.emptyTab, true, canCompose, god?.star ?? 0,
            face ? this.firstScreenIcons.get(face.icon) : undefined);
    }

    /** 选择当前条目后再次核对最新库存键；过期或已移除物品不打开详情。 */
    private onSelect(item: BagListItem | null): void {
        if (this.closed) {
            return;
        }
        const rows = this.visibleItems();
        if (!item) {
            if (!rows.length) {
                const state = BagModel.instance.snapshot;
                GlobalUI.instance.toast(state.status !== "ready" ? GlobalI18n.instance.t("bag.unsynced")
                    : this.tab === "spirit" && !state.spiritSynced ? GlobalI18n.instance.t("bag.spiritsUnsynced") : BagUtils.emptyToast());
            }
            return;
        }
        const current = rows.find(row => row.key === item.key);
        if (!current) {
            return;
        }
        this.pickedId = current.key;
        this.showInfo(current);
        this.refreshGrid();
    }

    /** 按配置和公共时钟筛选格子，精灵按实例显示，原库存仍由 Model 持有。 */
    visibleItems(): readonly BagListItem[] {
        if (!this.opened || this.closed) {
            return [];
        }
        if (this.tab === "godEquip") {
            const state = HeroRosterModel.instance.snapshot.godEquipment;
            return HeroGodEquipmentController.instance.gate() === null ? BagItemCatalog.godEquipmentList(state?.items ?? []) : [];
        }
        const state = BagModel.instance.snapshot;
        return BagItemCatalog.list(
            state.items, state.timedItems, this.tab, GlobalClock.instance.nowSeconds(), state.spiritItems,
        );
    }

    /** 按实例及物品mode选择本页所属的详情；同类参数交框架更新，换类型只取消本页旧孩子。 */
    private showInfo(item: Readonly<BagListItem>): void {
        if (this.tab === "relic") {
            this.dismissInfo();
            GlobalEvent.instance.emit(DragonEvent.DETAIL, { relicId: item.itemId, slot: 0 });
            return;
        }
        const kind = HeroFashionUtils.ticket(item.itemId) ? "fashion"
            : item.godEquipment ? "godEquip" : item.spirit ? "spirit"
            : ProjectConfigStore.instance.getConfig(GlobalConfig.Item, item.itemId)?.mode === 1 ? "equip" : "item";
        if (this.infoKind !== kind) {
            this.dismissInfo();
            this.infoKind = kind;
        }
        const intent = {};
        this.infoIntent = intent;
        const ui = GlobalUI.instance;
        const opening = kind === "fashion" ? ui.openChild(this, HeroFashionVoucherView, { itemId: item.itemId })
            : item.godEquipment ? ui.openChild(this, BagGodEquipmentInfoView, {
            instanceId: item.godEquipment.instanceId,
            onEquip: this.args?.openHero,
            onUpgrade: this.args?.openSmith && (() => this.args?.openSmith?.("god") ?? false),
        }) : kind === "spirit" ? ui.openChild(this, SpiritInfoView, {
            key: item.key,
            onCombine: this.args?.openSmith && (() => this.args?.openSmith?.("spirit") ?? false),
        })
            : kind === "equip" ? ui.openChild(this, EquipmentInfoView, { key: item.key })
                : ui.openChild(this, BagInfoView, {
                    source: "inventory", key: item.key, tab: this.tab,
                    openTalentShop: this.args?.openTalentShop,
                    onUseItem: (itemId, action) => this.showItemAction(itemId, action),
                });
        void opening.catch(error => this.onInfoFailed(error, intent, item.key));
    }

    /** 详情转操作窗时由背包持有窗口，切页和返回主城会取消未发送的选择。 */
    private showItemAction(itemId: number, kind: BagItemAction): void {
        if (this.closed || !this.opened) {
            return;
        }
        const key = this.pickedId;
        this.dismissInfo();
        this.infoKind = kind;
        const intent = {};
        this.infoIntent = intent;
        const ui = GlobalUI.instance;
        const opening = kind === "choice" ? ui.openChild(this, BagChoiceView, { itemId })
            : ui.openChild(this, HeroPieceComposeView, { itemId, randomBox: kind === "random-box" ? true : undefined });
        void opening.catch(error => this.onInfoFailed(error, intent, key || ""));
    }

    /** 只清理当前选择的真实打开失败；取消及旧意图不影响后来选中项，统一提示仍由GlobalUI负责。 */
    private onInfoFailed(error: unknown, intent: object, key: string): void {
        if (!this.closed && this.infoIntent === intent && this.pickedId === key
            && !GlobalUI.isOpenCancelled(error)) {
            this.pickedId = null;
            this.infoKind = null;
            this.infoIntent = null;
        }
    }

    /** 公共时钟到达下一件物品期限时重绘格子，关页后停止检查。 */
    update(dt: number): void {
        if (this.closed) {
            return;
        }
        const now = GlobalClock.instance.nowSeconds();
        if (now !== null && now >= this.nextExpiry) {
            this.refreshGrid();
        }
    }

    /** 关闭本页持有的详情及在途打开，作废选择意图；不关闭其他页面后来接管的同类窗口。 */
    private dismissInfo(): void {
        this.infoKind = null;
        this.infoIntent = null;
        GlobalUI.instance.closeChildren(this);
    }

    /** 格子和页签的子节点也要留在 UI 层，只改根节点时图标不会画出来。 */
    private adoptLayer(node: Node, layer: number): void {
        node.layer = layer;
        const kids = node.children;
        for (let i = 0; i < kids.length; i++) this.adoptLayer(kids[i], layer);
    }
}
