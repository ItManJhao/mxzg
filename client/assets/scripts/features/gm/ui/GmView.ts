/**
 * 开发 GM 总入口：从完整 Prefab 打开资产发放、技能与阵容试战、角色与时间窗口。
 * 子窗复用应用提供的唯一控制器，模态由 GlobalUI 共享；关窗取消迟到的子窗加载。
 */
import {_decorator, Button, Label} from "cc";
import {GlobalErrorUtils} from "../../../kernel/core/GlobalErrorUtils";
import {BaseView} from "../../../kernel/framework/ui/BaseView";
import {UILayer} from "../../../kernel/framework/ui/UILayer";
import {GlobalUI} from "../../../kernel/framework/ui/GlobalUI";
import {UIRegistry} from "../../../kernel/framework/ui/UIRegistry";
import {ViewportLayoutUtils} from "../../../kernel/framework/ui/ViewportLayoutUtils";
import {GmOpenArgs} from "../data/GmViewArgs";
import {GmGrantView} from "./GmGrantView";
import {GmBattleView} from "./GmBattleView";
import {GmToolsView} from "./GmToolsView";
import { ComponentShowcaseView } from "./ComponentShowcaseView";

const {ccclass, property} = _decorator;

@UIRegistry.view({
    id: "gm",
    prefab: "bundles/module/gm/prefabs/GmView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: {mask: true, closeOnOutside: false},
})
@ccclass("GmView")
export class GmView extends BaseView<GmOpenArgs> {
    /** 当前测试角色说明，不保存或修改资产。 */
    @property(Label) owner: Label | null = null;
    /** 打开英雄发放独立窗口。 */
    @property(Button) heroButton: Button | null = null;
    /** 打开道具发放独立窗口。 */
    @property(Button) itemButton: Button | null = null;
    /** 调用应用提供的技能验收入口。 */
    @property(Button) skillButton: Button | null = null;
    /** 打开前三关只读阵容试战窗口。 */
    @property(Button) battleButton: Button | null = null;
    /** 打开角色等级、主线关卡和测试时间窗口。 */
    @property(Button) toolsButton: Button | null = null;
    /** 仅 Creator 且 GM 已启用时开放公共组件验收。 */
    @property(Button) showcaseButton: Button | null = null;
    /** 关闭整个 GM 窗口链，不注销角色。 */
    @property(Button) closeButton: Button | null = null;
    /** 固定使用说明及开关状态；操作结果统一用全局飘字。 */
    @property(Label) message: Label | null = null;
    /** 关闭后不展示迟到的异步结果。 */
    private closed = true;
    /** 子入口准备期间阻止重复打开。 */
    private openingChild = false;
    private showcaseEnabled = false;
    /** 本次打开登记的事件清理函数。 */
    private stops: Array<() => void> = [];

    /** 绑定各类入口并查询真实开关；布局和比例由 Prefab、Widget 与 ViewportScale 保存。 */
    onOpen(args: GmOpenArgs): void {
        this.releaseBindings();
        this.args = args;
        this.closed = false;
        this.openingChild = false;
        this.showcaseEnabled = false;
        this.owner!.string = "当前角色：" + args.nickname + "\n" + args.roleId;
        this.message!.string = "正在检查服务端 GM 开关…";
        ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.bindButton(this.heroButton!, () => void this.openGrant("hero"));
        this.bindButton(this.itemButton!, () => void this.openGrant("item"));
        this.bindButton(this.skillButton!, () => void this.openSkill());
        this.bindButton(this.battleButton!, () => void this.openBattle());
        this.bindButton(this.toolsButton!, () => void this.openTools());
        if (this.showcaseButton) {
            this.bindButton(this.showcaseButton, () => void this.openShowcase());
        }
        this.bindButton(this.closeButton!, () => this.close());
        this.refreshButtons();
        void this.readStatus(args);
    }

    /** 打开角色与时间窗口，沿用本菜单的认证 GM 请求控制器。 */
    private async openTools(): Promise<void> {
        const args = this.args;
        if (this.closed || this.openingChild || !args) {
            return;
        }
        this.openingChild = true;
        this.refreshButtons();
        try {
            await GlobalUI.instance.open(GmToolsView, {
                controller: args.controller,
                nickname: args.nickname,
                readRoleLevel: args.readRoleLevel,
            });
        } catch (_error) {
            // GlobalUI 负责开窗失败的统一提示。
        } finally {
            this.finishChildOpening(args);
        }
    }

