/** 主城独立七日目标页。仅保留日期和页签选择，领取与计时边界由控制器负责。 */
import { _decorator, instantiate, Label, Node, Prefab, Sprite, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalTimeUtils } from "../../../kernel/core/GlobalTimeUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import type { RewardStripItemData } from "../../common/data/CommonComponentData";
import { CurrencyBar } from "../../common/ui/CurrencyBar";
import type { SevenDayTargetState, SevenDayTargetTaskData, SevenDayTargetViewArgs } from "../data/SevenDayTargetData";
import { SevenDayTargetController } from "../SevenDayTargetController";
import { SevenDayTargetEvent } from "../utils/SevenDayTargetEvent";
import { SevenDayTargetUtils } from "../utils/SevenDayTargetUtils";
import { SevenDayTargetBoxView } from "./SevenDayTargetBoxView";
import { SevenDayTargetCell } from "./SevenDayTargetCell";

const { ccclass, property } = _decorator;
const ORDER = { CLAIMABLE: 0, LOCKED: 1, CLAIMED: 2 };
const DAY_SECONDS = 86400;

@UIRegistry.view({
    id: "sevenDayTarget",
    prefab: "bundles/module/commerce/prefabs/SevenDayTargetView",
    layer: UILayer.Popup,
    hostId: "remake-feature",
    cache: false,
    allowMultiple: false,
    openFailedKey: "commerce.feedback.openFailed",
})
@ccclass("SevenDayTargetView")
export class SevenDayTargetView extends BaseView<SevenDayTargetViewArgs> {
    @property(UITransform) private background!: UITransform;
    @property(UITransform) private stage!: UITransform;
    @property(Node) private header!: Node;
    @property(Node) private mascot!: Node;
    @property(Node) private walletHost!: Node;
    @property(Prefab) private walletPrefab!: Prefab;
    @property(Node) private backButton!: Node;
    @property(UITabGroup) private days!: UITabGroup;
    @property([I18nText]) private dayLabels: I18nText[] = [];
    @property([Sprite]) private dayIcons: Sprite[] = [];
    @property(I18nText) private remaining!: I18nText;
    @property(Label) private score!: Label;
    @property(Sprite) private scoreFill!: Sprite;
    @property([Node]) private boxes: Node[] = [];
    @property([Label]) private requirements: Label[] = [];
    @property(UITabGroup) private tabs!: UITabGroup;
    @property([Label]) private tabTitles: Label[] = [];
    @property(SuperScroll) private tasks!: SuperScroll;
    private readonly controller = SevenDayTargetController.instance;

