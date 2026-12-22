/** 庇护所棋盘。静态格子接收 Model 投影，按权威回执串联单挑演出和一次性事件反馈。 */
import { _decorator, Button, Color, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RulesView } from "../../common/ui/RulesView";
import { ShelterBattlePlayback } from "./ShelterBattlePlayback";
import { ShelterController } from "../ShelterController";
import { ShelterDisplayUtils as Display } from "../utils/ShelterDisplayUtils";
import { ShelterDuelView } from "./ShelterDuelView";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterKillRewardView } from "./ShelterKillRewardView";
import { ShelterMedicineView } from "./ShelterMedicineView";
import { ShelterModel } from "../ShelterModel";
import { ShelterPortrait } from "./ShelterPortrait";
import { ShelterRankView } from "./ShelterRankView";
import { ShelterShopView } from "./ShelterShopView";
import { ShelterSummaryView } from "./ShelterSummaryView";
import { ShelterTeamSelectView } from "./ShelterTeamSelectView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { ShelterActionReceipt, ShelterState, ShelterViewArgs } from "../data/ShelterData";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "shelter",
    prefab: "bundles/module/shelter/prefabs/ShelterView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("ShelterView")
export class ShelterView extends BaseView<ShelterViewArgs> {
    @property(Node) private layout!: Node;
    @property(Node) private battleBackground!: Node;
    @property(Node) private battleHost!: Node;
    @property(Node) private centerLock!: Node;
    @property(Node) private rewardDot!: Node;
    @property(Node) private cleared!: Node;
    @property(UITransform) private background!: UITransform;
    @property(UITransform) private panel!: UITransform;
    @property(Button) private back!: Button;
    @property(Button) private rules!: Button;
    @property(Button) private rank!: Button;
    @property(Button) private kill!: Button;
    @property(Button) private shop!: Button;
    @property(Button) private summary!: Button;
    @property(Button) private choose!: Button;
    @property(Button) private next!: Button;
    @property(I18nText) private floor!: I18nText;
    @property(I18nText) private best!: I18nText;
    @property(I18nText) private timer!: I18nText;
    @property(I18nText) private offers!: I18nText;
    @property([I18nText]) private captions: I18nText[] = [];
    @property([I18nText]) private amounts: I18nText[] = [];
    @property([I18nText]) private limits: I18nText[] = [];
    @property([Button]) private supplies: Button[] = [];
    @property([Sprite]) private covers: Sprite[] = [];
    @property([Sprite]) private icons: Sprite[] = [];
    @property([Node]) private locks: Node[] = [];
    @property([SpriteFrame]) private stones: SpriteFrame[] = [];
    @property([SpriteFrame]) private events: SpriteFrame[] = [];
    @property([ShelterPortrait]) private guards: ShelterPortrait[] = [];
    @property([ShelterPortrait]) private team: ShelterPortrait[] = [];

    private readonly controller = ShelterController.instance;
    private playback?: ShelterBattlePlayback;
    private duelOpen = false;
    private flipping = -1;

