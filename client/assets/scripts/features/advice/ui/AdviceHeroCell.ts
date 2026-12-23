/** 推荐列表与推荐阵容的可点英雄头像，只打开图鉴，不持有玩家实例。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { HeroIllustrationUtils } from "../../hero/utils/HeroIllustrationUtils";
import { HeroAdviceUtils } from "../utils/HeroAdviceUtils";
import type { AdviceCardData } from "../data/HeroAdviceData";

const { ccclass, property } = _decorator;

@ccclass("AdviceHeroCell")
export class AdviceHeroCell extends Component {
    @property(Button) private button!: Button;
    @property(Sprite) private face!: Sprite;
    @property(Node) private badge!: Node;
    @property(I18nText) private tag!: I18nText;
    @property(Label) private heroName?: Label;
    @property(Label) private occupation?: Label;
    @property(Label) private specialty?: Label;

    private action?: () => void;
    private unbind?: () => void;

    protected onLoad(): void {
        this.unbind = UIButton.bind(this.button.node, () => this.action?.());
    }

    protected onDestroy(): void {
        this.unbind?.();
    }

    /** 布阵自由位只显示问号，非空槽与推荐卡都使用十星形态。 */
    public render(id: number, preview: (id: number) => void, owned: boolean, card?: AdviceCardData): void {
        this.button.interactable = id !== 0;
        this.action = id ? () => preview(id) : undefined;
        this.badge.active = id !== 0;
        this.tag.node.active = owned || !!card?.is_precious;
        const hero = id ? HeroIllustrationUtils.recommended(id) : null;
        GlobalRes.setSprite(this.face.node, hero ? hero.face : GameAssetPathUtils.heroAsset("spr-question"));
        if (card) {
            this.heroName!.string = hero!.name;
            this.occupation!.string = GlobalI18n.instance.t(5000000 + id);
            this.specialty!.string = HeroAdviceUtils.caption(7000000 + id);
            this.tag.setKey(card.is_precious === 2 ? "advice.strong" : "advice.rare");
        }
    }
}
