/** 公会成员窗，读取真实名册显示人数和职务，通过通用确认框发起退会或会长任免。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { GuildMemberData } from "../data/GuildModelData";
import type { GuildRosterArgs } from "../data/GuildViewData";
import { _decorator, Button, Label, Node } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GuildController } from "../GuildController";
import { GuildModel } from "../GuildModel";
import { GuildMemberCell } from "./GuildMemberCell";
import { GuildEvent } from "../utils/GuildEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-members",
    prefab: "bundles/module/guild/prefabs/GuildMemberView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildMemberView")
export class GuildMemberView extends BaseView<GuildRosterArgs> {
    /** 上方右侧的实际人数和容量。 */
    @property(Label) private _count: Label | null = null;
    /** 中间滚动区域只显示实际已加入的成员。 */
    @property(SuperScroll) private _list: SuperScroll | null = null;
    /** 底部操作，确认后发送退会请求。 */
    @property(Button) private _leave: Button | null = null;
    /** 右上角关闭按钮。 */
    @property(Button) private _close: Button | null = null;

    /** 开启成员窗时绑定本次窗口的事件，退出时清理仍存活的节点。 */
    public onOpen(args?: GuildRosterArgs): void {
        super.onOpen(args);
        if (!args?.guildId || !args.roleId || !this._count || !this._list || !this._leave || !this._close) {
            throw new Error("公会成员窗缺少参数或预制体绑定");
        }
        const close = this._close.node;
        const leave = this._leave.node;
        this.bindScroll(this._list, this.renderRow);
        this.onClick(close, this.close);
        this.onClick(leave, this.confirmLeave);
        this.onEvent(GuildEvent.Updated, this.render);
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => ViewportLayoutUtils.fitVisibleRoot(this.node)));
        this.render();
    }

    /** 快照上屏时更新人数与虚拟行，退会成功后关闭旧成员窗。 */
    private render(): void {
        const snapshot = GuildModel.instance.snapshot;
        if (!snapshot?.guild || snapshot.guild.id !== this.args?.guildId
            || !snapshot.members.some(member => member.id === this.args?.roleId)) {
            this.close();
            return;
        }
        this._count!.string = `${snapshot.guild.memberCount}/${snapshot.guild.capacity}`;
        this._leave!.interactable = !GuildController.instance.busy;
        this._list!.list.setData(snapshot.members);
    }

    /** 复用行绑定真实成员，仅对现任会长显示其他成员的任免入口。 */
    private renderRow(node: Node, member: GuildMemberData): void {
        const self = member.id === this.args?.roleId;
        const canChangeDeputy = !member.leader
            && GuildModel.instance.snapshot?.members.some(row => row.id === this.args?.roleId && row.leader);
        node.getComponent(GuildMemberCell)!.render(member, self, GuildController.instance.busy,
            canChangeDeputy ? () => this.confirmDeputyChange(member) : null);
    }

    /** 使用当前名单确认目标，对应的实际任免由服务端按公会与成员 ID 提交。 */
    private confirmDeputyChange(member: GuildMemberData): void {
        const guildId = this.args?.guildId;
        if (!guildId || GuildController.instance.busy) {
            return;
        }
        const title = member.deputy ? GlobalI18n.instance.t("guild.demote") : GlobalI18n.instance.t("guild.promote");
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title,
            message: GlobalI18n.instance.t(member.deputy ? "guild.demoteConfirm" : "guild.promoteConfirm", member.nickname),
            onConfirm: () => GuildController.instance.change({
                action: member.deputy ? "REMOVE_DEPUTY" : "SET_DEPUTY",
                guildId,
                memberId: member.id,
            }),
        }).catch(() => {
            // GlobalUI 统一提示打开失败。
        });
    }

    /** 确认窗随成员窗关闭，回包在服务端提交后更新公会大厅。 */
    private confirmLeave(): void {
        const snapshot = GuildModel.instance.snapshot;
        const guild = snapshot?.guild;
        if (!guild || guild.id !== this.args?.guildId) {
            return;
        }
        const disband = guild.memberCount === 1
            && snapshot.members.some(member => member.id === this.args?.roleId && member.leader);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: disband ? GlobalI18n.instance.t("guild.disband") : GlobalI18n.instance.t("guild.leave"),
            message: disband ? GlobalI18n.instance.t("guild.disbandConfirm", guild.name)
                : GlobalI18n.instance.t("guild.leaveConfirm", guild.name),
            onConfirm: () => GuildController.instance.change({ action: "LEAVE", guildId: guild.id }),
        }).catch(() => {
            // GlobalUI 统一提示打开失败。
        });
    }
}
