/** 在线奖励原图集的循环金边，仅在可领取节点显示时播放。 */
import { _decorator, Component, Sprite, SpriteFrame } from "cc";

const { ccclass, property } = _decorator;

@ccclass("OnlineRewardGlow")
export class OnlineRewardGlow extends Component {
    @property(Sprite) private image!: Sprite;
    @property([SpriteFrame]) private frames: SpriteFrame[] = [];

    protected onEnable(): void {
        let index = 0;
        this.schedule(() => {
            this.image.spriteFrame = this.frames[index++ % this.frames.length];
        }, 0.1);
    }

    protected onDisable(): void {
        this.unscheduleAllCallbacks();
    }
}
