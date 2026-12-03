/**
 * 转盘开奖后的实际到账窗口。奖品从冻结回执读取，再来一次交给当前许愿所页面。
 * 格位排列和按钮保存在 Prefab，本窗口只展示回执及向父页传递交互。
 */
import type { RewardRow } from "../../reward/data/RewardData";
import type { RewardNotice } from "../../reward/data/RewardNoticeData";
import { _decorator, Button, Node, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { RewardUtils } from "../../reward/utils/RewardUtils";
import { BlessingPoolController } from "../BlessingPoolController";
import { BlessingPoolEvent } from "../utils/BlessingPoolEvent";

const { ccclass, property } = _decorator;

/** 父页从实际抽奖回执提供展示数据和同池重抽动作。 */
interface BlessingRewardArgs {
    readonly notice: RewardNotice;
    readonly repeat: () => boolean;
}

@UIRegistry.view({
    id: "blessing-reward",
    prefab: "bundles/module/blessingpool/prefabs/BlessingRewardView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("BlessingRewardView")
export class BlessingRewardView extends BaseView<BlessingRewardArgs> {
    @property(UITransform) panel: UITransform | null = null;
    @property(SuperScroll) rewards: SuperScroll | null = null;
    @property(Button) repeatButton: Button | null = null;
    @property(Button) confirmButton: Button | null = null;

    /** 列表复用道具格，确认仅关闭窗口，再抽由同一父页发起。 */
    public onOpen(args: BlessingRewardArgs): void {
        this.rewards!.validateBindings();
        this.bindPanelScale(this.panel!, 0.96, 0.94);
        this.bindScroll(this.rewards!, this.renderItem, this.describe);
        this.onClick(this.confirmButton!, this.close);
        this.onClick(this.repeatButton!, () => {
            if (args.repeat()) {
                this.close();
            }
        });
        this.onEvent(BlessingPoolEvent.Updated, this.renderRepeat);
        this.renderRepeat();
        this.rewards!.list.setData(RewardUtils.rows(args.notice));
    }

    /** 撤下实际到账格子的呈现，父页继续维持当前盘口。 */
    public onClose(): void {
        if (this.rewards?.content?.isValid) {
            this.rewards.list.clear();
        }
    }

    /** 断线恢复期间等待当前权威盘口，再开放再次抽奖。 */
    private renderRepeat(): void {
        this.repeatButton!.interactable = !BlessingPoolController.instance.busy;
    }

    /** 使用公共品质、图标、碎片及数量样式绘制实际到账条目。 */
    private renderItem(node: Node, item: RewardRow): void {
        node.getComponent(BagItemView)!.show(item, false, BagItemCatalog.face(item.itemId, item.quantity));
    }

    /** 查看本笔真实到账物品的公共说明。 */
    private describe(item: RewardRow): void {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(item.itemId, item.quantity),
        }).catch(() => { /* 框架已反馈打开失败。 */ });
    }
}
