/**
 * 公会战冻结英雄格。复用英雄头像、品质和星级显示，并覆盖入场时已经阵亡的标志。
 * 该格只在战报详情使用，状态由冻结对局提供。
 */
import { _decorator, Component, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { GuildWarBattleHero } from "../../../game/protocol/Protocol";
import { HeroIconCellView } from "../../hero/ui/HeroIconCellView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

const { ccclass, property } = _decorator;

@ccclass("GuildWarBattleHeroCell")
export class GuildWarBattleHeroCell extends Component {
    /** 共用的只读英雄头像格，尺寸和星级资源由预制体提供。 */
    @property(HeroIconCellView) private portrait: HeroIconCellView | null = null;
    /** 冻结阵容中的已阵亡标志，后续对局可将存活英雄复用到同一格。 */
    @property(Sprite) private fallen: Sprite | null = null;

    /** 展示英雄入场外观及阵亡状态，预制体缺失时拒绝错误格绑定。 */
    public render(hero: GuildWarBattleHero): void {
        if (!this.portrait || !this.fallen) {
            throw new Error("公会战冻结英雄预制体绑定不完整");
        }
        const entry = HeroCatalog.find(hero.templateId);
        this.portrait.show({
            kind: hero.alive ? "catalog" : "locked",
            name: entry?.name ?? "",
            showName: false,
            face: GameAssetPathUtils.portrait(hero.portraitIconId) ?? entry?.icon ?? null,
            elem: entry?.elem ?? null,
            level: hero.level,
            stars: hero.star,
            locked: false,
            deployed: false,
        });
        this.portrait.button!.enabled = false;
        this.fallen.node.active = !hero.alive;
    }
}
