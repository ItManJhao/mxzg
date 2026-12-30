/** 时空魔塔主页。只展示本服快照，组队和切段补读由控制器处理。 */
import { _decorator, Button, Node, Sprite, UITransform } from "cc";
import { TIME_TOWER_RULES, timeTowerFloor, timeTowerGuards } from "../../../game/config/TimeTowerRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { TimeTowerPresentationUtils } from "../utils/TimeTowerPresentationUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { TimeTowerEvent } from "../utils/TimeTowerEvent";
import { TimeTowerBattlePlayback } from "./TimeTowerBattlePlayback";
import { TimeTowerDialog } from "./TimeTowerDialog";
import { TimeTowerInfoView } from "./TimeTowerInfoView";
import { TimeTowerRankView } from "./TimeTowerRankView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "timetower",
    prefab: "bundles/module/timetower/prefabs/TimeTowerView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("TimeTowerView")
export class TimeTowerView extends TimeTowerDialog<{ backToHome: () => void }> {
    @property(Node) private battleHost!: Node;
    @property(UITransform) private backdrop!: UITransform;
    @property(Node) private portrait!: Node;
    @property(I18nText) private mission!: I18nText;
    @property(I18nText) private hero!: I18nText;
    @property(I18nText) private marks!: I18nText;
    @property(I18nText) private phase!: I18nText;
    @property(I18nText) private current!: I18nText;
    @property(I18nText) private week!: I18nText;
    @property(Node) private preview!: Node;
    @property([Node]) private guards: Node[] = [];
    @property([I18nText]) private stars: I18nText[] = [];
    @property([I18nText]) private levels: I18nText[] = [];
    @property([Node]) private items: Node[] = [];
    @property([I18nText]) private counts: I18nText[] = [];
    @property(I18nText) private jewels!: I18nText;
    @property(I18nText) private full!: I18nText;
    @property(I18nText) private tokens!: I18nText;
    @property([Node]) private hearts: Node[] = [];
    @property([Node]) private spent: Node[] = [];
    @property(I18nText) private remaining!: I18nText;
    @property(Button) private rules!: Button;
    @property(Button) private shop!: Button;
    @property(Button) private rank!: Button;
    @property(Button) private rewards!: Button;
    @property(Button) private challenge!: Button;
    @property(I18nText) private caption!: I18nText;
    @property(Node) private dot!: Node;

    private playback?: TimeTowerBattlePlayback;
    private paintedMission = 0;

    /** 主画面、榜单和手动重播均沿用本场场次。离场未确认的战报优先接续。 */
    public onOpen({ backToHome }: { backToHome: () => void }): void {
        this.showPanel(() => this.paint(), backToHome, ({ width, height }) => {
            const cover = Math.max(width, height / 1.5);
            this.backdrop.setContentSize(cover, cover * 1.5);
            this.battleHost.getComponent(UITransform)!.setContentSize(width, height);
        });
        this.onClick(this.rules, () => this.openInfo("rules"));
        this.onClick(this.rewards, () => this.openInfo("ranking"));
        this.onClick(this.shop, () => GlobalEvent.instance.emit(TimeTowerEvent.Shop, undefined));
        this.onClick(this.rank, () => {
            void GlobalUI.instance.openChild(this, TimeTowerRankView).catch(() => { /* 公共入口反馈。 */ });
        });
        this.onClick(this.challenge, () => this.controller.selectChallenge(this));
        this.schedule(this.tick, 1);
        this.playback = new TimeTowerBattlePlayback(this, this.battleHost, this.panel.node, backToHome);
        this.onEvent(TimeTowerEvent.Challenge, () => this.playback?.resume());
        this.playback.resume();
        this.controller.refresh();
    }

    /** 卸下画面与声音，保留全局战斗通道。 */
    public onClose(): void {
        this.unschedule(this.tick);
        this.playback?.close();
        this.playback = undefined;
    }

