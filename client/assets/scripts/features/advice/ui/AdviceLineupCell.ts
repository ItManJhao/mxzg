/** 布阵推荐按六个固定位置展示阵容与战术，不改动玩家阵容。 */
import { _decorator, Component, Label } from "cc";
import { AdviceHeroCell } from "./AdviceHeroCell";
import type { HeroAdviceViewArgs } from "../data/HeroAdviceData";
import { HeroAdviceUtils } from "../utils/HeroAdviceUtils";

const { ccclass, property } = _decorator;

@ccclass("AdviceLineupCell")
export class AdviceLineupCell extends Component {
    @property(Label) private title!: Label;
    @property(Label) private tactics!: Label;
    @property([AdviceHeroCell]) private heroes: AdviceHeroCell[] = [];

    /** 保留战术文字，去除旧 Lua 富文本颜色标签。 */
    public render(row: ReturnType<typeof HeroAdviceUtils.lineups>[number], owns: HeroAdviceViewArgs["owns"],
        preview: (id: number) => void): void {
        this.title.string = HeroAdviceUtils.caption(row.name);
        this.tactics.string = HeroAdviceUtils.caption(row.description).replace(/<[^>]*>/g, "");
        this.heroes.forEach((cell, i) => {
            const id = row.heroes[i];
            cell.render(id, preview, id !== 0 && owns(id));
        });
    }
}
