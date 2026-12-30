/** 浮空岛主页。只展示本服快照，组队、购次和切段补读由控制器处理。 */
import { _decorator, Button, Node, Sprite, UITransform } from "cc";
import { FLOATING_ISLANDS_RULES as Rules } from "../../../game/config/FloatingIslandsRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroPortraitUtils } from "../../hero/utils/HeroPortraitUtils";
import { FloatingIslandsEvent } from "../utils/FloatingIslandsEvent";
import { FloatingIslandsBattlePlayback } from "./FloatingIslandsBattlePlayback";
import { FloatingIslandsDialog } from "./FloatingIslandsDialog";
import { FloatingIslandsInfoView } from "./FloatingIslandsInfoView";
import { FloatingIslandsRankView } from "./FloatingIslandsRankView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "floating",
    prefab: "bundles/module/floating/prefabs/FloatingIslandsView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("FloatingIslandsView")
export class FloatingIslandsView extends FloatingIslandsDialog<{ backToHome: () => void }> {
    @property(Node) private battleHost!: Node;
    @property(UITransform) private backdrop!: UITransform;
    @property(Node) private pose!: Node;
    @property(Node) private portrait!: Node;
    @property(I18nText) private boss!: I18nText;
    @property(I18nText) private phase!: I18nText;
    @property(I18nText) private total!: I18nText;
    @property(Sprite) private gauge!: Sprite;
    @property(I18nText) private leaders!: I18nText;
    @property([I18nText]) private podium: I18nText[] = [];
    @property(I18nText) private empty!: I18nText;
    @property(I18nText) private current!: I18nText;
    @property(I18nText) private best!: I18nText;
    @property(I18nText) private tokens!: I18nText;
    @property(I18nText) private attempts!: I18nText;
    @property(Button) private skills!: Button;
    @property(Button) private lore!: Button;
    @property(Button) private rules!: Button;
    @property(Button) private shop!: Button;
    @property(Button) private rank!: Button;
    @property(Button) private rewards!: Button;
    @property(Button) private buy!: Button;
    @property(Button) private challenge!: Button;
    @property(I18nText) private caption!: I18nText;

    private playback?: FloatingIslandsBattlePlayback;

    /** 主画面、榜单和手动重播均沿用本场场次。离场未确认的战报优先接续。 */
    public onOpen({ backToHome }: { backToHome: () => void }): void {
        this.showPanel(() => this.paint(), backToHome, ({ width, height }) => {
            const cover = Math.max(width, height / 1.5);
            this.backdrop.setContentSize(cover, cover * 1.5);
            this.battleHost.getComponent(UITransform)!.setContentSize(width, height);
        });
        this.onClick(this.rules, () => this.openInfo("rules"));
        this.onClick(this.skills, () => this.openInfo("skills"));
        this.onClick(this.lore, () => this.openInfo("lore"));
        this.onClick(this.rewards, () => this.openInfo("damage"));
        this.onClick(this.shop, () => GlobalEvent.instance.emit(FloatingIslandsEvent.Shop, undefined));
        this.onClick(this.rank, () => {
            void GlobalUI.instance.openChild(this, FloatingIslandsRankView).catch(() => { /* 公共入口反馈。 */ });
        });
        this.onClick(this.buy, () => this.buyAttempt());
        this.onClick(this.challenge, () => this.controller.selectChallenge(this));
        this.showBoss();
        this.schedule(this.tick, 1);
        this.playback = new FloatingIslandsBattlePlayback(this, this.battleHost, this.panel.node, backToHome);
        this.onEvent(FloatingIslandsEvent.Challenge, () => this.playback?.resume());
        this.playback.resume();
        this.controller.refresh();
    }

    /** 卸下画面与声音，保留全局战斗通道。 */
    public onClose(): void {
        this.unschedule(this.tick);
        this.playback?.close();
        this.playback = undefined;
    }

