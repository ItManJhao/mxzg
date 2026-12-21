/** 普通星点只展示全队属性，点亮不消耗材料。 */
import { _decorator } from "cc";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { HeroAstrolabeDisplayUtils as Display } from "../utils/HeroAstrolabeDisplayUtils";
import { BaseAstrolabePointView } from "./BaseAstrolabePointView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "heroAstrolabeNode",
    prefab: "bundles/module/astrolabe/prefabs/HeroAstrolabeNodeView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroAstrolabeNodeView")
export class HeroAstrolabeNodeView extends BaseAstrolabePointView {
    @property(I18nText) private benefit!: I18nText;

    protected renderBenefit(): void {
        const [stat] = this.point.attributes;
        this.benefit.setKey("astrolabe.benefit", Display.attribute(stat.type, stat.value));
    }
}
