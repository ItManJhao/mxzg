/** 公共奖励预览条，复用背包物品格和预制布局，点击意图交给宿主。 */
import { _decorator, Button, Component, instantiate, Label, Layout, Node, Prefab, Sprite, UITransform } from "cc";
import { SuperContent } from "../../../kernel/framework/ui/SuperContent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../data/CommonComponentData";

const { ccclass, property } = _decorator;

type RewardRenderer = (node: Node, item: RewardStripItemData | null) => void;

type RewardCell = {
    readonly view: BagItemView;
    readonly badgeNode: Node;
    readonly badgeLabel: Label;
    stop?: () => void;
};

@ccclass("RewardStrip")
export class RewardStrip extends Component {
    @property(Prefab) private itemPrefab!: Prefab;
    @property(Layout) private layout!: Layout;
    @property(Node) private badgeTemplate!: Node;
    @property private wrap = true;
    /** 特型面板使用既有固定奖励格或虚拟列表，沿用其序列化的尺寸和顺序。 */
    @property([Node]) private fixedSlots: Node[] = [];
    @property(SuperScroll) private scroll: SuperScroll | null = null;

    private readonly cells: RewardCell[] = [];
    private items: readonly RewardStripItemData[] = [];
    private click?: (item: RewardStripItemData) => void;
    private stopLocale?: () => void;
    private stopSelect?: () => void;
    private readonly fixedClickStops: (() => void)[] = [];
    private renderer?: RewardRenderer;
    private configured = false;

    /** 按当前奖励顺序覆盖视图，可重复调用以更新奖励和选中回调。 */
    public configure(items: readonly RewardStripItemData[], onClick?: (item: RewardStripItemData) => void,
        renderer?: RewardRenderer): void {
        this.items = items;
        this.click = onClick;
        this.renderer = renderer;
        this.configured = true;
        if (this.enabledInHierarchy) {
            this.render();
        }
    }

    /** 清空当前预览，关窗后不保留虚拟格或固定格的旧点击。 */
    public clear(): void {
        this.items = [];
        this.click = undefined;
        if (this.scroll) {
            if (this.scroll.isValid && this.scroll.content?.isValid) {
                this.scroll.list.clear();
            }
        } else if (this.enabledInHierarchy) {
            this.render();
        }
    }

    protected onEnable(): void {
        if (this.scroll) {
            const content = this.scroll.content!;
            const select = this.selectVirtual;
            content.on(SuperContent.SELECT_ITEM, select);
            this.stopSelect = () => {
                if (content.isValid) {
                    content.off(SuperContent.SELECT_ITEM, select);
                }
            };
            if (this.items.length) {
                this.render();
            }
            return;
        }
        if (!this.fixedSlots.length) {
            this.stopLocale = GlobalI18n.instance.subscribe(() => this.renderBadges());
        }
        if (!this.fixedSlots.length || this.configured) {
            this.render();
        }
    }

    protected onDisable(): void {
        this.stopLocale?.();
        this.stopLocale = undefined;
        this.stopSelect?.();
        this.stopSelect = undefined;
        this.stopFixed();
        for (const cell of this.cells ?? []) {
            this.stopCell(cell);
        }
    }

    protected onDestroy(): void {
        this.onDisable();
        for (const { view } of this.cells?.splice(0) ?? []) {
            const node = view.node;
            if (node?.isValid) {
                node.destroy();
            }
        }
        this.click = undefined;
        this.renderer = undefined;
        this.items = [];
    }

    /** 活跃部分复用现有格子，缩短列表时先清空旧资源绑定和回调。 */
    private render(): void {
        if (this.scroll) {
            this.scroll.list.setData(this.items, (node, item) => this.paintItem(node, item));
            return;
        }
        if (this.fixedSlots.length) {
            this.stopFixed();
            this.fixedSlots.forEach((node, index) => {
                const item = this.items[index] ?? null;
                this.paintItem(node, item);
                node.active = item !== null;
                if (this.click && item) {
                    const button = node.getComponent(BagItemView)?.button ?? node.getComponent(Button);
                    if (button) {
                        this.fixedClickStops.push(UIButton.bind(button.node, () => this.click?.(item)));
                    }
                }
            });
            return;
        }
        this.items.forEach((item, index) => {
            const cell = this.cells[index] ?? this.createCell();
            this.stopCell(cell);
            this.paintItem(cell.view.node, item);
            if (this.click) {
                cell.stop = UIButton.bind(cell.view.button!.node, () => this.click?.(item));
            }
            cell.view.node.active = true;
        });
        for (const cell of this.cells.slice(this.items.length)) {
            this.stopCell(cell);
            cell.view.show(null, false);
            cell.view.node.active = false;
        }
        this.renderBadges();
        this.fitLayout();
    }

    /** 复用背包格展示，拥有专用样式的格子可提供自身渲染入口。 */
    private paintItem(node: Node, item: RewardStripItemData | null): void {
        if (this.renderer) {
            this.renderer(node, item);
            return;
        }
        node.getComponent(BagItemView)!.show(item, false,
            item ? BagItemCatalog.face(item.itemId, item.quantity) : undefined, !!this.click);
        for (const sprite of node.getComponentsInChildren(Sprite)) {
            sprite.grayscale = !!item?.muted;
        }
    }

    private readonly selectVirtual = (item: RewardStripItemData): void => { this.click?.(item); };

    private stopFixed(): void {
        for (const stop of this.fixedClickStops?.splice(0) ?? []) {
            stop();
        }
    }

    /** 单行用内容实际宽度居中，允许换行时限制在宿主宽度内。 */
    private fitLayout(): void {
        const { cellSize, paddingLeft, paddingRight, spacingX } = this.layout;
        const count = this.items.length;
        const rowWidth = count * cellSize.width + Math.max(0, count - 1) * spacingX + paddingLeft + paddingRight;
        const available = this.node.getComponent(UITransform)!.width;
        this.layout.node.getComponent(UITransform)!.width = this.wrap ? Math.min(rowWidth, available) : rowWidth;
        this.layout.updateLayout();
    }

    private createCell(): RewardCell {
        const node = PrefabLoader.spawnPrefab(this.itemPrefab, this.layout.node);
        const badgeNode = instantiate(this.badgeTemplate);
        node.addChild(badgeNode);
        const cell = { view: node.getComponent(BagItemView)!, badgeNode, badgeLabel: badgeNode.getComponentInChildren(Label)! };
        this.cells.push(cell);
        return cell;
    }

    private renderBadges(): void {
        if (this.fixedSlots.length) {
            return;
        }
        this.items.forEach(({ badgeKey }, index) => {
            const { badgeNode, badgeLabel } = this.cells[index];
            badgeLabel.string = badgeKey === undefined ? "" : GlobalI18n.instance.t(badgeKey);
            badgeNode.active = badgeKey !== undefined;
        });
    }

    private stopCell(cell: RewardCell): void {
        cell.stop?.();
        cell.stop = undefined;
    }
}