    private openInfo(section: "rules" | "skills" | "lore" | "damage"): void {
        void GlobalUI.instance.openChild(this, FloatingIslandsInfoView, section).catch(() => { /* 公共入口反馈。 */ });
    }

    /** 等级与星数取同一份战斗表。只有运行库或骨骼不可用时才加载头像立绘。 */
    private showBoss(): void {
        const { templateId, level, star } = Rules.boss;
        this.boss.setKey("floating.boss", GlobalI18n.instance.t(templateId), level, star);
        const fallback = () => {
            const art = HeroPortraitUtils.find(templateId, star);
            if (this.portrait?.isValid && art) {
                this.portrait.active = true;
                this.portrait.getComponent(UITransform)!.setContentSize(art.width * 216 / art.height, 216);
                GlobalRes.setSprite(this.portrait, art.path);
            }
        };
        const service = BattleSpineService.instance;
        if (service.runtimeReady()) {
            service.mountBattleSpine(this.pose, String(templateId), fallback, { seatY: -103, scale: 0.44 });
        } else {
            fallback();
        }
    }

    /** 保留确认框打开时的场次、已购数与报价，绝不用新报价替换旧确认。 */
    private buyAttempt(): void {
        const state = this.controller.state;
        if (!state?.nextBuyPrice || !this.controller.active || this.controller.busy) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const increase = Rules.buyPrices.findIndex(price => price > Rules.buyPrices[0]);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("floating.buyTitle"),
            message: i18n.t("floating.buyText", state.boughtCount + 1, state.maxBuyCount,
                state.nextBuyPrice, increase + 1, Rules.buyPrices[increase]),
            onConfirm: () => this.controller.buyCount(state),
        }).catch(() => { /* 公共入口反馈。 */ });
    }

    /** 仅显示校准时钟的剩余秒。到期立即停手，直到权威状态返回。 */
    private tick(): void {
        const state = this.controller.state;
        const remaining = this.controller.remainingSeconds;
        if (state && remaining > 0) {
            const time = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
                .map(value => String(value).padStart(2, "0")).join(":");
            this.phase.setKey("floating.phase" + state.stage, time);
        } else {
            this.phase.setKey("floating.loading");
        }
        this.buy.node.active = this.controller.active && !!state?.nextBuyPrice;
        this.buy.interactable = !this.controller.busy;
        this.challenge.interactable = this.controller.active && !!state?.remainingAttempts && !this.controller.busy;
        this.challenge.getComponent(Sprite)!.grayscale = !this.challenge.interactable;
    }

    /** 展示服务器累计、本人累计和单次最高。进度指向下一档，封顶后保持满条。 */
    private paint(): void {
        const state = this.controller.state;
        this.tokens.setKey("floating.tokens", this.controller.tokens);
        this.tick();
        this.rank.interactable = !!state;
        if (!state) {
            return;
        }
        const { serverTotalDamage, topThree, ownTotalDamage, ownBestDamage, remainingAttempts, stage } = state;
        const target = Rules.damagePrizes.find(row => row.minimum > serverTotalDamage);
        this.gauge.fillRange = target ? serverTotalDamage / target.minimum : 1;
        if (target) {
            this.total.setKey("floating.progress", serverTotalDamage,
                GlobalI18n.instance.t("floating.unit", target.minimum / 100000000));
        } else {
            this.total.setKey("floating.progressMax", serverTotalDamage);
        }
        this.leaders.setKey(stage === 1 ? "floating.lastLeaders" : "floating.leaders");
        this.empty.node.active = !topThree.length;
        this.podium.forEach((name, index) => {
            const entry = topThree[index];
            name.node.active = !!entry;
            if (entry) {
                name.setKey("floating.podium", entry.rank, entry.name);
            }
        });
        this.current.setKey("floating.value", ownTotalDamage);
        this.best.setKey("floating.value", ownBestDamage);
        this.attempts.setKey("floating.attempts", remainingAttempts);
        this.caption.setKey(stage === 1 ? "floating.closed" : stage === 3 ? "floating.settled" : "floating.challenge");
    }
}
