/**
 * 英雄详情的升星、觉醒、宝石、神装和天赋面板。各套布局在 Prefab 中独立编排，素材选择由本面板暂存。
 * 所有消耗、穿戴和探宝交给对应控制器，读取同一版名册与背包快照。
 */
import type { HeroStarMaterialsData } from "../data/HeroControllerData";
import type { GodEquipmentItem, HeroStarMaterialRow } from "../data/HeroUtilityData";
import type { HeroGrowthChoice } from "../data/HeroViewData";
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { HeroAwakenPanel } from "./HeroAwakenPanel";
import { BagGodEquipmentInfoView } from "../../bag/ui/BagGodEquipmentInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroStarController } from "../HeroStarController";
import { HeroJewelController } from "../HeroJewelController";
import { HeroGodEquipmentController } from "../HeroGodEquipmentController";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroCatalog } from "../utils/HeroCatalog";
import { HeroGrowthDisplayUtils } from "../utils/HeroGrowthDisplayUtils";
import { HeroStarUtils } from "../utils/HeroStarUtils";
import { HeroJewelUtils } from "../utils/HeroJewelUtils";
import { HeroGodEquipmentUtils } from "../utils/HeroGodEquipmentUtils";
import { HeroGrowthPickerView } from "./HeroGrowthPickerView";
import { HeroTalentUtils } from "../utils/HeroTalentUtils";
import { HeroTalentEvent } from "../utils/HeroTalentEvent";
import { HeroTalentLearnView } from "./HeroTalentLearnView";
import { HeroTalentUpgradeView } from "./HeroTalentUpgradeView";
import { HeroTalentCatalogView } from "./HeroTalentCatalogView";
import { RulesView } from "../../common/ui/RulesView";
import { HeroCreationView } from "./HeroCreationView";
import { HeroGodEquipmentDrawNavigation } from "./HeroGodEquipmentDrawNavigation";
import { HeroGodEquipmentCatalogView } from "./HeroGodEquipmentCatalogView";
import { HeroGodEquipmentShopView } from "./HeroGodEquipmentShopView";
import { HeroEvent } from "../utils/HeroEvent";

/** 当前绘制的格位和对应入口，隐藏的格位不保留操作。 */
interface GrowthSlot {
    readonly label: string;
    readonly icon: string | null;
    readonly click: () => void;
}

/** 底部按钮只描述意图，服务器控制资格和价格。 */
interface GrowthAction {
    readonly label: string;
    readonly click: () => void;
}

const { ccclass, property } = _decorator;
const i18n = GlobalI18n.instance;
const jewelSlots = [
    { title: "hero.growth.jewelAttack", stat: "hero.detail.attack", hint: "hero.detail.jewelAttackHint", available: "hero.detail.jewelAttackAvailable" },
    { title: "hero.growth.jewelHealth", stat: "hero.detail.health", hint: "hero.detail.jewelHealthHint", available: "hero.detail.jewelHealthAvailable" },
    { title: "hero.growth.jewelSpeed", stat: "hero.detail.speed", hint: "hero.detail.jewelSpeedHint", available: "hero.detail.jewelSpeedAvailable" },
] as const;
const divineSlots = ["hero.growth.godSlotCodex", "hero.detail.ring", "hero.growth.godSlotHeadgear", "hero.growth.godSlotPendant"];
const slotOffsets = [0, 3, 6, 10];
const actionOffsets = [0, 2, 7, 12];

