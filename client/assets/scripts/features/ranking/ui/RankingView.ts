/** 主城排行榜弹窗，展示本服与跨服榜首，点击卡片打开对应的完整榜单。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { RankingBoardData, RankingBoardKind } from "../data/RankingData";
import { RankingController } from "../RankingController";
import { RankingModel } from "../RankingModel";
import { RankingBoardCell } from "./RankingBoardCell";
import { RankingDetailView } from "./RankingDetailView";
import { RankingDisplayUtils } from "./RankingDisplayUtils";
import { RankingEvent } from "../utils/RankingEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ranking",
    prefab: "bundles/module/ranking/prefabs/RankingView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RankingView")
export class RankingView extends BaseView {
    /** 榜单弹窗固定比例，窄屏时整体适配。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 返回主城的预制体关闭按钮。 */
    @property(Button) private closeButton: Button | null = null;
    @property(UITabGroup) private tabGroup!: UITabGroup;
    @property(UIStateSwitch) private states!: UIStateSwitch;
    /** 两个页签右上角的红点位置。 */
    @property([Node]) private scopeDotAnchors: Node[] = [];
    /** 排行卡片以 SuperScroll 虚拟列表显示。 */
    @property(SuperScroll) private boards: SuperScroll | null = null;
    /** 目标区服无榜首数据时的空态反馈。 */
    @property(Label) private emptyState: Label | null = null;

    /** true 显示跨服，重新开窗时恢复本服。 */
    private cross = false;
    /** 当前是否已开启订阅，防止框架重复打开并绑定同一窗口。 */
    private open = false;
    /** 分别显示本服和跨服的待点赞红点，离开弹窗即解除。 */
    private scopeDots: RedDotBinding[] = [];

    /** 注册窗口监听并请求一次权威榜首数据。 */
    public onOpen(): void {
        if (this.open) {
            return;
        }
        if (!this.panel || !this.closeButton || !this.boards || !this.emptyState
            || !this.tabGroup || !this.states || this.scopeDotAnchors.length !== 2) {
            throw new Error("排行榜未绑定窗口、页签或榜单");
        }
        this.boards.validateBindings();
        this.scopeDots = this.scopeDotAnchors.map(anchor => RedDotBinding.atAnchor(anchor));
        this.onClick(this.closeButton, this.close);
        this.tabGroup.select("local", false);
        this.tabGroup.onLockedClick = () => this.selectScope(true);
        this.ownListener(this.tabGroup.onChange(key => this.selectScope(key === "cross")));
        const content = this.boards.list.node;
        this.bindScroll<RankingBoardData>(this.boards, (node, board) => {
            node.getComponent(RankingBoardCell)!.paint(board, RankingController.instance.busy);
        }, this.showDetail.bind(this));
        content.on(RankingBoardCell.LIKE, this.like, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.targetOff(this);
            }
        });
        this.bindPanelScale(this.panel!, 1, 0.9);
        this.onEvent(RankingEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.cross = false;
        this.open = true;
        RankingController.instance.setVisible(true);
        this.render();
        this.boards.toStart();
    }

    /** 关闭后撤销页面可见状态和红点，未完成的业务请求留在控制器。 */
    public onClose(): void {
        if (!this.open) {
            return;
        }
        this.open = false;
        this.tabGroup.onLockedClick = undefined;
        RankingController.instance.setVisible(false);
        if (this.boards?.content?.isValid) {
            this.boards.list.clear();
        }
        this.scopeDots.forEach(dot => dot.dispose());
        this.scopeDots = [];
    }

    /** 切换本服或跨服并回到列表顶部，未达到跨服等级时保留当前选项。 */
    private selectScope(cross: boolean): void {
        if (cross === this.cross) {
            return;
        }
        const state = RankingModel.instance.state;
        if (cross && !state?.crossUnlocked) {
            if (state) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("ranking.crossGate", state.crossLevel));
            }
            return;
        }
        this.cross = cross;
        this.render();
        this.boards!.toStart();
    }

    /** 同步页签、卡片和红点，不生成本地榜首或推断跨服资格。 */
    private render(): void {
        const state = RankingModel.instance.state;
        const allBoards = state?.boards ?? [];
        if (this.cross && !state?.crossUnlocked) {
            this.cross = false;
        }
        const current = allBoards.filter(board => RankingDisplayUtils.isCross(board.kind) === this.cross);
        this.tabGroup.select(this.cross ? "cross" : "local", false);
        this.tabGroup.setLocked("cross", !state?.crossUnlocked);
        this.states.setState(current.length ? "content" : state ? "empty" : "loading");
        this.boards!.list.setData(current);
        this.emptyState!.string = state ? GlobalI18n.instance.t("ranking.empty") : GlobalI18n.instance.t("ranking.loading");
        for (const [index, dot] of this.scopeDots.entries()) {
            const cross = index === 1;
            dot.setVisible(allBoards.some(board => RankingDisplayUtils.isCross(board.kind) === cross
                && RankingModel.canLike(board)));
        }
    }

    /** 由当前卡片开启所属榜单子窗，关掉总览时同时关闭。 */
    private showDetail(board: RankingBoardData): void {
        void GlobalUI.instance.openChild(this, RankingDetailView, { kind: board.kind }).catch(error => {
            if (this.open && !GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("ranking.failed"));
            }
        });
    }

    /** 将卡片点赞交给业务控制器，通过回包刷新奖励状态。 */
    private like(kind: RankingBoardKind): void {
        RankingController.instance.like(kind);
    }
}
