/**
 * 主城新手赠礼窗口，按策划配置预览奖励，领取提交给 RoleController。
 * 领取资格和实际到账由服务器确认，到账反馈使用通用奖励窗。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { _decorator, Button, Layout, Node, Size, UITransform } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { RewardRow } from "../../reward/data/RewardData";
import type { AccountModel } from "../AccountModel";
import { RoleController } from "../RoleController";
import { WelcomeGiftFinished } from "../utils/RoleEvent";

const { ccclass, property } = _decorator;

/** 主城传入角色快照和发包入口。 */
interface WelcomeGiftArgs {
    /** 唯一角色快照，资格变化时决定是否关闭。 */
    readonly model: AccountModel;
    /** 向当前角色提交一次领取指令。 */
    readonly controller: RoleController;
}

@UIRegistry.view({
    id: "welcome-gift",
    prefab: "bundles/module/login/prefabs/WelcomeGiftView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("WelcomeGiftView")
export class WelcomeGiftView extends BaseView<WelcomeGiftArgs> {
    /** 预制体中的面板尺寸，用于窄屏等比缩放。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 横向展示策划表中的原始条目。 */
    @property(SuperScroll) rewards: SuperScroll | null = null;
    /** 领取按钮，收到响应前保持禁用。 */
    @property(Button) claimButton: Button | null = null;

    /** 主城收到可领状态时打开子窗口，随主城关闭。 */
    public static openFor(owner: BaseView<unknown>, model: AccountModel, controller: RoleController): void {
        const ui = GlobalUI.instance;
        void ui.openChild(owner, WelcomeGiftView, { model, controller }).then(view => {
            if (ui.ownsChild(owner, view) && model.snapshot.role?.welcomeGiftAvailable !== true) {
                view.close();
            }
        }).catch(error => {
            if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                ui.toast(GlobalI18n.instance.t("account.gift.openFailed"));
            }
        });
    }

    /** 填充奖励列表，绑定本次窗口的列表和按钮节点，领取成功后关闭。 */
    public onOpen(args?: WelcomeGiftArgs): void {
        const { panel, rewards, claimButton } = this;
        if (!args || !panel || !rewards || !claimButton) {
            throw new Error("新手赠礼窗口缺少预制体绑定");
        }
        if (args.model.snapshot.role?.welcomeGiftAvailable !== true) {
            return;
        }
        const list = rewards.list;
        const claimNode = claimButton.node;
        const rows = this.readRewards();
        const layout = list.cellPrefab!.data.getComponentInChildren(Layout)!;
        const width = layout.paddingLeft + layout.paddingRight + rows.length * layout.cellSize.width
            + Math.max(0, rows.length - 1) * layout.spacingX;
        list.explicitCellSize = new Size(width, list.explicitCellSize.height);
        this.bindScroll(rewards, (node: Node, items: RewardRow[]) => node.getComponent(RewardStrip)!.configure(items));
        this.onClick(claimNode, this.claim);
        this.ownListener(GlobalEvent.instance.on(WelcomeGiftFinished, this, () => {
            claimButton.interactable = true;
        }));
        this.ownListener(args.model.subscribe(state => {
            if (state.role?.welcomeGiftAvailable !== true) {
                this.close();
            }
        }));
        this.bindPanelScale(this.panel!, 0.94, 0.88);
        claimButton.interactable = true;
        list.setData([rows]);
        rewards.toStart();
    }

    /** 同一份配置保留四笔钻石的原始显示顺序，实际到账由服务器汇总。 */
    private readRewards(): RewardRow[] {
        const { rows } = ProjectConfigStore.instance.getFileByPath("config/system") as {
            rows: readonly { key: string; value: unknown }[];
        };
        const value = rows.find(row => row.key === "guide_initial_reward")?.value;
        if (typeof value !== "string") {
            throw new Error("缺少新手赠礼配置 guide_initial_reward");
        }
        const items = JSON.parse(value) as { item_type: number; item_num: number }[];
        return items.map(item => ({ itemId: item.item_type, quantity: item.item_num }));
    }

    /** 当前角色仍可领取时才提交，等待回包期间忽略连点。 */
    private claim(): void {
        if (!this.claimButton!.interactable || this.args?.model.snapshot.role?.welcomeGiftAvailable !== true) {
            return;
        }
        this.claimButton!.interactable = false;
        this.args.controller.claimWelcomeGift();
    }
}