@ccclass("HeroGrowthPanel")
export class HeroGrowthPanel extends Component {
    /** 觉醒与升星互斥，复用第二页签。 */
    @property(HeroAwakenPanel) awakenPanel: HeroAwakenPanel | null = null;
    /** 末两段固定道具、可替代材料和名册数量。 */
    @property([Button]) starCosts: Button[] = [];
    @property([Node]) starCostIcons: Node[] = [];
    @property([Label]) starCostNames: Label[] = [];
    @property(Button) starAlternative: Button | null = null;
    @property(Node) starAlternativeIcon: Node | null = null;
    @property(Label) starAlternativeText: Label | null = null;
    @property(Label) starRosterCount: Label | null = null;
    /** 按升星、宝石、神装、天赋排序的静态布局，只显示当前页。 */
    @property([Node]) panels: Node[] = [];
    @property([Button]) talentSlots: Button[] = [];
    @property([Sprite]) talentIcons: Sprite[] = [];
    @property([Label]) talentNames: Label[] = [];
    @property([Node]) talentDots: Node[] = [];
    @property(Button) talentCatalog: Button | null = null;
    @property(Button) talentShop: Button | null = null;
    @property(Button) talentRules: Button | null = null;
    /** 按页分别展示升星返还和条件、宝石套装、神装门槛。 */
    @property([Label]) summaries: Label[] = [];
    /** 三页选择格，依次绑定三行材料、三个宝石槽、四个神装槽。 */
    @property([Button]) slots: Button[] = [];
    /** 各槽的资产图标，独立于预制体中固定的格位底图。 */
    @property([Node]) icons: Node[] = [];
    /** 按槽对应的配置名称、已装备名称或门槛。 */
    @property([Label]) slotsText: Label[] = [];
    /** 按三页顺序绑定的操作按钮，按当前页绑定动作。 */
    @property([Button]) actions: Button[] = [];
    /** 随页签显示操作文案。 */
    @property([Label]) actionsText: Label[] = [];
    /** 三行材料右上角的已选和需求数量。 */
    @property([Label]) starCounts: Label[] = [];
    /** 三行材料品质框，随配方星级着色。 */
    @property([Node]) starFrames: Node[] = [];
    /** 升星材料按钮的可用提醒锚点，顺序与材料格一致。 */
    @property([Node]) starReminderAnchors: Node[] = [];
    /** 每张素材卡按从左到右绑定五枚星标。 */
    @property([Node]) materialStars: Node[] = [];
    /** 十星素材的翼徽，按配方行顺序绑定。 */
    @property([Node]) materialBadges: Node[] = [];
    /** 十星以上素材叠在翼徽上的星级数字。 */
    @property([Node]) materialBadgeNumbers: Node[] = [];
    /** 当前星级的五枚普通星标，按从箭头向外的顺序绑定。 */
    @property([Node]) fromStars: Node[] = [];
    /** 目标星级的五枚普通星标，按从箭头向外的顺序绑定。 */
    @property([Node]) toStars: Node[] = [];
    /** 当前星级达到十星时显示的翅膀底图。 */
    @property(Node) fromBadge: Node | null = null;
    /** 目标星级达到十星时显示的翅膀底图。 */
    @property(Node) toBadge: Node | null = null;
    /** 当前星级超过十星时叠在翅膀上的数字。 */
    @property(Node) fromBadgeNumber: Node | null = null;
    /** 目标星级超过十星时叠在翅膀上的数字。 */
    @property(Node) toBadgeNumber: Node | null = null;
    /** 当前与目标星级的等级上限。 */
    @property(Label) starLevel: Label | null = null;
    /** 配置中本次变化的技能等级。 */
    @property(Label) starSkills: Label | null = null;
    /** 攻击、生命提升的固定标题。 */
    @property(Label) starBonus: Label | null = null;
    /** 配置中本次升星显示的攻击、生命提升比例。 */
    @property(Label) starBonusValue: Label | null = null;
    /** 星标与箭头在没有进一步配方时一同隐藏。 */
    @property(Node) starProgress: Node | null = null;
    /** 材料卡和升星操作所在的背景，只在有配方时显示。 */
    @property(Node) starMaterials: Node | null = null;
    /** 宝石右栏的属性说明，与三个槽位的顺序相同。 */
    @property([Label]) jewelDetails: Label[] = [];
    /** 已解锁的空槽显示绿色加号。 */
    @property([Node]) jewelPlus: Node[] = [];
    /** 未解锁的槽显示锁。 */
    @property([Node]) jewelLocks: Node[] = [];
    /** 攻击、生命、速度槽以及一键镶嵌按钮的提醒锚点。 */
    @property([Node]) jewelReminderAnchors: Node[] = [];
    /** 宝石右栏的已镶图标，小于圆盘上的宝石图标。 */
    @property([Node]) jewelAttributeIcons: Node[] = [];
    /** 已镶嵌时对应孔位下方的彩色宝石座。 */
    @property([Node]) jewelRings: Node[] = [];
    /** 符合当前套装星级时点亮的三段圆环。 */
    @property([Node]) jewelArcs: Node[] = [];
    /** 圆盘中央套装纹章，达到三槽门槛时点亮。 */
    @property(Node) jewelSeal: Node | null = null;

    /** 真正拥有各选择窗的英雄详情，父页退出时由 GlobalUI 一起关闭。 */
    private owner: BaseView | null = null;
    /** 当前已展示的英雄实例，关闭详情或切换对象时丢弃素材草稿。 */
    private hero: OwnedHeroData | null = null;
    /** 当前显示的培养页签索引，0 表示普通培养。 */
    private tab = 0;
    /** 只保存尚未提交的升星选择，以配方行号索引。 */
    private materials: HeroStarMaterialsData[] = [];
    /** 每次刷新都替换按钮动作，隐藏的按钮不使用上次页签行为。 */
    private slotActions: readonly GrowthSlot[] = [];
    /** 每次刷新按当前配方或槽位设置真实动作。 */
    private commands: readonly (GrowthAction | null)[] = [];
    /** 一次启用期由公共按钮和语言表持有的退订。 */
    private readonly listeners: Array<() => void> = [];
    /** 按材料格索引保存公共红点，随面板销毁。 */
    private starReminders: (RedDotBinding | null)[] = [];
    /** 按宝石槽位或一键镶嵌按钮复用实例，隐藏时解除订阅。 */
    private jewelReminders: (RedDotBinding | null)[] = [];

    /** 组件挂载时装配红点锚点。 */
    protected onLoad(): void {
        this.starReminders = this.starReminderAnchors.map(anchor => anchor ? RedDotBinding.atAnchor(anchor) : null);
        this.jewelReminders = this.jewelReminderAnchors.map(anchor => anchor ? RedDotBinding.atAnchor(anchor) : null);
    }