    private openInfo(section: "rules" | "ranking"): void {
        void GlobalUI.instance.openChild(this, TimeTowerInfoView, section).catch(() => { /* 公共入口反馈。 */ });
    }

    /** 到点只显示同步状态。角色条件与临界秒统一取控制器的判定。 */
    private tick(): void {
        const remaining = this.controller.remainingSeconds;
        const state = this.controller.state;
        if (state && remaining > 0) {
            const time = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
                .map(value => String(value).padStart(2, "0")).join(":");
            this.phase.setKey("timetower.phase" + state.stage, time);
        } else {
            this.phase.setKey("timetower.loading");
        }
        this.dot.active = this.controller.reminder;
        this.challenge.interactable = this.dot.active && !this.controller.busy;
        this.challenge.getComponent(Sprite)!.grayscale = !this.challenge.interactable;
    }

    /** 层数、星数、评分、周累计与可用心数都跟随快照刷新。 */
    private paint(): void {
        const state = this.controller.state;
        this.tokens.setKey("timetower.tokens", this.controller.tokens);
        this.tick();
        this.rank.interactable = !!state;
        // maxLayer 是个人历史最高关，封顶线来自全塔配置。
        const maxLayer = TIME_TOWER_RULES.limit;
        this.preview.active = !!state && state.currentLayer < maxLayer;
        this.full.node.active = !!state && !this.preview.active;
        if (!state) {
            this.caption.setKey("timetower.loading");
            return;
        }
        const { currentLayer, weekPass, marks, remainingHearts, maxHearts,
            teamJewelStars, nextRequiredJewelStars } = state;
        this.current.setKey("timetower.progress", currentLayer, maxLayer);
        this.week.setKey("timetower.week", weekPass);
        this.remaining.setKey("timetower.hearts", remainingHearts, maxHearts);
        this.hearts.forEach((icon, index) => {
            icon.active = index < remainingHearts;
            this.spent[index].active = !icon.active;
        });
        const mission = Math.min(currentLayer + 1, maxLayer);
        const floor = timeTowerFloor(mission)!;
        this.marks.setKey("timetower.marks", floor.lv, TimeTowerPresentationUtils.marks(marks));
        this.mission.setKey(currentLayer === maxLayer ? "timetower.completed" :
            floor.type === 2 ? "timetower.boss" : "timetower.normal", mission);
        if (this.paintedMission !== mission) {
            this.paintedMission = mission;
            this.showFloor(floor);
        }
        const missing = teamJewelStars < nextRequiredJewelStars;
        this.jewels.setKey(missing ? "timetower.missing" : "timetower.jewels", teamJewelStars, nextRequiredJewelStars);
        this.caption.setKey(currentLayer === maxLayer ? "timetower.completed" :
            state.stage !== 2 ? "timetower.closed" : !remainingHearts ? "timetower.noHearts" :
            missing ? "timetower.needJewels" : "timetower.challenge", mission);
    }

    /** 展示英雄与守军分别取自关卡表、战斗表，混星关逐个读星。 */
    private showFloor(floor: NonNullable<ReturnType<typeof timeTowerFloor>>): void {
        const { mission, heroTemplateId, heroStar, rewards } = floor;
        const hero = HeroCatalog.find(heroTemplateId)!;
        GlobalRes.setSprite(this.portrait, hero.icon);
        this.hero.setKey("timetower.hero", GlobalI18n.instance.t(heroTemplateId), heroStar);
        timeTowerGuards(mission).forEach(([, id, level, star], index) => {
            GlobalRes.setSprite(this.guards[index], HeroCatalog.find(id)!.icon);
            this.stars[index].setKey("timetower.star", star);
            this.levels[index].setKey("timetower.level", level);
        });
        this.items.forEach((icon, index) => {
            const item = rewards[index];
            this.counts[index].node.active = icon.active = !!item;
            if (item) {
                GlobalRes.setSprite(icon, GameAssetPathUtils.item(item.itemId));
                this.counts[index].setKey("timetower.quantity", item.quantity);
            }
        });
    }
}
