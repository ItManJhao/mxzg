/**
 * 英雄圣器的激活和详情窗口。只读统一名册和配置，交易请求交给圣器控制器。
 * 使用原圣器框、图标和按钮，换装及升星材料复用英雄虚拟选择列表。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroArtifactRequest } from "../data/HeroControllerData";
import type { HeroArtifactDefinition, HeroArtifactItem } from "../data/HeroUtilityData";
import type { HeroGrowthChoice } from "../data/HeroViewData";
import { _decorator, Button, Label, Node } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { I18nSprite } from "../../../kernel/framework/ui/I18nSprite";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { BagEvent } from "../../bag/utils/BagEvent";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroArtifactController } from "../HeroArtifactController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroArtifactUtils } from "../utils/HeroArtifactUtils";
import { HeroCatalog } from "../utils/HeroCatalog";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroGrowthPickerView } from "./HeroGrowthPickerView";
import { HeroEvent } from "../utils/HeroEvent";

/** 弹窗固定服务一个英雄的一个戒指或项链格位。 */
interface HeroArtifactArgs {
    readonly heroId: string;
    readonly slot: number;
}

/** 本次选择窗内的临时材料，关闭即释放。 */
interface ArtifactUpgradeDraft {
    target?: HeroArtifactDefinition;
    readonly heroes: Map<number, Set<string>>;
    readonly dummies: Map<number, number>;
    readonly instances: Set<string>;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-artifact",
    prefab: "bundles/module/hero/prefabs/HeroArtifactView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroArtifactView")
export class HeroArtifactView extends BaseView<HeroArtifactArgs> {
    /** 通用弹窗关闭按钮。 */
    @property(Button) closeButton: Button | null = null;
    /** 激活版画右上方的关闭按钮。 */
    @property(Button) activationCloseButton: Button | null = null;
    /** 原激活画面只在未激活时显示。 */
    @property(Node) activationPanel: Node | null = null;
    /** 已激活页面使用较窄的圣器详情底板。 */
    @property(Node) detailPanel: Node | null = null;
    /** 激活赠品的公告名称。 */
    @property(Label) activationName: Label | null = null;
    /** 激活赠品的真实品质边框。 */
    @property(Node) activationFrame: Node | null = null;
    /** 戒指和项链各用原激活标题。 */
    @property(Node) activationTitle: Node | null = null;
    /** 已戴或激活赠品的图标。 */
    @property(Node) icon: Node | null = null;
    /** 按策划品质显示的武具边框。 */
    @property(Node) iconFrame: Node | null = null;
    /** 与已戴物品品质一致的详情横幅。 */
    @property(Node) itemHeader: Node | null = null;
    /** 高阶圣器详情标题。 */
    @property(Label) title: Label | null = null;
    /** 当前圣器原物品名称。 */
    @property(Label) itemName: Label | null = null;
    /** 只读评分、属性、套装和激活条件。 */
    @property(Label) details: Label | null = null;
    /** 激活成本在按钮上方显示。 */
    @property(Label) costs: Label | null = null;
    /** 激活格位后立即装备原实物的按钮。 */
    @property(Button) activateButton: Button | null = null;
    /** 查看当前部位闲置圣器，选择后换装或穿戴。 */
    @property(Button) wearButton: Button | null = null;
    /** 解除当前关联，原件回到可穿戴列表。 */
    @property(Button) removeButton: Button | null = null;
    /** 已有后续配方的实际本体可升星。 */
    @property(Button) upgradeButton: Button | null = null;
    /** 仅完美圣器显示的配置目标转换按钮。 */
    @property(Button) transformButton: Button | null = null;
    /** 原版未激活时的戒指或项链提示图。 */
    @property(Node) activationTip: Node | null = null;

