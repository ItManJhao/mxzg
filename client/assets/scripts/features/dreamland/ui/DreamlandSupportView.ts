/** 梦境好友支援窗口。按两个页签展示权威的借用、派遣和自有英雄状态，操作交给 DreamlandController。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { DreamlandSupportRow } from "../data/DreamlandViewData";
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { DreamlandAssistanceData } from "../../../game/protocol/Protocol";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { DreamlandController } from "../DreamlandController";
import { DreamlandModel } from "../DreamlandModel";
import { DreamlandSupportCell } from "./DreamlandSupportCell";
import { DreamlandEvent } from "../utils/DreamlandEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dreamland-support",
    prefab: "bundles/module/dreamland/prefabs/DreamlandSupportView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DreamlandSupportView")
export class DreamlandSupportView extends BaseView {
    /** 参与安全视口等比适配的窗口主体。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭支援，返回下方保持原状的梦境主页。 */
    @property(Button) private closeButton: Button | null = null;
    /** 第一个按钮展示可借用的好友，第二个按钮展示本日派遣。 */
    @property([Button]) private tabButtons: Button[] = [];
    /** 原页签底图，按选中和未选中顺序绑定。 */
    @property([SpriteFrame]) private tabFrames: SpriteFrame[] = [];
    /** 支援页签的点击和选中由通用组件管理。 */
    @property(UITabGroup) private tabs!: UITabGroup;
    /** 我的支援当天尚未派遣时显示的提醒。 */
    @property(Node) private dispatchDot: Node | null = null;
    /** 当前页签的英雄卡列表；布局由预制体控制。 */
    @property(SuperScroll) private rows: SuperScroll | null = null;
    /** 固定的当前选择卡片嵌套预制体根。 */
    @property(Node) private selected: Node | null = null;
    /** 尚未读取或尚未选择时在深色选槽中显示。 */
    @property(Label) private selectionEmpty: Label | null = null;
    /** 固定选择卡片与空槽互斥显示。 */
    @property(UIStateSwitch) private selectionState!: UIStateSwitch;
    /** 预制体上的固定助战战力规则，两页保持可见。 */
    @property(Label) private notice: Label | null = null;
    /** 记录已请求补读的日结边界（Unix 秒），同一次跨日不重复发请求。 */
    private refreshedBoundary = 0;

    /** 从好友助战页打开，绑定静态窗口并查询当日支援。 */
    public onOpen(): void {
        super.onOpen();
        if (!this.panel || !this.closeButton || !this.rows || !this.selected?.getComponent(DreamlandSupportCell)
            || !this.dispatchDot || !this.selectionEmpty || !this.notice || this.tabButtons.length !== 2
            || this.tabFrames.length !== 2 || this.tabButtons.some(button => !button.node.getComponent(Sprite))) {
            throw new Error("梦境好友支援窗口预制体绑定不完整");
        }
        this.rows.validateBindings();
        this.onClick(this.closeButton, () => this.close());
        this.tabs.select("borrow", false);
        this.ownListener(this.tabs.onChange(() => {
            this.paint();
            this.rows!.toStart();
        }));
        this.onEvent(DreamlandEvent.Updated, this.paint);
        this.onEvent(HeroRosterEvent.Updated, this.paint);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.paint()));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.refreshPeriod, 1);
        this.paint();
        DreamlandController.instance.setAssistanceVisible(true);
    }

    /** 关闭时停止检查上海零点，控制器继续处理已发出的请求。 */
    public onClose(): void {
        this.unschedule(this.refreshPeriod);
        DreamlandController.instance.setAssistanceVisible(false);
    }

    /** 视口过小时缩小整张窗口，列表、页签和底部说明共享同一比例。 */
    private fit(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, (visible.width - 22) / panel.width, visible.height / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 自然日切换时隐藏过期派遣并补读，期间不会以旧版本提交写操作。 */
    private readonly refreshPeriod = (): void => {
        const boundary = DreamlandModel.instance.assistance?.resetAtSeconds;
        const now = GlobalClock.instance.nowSeconds();
        if (boundary && now !== null && now >= boundary && this.refreshedBoundary !== boundary) {
            this.refreshedBoundary = boundary;
            this.paint();
            DreamlandController.instance.loadAssistance();
        }
    };

    /** 绑定当前选择、候选名单和页签提醒。等待确认时保留展示并禁用写操作。 */
    private paint(): void {
        const model = DreamlandModel.instance;
        const cached = model.assistance;
        const now = GlobalClock.instance.nowSeconds();
        const data = cached && (now === null || now < cached.resetAtSeconds) ? cached : null;
        const controller = DreamlandController.instance;
        const canAct = !!data && data.version === model.snapshot?.state.version && !controller.busy && !controller.awaitingResult;
        const borrowed = this.tabs.selectedKey === "borrow";
        this.tabButtons.forEach((button, index) => {
            button.node.getComponent(Sprite)!.spriteFrame = this.tabFrames[(index === 0) === borrowed ? 0 : 1];
        });
        this.dispatchDot!.active = !!data && !data.dispatched;
        const chosen = borrowed ? data?.selected : data?.dispatched;
        this.selectionState.setState(chosen ? "selected" : "empty");
        this.selectionEmpty!.string = data ? GlobalI18n.instance.t("dreamland.supportEmpty") : GlobalI18n.instance.t("dreamland.supportLoading");
        if (chosen) {
            const canClear = borrowed && !!data?.canSelect;
            this.selected!.getComponent(DreamlandSupportCell)!.paint({
                ...chosen,
                friendName: borrowed ? chosen.roleName : undefined,
                state: canClear ? undefined : "selected",
                button: canClear ? GlobalI18n.instance.t("progressUi.cancel") : undefined,
                action: canClear && canAct ? () => controller.actAssistance("CLEAR_ASSIST") : undefined,
            });
        }
        const rows = data ? (borrowed ? this.friendRows(data, canAct) : this.ownRows(data, canAct)) : [];
        this.rows!.list.setData(rows, (node, row) => node.getComponent(DreamlandSupportCell)!.paint(row));
    }

    /** 好友派遣按冻结战力降序，已选及超限行保留在名单里并显示独立状态。 */
    private friendRows(data: DreamlandAssistanceData, canAct: boolean): DreamlandSupportRow[] {
        return [...data.available].sort((left, right) => right.power - left.power).map(hero => {
            const selected = hero.heroId === data.selected?.heroId;
            const eligible = hero.power <= data.maxAssistPower;
            const selectable = !selected && eligible;
            return {
                ...hero,
                friendName: hero.roleName,
                state: selected ? "selected" : eligible ? undefined : "over-limit",
                button: selectable ? GlobalI18n.instance.t("progressUi.select") : undefined,
                action: selectable && canAct && data.canSelect
                    ? () => DreamlandController.instance.actAssistance("SELECT_ASSIST", hero.roleId) : undefined,
            };
        });
    }

    /** 我的支援使用名册单体战力降序，今日已派遣时仍保留完整名册。 */
    private ownRows(data: DreamlandAssistanceData, canAct: boolean): DreamlandSupportRow[] {
        return [...HeroRosterModel.instance.snapshot.heroes].sort((left, right) =>
            (right.panelStats?.power ?? -1) - (left.panelStats?.power ?? -1)).map(hero => {
            const selected = hero.id === data.dispatched?.heroId;
            return {
                templateId: hero.templateId, level: hero.level, star: hero.star,
                power: hero.panelStats?.power ?? null,
                state: selected ? "selected" : undefined,
                button: selected ? undefined : GlobalI18n.instance.t("progressUi.select"),
                action: !selected && canAct ? () => this.dispatchHero(data, hero.id) : undefined,
            };
        });
    }

    /** 同日只允许派遣一次，其他行通过通用提示说明，发奖仍由服务器和通用奖励队列处理。 */
    private dispatchHero(data: DreamlandAssistanceData, heroId: string): void {
        if (data.dispatched) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("dreamland.dispatchUsed"));
        } else {
            DreamlandController.instance.actAssistance("DISPATCH_ASSIST", heroId);
        }
    }
}
