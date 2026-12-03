/** 公共奖励预览条，复用背包物品格和预制布局，点击意图交给宿主。 */
import { _decorator, Button, Component, instantiate, Label, Layout, Node, Prefab, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { RewardStripItemData } from "../data/CommonComponentData";

const { ccclass, property } = _decorator;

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

    private readonly cells: RewardCell[] = [];
    private items: readonly RewardStripItemData[] = [];
    private click?: (item: RewardStripItemData) => void;
    private stopLocale?: () => void;

    /** 按当前奖励顺序覆盖视图，可重复调用以更新奖励和选中回调。 */
    public configure(items: readonly RewardStripItemData[], onClick?: (item: RewardStripItemData) => void): void {
        this.items = items;
        this.click = onClick;
        if (this.enabledInHierarchy) {
            this.render();
        }
    }

    protected onEnable(): void {
        this.stopLocale = GlobalI18n.instance.subscribe(() => this.renderBadges());
        this.render();
    }

    protected onDisable(): void {
        this.stopLocale?.();
        this.stopLocale = undefined;
        for (const cell of this.cells) {
            this.stopCell(cell);
        }
    }

    protected onDestroy(): void {
        this.onDisable();
        for (const { view } of this.cells.splice(0)) {
            const node = view.node;
            if (node?.isValid) {
                node.destroy();
            }
        }
        this.click = undefined;
        this.items = [];
    }

    /** 活跃部分复用现有格子，缩短列表时先清空旧资源绑定和回调。 */
    private render(): void {
        this.items.forEach((item, index) => {
            const cell = this.cells[index] ?? this.createCell();
            this.stopCell(cell);
            cell.view.show(item, false, BagItemCatalog.face(item.itemId, item.quantity), !!this.click);
            const button = cell.view.button!.node;
            if (this.click) {
                const click = () => this.click?.(item);
                button.on(Button.EventType.CLICK, click, this);
                cell.stop = () => {
                    if (button.isValid) {
                        button.off(Button.EventType.CLICK, click, this);
                    }
                };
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
