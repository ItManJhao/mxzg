/**
 * 背包页面：展示BagModel当前角色库存，处理分类、详情与合成数量选择；库存由BagController接收协议更新。
 * Prefab 保存静态布局；页面关闭清理目标事件和按钮，模块库存独立存活。
 * 短期缓存实例由UIManager限时、限量保留；重开重新读取Model，静态资源不随实例淘汰。
 */
import { UILayer } from "../../../framework/ui/UILayer";
import { GameConfig } from "../../../config/GameConfig";
import { GConfig } from "../../../config/GConfig";

import { _decorator, Button, director, Director, Label, Layers, Node, Prefab, UITransform } from "cc";
import { BagTabKind } from "../data/BagTabKind";
import { ErrorUtils } from "../../../core/ErrorUtils";
import { GameLog } from "../../../core/GameLog";
import { ServerClock } from "../../../core/ServerClock";
import { BAG_TABS, BagUtils } from "../utils/BagUtils";
import { BagModel } from "../BagModel";
import type { BagListItem } from "../data/BagItemDataUtils";
import { BagEvent } from "../utils/BagEvent";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BagItemCatalog } from "../utils/BagItemCatalog";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";

import { PrefabLoader } from "../../../framework/assets/PrefabLoader";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { BagItemView } from "./BagItemView";
import { BagTabView } from "./BagTabView";
import { BaseView } from "../../../framework/ui/BaseView";
import { RedDotManager } from "../../../framework/ui/RedDotManager";
import { RedDotBinding } from "../../../framework/ui/RedDotBinding";
import { BagInfoView } from "./BagInfoView";
import { SpiritInfoView } from "./SpiritInfoView";
import { EquipmentInfoView } from "./EquipmentInfoView";
import { HeroPieceComposeView } from "./HeroPieceComposeView";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";

const { ccclass, property } = _decorator;


/** 打开背包时的可选展示参数，不携带角色身份或库存。 */
export interface BagOpenArgs {
    /** 显示分类；打开参数可覆盖默认道具分类，点击页签只改变展示。 */
    tab?: BagTabKind;
}

