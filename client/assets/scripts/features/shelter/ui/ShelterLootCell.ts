/** 本轮探索收获格。普通物品和专属道具均按实际获赠量显示。 */
import { _decorator, Component, Node } from "cc";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import type { ShelterItem } from "../data/ShelterData";

const { ccclass, property } = _decorator;

@ccclass("ShelterLootCell")
export class ShelterLootCell extends Component {
    @property(Node) private icon!: Node;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private amount!: I18nText;

    public show(item: ShelterItem): void {
        const face = BagItemCatalog.face(item.itemId, item.quantity);
        GlobalRes.setSprite(this.icon, [face.icon, face.fallback]);
        this.title.setKey("shelter.value", face.title);
        this.amount.setKey("shelter.qty", item.quantity);
    }
}
