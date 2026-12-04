/**
 * 公会战战果宝箱面板。按原版三列展示确定的公共宝箱，参战成员可以选择一个。
 * 控制器提交领取，面板依靠服务端确认的占用记录揭示实际获得的物品。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { GuildWarRewardRow } from "../data/GuildViewData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GuildWarController } from "../GuildWarController";
import { GuildWarModel } from "../GuildWarModel";
import { GuildWarRewardCell } from "./GuildWarRewardCell";
import { GuildEvent } from "../utils/GuildEvent";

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
        const close = this.closeButton.node;
        this.bindScroll(this.board, this.renderRow, this.select);
        this.onClick(close, this.close);
        this.onEvent(GuildEvent.WarUpdated, this.render);
        this.bindPanelScale(this.panel!, 0.96, 0.85);
        this.fitPanelScale(this.panel!, 0.96, 0.85);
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

    /** 按连续槽位投影已打开记录及真实可领奖资格。 */
    private render(): void {
        if (!this.opened) {
            return;
        }
        const state = GuildWarModel.instance.rewardState;
        const busy = GuildWarController.instance.rewardBusy;
        if (!state) {
            this.status!.string = busy ? GlobalI18n.instance.t("guild.warRewardLoading") : GlobalI18n.instance.t("guild.warChestEmpty");
            this.board!.list.setData([]);
            return;
        }
        const claims = new Map(state.claims.map(row => [row.position, row]));
        const rows: GuildWarRewardRow[] = Array.from({ length: state.boxCount }, (_, index) => ({
            position: index + 1,
            claim: claims.get(index + 1),
        }));
        this.status!.string = this.expired() ? GlobalI18n.instance.t("guild.warRewardExpired")
            : state.claimed ? GlobalI18n.instance.t("guild.warRewardClaimed")
                : state.eligible ? GlobalI18n.instance.t("guild.pickWarChest") : GlobalI18n.instance.t("guild.warChestMember");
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
        const now = GlobalClock.instance.nowSeconds();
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
            void GlobalUI.instance.openChild(this, BagInfoView, {
                source: "description", face: BagItemCatalog.face(claim.itemId, claim.quantity),
            }).catch(() => {
                // 背包详情开窗失败沿用框架反馈。
            });
            return;
        }
        if (this.expired()) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warRewardExpired"));
        } else if (!state.eligible) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.guildWarParticipants"));
        } else if (state.claimed) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("guild.warChestOpened"));
        } else if (!GuildWarController.instance.rewardBusy) {
            GuildWarController.instance.claimReward(row.position);
        }
    }
}
