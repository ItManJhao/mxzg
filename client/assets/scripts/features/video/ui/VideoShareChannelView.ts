/** 本服频道选择窗。战报和英雄共用入口，Controller 按来源处理分享操作及冷却提示。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { VideoController } from "../VideoController";
import type { VideoShareArgs } from "../data/VideoData";
import { VideoEvent } from "../utils/VideoEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "video-share-channel",
    prefab: "bundles/module/video/prefabs/VideoShareChannelView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("VideoShareChannelView")
export class VideoShareChannelView extends BaseView<VideoShareArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(UIButton) private world!: UIButton;
    @property(UIButton) private guild!: UIButton;
    @property(Node) private requireGuild!: Node;

    /** 会籍变更时同步公会入口，来源失效时收起选择窗。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.96, 0.90);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.world.node, () => void this.send(2));
        this.onClick(this.guild.node, () => void this.send(3));
        this.onEvent(VideoEvent.CHANGED, () => this.render());
        this.render();
    }

    private render(): void {
        const controller = VideoController.instance;
        const world = controller.canShare(this.args!, 2);
        const guild = controller.canShare(this.args!, 3);
        if (!world && !guild) {
            this.close();
            return;
        }
        this.world.setDisabled(controller.busy || !world);
        this.guild.setDisabled(controller.busy || !guild);
        this.requireGuild.active = !controller.inGuild;
    }

    /** 冷却失败保留窗体，迟到回执不得关闭其他来源的分享窗。 */
    private async send(channel: 2 | 3): Promise<void> {
        const source = this.args!;
        const closeSource = () => {
            if (this.node?.isValid && this.args === source) {
                this.close();
            }
        };
        if (await VideoController.instance.share(source, channel, closeSource)) {
            closeSource();
        }
    }
}
