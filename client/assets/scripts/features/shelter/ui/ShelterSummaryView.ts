/** 本轮六项加成与探索收益。增益显示累计万分比，不推导或修改英雄本体。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ShelterDialog } from "./ShelterDialog";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import { ShelterLootCell } from "./ShelterLootCell";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import type { ShelterItem } from "../data/ShelterData";
const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter-summary",
    prefab: "bundles/module/shelter/prefabs/ShelterSummaryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ShelterSummaryView")
export class ShelterSummaryView extends ShelterDialog {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property([I18nText]) private attrs: I18nText[] = [];
    @property(SuperScroll) private items!: SuperScroll;
    @property(Node) private empty!: Node;

    public onOpen(): void {
        this.showPanel(this.panel, this.closeButton, () => this.render());
    }

    private render(): void {
        const state = this.state;
        [102, 201, 207, 270, 291, 202].forEach((id, i) => {
            const value = state.buffs.find(buff => buff.attrId === id)?.value ?? 0;
            this.attrs[i].setKey("shelter.attr" + id, Display.percent(value));
        });
        this.empty.active = !state.earnings.length;
        this.items.list.setData(state.earnings, (node: Node, item: ShelterItem) =>
            node.getComponent(ShelterLootCell)!.show(item));
    }
}
