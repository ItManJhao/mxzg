/**
 * VIP 权益窗的滚动格子，显示一条带配置高亮的权益。
 * 分隔线由最后一条解锁权益承载，位置、颜色和图标由预制体保存。
 */
import type { VipBenefitDisplay } from "../data/VipViewData";
import { _decorator, Component, Node, RichText } from "cc";

const { ccclass, property } = _decorator;

@ccclass("VipBenefitCell")
export class VipBenefitCell extends Component {
    /** 权益内容，正文颜色和换行宽度由预制体控制。 */
    @property(RichText) private text: RichText | null = null;
    /** 解锁组的尾部分隔线，复用时按当前行重新决定显隐。 */
    @property(Node) private groupSeparator: Node | null = null;

    /** 更新当前权益文案与分组标记。 */
    public render(value: VipBenefitDisplay): void {
        this.text!.string = value.text;
        this.groupSeparator!.active = value.groupSeparator;
    }
}
