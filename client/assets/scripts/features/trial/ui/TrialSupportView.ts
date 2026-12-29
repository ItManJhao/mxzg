/**
 * 勇者试炼好友助战窗口。好友与我的支援各自使用同一个虚拟列表，
 * 权威派遣、借用与已出阵资格由 TrialModel 提供。
 */
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TrialSupportRow } from "../data/TrialViewData";
import { _decorator, Button, Label, UITransform } from "cc";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { TrialAssistance } from "../../../game/protocol/Protocol";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { TrialController } from "../TrialController";
import { TrialModel } from "../TrialModel";
import { TrialViewUtils } from "../utils/TrialViewUtils";
import { TrialSupportCell } from "./TrialSupportCell";
import { TrialEvent } from "../utils/TrialEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({ id: "trial-support", prefab: "bundles/module/trial/prefabs/TrialSupportView",
    layer: UILayer.Popup, hostId: "remake-modal", cache: false, allowMultiple: false,
    modal: { mask: true, closeOnOutside: true } })
@ccclass("TrialSupportView")
export class TrialSupportView extends BaseView {
    /** 本窗口的适配单位为整张原样面板。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭后回到地图，助战选择仍落在试炼当前日。 */
    @property(Button) private closeButton: Button | null = null;
    /** 好友助战和我的支援两个入口。 */
    @property(UITabGroup) private tabs: UITabGroup | null = null;
    /** 页签对应的候选人，格子结构与滚动由预制体决定。 */
    @property(SuperScroll) private rows: SuperScroll | null = null;
    /** 页尾固定限制和当期借用资格说明。 */
    @property(Label) private notice: Label | null = null;

    /** 从好友助战页开始，查询当日名单并监听角色变化。 */
    public onOpen(): void {
        super.onOpen();
        if (!this.panel || !this.closeButton || !this.rows || !this.notice || !this.tabs) {
            throw new Error("勇者试炼助战窗口绑定不完整");
        }
        this.rows.validateBindings();
        this.onClick(this.closeButton, this.close);
        this.tabs.select("friend", false);
        this.ownListener(this.tabs.onChange(() => {
            this.paint();
            this.rows!.toStart();
        }));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.paint()));
        this.ownListener(GlobalEvent.instance.on(TrialEvent.Updated, this, this.paint));
        this.ownListener(GlobalEvent.instance.on(HeroRosterEvent.Updated, this, this.paint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => TrialViewUtils.fit(this.node, this.panel!)));
        this.paint();
        TrialController.instance.loadAssistance();
    }

    /** 复用已确认日内名单，断线期间禁用写操作。 */
    private paint(): void {
        const model = TrialModel.instance;
        const data = model.assistance;
        const controller = TrialController.instance;
        const ready = !!data && data.version === model.snapshot?.state.version
            && !controller.busy && !controller.awaitingResult;
        const dispatch = this.tabs!.selectedKey === "dispatch";
        const i18n = GlobalI18n.instance;
        this.notice!.string = !dispatch ? i18n.t("trial.support.powerLimit")
            : data ? i18n.t("trial.support.dispatchCount", data.dispatched.length, data.dispatchLimit)
                : i18n.t("trial.support.dispatchLevel");
        const rows = data ? (dispatch ? this.ownRows(data, ready) : this.friendRows(data, ready)) : [];
        this.rows!.list.setData(rows, (node, row) => node.getComponent(TrialSupportCell)!.paint(row));
    }

    /** 好友英雄按战力排序；借将保存至阵容后锁定当天的撤销操作。 */
    private friendRows(data: TrialAssistance, ready: boolean): TrialSupportRow[] {
        const all = new Map(data.available.map(hero => [hero.heroId, hero]));
        data.selected.forEach(hero => all.set(hero.heroId, hero));
        return Array.from(all.values()).sort((left, right) => right.power - left.power).map(hero => {
            const selected = data.selected.find(row => row.heroId === hero.heroId);
            const exceedsLimit = !selected && hero.power > data.maxAssistPower;
            const action = () => {
                if (!selected && data.selected.length >= 3) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("trial.support.pickLimit"));
                } else {
                    TrialController.instance.act(selected ? "cancelAssist" : "selectAssist", { targetId: hero.heroId });
                }
            };
            return { ...hero, exceedsLimit, statusKey: selected?.used ? "trial.support.deployed" : undefined,
                buttonKey: selected?.used || exceedsLimit ? undefined : selected ? "ui.cancel" : "trial.select",
                action: ready && !selected?.used && !exceedsLimit ? action : undefined };
        });
    }

    /** Lv.40 达标的名册按真实单体战力排序，已派遣时仍展示完整名单。 */
    private ownRows(data: TrialAssistance, ready: boolean): TrialSupportRow[] {
        return [...HeroRosterModel.instance.snapshot.heroes]
            .filter(TrialViewUtils.qualified)
            .sort((left, right) => (right.panelStats?.power ?? -1) - (left.panelStats?.power ?? -1))
            .map(hero => {
                const dispatched = data.dispatched.find(row => row.heroId === hero.id);
                const act = !dispatched && ready && data.dispatched.length < data.dispatchLimit;
                return { templateId: hero.templateId, level: dispatched?.level ?? hero.level, star: dispatched?.star ?? hero.star,
                    resonance: dispatched ? undefined : hero.resonance,
                    power: dispatched?.power ?? hero.panelStats?.power ?? null,
                    statusKey: dispatched ? "trial.support.dispatched" : undefined,
                    buttonKey: dispatched ? undefined : "trial.support.dispatch",
                    action: act ? () => TrialController.instance.act("dispatchAssist", { targetId: hero.id }) : undefined };
            });
    }
}
