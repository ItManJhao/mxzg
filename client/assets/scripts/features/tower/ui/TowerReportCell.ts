/** 通关战报行。由战报窗按服务端顺序复用，展示通关时的阵容和战力，不读取当前英雄名册。 */
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { TowerReportSummary } from "../data/TowerModelData";

const { ccclass, property } = _decorator;

@ccclass("TowerReportCell")
export class TowerReportCell extends Component {
    @property(Sprite) private avatar!: Sprite;
    @property(Sprite) private avatarFrame!: Sprite;
    @property(Node) private lowestRibbon!: Node;
    @property(Node) private selfRibbon!: Node;
    @property(Label) private slotLabel!: Label;
    @property(Label) private nameLabel!: Label;
    @property(Label) private powerLabel!: Label;
    @property([Sprite]) private heroIcons: Sprite[] = [];
    @property([Label]) private heroLevels: Label[] = [];
    @property([Label]) private heroStars: Label[] = [];
    @property(Button) private replayButton!: Button;

    private replay: (() => void) | null = null;
    private stopClick?: () => void;

    /** 每个格子只登记一次按钮，点击时使用当前记录。 */
    protected onLoad(): void {
        this.stopClick = UIButton.bind(this.replayButton.node, () => this.replay?.());
    }

    /** 子按钮先销毁时仍可安全退订。 */
    protected onDestroy(): void {
        this.stopClick?.();
        this.replay = null;
    }

    /** 按冻结数据绘制头像与英雄缩略条，收起上一条记录多出的槽。 */
    public render(entry: TowerReportSummary, replay: () => void): void {
        this.replay = replay;
        const lowest = entry.slot === "LOWEST_POWER";
        this.lowestRibbon.active = lowest;
        this.selfRibbon.active = !lowest;
        this.slotLabel.string = GlobalI18n.instance.t(lowest ? "tower.reportLowest" : "tower.reportSelf");
        this.nameLabel.string = entry.roleName;
        this.powerLabel.string = GlobalI18n.instance.t("tower.reportPower", LocalizedNumberUtils.formatCompact(entry.combatPower));
        RolePortraitUtils.paint(this.avatar.node, this.avatarFrame.node, entry.avatarId, entry.avatarFrameId);
        this.heroIcons.forEach((icon, index) => {
            const hero = entry.heroes[index];
            icon.node.parent!.active = !!hero;
            GlobalRes.setSprite(icon.node, hero ? HeroCatalog.find(hero.templateId)?.icon ?? null : null);
            this.heroLevels[index].string = hero ? `Lv.${hero.level}` : "";
            this.heroStars[index].string = hero ? GlobalI18n.instance.t("hero.growth.stars", hero.star) : "";
        });
    }
}
