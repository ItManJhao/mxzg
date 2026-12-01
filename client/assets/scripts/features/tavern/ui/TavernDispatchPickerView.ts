/**
 * 咖啡馆英雄派遣窗口。在当前委托内筛选、自动安排与编辑英雄草稿。
 * 服务器快照决定可用英雄与条件，正式派遣交给模块 Controller 发送。
 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GConfig } from "../../../config/GConfig";
import { GameConfig } from "../../../config/GameConfig";
import { DurationUtils } from "../../../core/DurationUtils";
import { ResManager } from "../../../framework/assets/ResManager";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { TavernDispatchRequirement, TavernDispatchState, TavernDispatchTask } from "../../../platform/Protocol";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import type { OwnedHero } from "../../hero/data/HeroSnapshotUtils";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { TavernDispatchController } from "../TavernDispatchController";
import { TavernDispatchModel } from "../TavernDispatchModel";
import { TavernDispatchHeroCell } from "./TavernDispatchHeroCell";

const { ccclass, property } = _decorator;

/** Prefab 中的六个元素页签顺序和文案。 */
const ELEMENT_NAMES = ["全部", "火系", "水系", "木系", "光系", "暗系"];

/** 窗口只持有原任务实例编号，更新时从模块读取最新状态。 */
interface TavernDispatchPickerArgs {
    readonly taskId: string;
}

