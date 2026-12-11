/**
 * 许愿所双池转盘。盘口和余额读取权威模型，界面只负责池型选择、转动及结算展示。
 * 本页关闭时停止表现并归还尚未显示的回执，已发送的抽奖继续由控制器完成。
 */
import { PriceButton } from "../../common/ui/PriceButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type {
    BlessingDrawReceipt, BlessingLuckyRewardData, BlessingPoolState, BlessingPoolType, BlessingSlotData,
} from "../data/BlessingPoolData";
import { _decorator, AudioSource, Button, Color, Label, Node, Sprite, SpriteFrame, Tween, UITransform, tween } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { RulesView } from "../../common/ui/RulesView";
import { BlessingPoolController } from "../BlessingPoolController";
import { BlessingPoolModel } from "../BlessingPoolModel";
import {
    BLESSING_ADVANCED_COIN, BLESSING_ADVANCED_LEVEL, BLESSING_ADVANCED_POOL, BLESSING_LUCKY_CYCLE,
    BLESSING_NORMAL_COIN, BLESSING_NORMAL_POOL, BLESSING_NORMAL_TEN_VIP, BLESSING_REFRESH_DIAMONDS,
} from "../data/BlessingPoolData";
import { BlessingPoolEvent } from "../utils/BlessingPoolEvent";
import { BlessingRewardView } from "./BlessingRewardView";
import { BlessingShopView } from "./BlessingShopView";

const { ccclass, property } = _decorator;
const SELECTED_TAB = new Color(255, 248, 225);
const IDLE_TAB = new Color(199, 216, 236);
const EFFECT_FPS = 12;
const FORTUNE_BASE_INSET = 80;
const FORTUNE_CAPTION_GAP = 8;

const DIAMOND_ITEM = 900002;

