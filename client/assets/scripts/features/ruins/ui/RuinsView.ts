/** 诸神遗迹章节地图。只维护翻章与选中关，权威进度归控制器，实战续播由独立播放会话接管。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { RuinsState } from "../data/RuinsData";
import { RuinsRulesUtils as Rules } from "../utils/RuinsRulesUtils";
import { RuinsBattlePlayback } from "./RuinsBattlePlayback";
import { RuinsCheckpoint } from "./RuinsCheckpoint";
import { RuinsChestView } from "./RuinsChestView";
import { RuinsLevelView } from "./RuinsLevelView";
import { RuinsRankView } from "./RuinsRankView";
import { RuinsSurface } from "./RuinsSurface";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "ruins",
    prefab: "bundles/module/ruins/prefabs/RuinsView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("RuinsView")
export class RuinsView extends RuinsSurface {
    @property(Node) private battleHost!: Node;
    @property(UITransform) private battleBackground!: UITransform;
    @property(I18nText) private chapter!: I18nText;
    @property(I18nText) private total!: I18nText;
    @property(Button) private previous!: Button;
    @property(Button) private nextChapter!: Button;
    @property(I18nText) private progress!: I18nText;
    @property([Button]) private chests: Button[] = [];
    @property([Node]) private closedChests: Node[] = [];
    @property([Node]) private openedChests: Node[] = [];
    @property([Node]) private dots: Node[] = [];
    @property([I18nText]) private thresholds: I18nText[] = [];
    @property([RuinsCheckpoint]) private checkpoints: RuinsCheckpoint[] = [];
    @property(I18nText) private attempts!: I18nText;
    @property(Button) private buy!: Button;
    @property([Button]) private shortcuts: Button[] = [];

    private page = 0;
    private selected = 0;
    private playback?: RuinsBattlePlayback;

    /** 初入补读服务端状态，已有战斗先尝试续播，页面操作不参与战斗结算。 */
    public onOpen(): void {
        this.showPage(() => this.controller.openAncient(), () => this.paint(), (width, height, cover) => {
            this.battleHost.getComponent(UITransform)!.setContentSize(width, height);
            this.battleBackground.setContentSize(cover, cover * 2);
        });
        this.onClick(this.previous, () => this.turn(-1));
        this.onClick(this.nextChapter, () => this.turn(1));
        this.onClick(this.buy, this.buyAttempt);
        this.chests.forEach((button, index) => this.onClick(button, () => this.openChest(index)));
        this.checkpoints.forEach((cell, index) => this.onClick(cell.node, () => this.inspect(index)));
        const links = ["draw", "shop", "catalog"] as const;
        links.forEach((kind, index) => this.onClick(this.shortcuts[index], () => this.controller.openShortcut(kind)));
        this.onClick(this.shortcuts[3], () => {
            void GlobalUI.instance.openChild(this, RuinsRankView).catch(() => { /* 公共入口已反馈。 */ });
        });
        this.playback = new RuinsBattlePlayback(this, this.battleHost);
        this.controller.refresh();
    }

    /** 离页只释放舞台显示，保留后台播放进度。 */
    public onClose(): void {
        this.playback?.close();
        this.playback = undefined;
    }

    /** 每章十关，最大进度记录已通关的章与关，首次进入为第一章第零关。 */
    private lastCleared(state: RuinsState): number {
        return (state.maxChapter - 1) * this.checkpoints.length + state.maxLevel;
    }

    /** 从当前章的单次最佳记录投影星级，已领取星箱以持久编号为准。 */
    private paint(): void {
        const state = this.controller.state;
        if (!state) {
            this.chapter.setKey("ruins.loading");
            return;
        }
        if (!this.page) {
            this.page = state.maxChapter;
            this.selected = Math.min(this.lastCleared(state) + 1, this.page * this.checkpoints.length);
        }
        const stars = new Map(state.levels.map(row => [row.missionId, row.bestTargets.length]));
        this.chapter.setKey("ruins.chapter", this.page);
        this.total.setKey("ruins.total", state.sumStar);
        this.attempts.setKey("ruins.remaining", state.canChallengeCount);
        this.previous.node.active = this.page > 1;
        this.nextChapter.node.active = this.page < Rules.read().unlockStars.length;
        let count = 0;
        this.checkpoints.forEach((cell, index) => {
            const mission = Rules.mission(this.offset + index + 1);
            const earned = stars.get(mission.missionId) ?? 0;
            count += earned;
            cell.show(mission.level, earned, mission.missionId > this.lastCleared(state) + 1,
                this.selected === mission.missionId);
        });
        this.progress.setKey("ruins.progress", count);
        this.pageChests.forEach((box, index) => {
            const claimed = state.claimedRewardIds.includes(box.rewardId);
            this.closedChests[index].active = !claimed;
            this.openedChests[index].active = claimed;
            this.dots[index].active = !claimed && count >= box.needStar;
            this.thresholds[index].setKey(claimed ? "ruins.claimed" : "ruins.need", box.needStar);
        });
    }

    private get offset(): number {
        return (this.page - 1) * this.checkpoints.length;
    }

    private get pageChests() {
        return Rules.read().chests.filter(chest => chest.chapter === this.page);
    }

    /** 跨章同时受前置通关与累计星数约束，详情里不重复推导。 */
    private turn(delta: number): void {
        const state = this.controller.state;
        if (!state) {
            return;
        }
        const page = this.page + delta;
        const needed = Rules.read().unlockStars[page - 1];
        if (state.sumStar < needed) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.requireStars", needed));
            return;
        }
        if ((page - 1) * this.checkpoints.length > this.lastCleared(state)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.nextLocked"));
            return;
        }
        this.page = page;
        this.selected = Math.min(this.lastCleared(state) + 1, this.page * this.checkpoints.length);
        this.paint();
    }

    private inspect(index: number): void {
        const state = this.controller.state;
        if (!state) {
            return;
        }
        const missionId = this.offset + index + 1;
        if (missionId > this.lastCleared(state) + 1) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.nextLocked"));
            return;
        }
        this.selected = missionId;
        this.paint();
        void GlobalUI.instance.openChild(this, RuinsLevelView, missionId).catch(() => { /* 公共入口已反馈。 */ });
    }

    private openChest(index: number): void {
        if (this.controller.state) {
            void GlobalUI.instance.openChild(this, RuinsChestView, this.pageChests[index]).catch(() => { /* 公共入口已反馈。 */ });
        }
    }

    /** 购次前展示服务器给出的单价与剩余限次，确认后由控制器串行发起请求。 */
    private buyAttempt(): void {
        const state = this.controller.state;
        if (!state || this.controller.busy) {
            return;
        }
        const i18n = GlobalI18n.instance;
        if (state.buyCount >= state.buyLimit) {
            GlobalUI.instance.toast(i18n.t("ruins.limit"));
            return;
        }
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("ruins.buyTitle"),
            message: i18n.t("ruins.buyText", state.buyPrice, state.buyLimit - state.buyCount),
            onConfirm: () => this.controller.buy(),
        }).catch(() => { /* 公共入口已反馈。 */ });
    }
}