@UIRegistry.view({
    id: "tavern-dispatch-picker",
    prefab: "bundles/module/tavern/prefabs/TavernDispatchPickerView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TavernDispatchPickerView")
export class TavernDispatchPickerView extends BaseView<TavernDispatchPickerArgs> {
    /** 固定设计尺寸的面板，统一缩放至安全视口内。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭选人窗口并丢弃未提交草稿。 */
    @property(Button) private closeButton: Button | null = null;
    /** 四列虚拟英雄格，切元素重置滚动位置。 */
    @property(SuperScroll) private heroList: SuperScroll | null = null;
    /** 全部与五个元素，各按钮按配置顺序绑定。 */
    @property([Button]) private filterButtons: Button[] = [];
    /** 与筛选按钮一一对应，当前筛选可见。 */
    @property([Node]) private filterHighlights: Node[] = [];
    /** 已选槽位，点击可移出草稿。 */
    @property([Button]) private slotButtons: Button[] = [];
    /** 已选槽位的动态品质框，空格使用 Prefab 内的固定底图。 */
    @property([Sprite]) private slotFrames: Sprite[] = [];
    /** 已选槽位的动态英雄头像。 */
    @property([Sprite]) private slotPortraits: Sprite[] = [];
    /** 已选槽位的实际等级。 */
    @property([Label]) private slotLevels: Label[] = [];
    /** 已选槽位的实际星级。 */
    @property([Label]) private slotStars: Label[] = [];
    /** 需求类型的图标，尚未达成时灰显。 */
    @property([Sprite]) private requirementIcons: Sprite[] = [];
    /** 需求的星级、元素或职业文案。 */
    @property([Label]) private requirementLabels: Label[] = [];
    /** 本次消耗与当前余额。 */
    @property(Label) private costLabel: Label | null = null;
    /** 委托完整耗时，由任务配置提供。 */
    @property(Label) private durationLabel: Label | null = null;
    /** 没有英雄可选或当前元素无候选时显示。 */
    @property(Label) private emptyLabel: Label | null = null;
    /** 已选择数量、提交中或点数不足。 */
    @property(Label) private noticeLabel: Label | null = null;
    /** 从所有空闲英雄中生成满足条件的草稿。 */
    @property(Button) private autoButton: Button | null = null;
    /** 校验当前草稿后发出派遣操作。 */
    @property(Button) private startButton: Button | null = null;

    /** 当前元素，0 表示全部。关窗后随草稿清空。 */
    private element = 0;
    /** 用户选择的英雄实例 ID，按选择顺序对应槽位。 */
    private readonly selected = new Set<string>();

    /** 打开时绑定英雄格和槽位，任务变化或角色快照更新后校正草稿。 */
    public onOpen(args?: TavernDispatchPickerArgs): void {
        super.onOpen(args);
        if (!args?.taskId || !this.panel || !this.closeButton || !this.heroList || !this.costLabel
            || !this.durationLabel || !this.emptyLabel || !this.noticeLabel || !this.autoButton || !this.startButton
            || this.filterButtons.length !== ELEMENT_NAMES.length || this.filterHighlights.length !== ELEMENT_NAMES.length
            || [this.slotButtons, this.slotFrames, this.slotPortraits, this.slotLevels, this.slotStars,
                this.requirementIcons, this.requirementLabels].some(bindings => bindings.length !== 3)) {
            throw new Error("咖啡馆派遣窗口的预制体绑定或任务参数不完整");
        }
        this.heroList.validateBindings();
        const content = this.heroList.list.node;
        content.on(SuperContent.RENDER_ITEM, this.renderHero, this);
        content.on(SuperContent.SELECT_ITEM, this.toggleHero, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.off(SuperContent.RENDER_ITEM, this.renderHero, this);
                content.off(SuperContent.SELECT_ITEM, this.toggleHero, this);
            }
        });

        this.bindClick(this.closeButton, () => this.close());
        this.bindClick(this.autoButton, () => this.autoSelect());
        this.bindClick(this.startButton, () => this.startDispatch());
        this.filterButtons.forEach((button, index) => this.bindClick(button, () => this.selectElement(index)));
        this.slotButtons.forEach((button, index) => this.bindClick(button, () => this.removeFromSlot(index)));
        const repaint = this.createRefreshListener(this.render);
        this.ownListener(EventDispatcher.instance.on("tavern.dispatch.updated", this, repaint));
        this.ownListener(EventDispatcher.instance.on(HeroRosterEvent.Updated, this, repaint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fitPanel()));
        this.render();
    }

    /** 关闭后撤销本窗显示数据，尚未发送的草稿不会写入模块。 */
    public onClose(): void {
        this.element = 0;
        this.selected.clear();
        if (this.heroList?.content?.isValid) {
            this.heroList.list.clear();
        }
    }

    /** 绑定本次打开期的按钮监听，清理时避免操作已销毁节点。 */
    private bindClick(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action, this);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action, this);
            }
        });
    }

    /** 缩放整窗，滚动格的坐标、间距和裁剪区由资源定义。 */
    private fitPanel(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, visible.width * 0.96 / panel.width, visible.height * 0.9 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 从最新任务和名册绘制筛选、槽位、条件以及可以提交的状态。 */
    private render(): void {
        const state = TavernDispatchModel.instance.snapshot;
        const task = state && this.currentTask(state);
        if (!state || !task) {
            this.close();
            return;
        }

        const busy = TavernDispatchController.instance.busy;
        const candidates = this.availableHeroes(state);
        const candidatesById = new Map(candidates.map(hero => [hero.id, hero]));
        for (const id of this.selected) {
            if (!candidatesById.has(id)) {
                this.selected.delete(id);
            }
        }
        const team = [...this.selected].map(id => candidatesById.get(id)!);
        const visible = candidates.filter(hero => this.element === 0
            || GameConfig.instance.getConfig(GConfig.HeroType, hero.templateId)?.elem === this.element);
        this.filterHighlights.forEach((highlight, index) => {
            highlight.active = index === this.element;
        });
        this.emptyLabel!.node.active = visible.length === 0;
        this.emptyLabel!.string = candidates.length ? "该元素没有空闲英雄" : "没有可派遣的空闲英雄";
        this.heroList!.list.setData(visible);
        this.paintSlots(task.heroLimit, team, busy);
        this.paintRequirements(task.requirements, team);
        this.costLabel!.string = `${task.pointCost}/${state.adventurePoints}`;
        this.durationLabel!.string = DurationUtils.formatHoursMinutesSeconds(task.durationSeconds);
        const enoughPoints = state.adventurePoints >= task.pointCost;
        this.noticeLabel!.string = busy ? "正在提交…" : enoughPoints
            ? `已选 ${team.length}/${task.heroLimit}`
            : "冒险点不足";
        this.autoButton!.interactable = !busy && candidates.length > 0;
        this.startButton!.interactable = !busy && enoughPoints && this.meetsRequirements(task, team);
    }

    /** 绘制当前虚拟格。勾选态和禁用态都来自当前草稿与请求状态。 */
    private renderHero(node: Node, hero: OwnedHero): void {
        node.getComponent(TavernDispatchHeroCell)!.show(hero, this.selected.has(hero.id), !TavernDispatchController.instance.busy);
    }

    /** 用实际已选队伍绘制每个槽位，未开放的多余槽不接点击。 */
    private paintSlots(limit: number, team: readonly OwnedHero[], busy: boolean): void {
        this.slotButtons.forEach((button, index) => {
            button.node.active = index < limit;
            button.interactable = !busy && !!team[index];
            TavernDispatchHeroCell.paintPortrait(this.slotFrames[index], this.slotPortraits[index],
                this.slotLevels[index], this.slotStars[index], team[index] ?? null);
        });
    }

    /** 显示任务配置的各项要求，并分别标明已达成状态。 */
    private paintRequirements(requirements: readonly TavernDispatchRequirement[], team: readonly OwnedHero[]): void {
        this.requirementIcons.forEach((icon, index) => {
            const requirement = requirements[index];
            const label = this.requirementLabels[index];
            icon.node.parent!.active = !!requirement;
            if (!requirement) {
                ResManager.setSprite(icon.node, null);
                return;
            }
            const { minStar, element, profession } = requirement;
            const elementName = element > 0 ? ELEMENT_NAMES[element] ?? `元素${element}` : "";
            const jobName = profession > 0
                ? GameConfig.instance.getConfig(GConfig.Language, 111000 + profession)?.value ?? `职业${profession}` : "";
            label.string = [minStar > 0 ? `${minStar}星` : "", elementName, jobName].filter(Boolean).join(" · ") || "任意";
            const source = profession > 0 ? `hero/ui/hero-info_spr-occup-${profession}`
                : element > 0 ? `hero/ui/hero-icon_elem-${element}` : "hero/ui/hero-info_spr-star-3";
            icon.grayscale = !team.some(hero => this.matches(hero, requirement));
            ResManager.setSprite(icon.node, source);
        });
    }

    /** 元素筛选只影响当前网格，不撤销其他元素的选择。 */
    private selectElement(element: number): void {
        if (element !== this.element) {
            this.element = element;
            this.render();
            this.heroList!.toStart();
        }
    }

    /** 列表点击切换已选状态，封顶时保留原草稿并显示统一反馈。 */
    private toggleHero(hero: OwnedHero): void {
        const state = TavernDispatchModel.instance.snapshot;
        const task = state && this.currentTask(state);
        if (!state || !task || TavernDispatchController.instance.busy
            || state.tasks.some(row => row.heroIds.includes(hero.id))) {
            return;
        }
        if (!this.selected.delete(hero.id)) {
            if (this.selected.size >= task.heroLimit) {
                UIManager.instance.toast(`最多选择 ${task.heroLimit} 名英雄`);
                return;
            }
            this.selected.add(hero.id);
        }
        this.render();
    }

    /** 点击已选槽位只移除该英雄，保留其余派遣草稿。 */
    private removeFromSlot(index: number): void {
        if (TavernDispatchController.instance.busy) {
            return;
        }
        const heroId = [...this.selected][index];
        if (heroId) {
            this.selected.delete(heroId);
            this.render();
        }
    }

    /** 自动选择一支符合要求的空闲队伍。缺少条件时不覆盖手动草稿。 */
    private autoSelect(): void {
        const state = TavernDispatchModel.instance.snapshot;
        const task = state && this.currentTask(state);
        if (!state || !task || TavernDispatchController.instance.busy) {
            return;
        }
        const team = this.findAutoTeam(task, this.availableHeroes(state));
        if (!team.length) {
            UIManager.instance.toast("当前空闲英雄无法满足派遣要求");
            return;
        }
        this.selected.clear();
        for (const hero of team) {
            this.selected.add(hero.id);
        }
        this.render();
    }

    /** 确认任务仍待派遣且当前名册满足条件，等待成功快照到达再收起窗口。 */
    private startDispatch(): void {
        const controller = TavernDispatchController.instance;
        const state = TavernDispatchModel.instance.snapshot;
        const task = state && this.currentTask(state);
        if (!state || !task || controller.busy || state.adventurePoints < task.pointCost) {
            return;
        }
        const team = this.availableHeroes(state).filter(hero => this.selected.has(hero.id));
        if (this.meetsRequirements(task, team)) {
            controller.dispatch(task.taskId, team.map(hero => hero.id));
        }
    }

    /** 目标任务被派遣、被刷新或换号后，当前选人窗口立即失去编辑资格。 */
    private currentTask(state: TavernDispatchState): TavernDispatchTask | undefined {
        return state.tasks.find(task => task.taskId === this.args?.taskId && task.endsAt === 0);
    }

    /** 只展示未被其他委托占用的真实英雄，低等级优先以便安排。 */
    private availableHeroes(state: TavernDispatchState): OwnedHero[] {
        const occupied = new Set<string>();
        for (const task of state.tasks) {
            task.heroIds.forEach(id => occupied.add(id));
        }
        return HeroRosterModel.instance.snapshot.heroes.filter(hero => !occupied.has(hero.id))
            .sort((left, right) => left.level - right.level || left.star - right.star || left.templateId - right.templateId);
    }

    /** 队伍非空、人数在限额内，且每条要求都至少由一名英雄满足。 */
    private meetsRequirements(task: TavernDispatchTask, team: readonly OwnedHero[]): boolean {
        return team.length > 0 && team.length <= task.heroLimit
            && task.requirements.every(requirement => team.some(hero => this.matches(hero, requirement)));
    }

    /** 同一英雄可以满足多项条件，按覆盖集合保留最少人数的候选草稿。 */
    private findAutoTeam(task: TavernDispatchTask, heroes: readonly OwnedHero[]): readonly OwnedHero[] {
        if (task.requirements.length === 0) {
            return heroes.slice(0, 1);
        }
        const teams = new Map<number, readonly OwnedHero[]>([[0, []]]);
        const target = (1 << task.requirements.length) - 1;
        for (const hero of heroes) {
            let coverage = 0;
            task.requirements.forEach((requirement, index) => {
                if (this.matches(hero, requirement)) {
                    coverage |= 1 << index;
                }
            });
            // 当前英雄只能入队一次，所以使用加入其本人前的组合。
            for (const [covered, prior] of [...teams]) {
                const next = covered | coverage;
                const known = teams.get(next);
                if (next !== covered && prior.length < task.heroLimit && (!known || prior.length + 1 < known.length)) {
                    teams.set(next, [...prior, hero]);
                }
            }
        }
        return teams.get(target) ?? [];
    }

    /** 星级按下限比较，元素和职业按配置精确匹配，零表示不限。 */
    private matches(hero: OwnedHero, requirement: TavernDispatchRequirement): boolean {
        const info = GameConfig.instance.getConfig(GConfig.HeroType, hero.templateId);
        return hero.star >= requirement.minStar && (!requirement.element || info?.elem === requirement.element)
            && (!requirement.profession || info?.occupation === requirement.profession);
    }
}
