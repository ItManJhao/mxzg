/** 皮肤列表复用格。原皮固定使用模板头像，选中态与实例穿戴标识互相独立。 */
import { _decorator, Component, Node } from "cc";
import { HeroPortraitDisplayUtils } from "../../hero/utils/HeroPortraitDisplayUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroFashionUtils } from "../utils/HeroFashionUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroFashionCell")
export class HeroFashionCell extends Component {
    @property(Node) private face!: Node;
    @property(Node) private mark!: Node;
    @property(Node) private worn!: Node;
    @property(I18nText) private caption!: I18nText;

    /** 每次复用完整重绘。 */
    public show(id: number, templateId: number, selected: number, equipped: number): void {
        const row = HeroFashionUtils.definition(id);
        GlobalRes.setSprite(this.face, HeroPortraitDisplayUtils.faces(id, HeroCatalog.find(templateId)?.icon));
        this.caption.setKey(row ? String(row.nameKey) : "fashion.original");
        this.mark.active = id === selected;
        this.worn.active = id === equipped;
    }
}
