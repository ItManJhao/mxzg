/** 圣物图鉴、单槽穿戴与施法排序共用同一虚拟列表。排序只修改本窗副本，保存时提交四个位置。 */
import { _decorator, Node } from "cc";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { DragonDialog } from "./DragonDialog";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { DragonModel } from "../DragonModel";
import { DragonEvent } from "../utils/DragonEvent";
import { DragonRelicUtils } from "../utils/DragonRelicUtils";
import { DragonRelicCell } from "./DragonRelicCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dragon-relic",
    prefab: "bundles/module/dragon/prefabs/DragonRelicView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DragonRelicView")
export class DragonRelicView extends DragonDialog<{ slot: number }> {
    @property(I18nText) private heading!: I18nText;
    @property(I18nText) private hint!: I18nText;
    @property(I18nText) private empty!: I18nText;
    @property(SuperScroll) private board!: SuperScroll;
    @property(UIButton) private save!: UIButton;

    @property([UIButton]) private filters: UIButton[] = [];
    private star = 1;
    private draft: number[] = [];
    private selected = -1;
    private original: readonly number[] = [];

    /** 只绑定一次。重连后已穿槽位有变，丢弃草稿，禁止覆盖其他操作。 */
    public onBind(): void {
        this.filters.forEach((button, index) => this.onClick(button.node, () => {
            this.star = index + 1;
            this.refresh();
            this.board.scrollToTop(0);
        }));
        this.onClick(this.save.node, () => this.commit(this.controller.swap([...this.draft])));
        this.bindScroll<number>(this.board, (node, id, index) =>
            this.renderRow(node.getComponent(DragonRelicCell)!, id, index), (id, index) => this.select(id, index));
    }

    /** 零为图鉴，负值换位，正值为当前穿戴槽。 */
    public onOpen(): void {
        this.original = [];
        this.star = 1;
        if (this.visible) {
            this.refresh();
        } else {
            this.show(() => this.refresh());
        }
    }

    private refresh(): void {
        const state = DragonModel.instance.state;
        if (!state?.open || !this.args) {
            this.close();
            return;
        }
        const { slot } = this.args;
        let rows: readonly number[];
        if (slot < 0) {
            if (state.relicIds.some((id, i) => id !== this.original[i])) {
                this.original = state.relicIds;
                this.draft = [...state.relicIds];
                this.selected = -1;
            }
            rows = this.draft;
            this.heading.setKey("dragon.relic.orderTitle");
            this.save.setDisabled(rows.every((id, i) => id === state.relicIds[i]));
        } else if (slot > 0) {
            rows = DragonRelicUtils.choices(state.relicIds, slot, id => this.controller.count(id));
            this.heading.setKey("dragon.relic.equipTitle", slot);
            this.hint.setKey("dragon.relic.equipTip");
        } else {
            rows = DragonRelicUtils.gallery(this.star);
            this.heading.setKey("dragon.relic.bookTitle", rows.filter(id => state.collection.includes(id)).length, rows.length);
        }
        this.save.node.active = slot < 0;
        this.filters.forEach((button, index) => {
            button.node.active = slot === 0;
            button.setDisabled(index + 1 === this.star);
        });
        this.hint.node.active = slot > 0;
        this.empty.node.active = !rows.length;
        this.board.list.setData(rows);
    }

    private renderRow(row: DragonRelicCell, id: number, index: number): void {
        const state = DragonModel.instance.state;
        if (!state || !this.args) {
            return;
        }
        const { slot } = this.args;
        if (slot < 0) {
            row.order(index + 1, id, index >= state.relicUnlock, this.selected === index);
        } else {
            row.entry(id, slot ? this.controller.count(id) : 0, !!slot || state.collection.includes(id));
        }
    }

    /** 先后点两个已解锁槽即可交换，重复点同一槽则取消选中。 */
    private select(id: number, index: number): void {
        const { slot } = this.args!;
        if (!slot) {
            GlobalEvent.instance.emit(DragonEvent.DETAIL, { slot: 0, relicId: id, preview: true });
        } else if (slot > 0) {
            this.commit(this.controller.equip(slot, id));
        } else if (index < (DragonModel.instance.state?.relicUnlock ?? 0)) {
            if (this.selected < 0) {
                this.selected = index;
            } else {
                this.draft[index] = this.draft[this.selected];
                this.draft[this.selected] = id;
                this.selected = -1;
            }
            this.refresh();
        }
    }

    /** 仅在当前窗口仍显示且操作成功时关闭。 */
    private async commit(result: Promise<boolean>): Promise<void> {
        const intent = this.args;
        if (await result && this.visible && intent === this.args) {
            this.close();
        }
    }
}
