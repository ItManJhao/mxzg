/** 七日目标积分宝箱预览。未达标或已领取时查看本档奖励，领取由活动页处理。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { SevenDayTargetBoxArgs } from "../data/SevenDayTargetData";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "sevenDayTargetBox",
    prefab: "bundles/module/commerce/prefabs/SevenDayTargetBoxView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SevenDayTargetBoxView")
export class SevenDayTargetBoxView extends BaseView<SevenDayTargetBoxArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(RewardStrip) private rewards!: RewardStrip;

    /** 以当前预览窗为道具详情的父级，关闭后连同详情一起回收。 */
    public onOpen(args: SevenDayTargetBoxArgs): void {
        this.bindPanelScale(this.panel);
        this.onClick(this.closeButton, this.close);
        this.rewards.configure(args.box.rewards, ({ itemId, quantity }) => args.openItemInfo(this, itemId, quantity));
    }
}