/** 背包数据与选中态展示；通用 SuperContent 负责列表布局。 */
@UIRegistry.view({
    id: "bag",
    openFailedMessage: "背包没有打开",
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
    private infoKind: "item" | "equip" | "spirit" | "piece-compose" | null = null;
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
    /** 是否已创建页签，避免重复实例化。 */
    private tabsBuilt = false;
    /** 是否已执行首次打开；后续 onOpen 只刷新已有内容。 */
    private opened = false;
    /** 是否已装配店员动画，避免重复挂载。 */
    private portraitOn = false;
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
        }
    }

    /** 每次打开重新登记库存与碎片红点监听，无参数仍默认道具分类。 */
    onOpen(args?: BagOpenArgs): void {
        this.closed = false;
        this.args = args;
        EventDispatcher.instance.on(BagEvent.BagUpdate, this, this.refreshFromModel);
        EventDispatcher.instance.on(BagEvent.BagSyncStateChanged, this, this.onSyncStateChanged);
        this.bindClose();
        this.bindList();
        this.tab = args?.tab || "item";
        if (this.opened) {
            this.bindPieceDot();
            this.refreshGrid();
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
            this.dressPortrait();
            if (this.closed || !this.node || !this.node.isValid) {
                this.failOpen(new Error("页面已关"));
                return;
            }
            this.refreshGrid();
            this.finishOpen();
        } catch (err) {
            GameLog.shared.classified("MODULE", "warn", "Bag", "背包没有挂上 " + ErrorUtils.messageOf(err));
            this.failOpen(err instanceof Error ? err : new Error(ErrorUtils.messageOf(err)));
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
        this.buildTabs();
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
        node.on(Button.EventType.CLICK, close);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, close);
            }
            this.closeBound = false;
        });
    }

    /** 每个打开周期登记渲染和选择；复用格子只替换数据，不持有本页回调。 */
    private bindList(): void {
        if (!this.bagScroll || this.listBound) {
            return;
        }
        this.listBound = true;
        const content = this.bagScroll.list.node;
        content.on(SuperContent.RENDER_ITEM, this.onRender, this);
        content.on(SuperContent.SELECT_ITEM, this.onSelect, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.off(SuperContent.RENDER_ITEM, this.onRender, this);
                content.off(SuperContent.SELECT_ITEM, this.onSelect, this);
            }
            this.listBound = false;
        });
    }

    /** 在既有立绘节点装配背包动画，每个页面实例只装配一次。 */
    private dressPortrait(): void {
        if (!this.portrait) {
            GameLog.shared.classified("MODULE", "warn", "Bag", "BagView 没有 node_portrait");
            return;
        }
        if (this.portraitOn) return;
        this.portraitOn = true;
        this.portrait.active = true;
        BattleSpineService.instance.mountNamedSpine(this.portrait, BagView.shopkeeperSkeleton, "act");
    }

    /** 显示库存同步结果，欢迎语直接读语言映射；精灵未同步仍明确提示，不补查库存。 */
    private writeTalk(): void {
        if (this.bubble) this.bubble.active = true;
        if (!this.talk) return;
        this.talk.node.active = true;
        const state = BagModel.instance.snapshot;
        this.talk.string = state.status === "idle" ? "背包尚未同步"
            : this.tab === "spirit" && !state.spiritSynced ? "精灵库存尚未同步"
            : state.items.length || state.timedItems.length || state.spiritItems.length
                ? GameConfig.instance.getConfig(GConfig.Language, 5788)?.value || "欢迎光临～" : "背包为空";
    }

    /** 根据分类生成页签，碎片页签接入公共红点，点击只切换展示。 */
    private buildTabs(): void {
        if (this.tabsBuilt || !this.tabContent || !this.tabPrefab) return;
        this.tabsBuilt = true;
        for (let i = 0; i < BAG_TABS.length; i++) {
            const spec = BAG_TABS[i];
            const node = PrefabLoader.spawnPrefab(this.tabPrefab, this.tabContent);
            const tab = node.getComponent(BagTabView);
            if (!tab) {
                GameLog.shared.classified("MODULE", "warn", "Bag", "BagTabButton 上没有 BagTabView");
                continue;
            }
            node.setPosition(64 + i * 120, -24, 0);
            this.adoptLayer(node, this.tabContent.layer || Layers.Enum.UI_2D);
            tab.setTab(spec.title, spec.id === this.tab, () => {
                if (this.closed) return;
                if (this.tab !== spec.id) this.resetScroll = true;
                this.tab = spec.id;
                this.refreshGrid();
            });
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
        for (let i = 0; i < this.tabs.length; i++) {
            this.tabs[i].setSelected(BAG_TABS[i].id === this.tab);
        }
        const list = this.bagScroll!.list;
        const rows = this.visibleItems();
        this.emptyTab = rows.length === 0;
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
            && RedDotManager.instance.isVisible(GameRedDotKey.bagPiece(item.itemId));
        cell.show(item, selected, item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined,
            item !== null || this.emptyTab, true, canCompose);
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
                UIManager.instance.toast(state.status !== "ready" ? "背包尚未同步"
                    : this.tab === "spirit" && !state.spiritSynced ? "精灵库存尚未同步" : BagUtils.emptyToast());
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
        const state = BagModel.instance.snapshot;
        return BagItemCatalog.list(
            state.items, state.timedItems, this.tab, ServerClock.instance.nowSeconds(), state.spiritItems,
        );
    }

    /** 按实例及物品mode选择本页所属的详情；同类参数交框架更新，换类型只取消本页旧孩子。 */
    private showInfo(item: Readonly<BagListItem>): void {
        const kind = item.spirit ? "spirit"
            : GameConfig.instance.getConfig(GConfig.Item, item.itemId)?.mode === 1 ? "equip" : "item";
        if (this.infoKind !== kind) {
            this.dismissInfo();
            this.infoKind = kind;
        }
        const intent = {};
        this.infoIntent = intent;
        const ui = UIManager.instance;
        const opening = kind === "spirit" ? ui.openChild(this, SpiritInfoView, { key: item.key })
            : kind === "equip" ? ui.openChild(this, EquipmentInfoView, { key: item.key })
                : ui.openChild(this, BagInfoView, {
                    source: "inventory", key: item.key, tab: this.tab,
                    onSelectPieceQuantity: itemId => this.showPieceCompose(itemId),
                });
        void opening.catch(error => this.onInfoFailed(error, intent, item.key));
    }

    /** 旧详情转数量窗时由背包接管拥有关系；详情关闭不取消它，切页和返回主城仍撤销未发送窗口。 */
    private showPieceCompose(itemId: number): void {
        if (this.closed || !this.opened) {
            return;
        }
        const key = this.pickedId;
        this.dismissInfo();
        this.infoKind = "piece-compose";
        const intent = {};
        this.infoIntent = intent;
        void UIManager.instance.openChild(this, HeroPieceComposeView, { itemId })
            .catch(error => this.onInfoFailed(error, intent, key || ""));
    }

    /** 只清理当前选择的真实打开失败；取消及旧意图不影响后来选中项，统一提示仍由UIManager负责。 */
    private onInfoFailed(error: unknown, intent: object, key: string): void {
        if (!this.closed && this.infoIntent === intent && this.pickedId === key
            && !UIManager.isOpenCancelled(error)) {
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
        const now = ServerClock.instance.nowSeconds();
        if (now !== null && now >= this.nextExpiry) {
            this.refreshGrid();
        }
    }

    /** 关闭本页持有的详情及在途打开，作废选择意图；不关闭其他页面后来接管的同类窗口。 */
    private dismissInfo(): void {
        this.infoKind = null;
        this.infoIntent = null;
        UIManager.instance.closeChildren(this);
    }

    /** 格子和页签的子节点也要留在 UI 层，只改根节点时图标不会画出来。 */
    private adoptLayer(node: Node, layer: number): void {
        node.layer = layer;
        const kids = node.children;
        for (let i = 0; i < kids.length; i++) this.adoptLayer(kids[i], layer);
    }
}
