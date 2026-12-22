/** 锁队名册池化格。按钮只绑定一次，选中或取消始终针对当前英雄。 */
import { _decorator, Component } from "cc";
import { ShelterPortrait } from "./ShelterPortrait";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";

const { ccclass, property } = _decorator;

@ccclass("ShelterRosterCell")
export class ShelterRosterCell extends Component {
    @property(ShelterPortrait) private portrait!: ShelterPortrait;
    @property(UIButton) private button!: UIButton;
    private select?: () => void;

    protected onLoad(): void {
        this.button.onClick(() => this.select?.());
    }

    /** 同模板的其他实例置灰，已选实例仍可点选移除。 */
    public show(hero: OwnedHeroData, picked: readonly OwnedHeroData[], select: () => void): void {
        const same = picked.find(value => value.templateId === hero.templateId);
        this.select = select;
        this.portrait.show(hero, same?.id === hero.id, !!same && same.id !== hero.id);
        this.button.setDisabled(!!same && same.id !== hero.id);
    }
}
