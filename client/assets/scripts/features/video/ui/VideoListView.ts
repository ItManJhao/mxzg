/** 公共榜和个人列表的显示期逻辑。只保留当前页签，条目和收藏状态由录像馆 Model 持有。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { VideoController } from "../VideoController";
import type { VideoSummary } from "../data/VideoData";
import { VideoEvent } from "../utils/VideoEvent";
import { VideoEntryCell } from "./VideoEntryCell";

const { ccclass, property } = _decorator;

@ccclass("VideoListView")
export abstract class VideoListView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([Button]) private tabs: Button[] = [];
    @property([Node]) private selected: Node[] = [];
    @property(SuperScroll) private board!: SuperScroll;
    @property(Node) private empty!: Node;

    protected readonly controller = VideoController.instance;
    protected current = 1;

    /** 开窗及重连同步收藏标记，翻签只请求当前列表。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.90);
        this.onClick(this.closeButton, this.close);
        this.tabs.forEach((tab, i) => this.onClick(tab, () => this.select(i + 1)));
        this.onEvent(VideoEvent.CHANGED, () => this.render());
        this.onEvent(VideoEvent.RECONNECTED, () => this.reload());
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
        this.reload();
    }

    protected abstract refresh(): void;
    protected abstract render(): void;

    /** 个人收藏签自己就会拉取收藏，无需再请求一次。 */
    protected get favorites(): boolean {
        return false;
    }

    private reload(): void {
        this.refresh();
        if (!this.favorites) {
            this.controller.refreshPersonal(2, () => this.isValid && this.node.activeInHierarchy);
        }
    }

    /** 仅显式切换页签时回到首行，回执、切换语言时保留滚动位置。 */
    private select(index: number): void {
        this.current = index;
        this.render();
        this.board.scrollToTop(0);
        this.refresh();
    }

    /** 列表与分享窗都归属本页，关窗时由框架一起清理。 */
    protected showRows(rows: readonly VideoSummary[], enabled?: readonly number[]): void {
        this.tabs.forEach((tab, i) => {
            tab.node.active = !enabled || enabled.includes(i + 1);
            this.selected[i].active = i + 1 === this.current;
        });
        this.empty.active = !rows.length;
        this.board.list.setData(rows, (node, row) => {
            node.getComponent(VideoEntryCell)!.show(row, this.favorites, this);
        });
    }
}