    /** 页面进入时补读棋盘。长连接状态仍由应用层维护。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 1, 0.85, box => {
            const width = Math.max(box.width, box.height / 2);
            this.background.setContentSize(width, width * 2);
            this.battleBackground.getComponent(UITransform)!.setContentSize(width, width * 2);
        });
        this.playback = new ShelterBattlePlayback(this, this.layout, this.battleBackground,
            this.battleHost, () => this.duelOpen);
        this.onClick(this.back, this.args!.backToHall);
        this.onClick(this.rules, () => {
            const i18n = GlobalI18n.instance;
            void GlobalUI.instance.openChild(this, RulesView, {
                title: i18n.t("shelter.rules"), message: i18n.t("shelter.ruleBody"),
            }).catch(() => {});
        });
        this.onClick(this.rank, () => this.openPanel(ShelterRankView));
        this.onClick(this.kill, () => this.openPanel(ShelterKillRewardView));
        this.onClick(this.summary, () => this.openPanel(ShelterSummaryView));
        this.onClick(this.choose, () => this.openPanel(ShelterTeamSelectView));
        this.onClick(this.shop, this.openShop);
        this.onClick(this.next, this.advance);
        this.guards.forEach((cell, i) => this.onClick(cell.node, () => this.prepare(i)));
        this.covers.forEach((cell, i) => this.onClick(cell.node, () => this.explore(i)));
        this.team.forEach((cell, i) => this.onClick(cell.node, () => this.medicine(0, i + 1)));
        this.onClick(this.supplies[0], () => this.tip("shelter.keys"));
        this.onClick(this.supplies[1], () => this.medicine(901602));
        this.onClick(this.supplies[2], () => this.medicine(901603));
        this.onClick(this.supplies[3], this.openShop);
        this.onEvent(ShelterEvent.Updated, this.render);
        this.onEvent(ShelterEvent.Settled, this.settled);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.schedule(this.countdown, 1);
        this.controller.setVisible(true);
        this.render();
    }

    public onClose(): void {
        this.unschedule(this.countdown);
        this.playback?.close();
        this.controller.setVisible(false);
    }

    private openPanel(view: typeof ShelterRankView | typeof ShelterKillRewardView
        | typeof ShelterSummaryView | typeof ShelterTeamSelectView): void {
        if (ShelterModel.instance.state) {
            void GlobalUI.instance.openChild(this, view).catch(() => {});
        }
    }

    private openShop(): void {
        if (ShelterModel.instance.state) {
            void GlobalUI.instance.openChild(this, ShelterShopView, { account: this.args!.account }).catch(() => {});
        }
    }

    private medicine(itemId: number, heroSlot?: number): void {
        if (!ShelterModel.instance.state?.teamLocked) {
            this.tip("shelter.choose");
            return;
        }
        void GlobalUI.instance.openChild(this, ShelterMedicineView, { itemId, heroSlot }).catch(() => {});
    }

    private tip(key: string): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }

    /** 四角仍有存活守军时，中心只展示锁定原因。 */
    private prepare(index: number): void {
        const state = ShelterModel.instance.state;
        if (!state || this.controller.busy || this.duelOpen) {
            return;
        }
        if (!state.teamLocked) {
            this.openPanel(ShelterTeamSelectView);
        } else if (index === 4 && Display.centerLocked(state)) {
            this.tip("shelter.center");
        } else if (state.bosses[index].hp) {
            this.duelOpen = true;
            void GlobalUI.instance.openChild(this, ShelterDuelView, {
                bossIndex: index + 1, onClose: () => { this.duelOpen = false; },
            }).catch(() => { this.duelOpen = false; });
        }
    }

    /** 翻开与领取分别提交，确认框打开期间换层或换轮时不操作新格。 */
    private explore(index: number): void {
        const state = ShelterModel.instance.state;
        if (!state || this.controller.busy) {
            return;
        }
        const grid = state.grids[index];
        const { gridX, gridY, eventId } = grid;
        if (!grid.unlocked) {
            this.tip("shelter.locked");
        } else if (!grid.flipped) {
            this.flipping = index;
            this.controller.flipGrid(gridX, gridY);
        } else if (!grid.collected && eventId === 105) {
            if (!state.inventory.find(item => item.itemId === 901601)?.quantity) {
                this.tip("shelter.noKey");
                return;
            }
            this.confirm(state, Display.eventKey(105), "shelter.keyNote", () => this.controller.collectGrid(gridX, gridY));
        } else if (!grid.collected && eventId !== 100 && eventId !== 108) {
            if (eventId >= 110 && eventId <= 114) {
                this.tip("shelter.encounter" + eventId);
            }
            this.controller.collectGrid(gridX, gridY);
        }
    }

    private advance(): void {
        const state = ShelterModel.instance.state;
        if (!state || this.controller.busy) {
            return;
        }
        if (state.grids.some(grid => !grid.collected)) {
            this.confirm(state, "shelter.next", "shelter.nextNote", () => this.controller.nextFloor());
        } else {
            this.controller.nextFloor();
        }
    }