    /** 查询真实开关；失败保留不可确认状态并通过统一飘字报告，不伪装为开启。 */
    private async readStatus(args: GmOpenArgs): Promise<void> {
        try {
            const enabled = await args.controller.enabled();
            if (!this.closed && this.args === args) {
                this.showcaseEnabled = enabled && !!args.showcaseAccount;
                this.refreshButtons();
                this.message!.string = enabled
                    ? "仅用于当前测试角色。选择功能进入对应 GM 窗口。"
                    : "服务端 GM 已关闭，发放不可用；只读测试仍可打开。";
            }
        } catch (error) {
            if (!this.closed && this.args === args) {
                this.message!.string = "服务端 GM 状态暂不可用，请重新打开检查。";
                GlobalUI.instance.toast("GM 状态检查失败：" + GlobalErrorUtils.messageOf(error));
            }
        }
    }

    /** 把当前模型作为只读来源交给组件样例，子窗归本轮菜单所有。 */
    private async openShowcase(): Promise<void> {
        const args = this.args;
        const ui = GlobalUI.instance;
        if (this.closed || this.openingChild || !this.showcaseEnabled || !args?.showcaseAccount
            || ui.isOpen("component-showcase")) {
            return;
        }
        this.openingChild = true;
        this.refreshButtons();
        try {
            await ui.openChild(this, ComponentShowcaseView, args.showcaseAccount);
        } catch (_error) {
            // GlobalUI 负责开窗失败的提示。
        } finally {
            this.finishChildOpening(args);
        }
    }

    /** 按固定类别打开独立发放窗，实际加载失败已由 GlobalUI 报告，不重复飘字。 */
    private async openGrant(kind: "hero" | "item"): Promise<void> {
        const args = this.args;
        if (this.closed || this.openingChild || !args) {
            return;
        }
        this.openingChild = true;
        this.refreshButtons();
        try {
            await GlobalUI.instance.open(GmGrantView, {
                controller: args.controller,
                roleId: args.roleId,
                nickname: args.nickname,
                kind,
            });
        } catch (_error) {
            // GlobalUI 已报告实际加载失败；取消打开不提示。
        } finally {
            this.finishChildOpening(args);
        }
    }

    /** 技能验收由应用组织；业务失败在仍打开的本窗边界通过全局飘字报告。 */
    private async openSkill(): Promise<void> {
        const args = this.args;
        if (this.closed || this.openingChild || !args?.openSkillAudit) {
            return;
        }
        this.openingChild = true;
        this.refreshButtons();
        try {
            await args.openSkillAudit();
        } catch (error) {
            if (!this.closed && this.args === args && !GlobalUI.isOpenCancelled(error)
                && !GlobalUI.isFailureReported(error)) {
                GlobalUI.instance.toast("技能测试没有打开：" + GlobalErrorUtils.messageOf(error));
            }
        } finally {
            this.finishChildOpening(args);
        }
    }

    /** 打开独立试战选择窗，应用继续负责通信和演示生命周期。 */
    private async openBattle(): Promise<void> {
        const args = this.args;
        if (this.closed || this.openingChild || !args?.openLineupBattle) {
            return;
        }
        this.openingChild = true;
        this.refreshButtons();
        try {
            await GlobalUI.instance.open(GmBattleView, {
                nickname: args.nickname,
                openLineupBattle: args.openLineupBattle,
            });
        } catch (_error) {
            // 窗口加载失败由 GlobalUI 统一提示，菜单保留重试入口。
        } finally {
            this.finishChildOpening(args);
        }
    }

    /** 仅恢复发起这次打开的菜单，旧承诺不能改写重新打开后的状态。 */
    private finishChildOpening(args: GmOpenArgs): void {
        if (!this.closed && this.args === args) {
            this.openingChild = false;
            this.refreshButtons();
        }
    }

    /** 同步忙碌与应用能力；未装配的测试入口保留可见但不可点击。 */
    private refreshButtons(): void {
        const ready = !this.closed && !this.openingChild;
        this.heroButton!.interactable = ready;
        this.itemButton!.interactable = ready;
        this.skillButton!.interactable = ready && !!this.args?.openSkillAudit;
        this.battleButton!.interactable = ready && !!this.args?.openLineupBattle;
        this.toolsButton!.interactable = ready;
        if (this.showcaseButton) {
            this.showcaseButton.node.active = this.showcaseEnabled;
            this.showcaseButton.interactable = ready && this.showcaseEnabled;
        }
    }

    /** 登记本窗按钮动作及清理，重复打开不累积监听。 */
    private bindButton(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.stops.push(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
    }

    /** 关闭时取消 GM 子窗及在途打开，控制器仍保留结果未明的幂等请求。 */
    onClose(): void {
        this.closed = true;
        this.openingChild = false;
        this.releaseBindings();
        this.args = undefined;
        GlobalUI.instance.closeById("gm-grant");
        GlobalUI.instance.closeById("gm-battle");
        GlobalUI.instance.closeById("gm-tools");
    }

    /** 解除本次登记的监听，不影响其他窗口。 */
    private releaseBindings(): void {
        for (const stop of this.stops.splice(0)) {
            stop();
        }
    }
}
