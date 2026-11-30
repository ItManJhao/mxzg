/**
 * 公会战战果宝箱面板。按原版三列展示确定的公共宝箱，参战成员可以选择一个。
 * 控制器提交领取，面板依靠服务端确认的占用记录揭示实际获得的物品。
 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { ServerClock } from "../../../core/ServerClock";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarRewardCell, type GuildWarRewardRow } from "./GuildWarRewardCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-war-rewards",
    prefab: "bundles/module/guild/prefabs/GuildWarRewardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildWarRewardView")
export class GuildWarRewardView extends BaseView {
    /** 与原战果页相同的竖屏面板画幅。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 右上角关闭，共用模态框处理点外区域。 */
    @property(Button) private closeButton: Button | null = null;
    /** 使用三列网格显示所有可用位置。 */
    @property(SuperScroll) private board: SuperScroll | null = null;
    /** 根据当前玩家资格或结算阶段展示进度。 */
    @property(Label) private status: Label | null = null;
    /** 页面在关窗前只消费自己的状态更新。 */
    private opened = false;

    /** 绑定宝箱网格和关闭入口，请求本轮的真实开启记录。 */
    public onOpen(): void {
        if (!this.panel || !this.closeButton || !this.board || !this.status) {
            throw new Error("公会战宝箱页预制体绑定不完整");
        }
        this.board.validateBindings();
        const template = this.board.list.cellPrefab!.data as Node;
        template.getComponent(GuildWarRewardCell)!.validateBindings();
        this.opened = true;
        const list = this.board.list.node;
        const close = this.closeButton.node;
        list.on(SuperContent.RENDER_ITEM, this.renderRow, this);
        list.on(SuperContent.SELECT_ITEM, this.select, this);
        close.on(Button.EventType.CLICK, this.close, this);
        this.ownListener(() => {
            if (list.isValid) {
                list.off(SuperContent.RENDER_ITEM, this.renderRow, this);
                list.off(SuperContent.SELECT_ITEM, this.select, this);
            }
            if (close.isValid) {
                close.off(Button.EventType.CLICK, this.close, this);
            }
        });
        this.ownListener(EventDispatcher.instance.on("guild.war.updated", this, this.render));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        GuildWarController.instance.readRewards();
        this.render();
    }

    /** 窗口关闭时释放宝箱格，服务器仍可交付已提交的领取结果。 */
    public onClose(): void {
        this.opened = false;
        GuildWarController.instance.closeRewards();
        if (this.board?.node.isValid && this.board.content?.isValid) {
            this.board.list.clear();
        }
    }

    /** 保持三列网格等比例入屏。 */
    private fit(): void {
        const size = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, size.width * 0.96 / panel.width, size.height * 0.85 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 按连续槽位投影已打开记录及真实可领奖资格。 */
    private render(): void {
        if (!this.opened) {
            return;
        }
        const state = GuildWarModel.instance.rewardState;
        const busy = GuildWarController.instance.rewardBusy;
        if (!state) {
            this.status!.string = busy ? "正在读取战果宝箱" : "本轮暂无战果宝箱";
            this.board!.list.setData([]);
            return;
        }
        const claims = new Map(state.claims.map(row => [row.position, row]));
        const rows: GuildWarRewardRow[] = Array.from({ length: state.boxCount }, (_, index) => ({
            position: index + 1,
            claim: claims.get(index + 1),
        }));
        this.status!.string = this.expired() ? "本轮战果已过领取时间"
            : state.claimed ? "本轮战果宝箱已领取"
                : state.eligible ? "请选择一个宝箱" : "参战成员可开启一次宝箱";
        this.board!.list.setData(rows);
    }

    /** 领取确认前避免再次开启，已打开物品可以继续查看。 */
    private renderRow(node: Node, row: GuildWarRewardRow): void {
        const busy = GuildWarController.instance.rewardBusy;
        node.getComponent(GuildWarRewardCell)!.render(row, !!row.claim || !busy);
    }

    /** 当前校准时间已过宝箱期限时，只允许查阅已领记录。 */
    private expired(): boolean {
        const expires = GuildWarModel.instance.rewardState?.expiresAtSeconds;
        const now = ServerClock.instance.nowSeconds();
        return !!expires && now !== null && now >= expires;
    }

    /** 先核对当前槽位是否已被打开，未打开才向服务端提交凭据。 */
    private select(row: GuildWarRewardRow): void {
        const state = GuildWarModel.instance.rewardState;
        if (!state) {
            return;
        }
        const claim = state.claims.find(entry => entry.position === row.position);
        if (claim) {
            void UIManager.instance.openChild(this, BagInfoView, {
                source: "description", face: BagItemCatalog.face(claim.itemId, claim.quantity),
            }).catch(() => {
                // 背包详情开窗失败沿用框架反馈。
            });
            return;
        }
        if (this.expired()) {
            UIManager.instance.toast("本轮战果已过领取时间");
        } else if (!state.eligible) {
            UIManager.instance.toast("参与本轮公会战的成员才可领取");
        } else if (state.claimed) {
            UIManager.instance.toast("本轮已开启一个战果宝箱");
        } else if (!GuildWarController.instance.rewardBusy) {
            GuildWarController.instance.claimReward(row.position);
        }
    }
}