@UIRegistry.view({
    id: "blessing-pool",
    prefab: "bundles/module/blessingpool/prefabs/BlessingPoolView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("BlessingPoolView")
export class BlessingPoolView extends BaseView<void> {
    @property(UITransform) panel: UITransform | null = null;
    @property(UITransform) backdrop: UITransform | null = null;
    @property(UIStateSwitch) wheels: UIStateSwitch | null = null;
    @property(Node) pointer: Node | null = null;
    @property([Node]) slots: Node[] = [];
    @property([Node]) hits: Node[] = [];
    @property([Node]) spentMarks: Node[] = [];
    @property([Button]) milestones: Button[] = [];
    @property([Sprite]) milestoneIcons: Sprite[] = [];
    @property([Label]) milestoneQuantities: Label[] = [];
    @property([Label]) milestoneThresholds: Label[] = [];
    @property([Node]) milestoneDots: Node[] = [];
    @property([Node]) milestoneChecks: Node[] = [];
    @property(SpriteFrame) normalMilestoneFrame: SpriteFrame | null = null;
    @property(SpriteFrame) advancedMilestoneFrame: SpriteFrame | null = null;
    @property(SpriteFrame) readyMilestoneFrame: SpriteFrame | null = null;
    @property(Sprite) luckyFill: Sprite | null = null;
    @property(Label) luckyAmount: Label | null = null;
    @property(Button) normalTab: Button | null = null;
    @property(Button) advancedTab: Button | null = null;
    @property(UITabGroup) poolTabs: UITabGroup | null = null;
    @property([Label]) tabLabels: Label[] = [];
    @property([Node]) tabDots: Node[] = [];
    @property([Node]) normalCoins: Node[] = [];
    @property([Node]) advancedCoins: Node[] = [];
    @property(Label) balance: Label | null = null;
    @property(Label) tenVip: Label | null = null;
    @property(PriceButton) refreshButton: PriceButton | null = null;
    @property(Label) refreshCountdown: Label | null = null;
    @property(CountdownLabel) freeRefreshClock: CountdownLabel | null = null;
    @property(PriceButton) drawOne: PriceButton | null = null;
    @property(PriceButton) drawTen: PriceButton | null = null;
    @property(Button) shopButton: Button | null = null;
    @property(Button) rulesButton: Button | null = null;
    @property(Button) backButton: Button | null = null;
    @property(UITransform) fortuneScene: UITransform | null = null;
    @property(Node) fortuneTeller: Node | null = null;
    @property(AudioSource) startAudio: AudioSource | null = null;
    @property(AudioSource) runAudio: AudioSource | null = null;
    @property(AudioSource) stopAudio: AudioSource | null = null;
    @property(Sprite) orb: Sprite | null = null;
    @property([SpriteFrame]) orbFrames: SpriteFrame[] = [];
    @property(Sprite) burst: Sprite | null = null;
    @property([SpriteFrame]) burstFrames: SpriteFrame[] = [];

    private poolType: BlessingPoolType = BLESSING_NORMAL_POOL;
    /** 保留画面实际所见的盘面，直到转盘高亮服务端指定位置。 */
    private displayed: BlessingPoolState | undefined;
    private activeDraw: BlessingDrawReceipt | null = null;
    private opened = false;
    private orbSeconds = 0;
    private burstSeconds = -1;

    /** 在预制体底部挂点复用原占卜师骨骼，循环播放 act。 */
    public onBind(): void {
        BattleSpineService.instance.mountNamedSpine(this.fortuneTeller!, "act", "act", { loop: true });
    }

    /** 绑定静态按钮和显示期订阅，首帧读取角色已有状态。 */
    public onOpen(): void {
        this.opened = true;
        this.poolType = BLESSING_NORMAL_POOL;
        this.displayed = undefined;
        this.orbSeconds = 0;
        this.burstSeconds = -1;
        this.pointer!.angle = 0;
        this.slots.forEach((slot, index) => {
            const item = slot.getComponent(BagItemView)!;
            this.onClick(item.button!, () => this.describe(this.displayed?.slots.find(row => row.slotIndex === index + 1)));
        });
        this.milestones.forEach((button, index) => this.onClick(button, () => this.selectMilestone(index)));
        const tabs = this.poolTabs!;
        tabs.select("normal", false);
        tabs.onLockedClick = this.showAdvancedLock;
        this.ownListener(tabs.onChange(key => this.selectPool(key === "normal" ? BLESSING_NORMAL_POOL : BLESSING_ADVANCED_POOL)));
        this.ownListener(() => {
            if (tabs.isValid) {
                tabs.onLockedClick = undefined;
            }
        });
        this.onClick(this.backButton!, this.close);
        this.onClick(this.shopButton!, () => {
            void GlobalUI.instance.openChild(this, BlessingShopView).catch(() => { /* 框架已反馈打开失败。 */ });
        });
        this.onClick(this.rulesButton!, () => {
            const i18n = GlobalI18n.instance;
            void GlobalUI.instance.openChild(this, RulesView, {
                title: i18n.t("blessing.rulesTitle"), message: i18n.t("blessing.rules"),
            })
                .catch(() => { /* 框架已反馈打开失败。 */ });
        });
        this.onEvent(BlessingPoolEvent.Drawn, this.spin);
        this.onEvent(BlessingPoolEvent.Updated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.renderPrices);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.tick()));
        const backdrop = this.backdrop!;
        const width = backdrop.width;
        const height = backdrop.height;
        const panel = this.panel!;
        const fortune = this.fortuneScene!;
        const teller = this.fortuneTeller!;
        const tellerDirection = Math.sign(teller.scale.x);
        const caption = this.tenVip!.getComponent(UITransform)!;
        const artTop = caption.node.position.y - caption.height / 2 - FORTUNE_CAPTION_GAP;
        this.bindPanelScale(panel, 1, 1, visible => {
            const scale = Math.max(visible.width / width, visible.height / height);
            backdrop.node.setScale(scale, scale, 1);
            // 桌面保持满宽并伸入底栏。短屏压缩布景高度，同时保持立绘比例。
            const bottom = (FORTUNE_BASE_INSET - visible.height / 2) / panel.node.scale.x;
            const artScale = Math.min(1, (artTop - bottom) / fortune.height);
            fortune.node.setPosition(0, bottom, 0);
            fortune.node.setScale(1, artScale, 1);
            teller.setScale(tellerDirection * teller.scale.y * artScale, teller.scale.y, 1);
        });
        teller.active = true;
        this.burst!.node.active = false;
        this.schedule(this.tick, 1);
        BlessingPoolController.instance.setPoolVisible(true);
        this.render();
    }

    /** 释放页面动画、音源、计时与未揭晓的抽奖回执。 */
    public onClose(): void {
        this.opened = false;
        this.unschedule(this.tick);
        this.freeRefreshClock?.stop();
        Tween.stopAllByTarget(this.pointer!);
        this.hits.forEach(hit => { hit.active = false; });
        this.fortuneTeller!.active = false;
        this.startAudio!.stop();
        this.runAudio!.stop();
        this.stopAudio!.stop();
        const controller = BlessingPoolController.instance;
        if (this.activeDraw) {
            controller.dismissDraw(this.activeDraw.rewardNotice);
        }
        this.activeDraw = null;
        this.displayed = undefined;
        controller.setPoolVisible(false);
    }

    /** 仅控制表现。5度每秒待机自转，水晶球与停轮光效沿原图帧序播放。 */
    protected update(dt: number): void {
        if (!this.opened) {
            return;
        }
        if (!this.activeDraw) {
            this.pointer!.angle = (this.pointer!.angle - 5 * dt) % 360;
        }
        this.orbSeconds = (this.orbSeconds + dt) % (this.orbFrames.length / EFFECT_FPS);
        this.orb!.spriteFrame = this.orbFrames[Math.floor(this.orbSeconds * EFFECT_FPS)];
        if (this.burstSeconds >= 0) {
            this.burstSeconds += dt;
            const frame = this.burstFrames[Math.floor(this.burstSeconds * EFFECT_FPS)];
            if (frame) {
                this.burst!.spriteFrame = frame;
            } else {
                this.burst!.node.active = false;
                this.burstSeconds = -1;
            }
        }
    }

    /** 切换同一页面的已解锁池型。 */
    private selectPool(poolType: BlessingPoolType): void {
        this.poolType = poolType;
        this.render();
    }

    /** 等级不足时保留当前盘面，并反馈高级池条件。 */
    private readonly showAdvancedLock = (): void => {
        GlobalUI.instance.toast(GlobalI18n.instance.t("blessing.advancedLock", BLESSING_ADVANCED_LEVEL));
    };

    /** 刷新静态格位及里程碑，转动期间保留用户抽奖时可见的盘面。 */
    private render(): void {
        const normal = this.poolType === BLESSING_NORMAL_POOL;
        this.wheels!.setState(normal ? "normal" : "advanced");
        this.tabLabels[0].color = normal ? SELECTED_TAB : IDLE_TAB;
        this.tabLabels[1].color = normal ? IDLE_TAB : SELECTED_TAB;
        this.normalCoins.forEach(icon => { icon.active = normal; });
        this.advancedCoins.forEach(icon => { icon.active = !normal; });
        const controller = BlessingPoolController.instance;
        this.poolTabs!.setLocked("advanced", controller.roleLevel < BLESSING_ADVANCED_LEVEL);
        this.tenVip!.node.active = normal && controller.vipLevel < BLESSING_NORMAL_TEN_VIP;
        const state = BlessingPoolModel.instance.pool(this.poolType);
        const canInteract = !controller.busy && !this.activeDraw;
        const redraw = !this.activeDraw && this.displayed !== state;
        if (redraw) {
            this.displayed = state;
        }
        this.slots.forEach((slot, index) => {
            const row = this.displayed?.slots.find(entry => entry.slotIndex === index + 1);
            const item = slot.getComponent(BagItemView)!;
            slot.active = !!row;
            if (redraw) {
                item.show(row ?? null, false, row && BagItemCatalog.face(row.itemId, row.quantity));
                const spent = !!row && row.gainLimit > 0 && row.drawnCount >= row.gainLimit;
                for (const part of [item.frame, item.icon, item.shardIcon, item.shardCorner]) {
                    part!.getComponent(Sprite)!.grayscale = spent;
                }
                this.spentMarks[index].active = spent;
            }
            item.button!.interactable = !!row && canInteract;
        });
        this.luckyAmount!.string = state ? `${state.luckyValue}/${BLESSING_LUCKY_CYCLE}` : `—/${BLESSING_LUCKY_CYCLE}`;
        this.luckyFill!.fillRange = Math.min(1, (state?.luckyValue ?? 0) / BLESSING_LUCKY_CYCLE);
        this.milestones.forEach((button, index) => {
            this.renderMilestone(index, state, state?.luckyRewards[index]);
            button.interactable = !!state && canInteract;
        });
        this.normalTab!.interactable = canInteract;
        this.advancedTab!.interactable = this.normalTab!.interactable;
        this.shopButton!.interactable = canInteract;
        this.rulesButton!.interactable = canInteract;
        this.renderPrices();
    }

    /** 根据真实达标与已领状态渲染可领原图、红点、勾选以及奖励图标。 */
    private renderMilestone(index: number, state?: BlessingPoolState, reward?: BlessingLuckyRewardData): void {
        const claimed = !!reward && !!state?.claimedLuckyIds.includes(reward.rewardId);
        const ready = !!reward && !!state && !claimed && state.luckyValue >= reward.threshold;
        const item = reward?.items[0];
        const icon = this.milestoneIcons[index];
        const face = item && BagItemCatalog.face(item.itemId, item.quantity);
        GlobalRes.setSprite(icon.node, face ? [face.icon, face.fallback] : null);
        icon.grayscale = claimed;
        this.milestoneQuantities[index].string = item ? String(item.quantity) : "";
        this.milestoneThresholds[index].string = reward ? String(reward.threshold) : ["100", "300", "500", "700", "1000"][index];
        this.milestoneDots[index].active = ready;
        this.milestoneChecks[index].active = claimed;
        const frame = this.milestones[index].node.getComponent(Sprite)!;
        frame.grayscale = claimed;
        frame.spriteFrame = ready ? this.readyMilestoneFrame
            : (this.poolType === BLESSING_NORMAL_POOL ? this.normalMilestoneFrame : this.advancedMilestoneFrame);
    }

    /** 按池型显示真实代币、单抽和十连报价，控制器继续判定抽奖资格。 */
    private renderPrices(): void {
        const controller = BlessingPoolController.instance;
        const normal = this.poolType === BLESSING_NORMAL_POOL;
        const itemId = normal ? BLESSING_NORMAL_COIN : BLESSING_ADVANCED_COIN;
        const balance = controller.balance(itemId);
        this.balance!.string = String(balance);
        const disabled = !BlessingPoolModel.instance.pool(this.poolType) || controller.busy || !!this.activeDraw;
        const tenAmount = normal ? 8 : 10;
        this.drawOne!.configure({ kind: "currency", itemId, amount: 1, affordable: balance >= 1, disabled },
            () => this.draw(this.poolType, 1));
        this.drawTen!.configure({ kind: "currency", itemId, amount: tenAmount, affordable: balance >= tenAmount, disabled },
            () => this.draw(this.poolType, 10));
        this.tick();
    }

    /** 用同步服务端时钟更新免费刷新按钮与两个开放池的红点。 */
    private tick(): void {
        const now = GlobalClock.instance.nowSeconds();
        const remaining = this.secondsUntilFree(now);
        const disabled = BlessingPoolController.instance.busy || !!this.activeDraw;
        if (remaining !== null && remaining > 0) {
            const target = BlessingPoolModel.instance.pool(this.poolType)!.nextFreeAt;
            this.freeRefreshClock!.startUntil(target);
            const cost = BLESSING_REFRESH_DIAMONDS;
            this.refreshButton!.configure({ kind: "currency", itemId: DIAMOND_ITEM, amount: cost, disabled,
                affordable: BlessingPoolController.instance.diamonds >= cost,
                amountText: GlobalI18n.instance.t("blessing.paidRefresh", cost),
            }, this.refreshPool);
        } else {
            this.freeRefreshClock!.stop();
            this.refreshCountdown!.string = remaining === null ? "--:--:--" : "";
            this.refreshButton!.configure({ kind: "free", textKey: remaining === null ? "blessing.refresh" : "blessing.freeRefresh",
                disabled: remaining === null || disabled,
            }, this.refreshPool);
        }
        const normal = BlessingPoolModel.instance.pool(BLESSING_NORMAL_POOL);
        const advanced = BlessingPoolModel.instance.pool(BLESSING_ADVANCED_POOL);
        [normal, advanced].forEach((pool, index) => {
            this.tabDots[index].active = !!pool && (pool.nextFreeAt === 0
                || (now !== null && pool.nextFreeAt <= now)
                || pool.luckyRewards.some(row => pool.luckyValue >= row.threshold && !pool.claimedLuckyIds.includes(row.rewardId)));
        });
    }

    /** 使用同一服务器时间判断报价，失去时间基准时等重新同步再提交。 */
    private readonly refreshPool = (): void => {
        if (this.secondsUntilFree(GlobalClock.instance.nowSeconds()) !== null) {
            BlessingPoolController.instance.refreshPool(this.poolType);
        }
    };

    /** 已知立即可用返回0，冷却中返回剩余秒数，未知报价返回null。 */
    private secondsUntilFree(now: number | null): number | null {
        const state = BlessingPoolModel.instance.pool(this.poolType);
        if (state?.nextFreeAt === 0) {
            return 0;
        }
        return state && now !== null ? Math.max(0, state.nextFreeAt - now) : null;
    }

    /** 达标时直接领奖，其余状态可查看该档奖品说明。 */
    private selectMilestone(index: number): void {
        const state = BlessingPoolModel.instance.pool(this.poolType);
        const reward = state?.luckyRewards[index];
        if (!state || !reward || this.activeDraw) {
            return;
        }
        if (!state.claimedLuckyIds.includes(reward.rewardId) && state.luckyValue >= reward.threshold) {
            BlessingPoolController.instance.claimLucky(reward.rewardId);
        } else {
            this.describe(reward.items[0]);
        }
    }

    /** 复用背包只读说明，可查看盘面或幸运档的物品。 */
    private describe(item?: Pick<BlessingSlotData, "itemId" | "quantity">): void {
        if (item && !this.activeDraw && !BlessingPoolController.instance.busy) {
            void GlobalUI.instance.openChild(this, BagInfoView, {
                source: "description", face: BagItemCatalog.face(item.itemId, item.quantity),
            }).catch(() => { /* 框架已反馈打开失败。 */ });
        }
    }

    /** 抽奖开始音只在同池请求被控制器接纳后播放。 */
    private draw(poolType: BlessingPoolType, count: 1 | 10): boolean {
        const started = BlessingPoolController.instance.draw(poolType, count);
        if (started) {
            AudioPreferences.playEffect(this.startAudio!);
        }
        return started;
    }

    /** 按原版1.5、0.65、1秒分段转动，顺时针精确停在首次命中格。 */
    private spin(receipt: BlessingDrawReceipt): void {
        this.activeDraw = receipt;
        this.render();
        const pointer = this.pointer!;
        const from = ((pointer.angle % 360) + 360) % 360;
        const target = -(receipt.firstHitSlot - 1) * 45;
        const first = -8 * 360;
        const last = first - 8 * 360 + target;
        pointer.angle = from;
        AudioPreferences.playEffect(this.runAudio!);
        tween(pointer)
            .to(1.5, { angle: first }, { easing: "cubicIn" })
            .to(0.65, { angle: last + 180 })
            .to(1, { angle: last }, { easing: "cubicOut" })
            .call(() => this.highlight(receipt))
            .start();
    }

    /** 停靠后先揭晓命中格，再交付实际到账的结算窗口。 */
    private highlight(receipt: BlessingDrawReceipt): void {
        if (!this.opened || this.activeDraw !== receipt) {
            return;
        }
        const hit = this.hits[receipt.firstHitSlot - 1];
        this.pointer!.angle = (this.pointer!.angle % 360 + 360) % 360;
        this.runAudio!.stop();
        AudioPreferences.playEffect(this.stopAudio!);
        hit.active = true;
        this.burstSeconds = 0;
        this.burst!.spriteFrame = this.burstFrames[0];
        this.burst!.node.active = true;
        tween(this.pointer!)
            .delay(1)
            .call(() => {
                if (this.opened && this.activeDraw === receipt) {
                    hit.active = false;
                    void this.openResult(receipt);
                }
            })
            .start();
    }

    /** 结算成功接管回执，关窗或加载失败时交还通用奖励展示。 */
    private async openResult(receipt: BlessingDrawReceipt): Promise<void> {
        const controller = BlessingPoolController.instance;
        try {
            await GlobalUI.instance.openChild(this, BlessingRewardView, {
                notice: receipt.rewardNotice,
                repeat: () => this.opened && this.draw(receipt.pool.poolType, receipt.drawCount),
            });
            controller.finishDraw(receipt.rewardNotice);
        } catch {
            controller.dismissDraw(receipt.rewardNotice);
        } finally {
            if (this.opened && this.activeDraw === receipt) {
                this.activeDraw = null;
                this.render();
            }
        }
    }
}