    /** 进入培养面板时注册各槽动作并读取当前英雄。 */
    protected onEnable(): void {
        this.talentSlots.forEach((button, index) => {
            this.listeners.push(UIButton.bind(button.node, () => this.openTalent(index + 1)));
        });
        if (this.talentCatalog && this.talentRules && this.talentShop) {
            this.listeners.push(UIButton.bind(this.talentCatalog.node, () => {
                void GlobalUI.instance.openChild(this.owner!, HeroTalentCatalogView).catch(() => {});
            }), UIButton.bind(this.talentShop.node, this.openTalentShop), UIButton.bind(this.talentRules.node, () => {
                void GlobalUI.instance.openChild(this.owner!, RulesView, {
                    title: GlobalI18n.instance.t("heroTalent.title"),
                    message: GlobalI18n.instance.t("heroTalent.rules"),
                }).catch(() => {});
            }));
        }
        this.slots.forEach((button, index) => {
            this.listeners.push(UIButton.bind(button.node, () => {
                this.slotActions[index - slotOffsets[this.tab - 1]]?.click();
            }));
        });
        this.actions.forEach((button, index) => {
            this.listeners.push(UIButton.bind(button.node, () => {
                this.commands[index - actionOffsets[this.tab - 1]]?.click();
            }));
        });
        this.starCosts.forEach((button, index) => {
            this.listeners.push(UIButton.bind(button.node, () => this.openStarCost(index)));
        });
        this.listeners.push(UIButton.bind(this.starAlternative!.node, () => {
            const hero = this.hero;
            const row = hero && HeroStarUtils.recipe(hero)?.rows[1];
            if (hero && row?.replacementItemId) {
                this.chooseStarMaterials(hero, row);
            }
        }), i18n.subscribe(() => this.refresh()));
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refresh);
        GlobalEvent.instance.on(HeroEvent.StarUpdated, this, this.refresh);
        GlobalEvent.instance.on(HeroEvent.AwakenUpdated, this, this.refresh);
        GlobalEvent.instance.on(HeroEvent.JewelUpdated, this, this.refresh);
        GlobalEvent.instance.on(HeroEvent.GodEquipmentUpdated, this, this.refresh);
        this.refresh();
    }

    /** 停用时隐藏材料提醒并解除宝石订阅，保留实例供页签复用。 */
    protected onDisable(): void {
        for (const stop of this.listeners?.splice(0) ?? []) {
            stop();
        }
        GlobalEvent.instance.offTarget(this);
        this.starReminders?.forEach(binding => binding?.setVisible(false));
        this.bindJewelReminders(null);
    }

    /** 随详情销毁释放当前选择和红点，避免旧英雄窗口继续更新。 */
    protected onDestroy(): void {
        this.onDisable();
        this.starReminders?.forEach(binding => binding?.dispose());
        this.jewelReminders?.forEach(binding => binding?.dispose());
        this.starReminders = [];
        this.jewelReminders = [];
        this.owner = null;
        this.hero = null;
        this.materials = [];
    }

    /** 进入页签或同步名册；切英雄时重置草稿，离开宝石页时解除槽位提醒。 */
    public show(owner: BaseView, tab: number, hero: OwnedHeroData): void {
        if (hero.id !== this.hero?.id || hero.star !== this.hero.star) {
            this.materials = [];
        }
        this.owner = owner;
        this.hero = hero;
        this.tab = tab;
        if (tab !== 2) {
            this.bindJewelReminders(null);
        }
        const awaken = tab === 1 && HeroStarUtils.canAwaken(hero);
        this.awakenPanel!.node.active = awaken;
        this.panels.forEach((panel, index) => {
            panel.active = !awaken && index === tab - 1;
        });
        this.refresh();
    }

    /** 刷新当前正在展示的页签，从名册取最新已穿数据。 */
    private refresh(): void {
        if (!this.node.isValid || !this.node.activeInHierarchy || !this.hero) {
            return;
        }
        const hero = HeroRosterModel.instance.snapshot.heroes.find(value => value.id === this.hero?.id);
        if (!hero) {
            return;
        }
        if (hero.star !== this.hero.star) {
            this.materials = [];
        }
        this.hero = hero;
        switch (this.tab) {
            case 1:
                if (HeroStarUtils.canAwaken(hero)) {
                    this.awakenPanel!.show(this.owner!, hero);
                } else {
                    this.renderStar(hero);
                }
                break;
            case 2: this.renderJewels(hero); break;
            case 3: this.renderDivine(hero); break;
            case 4: this.renderTalent(hero); break;
        }
    }

    /** 槽位按编号读取，支持先领悟第二槽；当前星级决定入口。 */
    private renderTalent(hero: OwnedHeroData): void {
        const reminders = HeroTalentUtils.reminderSlots(hero);
        this.talentSlots.forEach((button, index) => {
            const slot = index + 1;
            const star = HeroTalentUtils.unlockStars[index];
            const locked = hero.star < star;
            const skill = HeroTalentUtils.slot(hero, slot);
            const row = skill && HeroTalentUtils.get(skill.skillType, skill.level);
            const icon = this.talentIcons[index];
            const path = locked ? "hero/ui/hero-info_spr-lock" : row
                ? GameAssetPathUtils.skill(row.skillType + row.level - 1) : GameAssetPathUtils.chrome("other_spr-add-1");
            GlobalRes.setSprite(icon.node, path, () => this.hero === hero && this.tab === 4);
            icon.node.setScale(row ? 1 : 0.62, row ? 1 : 0.62, 1);
            this.talentNames[index].string = locked ? GlobalI18n.instance.t("heroTalent.locked", star)
                : row ? HeroTalentUtils.skillName(row) + " Lv." + row.level : "";
            button.interactable = !locked;
            this.talentDots[index].active = reminders.includes(slot);
        });
    }

    private readonly openTalentShop = (): void => {
        GlobalEvent.instance.emit(HeroTalentEvent.ShopRequested, undefined);
    };

    private openTalent(slot: number): void {
        const hero = this.hero!;
        const dialog = HeroTalentUtils.slot(hero, slot) ? HeroTalentUpgradeView : HeroTalentLearnView;
        void GlobalUI.instance.openChild(this.owner!, dialog, {
            heroId: hero.id, slot, openShop: this.openTalentShop,
        }).catch(() => {});
    }

    /** 将已算出的展示交给静态格位和操作按钮。 */
    private render(slots: readonly GrowthSlot[], actions: readonly (GrowthAction | null)[], text: string): void {
        this.slotActions = slots;
        this.commands = actions;
        const section = this.tab - 1;
        this.summaries[section].string = text;
        for (let index = slotOffsets[section]; index < slotOffsets[section + 1]; index++) {
            const button = this.slots[index];
            const slot = slots[index - slotOffsets[section]];
            button.node.active = !!slot;
            button.interactable = !!slot;
            if (slot) {
                this.slotsText[index].string = slot.label;
                const icon = this.icons[index];
                icon.active = !!slot.icon;
                GlobalRes.setSprite(icon, slot.icon);
            }
        }
        for (let index = actionOffsets[section]; index < actionOffsets[section + 1]; index++) {
            const button = this.actions[index];
            const action = actions[index - actionOffsets[section]];
            button.node.active = !!action;
            button.interactable = !!action;
            if (action) {
                this.actionsText[index].string = action.label;
            }
        }
    }

    /** 对照当前和下一星配置，展示等级上限、技能成长、配方与返还。 */
    private renderStar(hero: OwnedHeroData): void {
        const recipe = HeroStarUtils.recipe(hero);
        this.starProgress!.active = !!recipe;
        this.starMaterials!.active = !!recipe;
        for (const label of [this.starLevel, this.starSkills, this.starBonus, this.starBonusValue]) {
            label!.node.active = !!recipe;
        }
        if (!recipe) {
            this.render([], [], i18n.t("hero.growth.maxStars"));
            return;
        }
        const config = ProjectConfigStore.instance;
        const before = config.requireConfig(GlobalConfig.HeroStar, recipe.fromStar);
        const after = config.requireConfig(GlobalConfig.HeroStar, recipe.toStar);
        this.showRank(recipe.fromStar, this.fromStars, this.fromBadge!, this.fromBadgeNumber!);
        this.showRank(recipe.toStar, this.toStars, this.toBadge!, this.toBadgeNumber!);
        this.starLevel!.string = i18n.t("hero.growth.levelCap", before.level_limit, after.level_limit);
        const skillsBefore = [before.skill1, before.skill2, before.skill3, before.skill4];
        const skillsAfter = [after.skill1, after.skill2, after.skill3, after.skill4];
        const changed = skillsAfter.findIndex((value, index) => value !== skillsBefore[index]);
        const allSkillsChanged = changed === 0 && skillsAfter.every((value, index) =>
            value === skillsAfter[0] && skillsBefore[index] === skillsBefore[0] && value !== skillsBefore[index]);
        this.starSkills!.string = changed === -1 ? "" :
            `${allSkillsChanged ? i18n.t("hero.growth.allSkills") : i18n.t("hero.growth.skillNumber", changed + 1)} Lv.${skillsBefore[changed]} → Lv.${skillsAfter[changed]}`;
        this.starBonus!.string = hero.star >= 5 ? i18n.t("hero.growth.statGain") : i18n.t("hero.growth.speedGain");
        this.starBonusValue!.string = hero.star >= 5 ? `${before.attack_show ?? 0}% / ${before.hp_show ?? 0}%` : "10";
        const highStar = recipe.toStar >= 13;
        this.starCosts.forEach((button, index) => {
            button.node.active = highStar;
            if (!highStar) {
                return;
            }
            const cost = recipe.costs[index];
            const balance = BagModel.instance.quantity(cost.itemId);
            const face = BagItemCatalog.face(cost.itemId, balance);
            GlobalRes.setSprite(this.starCostIcons[index], face.icon);
            this.starCostNames[index].string = `${face.title} ${balance}/${cost.quantity} ›`;
            button.interactable = true;
        });
        const substitute = recipe.rows[1]?.replacementItemId;
        this.starAlternative!.node.active = highStar && !!substitute;
        if (highStar && substitute) {
            const stock = BagModel.instance.quantity(substitute);
            const face = BagItemCatalog.face(substitute, stock);
            this.starAlternative!.interactable = true;
            GlobalRes.setSprite(this.starAlternativeIcon!, face.icon);
            this.starAlternativeText!.string = i18n.t("hero.awaken.substitute", face.title, stock);
        }
        this.starRosterCount!.node.active = !!recipe.minimumOwnedHeroes;
        const costText = highStar ? "" : recipe.costs.map(cost => {
            const face = BagItemCatalog.face(cost.itemId, 1);
            return `${face.title} ${BagModel.instance.quantity(cost.itemId)}/${cost.quantity}`;
        }).join("　");
        const roleLevel = recipe.roleLevel > 0 ? i18n.t("hero.growth.roleLevel", recipe.roleLevel) : "";
        const worldLevel = recipe.worldLevel > 0 ? i18n.t("hero.growth.worldLevel", recipe.worldLevel) : "";
        const conditionText = [
            roleLevel && worldLevel ? i18n.t("hero.growth.eitherLevel", roleLevel, worldLevel) : roleLevel || worldLevel,
            recipe.minimumOwnedHeroes ? i18n.t("hero.growth.rosterRequirement", recipe.minimumOwnedHeroes, recipe.minimumOwnedStar) : "",
        ].filter(Boolean).join(" · ");
        const roster = HeroRosterModel.instance.snapshot.heroes;
        if (recipe.minimumOwnedHeroes) {
            this.starRosterCount!.string = i18n.t("hero.awaken.owned", recipe.minimumOwnedStar,
                HeroStarUtils.ownedCount(recipe, roster), recipe.minimumOwnedHeroes);
        }
        const target = HeroCatalog.find(hero.templateId);
        const slots = recipe.rows.map((row, index) => {
            const choice = this.materials.find(value => value.row === row.row);
            const selected = roster.find(value => value.id === choice?.heroIds[0]);
            const element = row.element === -1 ? target?.elem ?? 0 : row.element;
            const stock = row.replacementItemId === null ? 0 : BagModel.instance.quantity(row.replacementItemId);
            const chosenHeroes = choice?.heroIds.length ?? 0;
            const count = Math.min(row.count, chosenHeroes + (choice?.useReplacement ? stock : 0));
            const icon = selected ? HeroCatalog.find(selected.templateId)?.icon
                : choice?.useReplacement && row.replacementItemId !== null
                    ? BagItemCatalog.face(row.replacementItemId, stock).icon
                    : row.templateId === -1 ? target?.icon
                        : row.templateId > 0 ? HeroCatalog.find(row.templateId)?.icon
                            : GameAssetPathUtils.item(20_000_000 + 100_000 * element + 1000 * Math.min(5, Math.max(3, row.star)));
            this.starCounts[index].string = `${count}/${row.count}`;
            const occupied = this.materials.reduce<string[]>((ids, other) => {
                if (other.row !== row.row) {
                    ids.push(...other.heroIds);
                }
                return ids;
            }, []);
            const canChoose = HeroStarUtils.candidates(hero, row, roster, occupied).length + stock >= row.count;
            this.starReminders[index]?.setVisible(count < row.count && canChoose);
            const rarity = row.star >= 10 ? 5 : row.star >= 5 ? 4 : Math.max(1, row.star - 1);
            GlobalRes.setSprite(this.starFrames[index], GameAssetPathUtils.qualityFrame(rarity));
            this.showRank(row.star, this.materialStars.slice(index * 5, (index + 1) * 5),
                this.materialBadges[index], this.materialBadgeNumbers[index]);
            this.slotsText[index].node.active = highStar;
            const label = highStar ? i18n.t("hero.awaken.material", row.star, i18n.t(row.templateId === -1
                ? "heroGrowth.star.sameHero" : row.element === -1 ? "heroGrowth.star.sameElement" : "heroGrowth.star.anyElement"))
                : row.label;
            return { label, icon: icon ?? null, click: () => this.chooseStarMaterials(hero, row) };
        });
        this.render(slots, [
            { label: i18n.t("hero.detail.ascend"), click: () => this.submitStar(hero) },
            { label: i18n.t("hero.detail.creationJump"), click: () => this.openCreation(hero.templateId) },
        ], [costText, conditionText, i18n.t("hero.growth.materialRefund")].filter(Boolean).join("\n"));
    }

    /** 缺少星痕或觉醒之魂时仍能从材料详情进入其本服供给点。 */
    private openStarCost(index: number): void {
        const cost = this.hero && HeroStarUtils.recipe(this.hero)?.costs[index];
        if (cost && this.owner) {
            const itemId = cost.itemId;
            const args = itemId === 901903 || itemId === 902054 ? { source: "material" as const, itemId }
                : { source: "description" as const, face: BagItemCatalog.face(itemId, BagModel.instance.quantity(itemId)) };
            void GlobalUI.instance.openChild(this.owner, BagInfoView, args)
                .catch(() => { /* 由框架统一提示开窗失败。 */ });
        }
    }

    /** 从升星页进入创造法阵，预选当前英雄模板。 */
    private openCreation(templateId: number): void {
        if (this.owner) {
            void GlobalUI.instance.openChild(this.owner, HeroCreationView, { templateId })
                .catch(() => { /* 框架统一处理开窗失败。 */ });
        }
    }

    /** 在升星前后和材料卡上应用与英雄标题相同的星级图案。 */
    private showRank(rank: number, stars: readonly Node[], badge: Node, badgeNumber: Node): void {
        const { count, frame, badge: badgeFrame, number: numberFrame } = HeroGrowthDisplayUtils.starAppearance(rank);
        stars.forEach((star, index) => {
            star.active = index < count;
            if (star.active) {
                GlobalRes.setSprite(star, frame);
            }
        });
        badge.active = !!badgeFrame;
        badgeNumber.active = !!numberFrame;
        GlobalRes.setSprite(badge, badgeFrame);
        GlobalRes.setSprite(badgeNumber, numberFrame);
    }

    /** 保留已选素材可反选，其他行的选择仍占用，替代道具须由玩家明确选择。 */
    private chooseStarMaterials(hero: OwnedHeroData, material: HeroStarMaterialRow): void {
        const current = () => this.materials.find(value => value.row === material.row)
            ?? { row: material.row, heroIds: [], useReplacement: false };
        this.openPicker({
            title: material.label,
            empty: i18n.t("hero.growth.noMaterials"),
            choices: () => {
                const selected = current();
                const occupied: string[] = [];
                for (const row of this.materials) {
                    if (row.row !== material.row) {
                        occupied.push(...row.heroIds);
                    }
                }
                const roster = HeroRosterModel.instance.snapshot.heroes;
                const choices = HeroStarUtils.candidates(hero, material, roster, occupied).map(value => {
                    const face = HeroCatalog.find(value.templateId);
                    return {
                        key: value.id, title: face?.name ?? i18n.t("hero.detail.title"), caption: i18n.t("hero.growth.levelAndStars", value.level, value.star),
                        icon: face?.icon ?? null, action: selected.heroIds.includes(value.id) ? i18n.t("hero.growth.cancel") : i18n.t("hero.growth.select"),
                    };
                });
                if (material.replacementItemId && selected.heroIds.length < material.count) {
                    const itemId = material.replacementItemId;
                    const stock = BagModel.instance.quantity(itemId);
                    const face = BagItemCatalog.face(itemId, stock);
                    choices.push({ key: "replacement", title: face.title, caption: i18n.t("hero.growth.owned", LocalizedNumberUtils.formatCompact(stock)),
                        icon: face.icon, action: selected.useReplacement ? i18n.t("hero.growth.cancel") : i18n.t("hero.growth.substitute") });
                }
                return choices;
            },
            choose: key => {
                const selected = current();
                if (key === "replacement" && !selected.useReplacement && material.replacementItemId
                    && BagModel.instance.quantity(material.replacementItemId) < 1) {
                    GlobalUI.instance.toast(i18n.t("hero.awaken.shortage", BagItemCatalog.face(material.replacementItemId, 1).title, 1));
                    return false;
                }
                const ids = selected.heroIds.includes(key) ? selected.heroIds.filter(id => id !== key)
                    : selected.heroIds.length < material.count && key !== "replacement"
                        ? [...selected.heroIds, key] : selected.heroIds;
                const useReplacement = ids.length < material.count
                    && (key === "replacement" ? !selected.useReplacement : selected.useReplacement);
                const row = { row: material.row, heroIds: ids, useReplacement };
                this.materials = [...this.materials.filter(value => value.row !== material.row), row];
                this.refresh();
                return false;
            },
        });
    }

    /** 玩家确认前确认各行已填满，最终扣除、死锁恢复和原回执由服务端处理。 */
    private submitStar(hero: OwnedHeroData): void {
        const recipe = HeroStarUtils.recipe(hero);
        const stars = HeroStarController.instance;
        if (!recipe || stars.busy) {
            return;
        }
        const gate = stars.gateMessage(recipe);
        if (gate) {
            GlobalUI.instance.toast(gate);
            return;
        }
        const selections = recipe.rows.map(row => this.materials.find(value => value.row === row.row));
        const complete = selections.every((value, index) => {
            const row = recipe.rows[index];
            const missing = row.count - (value?.heroIds.length ?? 0);
            return missing === 0 || (value?.useReplacement === true && row.replacementItemId !== null
                && BagModel.instance.quantity(row.replacementItemId) >= missing);
        });
        const shortage = recipe.costs.find(cost => BagModel.instance.quantity(cost.itemId) < cost.quantity);
        if (!complete || shortage) {
            GlobalUI.instance.toast(shortage ? i18n.t("hero.awaken.shortage", BagItemCatalog.face(shortage.itemId, 1).title,
                shortage.quantity - BagModel.instance.quantity(shortage.itemId)) : i18n.t("hero.growth.ascendMissing"));
            return;
        }
        const rows = selections.filter((row): row is HeroStarMaterialsData => row !== undefined);
        this.confirm(i18n.t("hero.growth.ascendTitle"), i18n.t("hero.growth.ascendConfirm", recipe.toStar),
            () => stars.upgrade(hero.id, hero.star, rows));
    }

    /** 按实际三槽和套装进度显示宝石，槽位与一键镶嵌共用页签的红点路径。 */
    private renderJewels(hero: OwnedHeroData): void {
        const jewels = hero.gems?.items;
        this.bindJewelReminders(jewels ? hero.id : null);
        if (!jewels) {
            this.render([], [], i18n.t("hero.growth.jewelSync"));
            return;
        }
        const set = HeroJewelUtils.setProgress(jewels);
        const bag = BagModel.instance.items;
        const slots = jewelSlots.map((display, index) => {
            const slot = index + 1;
            const item = jewels.find(value => value.slot === slot);
            const need = HeroJewelUtils.requiredStar(slot);
            const face = item && BagItemCatalog.face(item.templateId, 1);
            const definition = item && HeroJewelUtils.definition(item.templateId);
            const locked = need !== undefined && hero.star < need && !item;
            this.jewelPlus[index].active = !locked && need !== undefined && !item;
            this.jewelLocks[index].active = locked;
            this.jewelRings[index].active = !!item;
            this.jewelArcs[index].active = !!set && !!definition && definition.star >= set.star;
            const attributeIcon = this.jewelAttributeIcons[index];
            attributeIcon.active = !!face?.icon;
            GlobalRes.setSprite(attributeIcon, face?.icon ?? null);
            this.jewelDetails[index].string = definition ? HeroJewelUtils.attributesText(definition.attributes)
                : locked ? i18n.t("hero.detail.runeStar", need ?? 0) : i18n.t(display.hint);
            return {
                label: face?.title ?? (locked ? i18n.t("hero.growth.jewelSlotLocked", i18n.t(display.stat)) : i18n.t(display.available)),
                icon: face?.icon ?? null,
                click: () => this.chooseJewel(hero, slot),
            };
        });
        this.jewelSeal!.getComponent(Sprite)!.grayscale = set?.count !== 3;
        const controls = HeroJewelController.instance;
        const canCombine = bag.some(item => {
            const target = HeroJewelUtils.combineTarget(item.itemId);
            return target && HeroJewelUtils.combineLimit(target.itemId, bag) > 0;
        });
        this.render(slots, [
            { label: i18n.t("hero.detail.jewelEquipAll"), click: () => controls.changeAll(hero.id, true) },
            jewels.length ? { label: i18n.t("hero.detail.jewelRemoveAll"), click: () => controls.changeAll(hero.id, false) } : null,
            { label: i18n.t("hero.detail.jewelSource"), click: () => this.notice(i18n.t("hero.detail.jewelSource"), i18n.t("hero.growth.jewelSourceBody")) },
            { label: "", click: () => this.notice(i18n.t("hero.growth.jewelHelp"), i18n.t("hero.growth.jewelHelpBody")) },
            canCombine ? { label: i18n.t("hero.detail.jewelCompose"), click: () => this.chooseJewelRecipe() } : null,
        ], set ? `${i18n.t("hero.growth.jewelSet", set.star, set.count, 3)} · ${HeroJewelUtils.attributesText(set.attributes)}` : "");
    }

    /** 三个槽位订阅各自叶子，一键镶嵌订阅同一汇总；未显示时解除所有绑定。 */
    private bindJewelReminders(heroId: string | null): void {
        this.jewelReminders?.forEach((binding, index) => {
            const slot = index < jewelSlots.length ? index + 1 : undefined;
            binding?.bindPath(heroId === null ? null : GameRedDotKey.heroJewel(heroId, slot));
        });
    }

    /** 当前槽位在同一窗列出卸下和可镶候选，只提交选择的真实配置。 */
    private chooseJewel(hero: OwnedHeroData, slot: number): void {
        const need = HeroJewelUtils.requiredStar(slot);
        const equipped = () => HeroRosterModel.instance.snapshot.heroes.find(value => value.id === hero.id)
            ?.gems?.items.find(value => value.slot === slot);
        if (need === undefined || (hero.star < need && !equipped())) {
            GlobalUI.instance.toast(need === undefined ? i18n.t("hero.growth.jewelRequirementsSync") : i18n.t("hero.growth.jewelUnlock", need));
            return;
        }
        this.openPicker({
            title: i18n.t(jewelSlots[slot - 1].title),
            empty: i18n.t("hero.growth.noJewelCandidates"),
            choices: () => HeroJewelUtils.candidates(BagModel.instance.items, slot, equipped()?.templateId)
                .map(item => this.jewelChoice(item.itemId, item.quantity, i18n.t("hero.growth.socket"))),
            current: () => {
                const item = equipped();
                return item ? this.jewelChoice(item.templateId, 1, i18n.t("hero.growth.remove"), "remove") : undefined;
            },
            choose: key => {
                const controller = HeroJewelController.instance;
                const worn = equipped();
                if (key === "remove" && worn) {
                    controller.remove(hero.id, slot, worn.templateId);
                } else if (key !== "remove") {
                    controller.wear(hero.id, Number(key), slot, worn?.templateId);
                }
                return true;
            },
        });
    }

    /** 显示可合成配方及同槽一键合成，所有实际成本仍读服务端配置。 */
    private chooseJewelRecipe(): void {
        this.openPicker({
            title: i18n.t("hero.detail.jewelCompose"),
            empty: i18n.t("hero.growth.noJewelRecipes"),
            choices: () => {
                const items = BagModel.instance.items;
                const rows: Array<HeroGrowthChoice & { slot: number }> = [];
                for (const item of items) {
                    const target = HeroJewelUtils.combineTarget(item.itemId);
                    if (!target || HeroJewelUtils.combineLimit(target.itemId, items) < 1) {
                        continue;
                    }
                    const cost = target.recipe.map(material => {
                        return `${BagItemCatalog.face(material.itemId, 1).title} ×${material.quantity}`;
                    }).join("　");
                    rows.push({ ...this.jewelChoice(target.itemId, 1, i18n.t("hero.growth.combine")), caption: cost, slot: target.slot });
                }
                return [...rows, ...Array.from(new Set(rows.map(row => row.slot))).map(slot => ({
                    key: `all:${slot}`, title: i18n.t(jewelSlots[slot - 1].title), caption: i18n.t("hero.growth.combineByStar"),
                    icon: null, action: i18n.t("hero.growth.combineAll"),
                }))];
            },
            choose: key => {
                const controller = HeroJewelController.instance;
                if (key.startsWith("all:")) {
                    const slot = Number(key.slice(4));
                    this.confirm(i18n.t("hero.detail.jewelCompose"), i18n.t("hero.growth.combineAllConfirm", i18n.t(jewelSlots[slot - 1].title)),
                        () => controller.combineAll(slot));
                } else {
                    const name = BagItemCatalog.face(Number(key), 1).title;
                    this.confirm(i18n.t("hero.detail.jewelCompose"), i18n.t("hero.growth.combineOneConfirm", name),
                        () => controller.combine(Number(key), 1));
                }
                return true;
            },
        });
    }

    /** 同一宝石配置用于合成和穿戴行，说明显示服务器使用的原属性单位。 */
    private jewelChoice(itemId: number, count: number, action: string, key = String(itemId)): HeroGrowthChoice {
        const item = HeroJewelUtils.definition(itemId);
        const face = BagItemCatalog.face(itemId, count);
        return {
            key, title: face.title, caption: item ? i18n.t("hero.growth.starsAndCount", item.star, LocalizedNumberUtils.formatCompact(count)) : "",
            details: item ? HeroJewelUtils.attributesText(item.attributes) : "", icon: face.icon,
            quality: item?.rarity, action,
        };
    }

    /** 在原四个格位表现实际实例，门槛与说明各自读取当前快照。 */
    private renderDivine(hero: OwnedHeroData): void {
        const state = HeroRosterModel.instance.snapshot.godEquipment;
        const controller = HeroGodEquipmentController.instance;
        if (!state) {
            this.render([], [], i18n.t("hero.growth.godSync"));
            return;
        }
        const gate = controller.gate(hero.star);
        const slots = divineSlots.map((name, index) => {
            const slot = index + 1;
            const item = HeroGodEquipmentUtils.worn(state, hero.id, slot);
            const face = item && BagItemCatalog.face(item.templateId, 1);
            return {
                label: face ? i18n.t(name) : "",
                icon: face?.icon ?? null,
                click: () => this.showDivine(hero, slot, item),
            };
        });
        this.render(slots, [
            { label: i18n.t("hero.detail.divineTreasure"), click: () => {
                if (this.owner) {
                    HeroGodEquipmentDrawNavigation.open(this.owner,
                        () => this.isValid && this.hero?.id === hero.id && this.hero.star === hero.star);
                }
            } },
            { label: i18n.t("hero.detail.divineCatalog"), click: () => this.openGodEquipmentView("catalog") },
            { label: i18n.t("hero.detail.divineShop"), click: () => this.openGodEquipmentView("shop") },
            { label: i18n.t("hero.detail.divineBuffs"), click: () => this.showDivineAttributes(hero) },
            { label: "", click: () => this.notice(i18n.t("hero.growth.godHelp"),
                i18n.t("hero.growth.godHelpBody", state.requiredRoleLevel, state.requiredWorldLevel, state.requiredHeroStar)) },
        ], gate ?? "");
    }

    /** 图鉴和商店沿探宝的角色、世界等级门槛，打开后仍保留当前英雄。 */
    private openGodEquipmentView(page: "catalog" | "shop"): void {
        const gate = HeroGodEquipmentController.instance.gate();
        if (gate) {
            GlobalUI.instance.toast(gate);
        } else if (this.owner) {
            const target = page === "catalog" ? HeroGodEquipmentCatalogView : HeroGodEquipmentShopView;
            void GlobalUI.instance.openChild(this.owner, target)
                .catch(() => { /* 框架统一处理开窗失败。 */ });
        }
    }

    /** 加成说明来自已穿神装的真实实例，只展示当前已接通的属性。 */
    private showDivineAttributes(hero: OwnedHeroData): void {
        const items = HeroRosterModel.instance.snapshot.godEquipment?.items.filter(item => item.heroId === hero.id) ?? [];
        const text = items.map(item => {
            const face = BagItemCatalog.face(item.templateId, 1);
            return i18n.t("hero.detail.attributeLine", face.title, HeroGodEquipmentUtils.attributeText(item));
        }).join("\n");
        this.notice(i18n.t("hero.growth.godBonuses"), text || i18n.t("hero.growth.godEmpty"));
    }

    /** 空槽直达穿戴选择，已穿槽先看详情，洗炼、替换和卸下共享原槽位入口。 */
    private showDivine(hero: OwnedHeroData, slot: number, item?: GodEquipmentItem): void {
        if (!item) {
            this.chooseDivine(hero, slot);
            return;
        }
        if (this.owner) {
            void GlobalUI.instance.openChild(this.owner, BagGodEquipmentInfoView, {
                instanceId: item.instanceId,
                heroId: hero.id,
                onReplace: () => {
                    if (this.hero?.id === hero.id) {
                        this.chooseDivine(this.hero, slot);
                    }
                },
            }).catch(() => { /* 框架统一反馈打开失败。 */ });
        }
    }

    /** 候选和已穿实例都读同一份独立神装快照。 */
    private chooseDivine(hero: OwnedHeroData, slot: number): void {
        const controller = HeroGodEquipmentController.instance;
        const state = () => HeroRosterModel.instance.snapshot.godEquipment;
        const worn = () => HeroGodEquipmentUtils.worn(state(), hero.id, slot);
        const gate = controller.gate(hero.star);
        if (gate && !worn()) {
            GlobalUI.instance.toast(gate);
            return;
        }
        this.openPicker({
            title: i18n.t("hero.growth.godPicker", i18n.t(divineSlots[slot - 1])),
            empty: i18n.t("hero.growth.godNoCandidates"),
            choices: () => gate ? [] : HeroGodEquipmentUtils.candidates(state(), slot)
                .map(item => this.divineChoice(item, i18n.t("hero.growth.equip"))),
            current: () => {
                const item = worn();
                return item && this.divineChoice(item, i18n.t("hero.growth.remove"), "remove");
            },
            choose: key => {
                if (key === "remove") {
                    controller.remove(hero.id, slot);
                } else {
                    controller.wear(hero.id, slot, key);
                }
                return true;
            },
        });
    }

    /** 神装展示实例实际属性和星级，同模板不同随机项保持独立。 */
    private divineChoice(item: GodEquipmentItem, action: string, key = item.instanceId): HeroGrowthChoice {
        const face = BagItemCatalog.face(item.templateId, 1);
        return { key, title: face.title, caption: i18n.t("hero.growth.stars", item.star), icon: face.icon, quality: item.quality,
            details: HeroGodEquipmentUtils.attributeText(item), action };
    }

    /** 子窗归当前详情，重复打开或关页由共享 UI 生命周期处理。 */
    private openPicker(args: Parameters<HeroGrowthPickerView["onOpen"]>[0]): void {
        if (this.owner) {
            void GlobalUI.instance.openChild(this.owner, HeroGrowthPickerView, args)
                .catch(() => { /* 框架统一处理开窗失败。 */ });
        }
    }

    /** 只读说明沿用通用单按钮窗，关闭后回到当前英雄页签。 */
    private notice(title: string, message: string): void {
        if (this.owner) {
            void GlobalUI.instance.openChild(this.owner, ConfirmView, {
                title, message, showCancel: false, onConfirm: () => {},
            }).catch(() => { /* 框架统一处理开窗失败。 */ });
        }
    }

    /** 资产消费复用通用确认窗。切换英雄后撤销旧界面的确认意图。 */
    private confirm(title: string, message: string, submit: () => void): void {
        const hero = this.hero;
        if (this.owner && hero) {
            void GlobalUI.instance.openChild(this.owner, ConfirmView, {
                title, message,
                onConfirm: () => {
                    if (this.isValid && this.hero?.id === hero.id && this.hero.star === hero.star) {
                        submit();
                    }
                },
            }).catch(() => { /* 框架统一处理开窗失败。 */ });
        }
    }
}
