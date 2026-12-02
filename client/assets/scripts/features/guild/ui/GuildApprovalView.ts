/** 公会申请审批窗，按服务端待审名单显示申请人，由 GuildController 提交决定。 */
import type { GuildMemberData } from "../data/GuildModelData";
import type { GuildRosterArgs } from "../data/GuildViewData";
import { _decorator, Button, Label, Node } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GuildController } from "../GuildController";
import { GuildModel } from "../GuildModel";
import { GuildApprovalCell } from "./GuildApprovalCell";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-approval",
    prefab: "bundles/module/guild/prefabs/GuildApprovalView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildApprovalView")
export class GuildApprovalView extends BaseView<GuildRosterArgs> {
    /** 关闭审批窗并返回公会大厅。 */
    @property(Button) private _close: Button | null = null;
    /** 待审批数据使用与原版一致的纵向行结构。 */
    @property(SuperScroll) private _list: SuperScroll | null = null;
    /** 真实列表为空时显示。 */
    @property(Label) private _empty: Label | null = null;

    /** 绑定本次弹窗的虚拟列表和状态监听，退出时解除仍存活节点的监听。 */
    public onOpen(args?: GuildRosterArgs): void {
        super.onOpen(args);
        if (!args?.guildId || !args.roleId || !this._close || !this._list || !this._empty) {
            throw new Error("公会申请窗缺少参数或预制体绑定");
        }
        const close = this._close.node;
        this.bindScroll(this._list, this.renderRow);
        this.onClick(close, this.close);
        this.onEvent(GuildEvent.Updated, this.render);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => ViewportLayoutUtils.fitVisibleRoot(this.node)));
        this.render();
    }

    /** 只展示当前公会的真实申请，失去会长权限后关闭旧窗口。 */
    private render(): void {
        const snapshot = GuildModel.instance.snapshot;
        if (!snapshot?.guild || snapshot.guild.id !== this.args?.guildId
            || !snapshot.members.some(member => member.id === this.args?.roleId && member.leader)) {
            this.close();
            return;
        }
        this._empty!.node.active = snapshot.applications.length === 0;
        this._list!.list.setData(snapshot.applications);
    }

    /** 把指令绑定到当前复用行及其真实申请人，服务器仍会核验审批。 */
    private renderRow(node: Node, applicant: GuildMemberData): void {
        const guildId = this.args!.guildId;
        node.getComponent(GuildApprovalCell)!.render(applicant, GuildController.instance.busy,
            action => GuildController.instance.change({ action, guildId, applicantId: applicant.id }));
    }
}
