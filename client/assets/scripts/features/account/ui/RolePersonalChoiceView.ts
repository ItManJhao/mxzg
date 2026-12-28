/**
 * 个人空间统一装饰窗。外层页签决定查询及操作，形象保留原星级内页签。
 * 装备状态读取账号快照，资格按进入的页签由角色控制器查询。
 */
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { OwnedRoleTitleData, RoleDecorationsData } from "../data/AccountControllerData";
import type { DecorationTab, RoleImageChoice, RolePortraitChoice } from "../data/AccountUtilityData";
import type { RoleChoiceCellData, RolePersonalChoiceArgs } from "../data/AccountViewData";
import { _decorator, Button, Label, Node, ScrollView, UITransform } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagModel } from "../../bag/BagModel";
import { HeroFashionEvent } from "../../fashion/utils/HeroFashionEvent";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { RolePersonalChoiceUtils } from "../utils/RolePersonalChoiceUtils";
import { RolePersonalChoiceCell } from "./RolePersonalChoiceCell";
import { RoleProfileEvent } from "../utils/RoleEvent";

const { ccclass, property } = _decorator;

/** 三类独立查询；头像、框和贵重标记共用同一份资格结果。 */
type Catalog = "portraits" | "image" | "title";

@UIRegistry.view({
    id: "role-personal-choice",
    prefab: "bundles/module/role/prefabs/RolePersonalChoiceView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RolePersonalChoiceView")
export class RolePersonalChoiceView extends BaseView<RolePersonalChoiceArgs> {
    /** 静态面板用于整体缩放。 */
    @property(UITransform) panel: UITransform | null = null;
    /** 固定显示装饰更换。 */
    @property(Label) titleLabel: Label | null = null;
    /** 原可横向滑动的装饰导航。 */
    @property(ScrollView) decorationTabScroll: ScrollView | null = null;
    /** 外层装饰页签管理点击与选中图层。 */
    @property(UITabGroup) decorationGroup: UITabGroup | null = null;
    /** 统一显示当前类型的列表、预览与勾选入口。 */
    @property(UIStateSwitch) sections: UIStateSwitch | null = null;
    /** 只在形象页显示的预览和星段。 */
    @property(Node) imagePreview: Node | null = null;
    /** 形象 Spine 挂点，离开页签即释放模型。 */
    @property(Node) previewHost: Node | null = null;
    /** 形象属性正文。 */
    @property(Label) previewLabel: Label | null = null;
    /** 形象开放条件正文。 */
    @property(Label) previewCondition: Label | null = null;
    /** 形象星段与皮肤的独立页签组。 */
    @property(UITabGroup) imageGroup: UITabGroup | null = null;
    /** 头像和头像框共用四列列表，切换重新绑定格子。 */
    @property(SuperScroll) portraitList: SuperScroll | null = null;
    /** 形象四列列表。 */
    @property(SuperScroll) imageList: SuperScroll | null = null;
    /** 贵重标记及充值进度列表。 */
    @property(SuperScroll) honorList: SuperScroll | null = null;
    /** 称号及期限列表。 */
    @property(SuperScroll) titleList: SuperScroll | null = null;
    /** 贵重标记聊天展示的点击区。 */
    @property(Button) honorToggle: Button | null = null;
    /** 贵重标记聊天展示勾选图。 */
    @property(Node) honorCheck: Node | null = null;
    /** 本次页签查询的等待或失败状态。 */
    @property(Label) stateLabel: Label | null = null;
    /** 当前装饰的更换、激活或前往按钮。 */
    @property(Button) actionButton: Button | null = null;
    /** 当前按钮动作文字。 */
    @property(Label) actionLabel: Label | null = null;
    /** 关闭并返回个人空间。 */
    @property(Button) closeButton: Button | null = null;

    /** 当前外层和形象内页签，离开重新打开时由入口初始化。 */
    private mode: DecorationTab = "head";
    /** 当前首次选中的形象所属星段。 */
    private imageTab = 0;
    /** 当前候选，null 表示首次显示时选择使用项或目录首项。 */
    private selected: number | null = null;
    /** 本次开窗的服务端资格，关闭时清空。 */
    private decorations: RoleDecorationsData | null = null;
    /** 本次开窗已解锁的形象，查询之前为空。 */
    private images: ReadonlySet<number> | null = null;
    /** 本次开窗取得称号及有效期，查询之前为空。 */
    private titles: readonly OwnedRoleTitleData[] | null = null;
    private titleSource = "";
    /** 当前星段的形象候选，切换星段时替换。 */
    private choices: readonly RoleImageChoice[] = [];
    /** 收到回复前防止快速切换页签重复查询。 */
    private readonly pending = new Set<Catalog>();
    /** 资格变化发生在查询途中时，丢弃该次旧回应再按当前页补读。 */
    private readonly stale = new Set<Catalog>();
    /** 查询失败的页签；再次进入该页签可以重试。 */
    private readonly failed = new Set<Catalog>();
    /** 同一显示期的控件只绑定一次，重复打开只重新定位页签。 */
    private listening = false;
    /** 提交后暂时禁用当前窗的变更操作，回包或关闭后恢复。 */
    private saving = false;
    /** 当前模型及挂载结果，迟到回调只可更新同一个模型。 */
    private actor: { modelId: number; node: Node | null; failed: boolean } | null = null;

    /** 确认静态导航和四个列表均已完成预制体绑定。 */
    public onBind(): void {
        if (!this.panel || !this.titleLabel || !this.decorationTabScroll || !this.imagePreview || !this.previewHost
            || !this.previewLabel || !this.previewCondition || !this.portraitList || !this.imageList
            || !this.honorList || !this.titleList || !this.honorToggle || !this.honorCheck
            || !this.stateLabel || !this.actionButton || !this.actionLabel || !this.closeButton
            || !this.sections || this.imageGroup?.tabs.length !== 4 || this.decorationGroup?.tabs.length !== 5) {
            throw new Error("装饰窗缺少预制体绑定");
        }
        for (const list of [this.portraitList, this.imageList, this.honorList, this.titleList]) {
            list.validateBindings();
        }
    }

    /** 按入口定位真实页签，统一登记本次开窗的控件和协议事件。 */
    public onOpen(args?: RolePersonalChoiceArgs): void {
        if (!args?.account.snapshot.role) {
            throw new Error("角色资料未同步");
        }
        if (this.listening) {
            this.switchTo(args.mode, true);
            return;
        }
        this.listening = true;
        this.onClick(this.closeButton!, () => this.close());
        this.onClick(this.actionButton!, () => this.apply());
        this.onClick(this.honorToggle!, () => this.toggleHonor());
        const group = this.decorationGroup!;
        this.ownListener(group.onChange(key => this.switchTo(key as DecorationTab)));
        group.onReselect = key => this.switchTo(key as DecorationTab);
        this.ownListener(() => { group.onReselect = undefined; });
        this.ownListener(this.imageGroup!.onChange(key => this.switchImageTab(Number(key))));
        for (const list of [this.portraitList!, this.imageList!, this.honorList!, this.titleList!]) {
            this.bindList(list);
        }
        this.bindPanelScale(this.panel!, 0.99, 0.94);
        this.ownListener(args.account.subscribe(state => {
            if (state.busy || !state.role) {
                this.close();
            } else {
                this.render();
            }
        }));
        const events = GlobalEvent.instance;
        this.ownListener(events.on(BagEvent.BagUpdate, this, () => {
            if (this.mode === "border") {
                this.render();
            }
        }));
        this.ownListener(events.on(HeroFashionEvent.ENTITLEMENTS, this, () => {
            this.images = null;
            this.decorations = null;
            for (const catalog of this.pending) {
                if (catalog !== "title") {
                    this.stale.add(catalog);
                }
            }
            if (this.mode !== "title") {
                this.requestCatalog();
                this.render();
            }
        }));
        this.ownListener(events.on(RoleProfileEvent.Decorations, this, data => {
            this.decorations = data;
            this.queryFinished("portraits", data !== null);
        }));
        this.ownListener(events.on(RoleProfileEvent.Images, this, data => {
            this.images = data === null ? null : new Set(data);
            this.queryFinished("image", data !== null);
        }));
        this.ownListener(events.on(RoleProfileEvent.Titles, this, data => {
            this.titles = data;
            this.queryFinished("title", data !== null);
            this.unschedule(this.renderTimed);
            if (data?.some(title => title.endTimeSeconds > 0)) {
                this.schedule(this.renderTimed, 1);
            }
        }));
        this.ownListener(events.on(RoleProfileEvent.DecorationSaved, this, () => this.finishSaving()));
        this.ownListener(events.on(RoleProfileEvent.AppearanceSaved, this, () => this.finishSaving()));
        this.switchTo(args.mode, true);
    }

    /** 释放形象模型和标题计时，清空本次资格及正在等待的查询。 */
    public onClose(): void {
        this.unschedule(this.renderTimed);
        this.releaseActor();
        this.selected = null;
        this.choices = [];
        this.decorations = null;
        this.images = null;
        this.titles = null;
        this.titleSource = "";
        this.pending.clear();
        this.stale.clear();
        this.failed.clear();
        this.listening = false;
        this.saving = false;
    }

    /** 所有格子走现有 SuperContent 渲染与选择通知。 */
    private bindList(scroll: SuperScroll): void {
        const render = (cell: Node, data: RoleChoiceCellData) => cell.getComponent(RolePersonalChoiceCell)!.render(data);
        this.bindScroll(scroll, render, this.select);
    }

    /** 切换当前外层页签，恢复该类装饰的默认选择和列表起点。 */
    private switchTo(mode: DecorationTab, initial = false): void {
        if (!initial && this.mode === mode && !this.failed.has(this.catalog())) {
            return;
        }
        if (this.mode === "image" && mode !== "image") {
            this.releaseActor();
        }
        this.mode = mode;
        this.selected = null;
        const image = mode === "image";
        this.decorationGroup!.select(mode, false);
        this.sections!.setState(mode);
        if (image) {
            const current = this.args!.account.snapshot.role?.basics?.imageId ?? 0;
            this.selected = current;
            this.imageTab = RolePersonalChoiceUtils.imageTab(current);
            this.choices = RolePersonalChoiceUtils.images(this.imageTab, current);
        }
        this.requestCatalog();
        this.render();
        const list = image ? this.imageList! : mode === "honor" ? this.honorList!
            : mode === "title" ? this.titleList! : this.portraitList!;
        list.toStart();
        if (initial) {
            if (mode === "honor" || mode === "title") {
                this.decorationTabScroll!.scrollToRight(0);
            } else {
                this.decorationTabScroll!.scrollToLeft(0);
            }
        }
    }

    /** 根据当前页签确定向服务端读取的唯一资格集合。 */
    private catalog(): Catalog {
        return this.mode === "image" || this.mode === "title" ? this.mode : "portraits";
    }

    /** 初次进入相应页签读取资格，开窗期间复用同一回应。 */
    private requestCatalog(): void {
        const catalog = this.catalog();
        const loaded = catalog === "image" ? this.images : catalog === "title" ? this.titles : this.decorations;
        if (loaded !== null || this.pending.has(catalog)) {
            return;
        }
        this.failed.delete(catalog);
        this.pending.add(catalog);
        const role = this.args!.role;
        if (catalog === "image") {
            role.requestImages();
        } else if (catalog === "title") {
            role.requestTitles();
        } else {
            role.requestDecorations();
        }
    }

    /** 查询结束后刷新可见页，其他页签下保留结果等待切入。 */
    private queryFinished(catalog: Catalog, ok: boolean): void {
        this.pending.delete(catalog);
        if (this.stale.delete(catalog)) {
            if (catalog === "image") {
                this.images = null;
            } else {
                this.decorations = null;
            }
            if (catalog === this.catalog()) {
                this.requestCatalog();
            }
            return;
        }
        if (ok) {
            this.failed.delete(catalog);
        } else {
            this.failed.add(catalog);
        }
        if (catalog === this.catalog()) {
            this.render();
        }
    }

    /** 结束统一变更等待，更新按钮与权威选中状态。 */
    private finishSaving(): void {
        this.saving = false;
        this.render();
    }

    /** 切换形象星段后显示该段第一项并回到列表开头。 */
    private switchImageTab(index: number): void {
        if (index !== this.imageTab) {
            this.imageTab = index;
            this.selected = null;
            this.choices = RolePersonalChoiceUtils.images(index, this.args!.account.snapshot.role?.basics?.imageId ?? 0);
            this.render();
            this.imageList!.toStart();
        }
    }

    /** 对不可选择的头像或头像框显示真实条件，其他条目可先预览。 */
    private select(data: RoleChoiceCellData): void {
        if (data.tab !== this.mode || this.saving) {
            return;
        }
        if (this.mode === "head" || this.mode === "border") {
            const entry = this.portraits().find(item => item.id === data.id);
            if (!entry?.available && !entry?.canActivate) {
                GlobalUI.instance.toast(entry?.hint ?? GlobalI18n.instance.t("account.decor.locked"));
                return;
            }
        }
        this.selected = data.id;
        this.render();
    }

    /** 刷新当前页签和查询提示。 */
    private render(): void {
        const catalog = this.catalog();
        this.stateLabel!.string = this.pending.has(catalog) ? GlobalI18n.instance.t("account.decor.sync")
            : this.failed.has(catalog) ? GlobalI18n.instance.t("account.decor.retry") : "";
        switch (this.mode) {
            case "head":
            case "border":
                this.renderPortraits();
                break;
            case "image":
                this.renderImages();
                break;
            case "honor":
                this.renderHonors();
                break;
            case "title":
                this.renderTitles();
                break;
        }
    }

    /** 用账号快照确认当前使用项；服务器旧默认头像 ID 0 显示为目录第一项。 */
    private portraitId(): number {
        const basics = this.args!.account.snapshot.role?.basics;
        return this.mode === "head" ? basics?.headId || 1 : basics?.borderId ?? 0;
    }

    /** 根据权威解锁状态和当前库存投影头像或框。 */
    private portraits(): readonly RolePortraitChoice[] {
        const id = this.portraitId();
        return this.mode === "head" ? RolePersonalChoiceUtils.heads(id, this.decorations)
            : RolePersonalChoiceUtils.borders(id, this.decorations, GlobalClock.instance.nowSeconds(),
                item => BagModel.instance.quantity(item));
    }

    /** 头像、框共用格子；使用中项置顶，框可显示原名与激活动作。 */
    private renderPortraits(): void {
        const choices = this.portraits();
        const current = this.portraitId();
        const picked = choices.find(choice => choice.id === this.selected) ?? choices[0];
        this.selected = picked?.id ?? null;
        this.portraitList!.list.setData<RoleChoiceCellData>(choices.map(choice => ({
            tab: this.mode, id: choice.id, name: choice.name, icon: choice.icon, detail: "",
            status: current === choice.id ? GlobalI18n.instance.t("account.decor.equipped") : "", selected: this.selected === choice.id,
            dim: this.decorations !== null && !choice.available && !choice.canActivate,
        })));
        const selectable = !!picked && (picked.available || picked.canActivate) && picked.id !== current;
        this.showAction(picked?.canActivate ? GlobalI18n.instance.t("account.decor.activate") : GlobalI18n.instance.t("account.decor.change"), true, selectable);
    }

    /** 显示旧图鉴候选和当前模型，未解锁仍可浏览预览。 */
    private renderImages(): void {
        const current = this.args!.account.snapshot.role?.basics?.imageId ?? 0;
        const picked = this.choices.find(choice => choice.id === this.selected) ?? this.choices[0];
        this.selected = picked?.id ?? null;
        this.imageGroup!.select(String(this.imageTab), false);
        this.imageList!.list.setData<RoleChoiceCellData>(this.choices.map(choice => ({
            tab: "image", id: choice.id, name: choice.name, icon: choice.icon, star: choice.star,
            detail: choice.star ? GlobalI18n.instance.t("account.decor.stars", choice.star) : "", selected: this.selected === choice.id,
            status: "", dim: this.images !== null && !this.images.has(choice.id),
        })));
        this.showAction(GlobalI18n.instance.t("account.decor.change"), !!picked,
            !!picked && !!this.images?.has(picked.id) && picked.id !== current);
        this.showPreview(picked);
    }

    /** 依累计充值值展示各级贵重标记与聊天开关。 */
    private renderHonors(): void {
        const rows = RolePersonalChoiceUtils.honors(this.decorations);
        const highest = rows.slice().reverse().find(row => row.unlocked);
        const picked = rows.find(row => row.id === this.selected) ?? highest ?? rows[0];
        this.selected = picked?.id ?? null;
        this.honorList!.list.setData<RoleChoiceCellData>(rows.map(row => ({
            tab: "honor", id: row.id, name: row.name, icon: row.icon, detail: row.bonus,
            condition: row.progress, status: row.unlocked ? GlobalI18n.instance.t("account.decor.active") : this.decorations ? GlobalI18n.instance.t("account.decor.inactive") : "",
            selected: row.id === this.selected, dim: this.decorations !== null && !row.unlocked,
        })));
        this.honorCheck!.active = this.decorations?.showPeerage === true;
        this.honorToggle!.interactable = this.decorations !== null && !this.saving;
        this.showAction(GlobalI18n.instance.t("account.decor.go"), !!picked && !picked.unlocked, this.decorations !== null);
    }

    /** 使用权威期限展示称号当前状态及来源。 */
    private renderTitles(): void {
        const choices = RolePersonalChoiceUtils.titles(this.titles, GlobalClock.instance.nowSeconds());
        const picked = choices.find(choice => choice.id === this.selected) ?? choices[0];
        this.selected = picked?.id ?? null;
        this.titleSource = picked?.condition ?? "";
        this.titleList!.list.setData<RoleChoiceCellData>(choices.map(choice => ({
            tab: "title", id: choice.id, name: choice.name, icon: choice.icon, detail: choice.bonus,
            condition: choice.condition, tag: choice.tag,
            status: choice.status === "locked" ? GlobalI18n.instance.t("account.decor.inactive") : choice.availability,
            selected: choice.id === this.selected, dim: choice.status === "locked" || choice.status === "expired",
        })));
        const showsSource = picked?.status === "locked" || picked?.status === "expired";
        this.showAction(GlobalI18n.instance.t("account.decor.go"), showsSource, showsSource);
    }

    /** 仅在称号页可见时更新限时称号剩余时间。 */
    private readonly renderTimed = (): void => {
        if (this.mode === "title") {
            this.renderTitles();
        }
    };

    /** 在同一个按钮位置显示不同页签动作。 */
    private showAction(label: string, visible: boolean, enabled: boolean): void {
        this.actionButton!.node.active = visible;
        this.actionButton!.interactable = enabled && !this.saving;
        this.actionLabel!.string = label;
    }

    /** 显示固定形象属性和开放条件，模型只在内容改变时重建。 */
    private showPreview(choice?: RoleImageChoice): void {
        this.previewLabel!.string = choice ? choice.bonus || GlobalI18n.instance.t("account.decor.noImageStats") : "";
        const current = this.args!.account.snapshot.role?.basics?.imageId;
        this.previewCondition!.string = choice && this.images?.has(choice.id)
            ? GlobalI18n.instance.t(choice.id === current ? "account.decor.equipped" : "account.decor.active")
            : choice?.condition ?? "";
        if (!choice) {
            this.releaseActor();
            return;
        }
        if (this.actor?.modelId === choice.modelId) {
            if (this.actor.failed) {
                this.previewLabel!.string = GlobalI18n.instance.t("account.decor.previewMissing");
            }
            return;
        }
        this.releaseActor();
        const actor: NonNullable<typeof this.actor> = { modelId: choice.modelId, node: null, failed: false };
        this.actor = actor;
        const mounted = BattleSpineService.instance.mountBattleSpine(this.previewHost!, String(choice.modelId), () => {
            if (this.actor === actor) {
                actor.failed = true;
                this.previewLabel!.string = GlobalI18n.instance.t("account.decor.previewMissing");
            }
        }, this.imageTab === 3 ? { seatY: 30, scale: 0.47 } : { seatY: 0, scale: 0.88 });
        actor.node = mounted.node;
    }

    /** 离开形象预览后取消旧模型及其在途资源挂载。 */
    private releaseActor(): void {
        const actor = this.actor;
        this.actor = null;
        if (actor?.node?.isValid) {
            actor.node.destroy();
        }
    }

    /** 切换聊天标记偏好，展示状态取服务端确认回包。 */
    private toggleHonor(): void {
        if (!this.decorations || this.saving) {
            return;
        }
        this.saving = true;
        this.render();
        this.args!.role.setPeerageDisplay(!this.decorations.showPeerage);
    }

    /** 提交所选装饰，未接通的活动从本页明确提示。 */
    private apply(): void {
        const selected = this.selected;
        if (selected === null || this.saving) {
            return;
        }
        const role = this.args!.role;
        switch (this.mode) {
            case "head":
            case "border": {
                const picked = this.portraits().find(choice => choice.id === selected);
                if (!picked || (!picked.available && !picked.canActivate)) {
                    GlobalUI.instance.toast(picked?.hint ?? GlobalI18n.instance.t("account.decor.locked"));
                    return;
                }
                this.saving = true;
                if (this.mode === "head") {
                    role.changeHead(selected);
                } else if (picked.canActivate) {
                    role.activateBorder(selected);
                } else {
                    role.changeBorder(selected);
                }
                break;
            }
            case "image":
                if (!this.images?.has(selected)) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("account.decor.imageLocked"));
                    return;
                }
                this.saving = true;
                role.changeImage(selected);
                break;
            case "honor":
                this.args!.openRechargeShop();
                return;
            case "title":
                GlobalUI.instance.toast(this.titleSource || GlobalI18n.instance.t("account.decor.titleClosed"));
                return;
        }
        this.render();
    }
}
