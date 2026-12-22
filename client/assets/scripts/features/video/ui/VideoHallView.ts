/** 主城录像馆。服务端下发已开放的分类，个人记录与收藏共用独立子窗。 */
import { _decorator, Button } from "cc";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { VideoListView } from "./VideoListView";
import { VideoPersonalView } from "./VideoPersonalView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "video-hall",
    prefab: "bundles/module/video/prefabs/VideoHallView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("VideoHallView")
export class VideoHallView extends VideoListView {
    @property(Button) private personal!: Button;

    /** 首开同时刷新竞技场和个人收藏。 */
    public onOpen(): void {
        super.onOpen();
        this.onClick(this.personal, () => {
            void GlobalUI.instance.openChild(this, VideoPersonalView).catch(() => {});
        });
    }

    protected refresh(): void {
        const selected = this.current;
        this.controller.refreshHall(selected, () => this.isValid && this.node.activeInHierarchy && this.current === selected);
    }

    /** 仅展示已启用的分类，按类型分开读取缓存。 */
    protected render(): void {
        const { enabledTypes, hallByType } = this.controller.model;
        this.showRows(hallByType.get(this.current) ?? [], enabledTypes);
    }
}