    /** 首次定位当日，后续状态同步保留玩家正在查看的页签和滚动位置。 */
    public onOpen(args: SevenDayTargetViewArgs): void {
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, this.layout));
        this.onClick(this.backButton, this.close);
        this.boxes.forEach((box, index) => this.onClick(box, () => this.openBox(index)));
        this.bindScroll(this.tasks, this.renderTask);
        this.days.onLockedClick = key => GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.sevenTarget.future", key));
        this.ownListener(this.days.onChange(() => {
            this.tabs.select("1", false);
            this.changeTab();
        }));
        this.ownListener(this.tabs.onChange(this.changeTab));
        this.ownListener(GlobalI18n.instance.subscribe(this.render));
        this.onEvent(SevenDayTargetEvent.Changed, this.render);
        BattleSpineService.instance.mountNamedSpine(this.mascot, "10310007", "stand");
        const wallet = instantiate(this.walletPrefab);
        wallet.parent = this.walletHost;
        const bar = wallet.getComponent(CurrencyBar)!;
        bar.bindAccount(args.account);
        bar.configure([{ itemId: 900001 }, { itemId: 900002, showAdd: true, onAdd: args.openRecharge }]);
        this.days.select(String(this.controller.model.snapshot?.currentDay), false);
        this.schedule(this.tick, 1);
        this.render();
    }

    public onClose(): void {
        this.unschedule(this.tick);
        this.days.onLockedClick = undefined;
    }

    /** 保留下方真实主城导航的点击区域，纵向富余空间全部交给任务列表。 */
    private readonly layout = (): void => {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const navigation = this.args!.bottomNavigationHeight();
        const height = visible.height - navigation;
        const scale = Math.min(visible.width / 640, height / 1055);
        const position = this.node.position;
        this.node.getComponent(UITransform)!.setContentSize(visible.width, height);
        this.node.setPosition(position.x, position.y + navigation * this.node.scale.y / 2, position.z);
        this.background.setContentSize(visible.width, visible.height);
        this.background.node.setPosition(0, -navigation / 2, 0);
        this.stage.setContentSize(640, height / scale);
        this.stage.node.setScale(scale, scale, 1);
        this.header.setPosition(0, height / (2 * scale), 0);
    };

    /** 断线会清除时钟，重连校时前不把暂时缺少的服务器时间当成活动结束。 */
    private readonly tick = (): SevenDayTargetState | undefined => {
        const { model, nowSeconds } = this.controller;
        if (!nowSeconds && model.snapshot) {
            return;
        }
        const state = model.availableAt(nowSeconds);
        if (!state) {
            this.close();
            if (model.snapshot) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("commerce.sevenTarget.ended"));
            }
            return;
        }
        const left = state.endsAtSeconds - nowSeconds;
        this.remaining.setKey("commerce.sevenTarget.remaining", Math.floor(left / DAY_SECONDS),
            GlobalTimeUtils.formatHoursMinutesSeconds(left % DAY_SECONDS));
        return state;
    };

    private readonly changeTab = (): void => {
        this.render();
        this.tasks.scrollToTop(0);
    };

    /** 日期仅从服务端解锁，四个签的标题、红点均取当天对应的任务。 */
    private readonly render = (): void => {
        const state = this.tick();
        if (!state) {
            return;
        }
        this.days.tabs.forEach((entry, index) => {
            const locked = index >= state.currentDay;
            this.days.setLocked(entry.key, locked);
            this.dayLabels[index].setKey("commerce.retention.login.day", index + 1);
            const face = BagItemCatalog.face(state.icons[index], 1);
            const icon = this.dayIcons[index];
            GlobalRes.setSprite(icon.node, [face.icon, face.fallback]);
            icon.grayscale = locked;
            entry.redDotAnchor!.active = state.dayRedDots[index];
        });
        this.renderBoxes(state);
        const tasks = state.tasks.filter(task => task.day === Number(this.days.selectedKey));
        this.tabs.tabs.forEach((entry, index) => {
            const rows = tasks.filter(task => task.tab === Number(entry.key));
            this.tabTitles[index].string = SevenDayTargetUtils.title(rows[0]);
            entry.redDotAnchor!.active = SevenDayTargetUtils.tabRed(rows);
            if (entry.key === this.tabs.selectedKey) {
                rows.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.taskId - b.taskId);
                this.tasks.list.setData(rows);
            }
        });
    };

    /** 进度以最后一只宝箱为满格，积分继续显示真实分数。 */
    private renderBoxes(state: SevenDayTargetState): void {
        this.score.string = String(state.score);
        this.scoreFill.fillRange = Math.min(1, state.score / state.boxes[state.boxes.length - 1].requiredScore);
        state.boxes.forEach((box, index) => {
            const node = this.boxes[index];
            const ready = box.state === "CLAIMABLE";
            this.requirements[index].string = String(box.requiredScore);
            node.getChildByName("Highlight")!.active = ready;
            node.getChildByName("ClaimDot")!.active = ready;
            node.getChildByName("Closed")!.active = box.state === "LOCKED";
            node.getChildByName("Opened")!.active = box.state !== "LOCKED";
            node.getChildByName("Claimed")!.active = box.state === "CLAIMED";
        });
    }

    private openBox(index: number): void {
        const box = this.controller.model.availableAt(this.controller.nowSeconds)?.boxes[index];
        if (!box) {
            return;
        }
        if (box.state === "CLAIMABLE") {
            this.controller.claimBox(box);
        } else {
            void GlobalUI.instance.openChild(this, SevenDayTargetBoxView, {
                box, openItemInfo: this.args!.openItemInfo,
            }).catch(() => {});
        }
    }

    /** 保留任务原始引用，旧格子点击的有效性由 Controller 按当前快照判断。 */
    private readonly renderTask = (node: Node, task: SevenDayTargetTaskData): void => {
        node.getComponent(SevenDayTargetCell)!.show(task, this.controller.busy, () => {
            if (task.state === "CLAIMABLE") {
                this.controller.claimTask(task);
            } else if (task.kind === 2) {
                this.args!.openRecharge();
            } else {
                this.args!.openTask(task);
            }
        }, this.inspect);
    };

    private readonly inspect = ({ itemId, quantity }: RewardStripItemData): void => {
        this.args!.openItemInfo(this, itemId, quantity);
    };
}
