/** 召唤法阵页面。展示各池、余额和冷却，确认消耗后由英雄控制器提交。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { PriceButton } from "../../common/ui/PriceButton";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { HeroRosterController } from "../HeroRosterController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { FirstSummonUtils } from "../utils/FirstSummonUtils";
import type { SummonCount, SummonPool } from "../data/FirstSummonData";
import { HeroPrayerController } from "../HeroPrayerController";
import { HeroPrayerEvent } from "../utils/HeroPrayerEvent";
import { SummonInfoView } from "./SummonInfoView";
import { RewardEvent } from "../../reward/utils/RewardEvent";

const { ccclass, property } = _decorator;
/** 预制体上的排列顺序，先三个池，再分单次和十次。 */
const actions: readonly { pool: SummonPool; count: SummonCount }[] = [
    { pool: "NORMAL", count: 1 }, { pool: "NORMAL", count: 10 },
    { pool: "FRIENDSHIP", count: 1 }, { pool: "FRIENDSHIP", count: 10 },
    { pool: "ADVANCED", count: 1 }, { pool: "ADVANCED", count: 10 },
];

@UIRegistry.view({
    id: "first-summon",
    prefab: "bundles/module/hero/prefabs/FirstSummonView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("FirstSummonView")
export class FirstSummonView extends BaseView<{ openAdvice: (owner: BaseView) => void; openPrayer: (owner: BaseView) => void }> {
    /** 预制体面板尺寸，用于统一等比适配。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 返回主城地图，已发出的请求仍由账号层接收结果。 */
    @property(Button) closeButton: Button | null = null;
    /** 显示基础单抽的免费冷却。 */
    @property(Label) stateLabel: Label | null = null;
    /** 显示统一背包Model已同步的积分余量。 */
    @property(Label) pointsLabel: Label | null = null;
    /** 六个抽取按钮，顺序与 actions 相同。 */
    @property([PriceButton]) drawPrices: PriceButton[] = [];
    /** 基础、友情、高级三栏实时余额。 */
    @property([Label]) poolBalances: Label[] = [];
    /** 高级单抽免费时间。 */
    @property(Label) advancedFreeLabel: Label | null = null;
    /** 右上方显示积分使用比例。 */
    @property(Sprite) pointsFill: Sprite | null = null;
    /** 积分兑换提醒的可选定位节点，保留原尺寸与偏移。 */
    @property(Node) pointsDotAnchor: Node | null = null;
    /** 查看积分条件及领取。 */
    @property(Button) pointsButton: Button | null = null;
    /** 查看真实召唤概率。 */
    @property(Button) infoButton: Button | null = null;
    /** 查看原版推荐阵容。 */
    @property(Button) recommendButton: Button | null = null;
    /** 查看祈愿卡条件。 */
    @property(Button) prayerButton: Button | null = null;
    /** 高级十连钻石折扣。 */
    @property(Node) discountBadge: Node | null = null;
    /** 正式服素材的看板人物挂点。 */
    @property(Node) portraitHost: Node | null = null;
    /** 原召唤地图背景，按可见尺寸做等比覆盖。 */
    @property(Sprite) background: Sprite | null = null;
    /** 默认使用应用的英雄控制器，将召唤点击交给它。 */
    private controller = HeroRosterController.instance;
    /** 默认读取应用的英雄名册，显示服务器同步的免费资格。 */
    private roster = HeroRosterModel.instance;
    /** 与控制器读取同一份背包快照，显示召唤券和积分。 */
    private bag = BagModel.instance;
    /** 页面可见期间允许确认回调提交。 */
    private isSummonShown = false;

    /** 为隔离预览绑定当前角色的召唤控制器、名册和背包。 */
    public configure(controller: HeroRosterController, roster: HeroRosterModel, bag = BagModel.instance): void {
        this.controller = controller;
        this.roster = roster;
        this.bag = bag;
    }

    /** 校验静态布局并登记关闭、点击及可见区域监听。 */
    public onBind(): void {
        if (!this.panel || !this.closeButton || !this.stateLabel || !this.pointsLabel
            || this.drawPrices.length !== actions.length || this.poolBalances.length !== 3) {
            throw new Error("召唤预制体按钮、价格或余额绑定不完整");
        }
        this.bindOptionalClick(this.closeButton, () => this.close());
        this.bindOptionalClick(this.infoButton, () => SummonInfoView.openFor(this));
        this.bindOptionalClick(this.recommendButton, () => this.args!.openAdvice(this));
        this.bindOptionalClick(this.prayerButton, () => this.args!.openPrayer(this));
        this.bindOptionalClick(this.pointsButton, () => this.openPointExchange());
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fitSummonLayout()));
        if (this.portraitHost) {
            BattleSpineService.instance.mountNamedSpine(this.portraitHost, "act", "act", { loop: true });
        }
    }

    /** 监听兑换红点和统一状态，按服务器时钟刷新两个免费单抽。 */
    public onOpen(): void {
        this.isSummonShown = true;
        this.onEvent(HeroRosterEvent.Updated, this.render);
        this.onEvent(HeroRosterEvent.SummonProgress, this.render);
        this.onEvent(BagEvent.BagUpdate, this.render);
        if (this.prayerButton) {
            const prayer = HeroPrayerController.instance;
            const dot = new RedDotBinding(this.prayerButton.node);
            const refresh = () => dot.setVisible(prayer.model.ready);
            this.onEvent(HeroPrayerEvent.Changed, refresh);
            this.onEvent(BagEvent.BagUpdate, () => {
                if (this.bag.quantity(900303) !== prayer.model.state?.points) {
                    prayer.status();
                }
            });
            prayer.enter();
            this.ownListener(() => {
                dot.dispose();
                prayer.leave();
            });
        }
        if (this.pointsDotAnchor) {
            const binding = RedDotBinding.atAnchor(this.pointsDotAnchor, GameRedDotKey.SUMMON_POINTS);
            this.ownListener(() => binding.dispose());
        }
        this.ownListener(GlobalEvent.instance.on(RewardEvent.SummonRepeat, this, selection => {
            if (this.isSummonShown) {
                this.draw(selection);
            }
        }));
        this.schedule(this.render, 1);
        this.ownListener(() => this.unschedule(this.render));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.render();
    }

    /** 关页后作废未处理的窗口操作。 */
    public onClose(): void {
        this.isSummonShown = false;
        this.stateLabel?.node.getComponent(CountdownLabel)?.stop();
        this.advancedFreeLabel?.node.getComponent(CountdownLabel)?.stop();
    }

    /** 按钮监听随当前页面释放。 */
    private bindOptionalClick(button: Button | null, action: () => void): void {
        if (button) {
            this.onClick(button, action);
        }
    }

    /** 保留顶栏和底栏的空间，按实际可见宽高等比缩放三个召唤池。 */
    private fitSummonLayout(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const contentHeight = Math.max(1, box.height - 210);
        const scale = Math.min(1, box.width * 0.96 / panel.width, contentHeight / panel.height);
        panel.node.setScale(scale, scale, 1);
        const original = this.background?.spriteFrame?.originalSize;
        const background = this.background?.node.getComponent(UITransform);
        if (original && background && original.width > 0 && original.height > 0) {
            const cover = Math.max(box.width / original.width, box.height / original.height);
            background.setContentSize(original.width * cover, original.height * cover);
        }
    }

    /** 按可用券和免费资格更新消耗、积分、余额及六个按钮。 */
    private render(): void {
        HeroPrayerController.instance.tick();
        const { normalFreeAtSeconds, summonDetails: details } = this.roster.snapshot;
        const busy = this.controller.summoning;
        const i18n = GlobalI18n.instance;
        const compact = LocalizedNumberUtils.formatCompact;
        this.showCooldown(this.stateLabel!, normalFreeAtSeconds);
        this.showCooldown(this.advancedFreeLabel, details?.advancedFreeAtSeconds);
        for (const [index, action] of actions.entries()) {
            const quote = this.controller.quote(action.pool, action.count);
            const draw = () => { if (this.isSummonShown) this.draw(action); };
            const price = this.drawPrices[index];
            if (!quote) {
                price.configure({ kind: "done", textKey: "heroSummon.unavailable" });
            } else if (quote.free) {
                price.configure({ kind: "free", disabled: busy }, draw);
            } else {
                const amount = quote.items || quote.diamonds;
                const itemId = quote.items ? quote.itemId : 900002;
                const amountText = quote.items && quote.diamonds
                    ? i18n.t("heroSummon.splitQuote", compact(quote.items), compact(quote.diamonds)) : compact(amount);
                price.configure({ kind: "currency", itemId, amount, amountText, disabled: busy,
                    affordable: this.bag.quantity(itemId) >= amount && this.bag.quantity(900002) >= quote.diamonds }, draw);
            }
        }
        const pools = ["NORMAL", "FRIENDSHIP", "ADVANCED"] as const;
        pools.forEach((pool, index) => {
            this.poolBalances[index].string = compact(this.bag.quantity(FirstSummonUtils.cost(pool, 1).item_type));
        });
        const points = this.bag.quantity(FirstSummonUtils.POINT_ITEM_ID);
        const required = details?.pointsCost ?? FirstSummonUtils.cost("POINTS", 1).item_num;
        this.pointsLabel!.string = `${points}/${required}`;
        if (this.pointsFill) {
            this.pointsFill.fillRange = Math.min(1, points / required);
        }
        if (this.discountBadge) {
            const discount = Number(FirstSummonUtils.system("adv_summon_discount_show"));
            this.discountBadge.active = discount > 0 && discount < 100;
        }
    }

    /** 用名册的绝对到期秒绘制，初次免费和未校准时钟各自使用原资格语义。 */
    private showCooldown(label: Label | null, target?: number | null): void {
        if (!label) {
            return;
        }
        const countdown = label.node.getComponent(CountdownLabel)!;
        const now = GlobalClock.instance.nowSeconds();
        if (target && now !== null && target > now) {
            countdown.startUntil(target, { formatKey: "heroSummon.freeCountdown", expiredKey: "heroSummon.freeNow" });
        } else {
            countdown.stop();
            const free = target === 0 || (target != null && now !== null && target <= now);
            label.string = free ? GlobalI18n.instance.t("heroSummon.freeNow") : "";
        }
    }

    /** 部分高级券不足时显示混合用量，确认后只允许该次报价以内的钻石消耗。 */
    private draw({ pool, count }: { pool: SummonPool; count: SummonCount }): void {
        const quote = this.controller.quote(pool, count);
        if (quote?.items && quote.diamonds) {
            this.confirm(GlobalI18n.instance.t("heroSummon.advancedTitle"),
                GlobalI18n.instance.t("heroSummon.confirmMixed", quote.items, quote.diamonds),
                () => this.controller.summon(pool, count, quote.diamonds));
            return;
        }
        this.controller.summon(pool, count, quote?.diamonds);
    }

    /** 显示真实积分和区服资格，满足门槛才提供领取确认。 */
    private openPointExchange(): void {
        const state = this.roster.snapshot.summonDetails;
        const required = state?.pointsCost ?? FirstSummonUtils.cost("POINTS", 1).item_num;
        const points = this.bag.quantity(FirstSummonUtils.POINT_ITEM_ID);
        const i18n = GlobalI18n.instance;
        const title = i18n.t("heroSummon.pointsTitle");
        const message = i18n.t("heroSummon.pointsMessage", points, required);
        if (!state?.pointsExchangeAvailable || points < required) {
            const condition = state?.pointsExchangeAvailable ? i18n.t("heroSummon.pointsMissing")
                : i18n.t("heroSummon.rechargeRequired") + (state?.pointRechargeRequired ? ` (${state.pointRechargeRequired})` : "");
            this.confirm(title, `${message}\n${condition}`);
            return;
        }
        this.confirm(title, message, () => this.controller.summon("POINTS", 1));
    }

    /** 确认框归本页，返回或换号后不会再提交。 */
    private confirm(title: string, message: string, action?: () => void): void {
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title, message, showCancel: !!action,
            onConfirm: () => {
                if (this.isSummonShown) {
                    action?.();
                }
            },
        }).catch(() => { /* GlobalUI 统一报告开窗失败。 */ });
    }
}
