/** 冥域首领详情。预览层由窗口持有，实际可挑战层和扫荡上限始终取服务端进度。 */
import { _decorator, Button, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { HeroPortraitUtils } from "../../hero/utils/HeroPortraitUtils";
import type { HadesFloor } from "../data/HadesData";
import { HadesDialog } from "./HadesDialog";
import { HadesInfoView } from "./HadesInfoView";
import { HadesItemSlot } from "./HadesItemSlot";
import { HadesRankView } from "./HadesRankView";
import { HadesSweepView } from "./HadesSweepView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades-boss",
    prefab: "bundles/module/hades/prefabs/HadesBossView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HadesBossView")
export class HadesBossView extends HadesDialog<{ domain: number }> {
    @property([Button]) private tabs: Button[] = [];
    @property([Node]) private activeTabs: Node[] = [];
    @property(Button) private rank!: Button;
    @property(Node) private backdrop!: Node;
    @property(Node) private pose!: Node;
    @property(Node) private portrait!: Node;
    @property(I18nText) private boss!: I18nText;
    @property(I18nText) private stats!: I18nText;
    @property(Button) private skills!: Button;
    @property([Button]) private slots: Button[] = [];
    @property([Node]) private locks: Node[] = [];
    @property([Node]) private marks: Node[] = [];
    @property([Node]) private cleared: Node[] = [];
    @property([I18nText]) private stages: I18nText[] = [];
    @property(I18nText) private status!: I18nText;
    @property([HadesItemSlot]) private rewards: HadesItemSlot[] = [];
    @property(I18nText) private rangeText!: I18nText;
    @property(Button) private buy!: Button;
    @property(Button) private ticket!: Button;
    @property(I18nText) private fee!: I18nText;
    @property(Button) private sweep!: Button;
    @property(Sprite) private sweepFrame!: Sprite;
    @property(Button) private challenge!: Button;
    @property(Sprite) private challengeFrame!: Sprite;
    @property(I18nText) private complete!: I18nText;

    private floors: readonly HadesFloor[] = [];
    private visible: HadesFloor[] = [];
    private selected!: HadesFloor;

    /** 默认定位到下一关，已全通则定位末关。切换难度只改变可预览的六层。 */
    public onOpen({ domain }: { domain: number }): void {
        this.floors = HADES_RULES.floors.filter(row => row.domain === domain);
        const next = this.floors[this.controller.passFloor(domain)] ?? this.floors[this.floors.length - 1];
        this.showBoss(next);
        this.bindRewards(this.rewards);
        this.tabs.forEach((tab, index) => this.onClick(tab, () => this.selectTab(index + 1)));
        this.slots.forEach((slot, index) => this.onClick(slot, () => this.preview(this.visible[index])));
        this.onClick(this.skills, () => {
            void GlobalUI.instance.openChild(this, HadesInfoView, next.templateId).catch(() => { /* 统一开窗提示。 */ });
        });
        this.onClick(this.rank, () => {
            void GlobalUI.instance.openChild(this, HadesRankView, domain).catch(() => { /* 统一开窗提示。 */ });
        });
        this.onClick(this.buy, () => this.controller.buyTicket(domain));
        this.onClick(this.ticket, () => this.controller.buyTicket(domain));
        this.onClick(this.challenge, () => this.controller.selectChallenge(domain, this.selected.floor, this));
        this.onClick(this.sweep, () => {
            void GlobalUI.instance.openChild(this, HadesSweepView, domain).catch(() => { /* 统一开窗提示。 */ });
        });
        this.selectTab(next.difficulty);
        this.showPanel(() => this.paint());
    }

    /** 每域只有一名守军。切关不重建 Spine，运行库未就绪时用同角色立绘。 */
    private showBoss(row: HadesFloor): void {
        const service = BattleSpineService.instance;
        const fallback = () => {
            const art = HeroPortraitUtils.find(row.templateId, row.star);
            if (this.portrait?.isValid && art) {
                this.portrait.active = true;
                this.portrait.getComponent(UITransform)!.setContentSize(art.width * 212 / art.height, 212);
                GlobalRes.setSprite(this.portrait, art.path);
            }
        };
        if (service.runtimeReady()) {
            service.mountBattleSpine(this.pose, String(row.templateId), fallback, { seatY: -91, scale: 0.56 });
        } else {
            fallback();
        }
        GlobalRes.setSprite(this.ticket.node, GameAssetPathUtils.item(row.cost.itemId));
        this.boss.setKey("hades.value", GlobalI18n.instance.t(row.templateId));
    }

    /** 旧图资源名的 simple/difficulty 是域号，数字后缀才是难度。 */
    private selectTab(difficulty: number): void {
        this.visible = this.floors.filter(row => row.difficulty === difficulty);
        this.activeTabs.forEach((node, index) => { node.active = index + 1 === difficulty; });
        const domain = this.visible[0].domain;
        const kind = domain === 1 ? "simple" : "difficulty";
        GlobalRes.setSprite(this.backdrop, "maps/ui/underworld-pagoda-" + kind + "-" + difficulty);
        const next = this.controller.passFloor(domain) + 1;
        const first = this.visible[0];
        const last = this.visible[this.visible.length - 1];
        this.preview(this.visible.find(row => row.floor === next) ?? (next > last.floor ? last : first));
    }

    /** 成长倍率以万分比保存，仅显示本层表值，不二次结算被动。 */
    private preview(row: HadesFloor): void {
        this.selected = row;
        this.stats.setKey("hades.stats", row.star, row.level, row.hpRate / 10000, row.attackRate / 10000);
        this.rewards.forEach((slot, index) => {
            const offset = index - row.firstReward.length;
            slot.show(offset < 0 ? row.firstReward[index] : row.sweepReward[offset]);
        });
        this.paint();
    }

    /** 灰态与扫荡范围随快照刷新，任何预览操作都不能改变实际挑战楼层。 */
    private paint(): void {
        const state = this.controller.state;
        if (!state) {
            return;
        }
        const { domain, floor, cost } = this.selected;
        const passed = this.controller.passFloor(domain);
        const full = passed === this.floors.length;
        this.visible.forEach((row, i) => {
            this.stages[i].setKey("hades.value", row.showFloor);
            this.marks[i].active = row.floor === floor;
            this.cleared[i].active = row.floor <= passed;
            this.locks[i].active = row.floor > passed + 1;
        });
        this.status.setKey(floor <= passed ? "hades.passed" : floor === passed + 1 ? "hades.current" : "hades.locked", floor);
        this.rangeText.setKey(passed ? "hades.range" : "hades.noSweep", passed, state.maxSweepCount - state.sweepCount);
        const held = this.controller.quantity(cost.itemId);
        if (full) {
            this.fee.setKey("hades.held", held);
        } else {
            this.fee.setKey("hades.fee", cost.quantity, held);
        }
        this.complete.node.active = full;
        this.challenge.node.active = !full;
        this.challengeFrame.grayscale = floor !== passed + 1 || this.controller.busy;
        this.sweepFrame.grayscale = !passed || state.sweepCount >= state.maxSweepCount || this.controller.busy;
        this.challenge.interactable = !this.challengeFrame.grayscale;
        this.sweep.interactable = !this.sweepFrame.grayscale;
    }
}