    private confirm(state: ShelterState, title: string, message: string, accept: () => void): void {
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t(title), message: i18n.t(message),
            onConfirm: () => {
                const current = ShelterModel.instance.state;
                if (current?.roundId === state.roundId && current.currentFloor === state.currentFloor) {
                    accept();
                }
            },
        }).catch(() => {});
    }

    /** 普通资产由统一发奖通道反馈，专属物品和本轮加成在这里提示。 */
    private settled(receipt: ShelterActionReceipt): void {
        const i18n = GlobalI18n.instance;
        if (receipt.operation === "FLIP_GRID" && receipt.state.grids[this.flipping]?.eventId === 108) {
            this.tip("shelter.found");
        } else if (receipt.operation === "COLLECT_GRID") {
            if (receipt.buff) {
                GlobalUI.instance.toast(i18n.t("shelter.attr" + receipt.buff.attrId, Display.percent(receipt.buff.value)));
            } else if (receipt.specialItem) {
                const item = receipt.specialItem;
                const event = [104, 107, 115, 109][item.itemId - 901601];
                GlobalUI.instance.toast(i18n.t(Display.eventKey(event)) + " ×" + item.quantity);
            }
        }
    }

    private countdown(): void {
        const state = ShelterModel.instance.state;
        if (state) {
            this.timer.setKey("shelter.timer", Display.countdown(state.endsAtSeconds, GlobalClock.instance.nowSeconds() ?? 0));
        }
    }

    /** 守军、战队和商店数量一并更新，不沿用动画内的临时血量。 */
    private render(): void {
        const state = ShelterModel.instance.state;
        if (!state) {
            this.timer.setKey("shelter.loading");
            return;
        }
        this.floor.setKey("shelter.floor", state.currentFloor);
        this.best.setKey("shelter.best", state.maxClearedFloor);
        this.countdown();
        this.rewardDot.active = ShelterModel.instance.canClaim;
        this.offers.setKey("shelter.value", state.shop.filter(row => !row.purchased).length);
        this.choose.node.active = !state.teamLocked;
        const complete = state.bosses.every(unit => !unit.hp);
        this.cleared.active = complete && state.currentFloor === 200;
        this.next.node.active = complete && state.currentFloor < 200;
        this.centerLock.active = Display.centerLocked(state);
        this.guards.forEach((cell, i) => {
            const unit = state.bosses[i];
            cell.node.active = unit.hp > 0;
            if (unit.hp) {
                cell.show(unit, false, i === 4 && this.centerLock.active);
            }
        });
        this.team.forEach((cell, i) => {
            const unit = state.team[i];
            cell.node.active = !!unit;
            if (unit) {
                cell.show(unit, false, !unit.hp);
            }
        });
        this.amounts.forEach((amount, i) => {
            const stock = state.inventory.find(item => item.itemId === 901601 + i)!;
            amount.setKey("shelter.qty", stock.quantity);
            if (i === 1 || i === 2) {
                this.limits[i - 1].setKey("shelter.left", 5 - stock.usedInRound);
            }
        });
        this.paintTiles(state);
    }

    /** 未翻格不展示隐藏事件，已领格仅保留空地。 */
    private paintTiles(state: ShelterState): void {
        state.grids.forEach((grid, i) => {
            const cover = this.covers[i];
            const available = grid.unlocked && !grid.flipped;
            const pending = grid.flipped && !grid.collected;
            cover.spriteFrame = grid.flipped && !pending ? null : this.stones[grid.gridType || 1 + i % 3];
            cover.color = grid.unlocked ? Color.WHITE : new Color(115, 108, 139);
            this.locks[i].active = !grid.unlocked;
            this.icons[i].node.active = pending;
            if (pending) {
                this.icons[i].spriteFrame = this.events[grid.eventId - 101];
            }
            this.captions[i].node.active = available || pending;
            if (available || pending) {
                this.captions[i].setKey(available ? "shelter.flip" : Display.eventKey(grid.eventId));
            }
        });
    }
}
