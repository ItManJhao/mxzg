/** 公会大厅的历史弹窗。显示期由公会控制器刷新历史，日期分组和语种变化只更新本页列表。 */
import { _decorator, Label, Node, Prefab, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { CommonDialogShell } from "../../common/ui/CommonDialogShell";
import type { GuildHistoryArgs, GuildHistoryRow } from "../data/GuildViewData";
import { GuildController } from "../GuildController";
import { GuildModel } from "../GuildModel";
import { GuildEvent } from "../utils/GuildEvent";
import { GuildHistoryUtils } from "../utils/GuildHistoryUtils";
import { GuildHistoryCell } from "./GuildHistoryCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "guild-history",
    prefab: "bundles/module/guild/prefabs/GuildHistoryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildHistoryView")
export class GuildHistoryView extends BaseView<GuildHistoryArgs> {
    @property(Prefab) private shellPrefab!: Prefab;
    @property(Node) private content!: Node;
    @property(SuperScroll) private _list: SuperScroll | null = null;
    @property(Label) private _status: Label | null = null;

    /** 非缓存窗口每个实例只装配一次外壳和监听，连续打开不叠加。 */
    public onBind(): void {
        if (!this.shellPrefab || !this.content || !this._list || !this._status) {
            throw new Error("公会历史缺少预制体绑定");
        }
        const panel = PrefabLoader.spawnPrefab(this.shellPrefab, this.node);
        const shell = panel.getComponent(CommonDialogShell)!;
        this.content.setParent(shell.contentSlot);
        shell.configure({ titleKey: "guild.history", onClose: () => this.close() });
        this.bindPanelScale(panel.getComponent(UITransform)!, 1, 0.9);
        this.bindScroll(this._list, this.renderRow);
        this.onEvent(GuildEvent.Updated, this.checkGuild);
        this.ownListener(() => GuildController.instance.setFeatureVisible("history", false));
        this.onEvent(GuildEvent.HistoryUpdated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(this.render));
    }

    /** 弹窗加载期间可能退会，确认归属后才拉取历史。 */
    public onOpen(args?: GuildHistoryArgs): void {
        super.onOpen(args);
        if (!this.checkGuild()) {
            return;
        }
        GuildController.instance.setFeatureVisible("history", true);
        this.render();
    }

    /** 退会或切换公会时关闭旧窗口，避免旧公会的内容留在屏幕上。 */
    private checkGuild(): boolean {
        if (!this.args || GuildModel.instance.snapshot?.guild?.id !== this.args.guildId) {
            this.close();
            return false;
        }
        return true;
    }

    /** 切换语言时用同一批事件重排文字，列表保留当前滚动位置。 */
    private readonly render = (): void => {
        const history = GuildModel.instance.history;
        const rows = history ? GuildHistoryUtils.rows(history.entries) : [];
        this._list!.list.setData(rows);
        this._status!.node.active = rows.length === 0;
        if (!rows.length) {
            const i18n = GlobalI18n.instance;
            this._status!.string = history ? i18n.t("guild.historyEmpty")
                : GuildController.instance.historyBusy ? i18n.t("guild.loading") : i18n.t("guild.historyUnavailable");
        }
    };

    /** 交给当前可见行渲染日期或事件。 */
    private renderRow(node: Node, row: GuildHistoryRow): void {
        node.getComponent(GuildHistoryCell)!.render(row);
    }
}
