/**
 * 公会战宝箱格。可见格子只展示当前打开记录、获奖物品或原版封闭宝箱。
 * 列表上送整格选择，预制的物品子格不额外提交领取。
 */
import { _decorator, Button, Component, Label, Sprite } from "cc";
import type { GuildWarChestClaim } from "../../../platform/Protocol";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

/** 展示一个槽位当前的开启结果。 */
export interface GuildWarRewardRow {
    /** 宝箱从 1 开始的原始绝对编号。 */
    readonly position: number;
    /** 未打开时为空，已打开才显示玩家和获得物品。 */
    readonly claim: GuildWarChestClaim | undefined;
}

@ccclass("GuildWarRewardCell")
export class GuildWarRewardCell extends Component {
    /** 格子使用原宝箱位置做点击区域。 */
    @property(Button) private choice: Button | null = null;
    /** 未打开时的宝箱图片。 */
    @property(Sprite) private chest: Sprite | null = null;
    /** 点击已打开的奖励时，由页面复用背包详情窗。 */
    @property(BagItemView) private item: BagItemView | null = null;
    /** 获得此物品的角色名；未打开时隐藏。 */
    @property(Label) private claimant: Label | null = null;

    /** 根据服务端开箱记录绘制宝箱，点击资格由上层窗口给出。 */
    public render(row: GuildWarRewardRow, selectable: boolean): void {
        this.choice!.interactable = selectable;
        this.chest!.node.active = !row.claim;
        this.claimant!.node.active = !!row.claim;
        this.claimant!.string = row.claim?.nickname ?? "";
        this.item!.node.active = !!row.claim;
        if (row.claim) {
            const { itemId, quantity } = row.claim;
            this.item!.show({ itemId, quantity }, false, BagItemCatalog.face(itemId, quantity), false);
            this.item!.button!.enabled = false;
        }
    }

    /** 验证战果宝箱卡片的预制体连接。 */
    public validateBindings(): void {
        if (!this.choice || !this.chest || !this.item || !this.claimant || !this.item.button) {
            throw new Error("公会战宝箱预制体绑定不完整");
        }
        this.item.validateBindings();
    }
}
