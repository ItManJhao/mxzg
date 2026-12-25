/** 英雄详情的觉醒子页。只持有展示期的勾选，二次确认采用当前报价，资产和战力等候权威快照。 */
import { _decorator, Component, Label, Node } from "cc";
import { HeroAwakenRules } from "../../../game/config/HeroAwakenRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroStarController } from "../HeroStarController";
import { HeroAwakenUtils } from "../utils/HeroAwakenUtils";

const { ccclass, property } = _decorator;
const i18n = GlobalI18n.instance;

@ccclass("HeroAwakenPanel")
export class HeroAwakenPanel extends Component {
    /** 按配置下标绑定，先基础属性再特殊属性。 */
    @property([UIButton]) options: UIButton[] = [];
    @property([Node]) ticks: Node[] = [];
    @property([Label]) names: Label[] = [];
    @property([Label]) bonuses: Label[] = [];
    @property(Label) baseTitle: Label | null = null;
    @property(Label) specialTitle: Label | null = null;
    @property(UIButton) saveButton: UIButton | null = null;
    @property(Label) freeText: Label | null = null;
    @property(Node) payment: Node | null = null;
    @property(Label) price: Label | null = null;

    private owner: BaseView | null = null;
    private hero: OwnedHeroData | null = null;
    private draft = HeroAwakenUtils.draft();
    private readonly stops: Array<() => void> = [];

    /** 只在觉醒页可见时接收选择和保存事件。 */
    protected onEnable(): void {
        this.options.forEach((button, index) => this.stops.push(button.onClick(() => this.pick(index))));
        this.stops.push(this.saveButton!.onClick(() => this.save()));
    }

    /** 切页或退出详情清除未提交的选择和所有点击回调。 */
    protected onDisable(): void {
        for (const stop of this.stops.splice(0)) {
            stop();
        }
        this.owner = null;
        this.hero = null;
        this.draft = HeroAwakenUtils.draft();
    }

    /** 同英雄已保存方案发生变化或换人时才采用新的权威选项。 */
    public show(owner: BaseView, hero: OwnedHeroData): void {
        if (hero.id !== this.hero?.id || !HeroAwakenUtils.same(hero.awaken, this.hero.awaken)) {
            this.draft = HeroAwakenUtils.draft(hero.awaken);
        }
        this.owner = owner;
        this.hero = hero;
        const { base, special, cost } = HeroAwakenRules;
        this.baseTitle!.string = i18n.t("hero.awaken.base", base[0].value / 100);
        this.names.forEach((label, index) => {
            const attr = base[index] ?? special[index - base.length];
            label.string = attr.id === 291 ? i18n.t("hero.awaken.reduction") : i18n.t(122000 + attr.id);
        });
        this.bonuses.forEach((label, index) => { label.string = "+" + special[index].value / 100 + "%"; });
        this.freeText!.node.active = !hero.awaken;
        this.payment!.active = !!hero.awaken;
        this.price!.string = String(cost.quantity);
        this.refreshSelection();
    }

    /** 同组改选不计费，按钮仅在新组合选齐时点亮。 */
    private refreshSelection(): void {
        const { baseIndex, specialIndices } = this.draft;
        const count = HeroAwakenRules.base.length;
        const busy = HeroStarController.instance.busy;
        this.specialTitle!.string = i18n.t("hero.awaken.special", specialIndices.length);
        this.options.forEach((button, index) => {
            button.setDisabled(busy);
            this.ticks[index].active = index < count ? index === baseIndex : specialIndices.includes(index - count);
        });
        this.saveButton!.setDisabled(busy || !HeroAwakenUtils.changed(this.draft, this.hero?.awaken));
    }

    /** 一选一和多选分别处理，特殊项保留点击反选。 */
    private pick(index: number): void {
        const baseCount = HeroAwakenRules.base.length;
        const next = index < baseCount ? { ...this.draft, baseIndex: index }
            : HeroAwakenUtils.toggle(this.draft, index - baseCount);
        if (this.draft === next) {
            GlobalUI.instance.toast(i18n.t("hero.awaken.uncheck"));
            return;
        }
        this.draft = next;
        this.refreshSelection();
    }

    /** 首次直接提交，付费改选复用公共确认窗；已换人、退出或方案刷新时撤销旧确认。 */
    private save(): void {
        const hero = this.hero;
        const draft = this.draft;
        const controller = HeroStarController.instance;
        if (!hero || !this.owner || controller.busy || !HeroAwakenUtils.changed(draft, hero.awaken)) {
            return;
        }
        if (!hero.awaken) {
            controller.selectAwaken(hero.id, draft, 0);
            return;
        }
        const cost = HeroAwakenRules.cost.quantity;
        void GlobalUI.instance.openChild(this.owner, ConfirmView, {
            title: i18n.t("hero.awaken.tab"),
            message: i18n.t("hero.awaken.confirm", cost),
            onConfirm: () => {
                if (this.hero?.id === hero.id && this.draft === draft) {
                    controller.selectAwaken(hero.id, draft, cost);
                }
            },
        }).catch(() => { /* 由框架统一提示开窗失败。 */ });
    }
}