    /** 共享视口适配只管理根节点，具体位置由预制体负责。 */
    public onCreate(): void {
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => ViewportLayoutUtils.fitVisibleRoot(this.node)));
    }

    /** 打开指定格位并监听名册、普通余额和操作中的状态。 */
    public onOpen(args: HeroArtifactArgs): void {
        if (!args?.heroId || !HeroArtifactUtils.slot(args.slot)) {
            throw new Error("圣器视图参数或配置缺失");
        }
        this.closeButton!.interactable = true;
        this.activationCloseButton!.interactable = true;
        this.onClick(this.closeButton!, this.close);
        this.onClick(this.activationCloseButton!, this.close);
        this.onClick(this.activateButton!, this.activate);
        this.onClick(this.wearButton!, this.wear);
        this.onClick(this.removeButton!, this.remove);
        this.onClick(this.upgradeButton!, this.upgrade);
        this.onClick(this.transformButton!, this.transform);
        this.onEvent(HeroRosterEvent.Updated, this.refresh);
        this.onEvent(BagEvent.BagUpdate, this.refresh);
        this.onEvent(HeroEvent.ArtifactUpdated, this.refresh);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        this.refresh();
    }

    /** 释放当前激活赠品的展示上下文。 */
    public onClose(): void {
        this.activationPanel?.getComponent(RewardStrip)?.clear();
    }

    /** 只从权威名册读取当前英雄与佩戴信息，同步后不沿用旧格位。 */
    private selection(): { hero: OwnedHeroData; item: HeroArtifactItem | undefined; activated: boolean } | undefined {
        const args = this.args;
        const state = HeroRosterModel.instance.snapshot;
        const hero = state.heroes.find(row => row.id === args?.heroId);
        if (!hero || !args || !state.artifacts) {
            return undefined;
        }
        return {
            hero,
            item: HeroArtifactUtils.worn(state.artifacts, hero.id, args.slot),
            activated: HeroArtifactUtils.active(state.artifacts, hero.id, args.slot),
        };
    }

    /** 用实际佩戴状态显示激活、空槽和已穿戴三个状态。 */
    private refresh(): void {
        const data = this.selection();
        if (!data) {
            this.close();
            return;
        }
        const slot = HeroArtifactUtils.slot(this.args!.slot)!;
        if (data.hero.level < slot.level || data.hero.star < slot.star) {
            this.close();
            return;
        }
        const templateId = data.item?.templateId ?? (data.activated ? undefined : slot.rewardTemplateId);
        const template = templateId ? HeroArtifactUtils.definition(templateId) : undefined;
        const face = templateId ? BagItemCatalog.face(templateId, 1) : null;
        const equipped = HeroRosterModel.instance.snapshot.artifacts!.items.filter(item => item.heroId === data.hero.id);
        const name = this.args!.slot === 1 ? GlobalI18n.instance.t("heroGrowth.artifact.ring") : GlobalI18n.instance.t("heroGrowth.artifact.necklace");
        this.detailPanel!.parent!.getComponent(UIStateSwitch)!.setState(data.activated ? "detail" : "activation");
        this.title!.string = GlobalI18n.instance.t("heroGrowth.artifact.slot", name);
        this.itemName!.string = face?.title ?? GlobalI18n.instance.t("heroGrowth.artifact.notEquipped", name);
        if (data.activated) {
            this.details!.string = data.item && template ? HeroArtifactUtils.description(template, equipped)
                : GlobalI18n.instance.t("heroGrowth.artifact.pickEquipped");
            GlobalRes.setSprite(this.icon, face?.icon ?? GameAssetPathUtils.gear(this.args!.slot === 1
                ? "artifacts_jiezhi" : "artifacts_xianglian"));
            GlobalRes.setSprite(this.iconFrame, face?.frame ?? GameAssetPathUtils.qualityFrame(0));
            const quality = templateId ? ProjectConfigStore.instance.getConfig(GlobalConfig.Item, templateId)?.rare_mark : undefined;
            const banner = "backpack-info_spr-banner-backpack-" + (quality ?? 1);
            GlobalRes.setSprite(this.itemHeader, quality === 2
                ? GameAssetPathUtils.sharedControl(banner) : GameAssetPathUtils.ui("bag", banner));
        } else {
            this.activationName!.string = face?.title ?? name;
            this.costs!.string = HeroArtifactUtils.costText(slot.costs);
            const reward = { itemId: slot.rewardTemplateId, quantity: 1 };
            this.activationPanel!.getComponent(RewardStrip)!.configure([reward], undefined, (node, item) => {
                GlobalRes.setSprite(node, item ? face?.icon ?? null : null);
                GlobalRes.setSprite(this.activationFrame, item ? face?.frame ?? GameAssetPathUtils.qualityFrame(0) : null);
            });
            this.artwork(this.activationTitle!, "artifacts_jihuo" + slot.slot);
            this.artwork(this.activationTip!, "artifacts_tips" + slot.slot);
        }
        this.updateButton(this.activateButton!, !data.activated && data.hero.level >= slot.level && data.hero.star >= slot.star);
        this.updateButton(this.wearButton!, data.activated);
        this.updateButton(this.removeButton!, !!data.item);
        this.updateButton(this.upgradeButton!, !!data.item && !!template?.upgradeTargets.length);
        this.updateButton(this.transformButton!, !!data.item && !!template?.transformTarget);
    }

    /** 激活标记保留每个部位的原美术，存在语种资源时优先显示对应版本。 */
    private artwork(node: Node, name: string): void {
        const path = GameAssetPathUtils.gear(name);
        node.getComponent(I18nSprite)!.configure(path + "-{locale}", path);
    }

    /** 激活券/钻石资格在点击时说明；真实扣款和赠品由服务端执行。 */
    private activate(): void {
        const slot = HeroArtifactUtils.slot(this.args!.slot)!;
        const controller = HeroArtifactController.instance;
        if (slot.costs.some(cost => controller.balance(cost.itemId) < cost.quantity)) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.artifact.activateMissing"));
            return;
        }
        this.change({ action: "ACTIVATE" });
    }

    /** 在当前格位选择闲置圣器，换装提交玩家看到的原件身份。 */
    private wear(): void {
        this.openPicker({
            title: GlobalI18n.instance.t("heroGrowth.artifact.choose"),
            empty: GlobalI18n.instance.t("heroGrowth.artifact.empty"),
            choices: () => HeroArtifactUtils.available(HeroRosterModel.instance.snapshot.artifacts, this.args!.slot)
                .map(item => this.itemChoice(item.templateId, item.instanceId, GlobalI18n.instance.t("heroGrowth.equip"))),
            choose: key => {
                const item = this.selection()?.item;
                this.change({ action: "EQUIP", instanceId: key, expectedInstanceId: item?.instanceId });
                return true;
            },
        });
    }

    /** 旧版卸下保留原件和圣器位置激活。 */
    private remove(): void {
        const item = this.selection()?.item;
        if (item) {
            this.change({ action: "UNEQUIP", instanceId: item.instanceId });
        }
    }

    /** 展示旧表对应的下一品质或两种完美分支，在同一列表中选择实际素材。 */
    private upgrade(): void {
        const data = this.selection();
        if (!data?.item) {
            return;
        }
        const current = data.item;
        const origin = HeroArtifactUtils.definition(current.templateId);
        if (!origin?.upgradeTargets.length) {
            return;
        }
        const draft: ArtifactUpgradeDraft = { heroes: new Map(), dummies: new Map(), instances: new Set() };
        this.openPicker({
            title: GlobalI18n.instance.t("heroGrowth.artifact.upgrade"),
            empty: GlobalI18n.instance.t("heroGrowth.artifact.noRecipe"),
            choices: () => draft.target ? this.materialChoices(data.hero, draft) :
                origin.upgradeTargets.map(target => this.itemChoice(target, "target:" + target, GlobalI18n.instance.t("heroGrowth.select"))),
            choose: key => this.chooseUpgrade(current, draft, key),
        });
    }

    /** 逐行列出原配方需求，并排除已经被其他行选中的英雄。 */
    private materialChoices(hero: OwnedHeroData, draft: ArtifactUpgradeDraft): readonly HeroGrowthChoice[] {
        const target = draft.target!;
        const state = HeroRosterModel.instance.snapshot;
        const rows: HeroGrowthChoice[] = [{
            ...this.itemChoice(target.templateId, "submit", GlobalI18n.instance.t("heroGrowth.upgrade")),
            caption: HeroArtifactUtils.costText(target.upgradeCosts),
        }, {
            key: "return", title: GlobalI18n.instance.t("heroGrowth.artifact.reselect"), caption: "", icon: null, action: GlobalI18n.instance.t("heroGrowth.back"),
        }];
        for (const cost of target.upgradeCosts) {
            if (HeroArtifactUtils.definition(cost.itemId)) {
                rows.push(...state.artifacts!.items.filter(item => !item.heroId && item.templateId === cost.itemId)
                    .map(item => this.itemChoice(item.templateId, "instance:" + item.instanceId,
                        draft.instances.has(item.instanceId) ? GlobalI18n.instance.t("heroGrowth.cancel") : GlobalI18n.instance.t("heroGrowth.select"))));
            }
        }
        target.heroMaterials.forEach((rule, row) => {
            const selected = draft.heroes.get(row);
            const reserved = new Set(Array.from(draft.heroes).filter(([index]) => row !== index)
                .reduce<string[]>((ids, entry) => ids.concat(Array.from(entry[1])), []));
            const count = (selected?.size ?? 0) + (draft.dummies.get(row) ?? 0);
            if (rule.replacementItemId) {
                const face = BagItemCatalog.face(rule.replacementItemId, 1);
                rows.push({
                    key: "dummy:" + row, title: face.title,
                    caption: GlobalI18n.instance.t("heroGrowth.artifact.selected", draft.dummies.get(row) ?? 0, rule.count),
                    icon: face.icon, action: GlobalI18n.instance.t("heroGrowth.artifact.add"),
                });
            }
            for (const candidate of HeroArtifactUtils.candidates(hero, rule, state.heroes)) {
                const face = HeroCatalog.find(candidate.templateId);
                if (!reserved.has(candidate.id) && face) {
                    rows.push({
                        key: `hero:${row}:${candidate.id}`, title: face.name,
                        caption: GlobalI18n.instance.t("heroGrowth.artifact.material", rule.star, count, rule.count), icon: face.icon,
                        action: selected?.has(candidate.id) ? GlobalI18n.instance.t("heroGrowth.cancel") : GlobalI18n.instance.t("heroGrowth.select"),
                    });
                }
            }
        });
        return rows;
    }

    /** 更新本窗草稿；只有点升星且材料齐全才打开资产确认。 */
    private chooseUpgrade(current: HeroArtifactItem, draft: ArtifactUpgradeDraft, key: string): boolean {
        const [kind, value, id] = key.split(":");
        if (kind === "target" || kind === "return") {
            draft.target = kind === "target" ? HeroArtifactUtils.definition(Number(value)) : undefined;
            draft.heroes.clear();
            draft.dummies.clear();
            draft.instances.clear();
        } else if (kind === "instance") {
            if (!draft.instances.delete(value)) {
                draft.instances.add(value);
            }
        } else if (kind === "dummy" || kind === "hero") {
            this.selectHeroMaterial(draft, Number(value), kind === "hero" ? id : undefined);
        } else if (kind === "submit") {
            return this.submitUpgrade(current, draft);
        }
        return false;
    }

    /** 按配方行份数限制选择；再次点满额傀儡恢复为零。 */
    private selectHeroMaterial(draft: ArtifactUpgradeDraft, index: number, heroId?: string): void {
        const rule = draft.target!.heroMaterials[index];
        const picked = draft.heroes.get(index) ?? new Set<string>();
        const dummies = draft.dummies.get(index) ?? 0;
        if (heroId) {
            if (!picked.delete(heroId) && picked.size + dummies < rule.count) {
                picked.add(heroId);
            }
            draft.heroes.set(index, picked);
        } else {
            const reserved = Array.from(draft.dummies).filter(([row]) => row !== index
                && draft.target!.heroMaterials[row].replacementItemId === rule.replacementItemId)
                .reduce((count, entry) => count + entry[1], 0);
            const balance = HeroArtifactController.instance.balance(rule.replacementItemId) - reserved;
            if (balance > dummies && picked.size + dummies < rule.count) {
                draft.dummies.set(index, dummies + 1);
            } else {
                draft.dummies.set(index, 0);
            }
        }
    }

    /** 复核草稿完整性并在确认后提交实际选择，服务端仍验证实时库存和资格。 */
    private submitUpgrade(current: HeroArtifactItem, draft: ArtifactUpgradeDraft): boolean {
        const target = draft.target!;
        const controller = HeroArtifactController.instance;
        const state = HeroRosterModel.instance.snapshot.artifacts!;
        const covered = target.upgradeCosts.every(cost => HeroArtifactUtils.definition(cost.itemId)
            ? state.items.filter(row => row.templateId === cost.itemId && draft.instances.has(row.instanceId)).length === cost.quantity
            : controller.balance(cost.itemId) >= cost.quantity);
        const materials = target.heroMaterials.every((rule, index) =>
            (draft.heroes.get(index)?.size ?? 0) + (draft.dummies.get(index) ?? 0) === rule.count);
        if (!covered || !materials) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("heroGrowth.artifact.upgradeMissing"));
            return false;
        }
        const materialHeroIds = Array.from(draft.heroes.values()).reduce<string[]>((ids, row) => ids.concat(Array.from(row)), []);
        const replacementItemIds = target.heroMaterials.reduce<number[]>((ids, row, index) => {
            const count = draft.dummies.get(index) ?? 0;
            return ids.concat(Array<number>(count).fill(row.replacementItemId));
        }, []);
        const targetName = BagItemCatalog.face(target.templateId, 1).title;
        this.confirm(GlobalI18n.instance.t("heroGrowth.artifact.upgrade"), GlobalI18n.instance.t("heroGrowth.artifact.upgradeConfirm", targetName), () => this.change({
            action: "UPGRADE", instanceId: current.instanceId, targetTemplateId: target.templateId,
            materialInstanceIds: Array.from(draft.instances), materialHeroIds, replacementItemIds,
        }));
        return true;
    }

    /** 完美转换只展示当前配置对应目标与费用，确认后使用原佩戴实例。 */
    private transform(): void {
        const current = this.selection()?.item;
        const definition = current && HeroArtifactUtils.definition(current.templateId);
        if (!current || !definition?.transformTarget) {
            return;
        }
        const target = BagItemCatalog.face(definition.transformTarget, 1).title;
        this.confirm(GlobalI18n.instance.t("heroGrowth.artifact.transformTitle"), GlobalI18n.instance.t("heroGrowth.artifact.transformConfirm", HeroArtifactUtils.costText(definition.transformCosts), target),
            () => this.change({ action: "TRANSFORM", instanceId: current.instanceId, targetTemplateId: definition.transformTarget }));
    }

    /** 复用同一物品图标与名称生成选择条目。 */
    private itemChoice(templateId: number, key: string, action: string): HeroGrowthChoice {
        const face = BagItemCatalog.face(templateId, 1);
        const definition = HeroArtifactUtils.definition(templateId);
        const quality = ProjectConfigStore.instance.getConfig(GlobalConfig.Item, templateId)?.rare_mark;
        return {
            key, title: face.title, caption: definition ? GlobalI18n.instance.t("heroGrowth.score", LocalizedNumberUtils.formatCompact(definition.score)) : "",
            icon: face.icon, quality, action,
        };
    }

    /** 添加当前英雄槽位标识并交给应用唯一的协议入口。 */
    private change(request: Omit<HeroArtifactRequest, "heroId" | "slot">): void {
        const args = this.args;
        if (args) {
            HeroArtifactController.instance.change({ ...request, heroId: args.heroId, slot: args.slot });
        }
    }

    /** 资产操作确认用通用弹窗，取消只返回当前圣器。 */
    private confirm(title: string, message: string, onConfirm: () => void): void {
        void GlobalUI.instance.openChild(this, ConfirmView, { title, message, onConfirm }).catch(() => {
            /* 统一窗口入口会反馈加载失败。 */
        });
    }

    /** 圣器、目标和素材使用已有虚拟滚动窗口。 */
    private openPicker(args: Parameters<HeroGrowthPickerView["onOpen"]>[0]): void {
        void GlobalUI.instance.openChild(this, HeroGrowthPickerView, args).catch(() => {
            /* 统一窗口入口会反馈加载失败。 */
        });
    }

    /** 只显示当前状态能使用的操作，在发送期间按控制器等待状态禁用。 */
    private updateButton(button: Button, visible: boolean): void {
        button.node.active = visible;
        button.interactable = visible && !HeroArtifactController.instance.busy;
    }
}
