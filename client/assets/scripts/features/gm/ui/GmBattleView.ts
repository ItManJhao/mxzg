/**
 * GM 阵容试战独立窗口：从 Prefab 保存的前三关按钮发起当前阵容只读演示。
 * 应用负责通信和战斗生命周期，本窗仅处理选择、防重复和飘字，不推进关卡或发放奖励。
 */
import { EventScope } from "../../../kernel/framework/EventScope";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { _decorator, Button, Label } from "cc";
import { GlobalErrorUtils } from "../../../kernel/core/GlobalErrorUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GmBattleArgs } from "../data/GmViewArgs";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "gm-battle",
    prefab: "bundles/module/gm/prefabs/GmBattleView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("GmBattleView")
export class GmBattleView extends BaseView<GmBattleArgs> {
    /** 当前测试角色说明。 */
    @property(Label) owner: Label | null = null;
    /** 固定只读说明和准备状态，结果和错误统一用全局飘字。 */
    @property(Label) message: Label | null = null;
    /** 按顺序对应前三关的静态按钮。 */
    @property([Button]) battleButtons: Button[] = [];
    /** 关闭本窗，返回下方总菜单。 */
    @property(Button) closeButton: Button | null = null;
    /** 当前点击正在准备的场次；重开、关闭和准备结束时清空。相同关卡的两次点击各有独立记录。 */
    private preparing: {mission: number} | null = null;
    /** 当前打开登记的事件清理函数。 */
    private readonly bindings = new EventScope("GmBattleView");

    /** 绑定前三关入口；布局和比例使用 Prefab、Widget 和 ViewportScale。 */
    onOpen(args: GmBattleArgs): void {
        this.bindings.clear();
        this.args = args;
        this.preparing = null;
        this.owner!.string = GlobalI18n.instance.t("gm.owner", args.nickname);
        this.message!.string = GlobalI18n.instance.t("gm.battleInfo");
        ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.battleButtons.forEach((button, index) => {
            button.interactable = true;
            this.bindings.add(UIButton.bind(button.node, () => void this.play(index + 1)));
        });
        this.bindings.add(UIButton.bind(this.closeButton!.node, () => this.close()));
    }

    /** 等待应用准备演示，同窗一次只请求一关，失败恢复重试入口。 */
    private async play(mission: number): Promise<void> {
        const args = this.args;
        if (this.preparing || !args) {
            return;
        }
        const selection = this.preparing = {mission};
        this.battleButtons.forEach(button => button.interactable = false);
        this.message!.string = GlobalI18n.instance.t("gm.preparing");
        const stillOpen = () => this.preparing === selection;
        try {
            await args.openLineupBattle(mission, stillOpen);
            if (stillOpen()) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("gm.started"));
            }
        } catch (error) {
            if (stillOpen() && !GlobalUI.isOpenCancelled(error)
                && !GlobalUI.isFailureReported(error)) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("gm.battleFailed", GlobalErrorUtils.messageOf(error)));
            }
        } finally {
            if (stillOpen()) {
                this.preparing = null;
                this.battleButtons.forEach(button => button.interactable = true);
                this.message!.string = GlobalI18n.instance.t("gm.battleInfo");
            }
        }
    }

    /** 关窗只清理展示监听和迟到回调，真实演示生命周期由应用管理。 */
    onClose(): void {
        this.preparing = null;
        this.bindings.clear();
        this.args = undefined;
    }
}
