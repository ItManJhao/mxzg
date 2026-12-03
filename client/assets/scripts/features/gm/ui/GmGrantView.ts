/**
 * GM 独立发放窗：从菜单固定选择英雄或道具，读取真实配置并转交唯一 GmController。
 * 完整表单由 Prefab 保存，SuperScroll 负责列表复用；关窗只清理展示，资产等待服务端推送。
 * 关闭或重开后忽略旧异步结果，不在 View 中创建实例或写 Model。
 */
import { EventScope } from "../../../kernel/framework/EventScope";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { _decorator, Button, EditBox, Label, Node } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GlobalErrorUtils } from "../../../kernel/core/GlobalErrorUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GmGrantArgs } from "../data/GmViewArgs";
import { GmOptionCellView } from "./GmOptionCellView";

const { ccclass, property } = _decorator;

/** 只读配置选项，不代表玩家已拥有的资产。 */
interface GmOption {
    /** 提交服务端重新校验的配置 ID。 */
    id: number;
    /** 搜索和选择使用的配置名称。 */
    name: string;
}

@UIRegistry.view({
    id: "gm-grant",
    prefab: "bundles/module/gm/prefabs/GmGrantView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("GmGrantView")
export class GmGrantView extends BaseView<GmGrantArgs> {
    /** 当前英雄或道具发放标题。 */
    @property(Label) title: Label | null = null;
    /** 当前测试角色说明。 */
    @property(Label) owner: Label | null = null;
    /** 当前选中配置名称和 ID。 */
    @property(Label) selection: Label | null = null;
    /** 固定限制和同步状态，操作结果通过全局飘字展示。 */
    @property(Label) message: Label | null = null;
    /** 展开或收起配置列表。 */
    @property(Button) dropdownButton: Button | null = null;
    /** 开关已确认且没有发放在途时可点击。 */
    @property(Button) grantButton: Button | null = null;
    /** 只关闭本窗，返回下方总菜单。 */
    @property(Button) closeButton: Button | null = null;
    /** 名称或配置 ID 搜索输入。 */
    @property(EditBox) search: EditBox | null = null;
    /** 正整数输入，金币、钻石与英雄经验共用大额发放上限。 */
    @property(EditBox) quantity: EditBox | null = null;
    /** Prefab 保存的下拉区域。 */
    @property(Node) dropdown: Node | null = null;
    /** 由 SuperContent 处理格子复用的配置列表。 */
    @property(SuperScroll) options: SuperScroll | null = null;
    /** 当前类别的配置投影，每次打开重建。 */
    private rows: GmOption[] = [];
    /** 真实列表选中项；关闭和重开时清空。 */
    private selected: GmOption | null = null;
    /** true 表示关闭，旧状态和发放结果不再展示。 */
    private closed = true;
    /** 本次打开的事件清理函数。 */
    private readonly bindings = new EventScope("GmGrantView");

    /** 初始化固定类别的配置选择，服务端开关查询完成前禁止发放。 */
    onOpen(args: GmGrantArgs): void {
        this.bindings.clear();
        this.args = args;
        this.closed = false;
        this.title!.string = GlobalI18n.instance.t(args.kind === "hero" ? "gm.heroGrant" : "gm.itemGrant");
        this.owner!.string = GlobalI18n.instance.t("gm.owner", args.nickname) + "\n" + args.roleId;
        this.grantButton!.interactable = false;
        this.message!.string = GlobalI18n.instance.t("gm.checking");
        this.quantity!.string = "1";
        this.search!.string = "";
        this.selected = null;
        this.selection!.string = GlobalI18n.instance.t(args.kind === "hero" ? "gm.selectHero" : "gm.selectItem");
        ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.bindings.add(UIButton.bind(this.closeButton!.node, () => this.close()));
        this.bindings.add(UIButton.bind(this.dropdownButton!.node, () => {
            this.dropdown!.active = !this.dropdown!.active;
        }));
        this.bindings.add(UIButton.bind(this.grantButton!.node, () => void this.grant()));
        const search = () => this.paintOptions();
        const searchNode = this.search!.node;
        searchNode.on(EditBox.EventType.TEXT_CHANGED, search);
        this.bindings.add(() => {
            if (searchNode.isValid) {
                searchNode.off(EditBox.EventType.TEXT_CHANGED, search);
            }
        });
        this.readOptions(args.kind);
        this.dropdown!.active = true;
        this.paintOptions();
        void this.readStatus(args);
    }

    /** 搜索列表只投影本类别的ID与名称；语言直接读统一索引，不复制全语言表。 */
    private readOptions(kind: "hero" | "item"): void {
        const db = ProjectConfigStore.instance;
        if (kind === "hero") {
            this.rows = db.getConfig(GlobalConfig.HeroType)
                .filter(row => row.type > 0)
                .map(row => ({ id: row.type, name: GlobalI18n.instance.text(row.type) ?? (row.note || String(row.type)) }));
            return;
        }
        this.rows = db.getConfig(GlobalConfig.Item)
            .filter(row => row.idx > 0)
            .map(row => ({
                id: row.idx,
                name: db.getConfig(GlobalConfig.Language, row.name ?? "")?.value || String(row.idx),
            }));
    }

    /** 真实开关为开启才允许提交；失败保持禁用并通过全局飘字报告原因。 */
    private async readStatus(args: GmGrantArgs): Promise<void> {
        try {
            const enabled = await args.controller.enabled();
            if (!this.closed && this.args === args) {
                this.grantButton!.interactable = enabled;
                this.message!.string = enabled ? this.instructions() : GlobalI18n.instance.t("gm.grantsOff");
            }
        } catch (error) {
            if (!this.closed && this.args === args) {
                this.message!.string = GlobalI18n.instance.t("gm.retryStatus");
                GlobalUI.instance.toast(GlobalI18n.instance.t("gm.statusFailed", GlobalErrorUtils.messageOf(error)));
            }
        }
    }

    /** 返回固定使用说明，最终类型和数量以服务端真实校验为准。 */
    private instructions(): string {
        return this.args?.kind === "hero"
            ? GlobalI18n.instance.t("gm.heroLimit")
            : GlobalI18n.instance.t("gm.itemLimit");
    }

    /** 搜索最多展示 100 条配置，列表位置、尺寸和复用完全交给 SuperScroll。 */
    private paintOptions(): void {
        const word = this.search!.string.trim().toLowerCase();
        const rows = this.rows.filter(row => (row.name + " " + row.id).toLowerCase().includes(word)).slice(0, 100);
        this.options!.list.setData(rows, (node, row) => node.getComponent(GmOptionCellView)!.show(
            row.name + "  [" + row.id + "]",
            () => {
                this.selected = row;
                this.selection!.string = row.name + " [" + row.id + "] ▼";
                this.dropdown!.active = false;
            },
        ));
        this.options!.toStart();
    }

    /** 发放交控制器；结果未知保留幂等键，GM 关闭拒绝后按钮保持禁用。 */
    private async grant(): Promise<void> {
        const args = this.args;
        if (this.closed || !args || !this.grantButton!.interactable) {
            return;
        }
        const selected = this.selected;
        const quantity = this.quantity!.string.trim();
        if (!selected || !/^\d+$/.test(quantity)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("gm.selectAndEnter"));
            return;
        }
        this.grantButton!.interactable = false;
        this.message!.string = GlobalI18n.instance.t("gm.grantPending");
        let allowRetry = true;
        try {
            await args.controller.grant(args.kind, selected.id, Number(quantity));
            if (!this.closed && this.args === args) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("gm.grantSuccess"));
            }
        } catch (error) {
            allowRetry = (error as { code?: string })?.code !== "GM_DISABLED";
            if (!this.closed && this.args === args) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("gm.grantFailed", GlobalErrorUtils.messageOf(error)));
            }
        } finally {
            if (!this.closed && this.args === args) {
                this.grantButton!.interactable = allowRetry;
                this.message!.string = allowRetry ? this.instructions() : GlobalI18n.instance.t("gm.grantsOff");
            }
        }
    }

    /** 清理展示，不销毁控制器或未知结果请求。 */
    onClose(): void {
        this.closed = true;
        this.bindings.clear();
        this.args = undefined;
        this.rows = [];
        this.selected = null;
    }
}
