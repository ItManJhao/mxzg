/** 选服弹窗由 GlobalUI 管理，订阅区服目录，并按两张 SuperScroll 列表的当前条目处理选择。 */
import type { GameServer } from "../data/AccountControllerData";
import { _decorator, Button, Label, Node, view as ccView } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { SuperContent } from "../../../kernel/framework/ui/SuperContent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { ServerSelectionController } from "../ServerSelectionController";
import { ServerCellView } from "./ServerCellView";
import { GameLocalizedLabels } from "../../../game/config/GameLocalizedLabels";
const { ccclass, property } = _decorator;
@UIRegistry.view({
    id: "server-picker",
    prefab: "bundles/module/login/prefabs/ServerPickerView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ServerPickerView")
export class ServerPickerView extends BaseView<ServerSelectionController> {
    /** 关闭按钮，由统一窗口管理器关闭弹窗。 */
    @property(Button) closeButton: Button | null = null;
    /** 服务器列表，预制体保存格子、裁切和间距。 */
    @property(SuperScroll) serverScroll: SuperScroll | null = null;
    /** 区域列表，与服务器列表使用相同的滚动模板。 */
    @property(SuperScroll) regionScroll: SuperScroll | null = null;
    /** 本次打开选中的区域 ID，关闭后不保存业务状态。 */
    private region = "";
    /** 本次打开的监听注销函数；重复打开前和关闭时成对清理。 */
    private stops: Array<() => void> = [];

    /** 打开或更新本窗参数时，重新订阅区服目录、两张列表的选择事件和窗口尺寸。 */
    onOpen(selection?: ServerSelectionController): void {
        if (!selection || !this.serverScroll || !this.regionScroll || !this.closeButton) {
            throw new Error("选服预制体或数据未绑定");
        }
        this.onClose();
        this.args = selection;
        GameLocalizedLabels.paint(this.node.getChildByPath("node_title/lbl_title")?.getComponent(Label), "login.server.title");
        this.region = selection.selected?.regionId || selection.servers[0]?.regionId || "";
        this.serverScroll.validateBindings();
        this.regionScroll.validateBindings();
        this.bindSelection(this.regionScroll, this.onSelectRegion);
        this.bindSelection(this.serverScroll, this.onSelectServer);
        const dismiss = () => this.close();
        const closeNode = this.closeButton.node;
        closeNode.on(Button.EventType.CLICK, dismiss);
        this.stops.push(() => {
            if (closeNode.isValid) {
                closeNode.off(Button.EventType.CLICK, dismiss);
            }
        });
        ccView.on("canvas-resize", this.fit, this);
        this.stops.push(() => ccView.off("canvas-resize", this.fit, this));
        this.stops.push(selection.subscribe(() => this.paint()));
        this.fit();
        this.paint();
    }

    /** 在列表上接收当前格子的选择，将解绑登记在本次显示期，格子复用时沿用同一个监听。 */
    private bindSelection(scroll: SuperScroll, listener: (row: GameServer) => void): void {
        const content = scroll.list.node;
        content.on(SuperContent.SELECT_ITEM, listener, this);
        this.stops.push(() => {
            if (content.isValid) {
                content.off(SuperContent.SELECT_ITEM, listener, this);
            }
        });
    }

    /** 适配窗口整体比例与位置，列表格子交给SuperScroll，共享模态由GlobalUI独立适配。 */
    private fit(): void {
        const { width, height } = ccView.getVisibleSize();
        const scale = Math.min(width * 0.94 / 614, height * 0.86 / 798);
        this.node.setScale(scale / ViewportLayoutUtils.ancestorScale(this.node), scale / ViewportLayoutUtils.ancestorScale(this.node), 1);
        this.node.setPosition(-307 * scale, -399 * scale, 0);
    }

    /** 根据区服目录绘制区域和所选区域的服务器；目录刷新时保留仍存在的区域。 */
    private paint(): void {
        const selection = this.args;
        if (!selection) {
            return;
        }
        const regions = Array.from(new Map(selection.servers.map(row => [row.regionId, row])).values());
        if (!regions.some(row => row.regionId === this.region)) {
            this.region = regions[0]?.regionId || "";
        }
        this.regionScroll!.list.setData(regions, (node, row) => {
            this.paintCell(node, row, this.region === row.regionId, true);
        });
        const servers = selection.servers.filter(row => row.regionId === this.region);
        this.serverScroll!.list.setData(servers, (node, row) => {
            this.paintCell(node, row, selection.selected?.id === row.id, false);
        });
    }

    /** 把当前条目和列类型交给格子绘制。 */
    private paintCell(node: Node, server: GameServer, selected: boolean, region: boolean): void {
        const cell = node.getComponent(ServerCellView);
        if (!cell) {
            throw new Error("ServerCellView 预制体缺少格子脚本");
        }
        cell.show(server, selected, region);
    }

    /** 切换到点击的区域，并把服务器列表滚回起点。 */
    private onSelectRegion(row: GameServer): void {
        this.region = row.regionId;
        this.paint();
        this.serverScroll!.toStart();
    }

    /** 提交本次选择的已开放服务器，成功后关闭选服窗。 */
    private onSelectServer(row: GameServer): void {
        if (this.args && row.enabled) {
            this.args.choose(row.id);
            this.close();
        }
    }

    /** 清理本窗参数、按钮与列表订阅；共享模态由GlobalUI转交下层窗口或隐藏复用。 */
    onClose(): void {
        for (const stop of this.stops.splice(0)) stop();
        this.args = undefined;
    }
}
