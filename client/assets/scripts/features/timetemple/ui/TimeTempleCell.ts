/** 选将虚拟列表复用行。区分源英雄、可选目标与待消耗的具体五星实例。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { TimeTempleRow } from "../data/TimeTempleData";

const { ccclass, property } = _decorator;

@ccclass("TimeTempleCell")
export class TimeTempleCell extends Component {
    @property(Node) private face!: Node;
    @property(Node) private marked!: Node;
    @property(Node) private box!: Node;
    @property(I18nText) private caption!: I18nText;
    @property(I18nText) private detail!: I18nText;
    @property(I18nText) private reason!: I18nText;

    /** 每次复用重置灰态与勾选。材料行用实例尾号区分同名英雄。 */
    public show(row: TimeTempleRow, count: number, selected: boolean): void {
        const hero = HeroCatalog.find(row.templateId);
        GlobalRes.setSprite(this.face, hero?.icon);
        this.face.getComponent(Sprite)!.grayscale = !!row.blocked;
        this.marked.active = selected;
        this.box.active = !row.blocked;
        this.caption.setKey("timeTemple.hero", hero?.name ?? "", row.star, row.level);
        this.reason.node.active = !!row.blocked;
        this.detail.node.active = !row.blocked;
        const line = row.blocked ? this.reason : this.detail;
        if (row.materialIds) {
            line.setKey("timeTemple.available", row.materialIds.length, count);
        } else if (row.blocked) {
            line.setKey("socket.failure." + row.blocked);
        } else {
            line.setKey("timeTemple.instance", row.id.slice(-8));
        }
    }
}
