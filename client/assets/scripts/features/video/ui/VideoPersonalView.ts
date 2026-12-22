/** 个人录像弹窗。我的记录和我的收藏各自按服务器返回顺序展示。 */
import { _decorator } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { VideoListView } from "./VideoListView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "video-personal",
    prefab: "bundles/module/video/prefabs/VideoPersonalView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("VideoPersonalView")
export class VideoPersonalView extends VideoListView {
    @property(I18nText) private limit!: I18nText;

    protected get favorites(): boolean {
        return this.current === 2;
    }

    protected refresh(): void {
        const selected = this.current;
        this.controller.refreshPersonal(selected, () => this.isValid && this.node.activeInHierarchy && this.current === selected);
    }

    /** 收藏操作后随列表一起更新容量。 */
    protected render(): void {
        const { history, favorites } = this.controller.model;
        const rows = this.favorites ? favorites : history;
        this.showRows(rows);
        this.limit.setKey("video.limit", rows.length);
    }
}
