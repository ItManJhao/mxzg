/**
 * 英雄详情页读取名册与背包，显示正式服立绘、培养条件和服务端属性。
 * Prefab 保存培养页签、装备槽和音画挂点。穿脱和培养交给各控制器，关页释放立绘和特效。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { IAssetScope } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroSettingsDialog } from "./HeroSettingsDialog";
import type { OwnedHeroData } from "../data/HeroSnapshotData";
import { HeroEquipmentController } from "../HeroEquipmentController";
import { HeroArtifactController } from "../HeroArtifactController";
import { HeroLevelController } from "../HeroLevelController";
import { HeroLevelEvent } from "../utils/HeroLevelEvent";
import { HeroSkillView } from "./HeroSkillView";
import { HeroAttributesView } from "./HeroAttributesView";
import { HeroEquipmentPickerView } from "./HeroEquipmentPickerView";
import { HeroSkillUtils } from "../utils/HeroSkillUtils";
import { HeroEquipmentUtils } from "../utils/HeroEquipmentUtils";
import { HeroGrowthDisplayUtils } from "../utils/HeroGrowthDisplayUtils";
import { HeroArtifactUtils } from "../utils/HeroArtifactUtils";
import { HeroPortraitUtils } from "../utils/HeroPortraitUtils";
import { HeroLevelQuoteUtils } from "../utils/HeroLevelQuoteUtils";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroCatalog } from "../utils/HeroCatalog";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { _decorator, assetManager, AudioSource, Button, Color, Label, Node, sp, Sprite, SpriteFrame, tween, Tween, UIOpacity, UITransform, Vec3 } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BagModel } from "../../bag/BagModel";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { BagEvent } from "../../bag/utils/BagEvent";
import { EquipmentInfoView } from "../../bag/ui/EquipmentInfoView";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroGrowthPanel } from "./HeroGrowthPanel";
import { HeroArtifactView } from "./HeroArtifactView";
import { HeroEvent } from "../utils/HeroEvent";

/** 名称与形态来自当前模板和权威名册，用于切换同一个立绘挂点。 */
interface HeroPortraitData {
    readonly templateId: number;
    readonly name: string;
    readonly level: number;
    readonly star?: number;
    readonly fashionId?: number;
    readonly evolution?: OwnedHeroData["evolution"];
}

/** 当前英雄及进入详情时的筛选顺序，持久数据仍由名册读取。 */
interface HeroInfoArgs {
    readonly heroId: string;
    readonly heroIds?: readonly string[];
}

const { ccclass, property } = _decorator;
/** 旧 effect.lua 7 号普通升级特效的帧间隔与淡入时长，单位为秒。 */
const UPGRADE_FRAME_SECONDS = 0.06;
const UPGRADE_FADE_SECONDS = 0.1;
/** 正式服以普通装备内沿为立绘基准，人物允许向装备方向重叠 16 设计单位。 */
const PORTRAIT_SUBJECT_WIDTH = 444;
const GROWTH_TAB_KEYS = ["cultivate", "ascend", "jewels", "divineGear", "talent"];
const JEWEL_TAB = 2;
/** 原版宝石功能的开放星级，宝石槽位仍分别按配置判断。 */
const JEWEL_TAB_OPEN_STAR = 8;
const ATTRIBUTE_NAMES = ["hero.detail.attack", "hero.detail.health", "hero.detail.defense", "hero.detail.speed"];

/**
 * 详情布局由 Prefab 绑定，使用同一英雄实例打开装备、技能与属性的子窗口。
 */
@UIRegistry.view({
    id: "hero-info",
    prefab: "bundles/module/hero/prefabs/HeroInfoView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("HeroInfoView")
export class HeroInfoView extends BaseView<HeroInfoArgs> {
    /** 立绘挂载点，由预制体绑定。 */
    @property(Node)
    portrait: Node | null = null;
    /** 模板有正式服全身图时显示，静态位置由预制体决定。 */
    @property(Sprite) portraitImage: Sprite | null = null;
    /** Q 版底座和光圈，在全身图就绪后隐藏。 */
    @property([Node]) portraitBackdrop: Node[] = [];

    /** 英雄名称标题，按配置刷新。 */
    @property(Label)
    nameLabel: Label | null = null;

    /** 由详情预制体绑定的返回按钮。 */
    @property(Button) backButton: Button | null = null;
    /** 当前等级和已同步的升级上限。 */
    @property(Label) summary: Label | null = null;
    /** 服务端面板按攻击、生命、防御、速度绑定；不在客户端叠加装备。 */
    @property([Label]) attributes: Label[] = [];
    /** 由模板元素选择图标，不能沿用预制体占位元素。 */
    @property(Node) elementIcon: Node | null = null;
    /** 四个技能图标节点；空技能显示旧版空槽，锁定技能灰显。 */
    @property([Node]) skillIcons: Node[] = [];
    /** 四个技能名称，来自同等级语言表。 */
    @property([Label]) skillNames: Label[] = [];
    /** 四个技能等级或强化解锁条件。 */
    @property([Label]) skillLevels: Label[] = [];
    /** 已解锁技能显示图标角标，锁定技能只显示强化条件。 */
    @property([Node]) skillBadges: Node[] = [];
    /** 按服务端阶星和旧技能配置得到的等级数字。 */
    @property([Label]) skillBadgeLabels: Label[] = [];
    /** 四个只读说明入口，不执行养成。 */
    @property([Button]) skillButtons: Button[] = [];
    /** 图标异步绘制代次；每次刷新递增，关闭作废，防止旧图片覆盖新实例。 */
    private paintVersion = 0;
    /** 普通装备四槽的图标节点，按权威穿戴绘制。 */
    @property([Node]) equipmentIcons: Node[] = [];
    /** 按旧物品品质显示四槽边框。 */
    @property([Node]) equipmentFrames: Node[] = [];
    /** 装备星级和附魂等级；旧快照明确显示待同步。 */
    @property([Label]) equipmentLabels: Label[] = [];
    /** 普通装备四槽的操作入口，空槽选装，已穿槽查看详情。 */
    @property([Button]) equipmentButtons: Button[] = [];
    /** 普通装备槽的可选提醒锚点，索引与装备按钮一致。 */
    @property([Node]) equipmentReminderAnchors: Node[] = [];
    /** 有可提升装备时出现在旧按钮位。 */
    @property(Button) equipAllButton: Button | null = null;
    /** 一键穿装提醒的原位置与尺寸。 */
    @property(Node) equipAllReminderAnchor: Node | null = null;
    /** 没有可提升装备且已穿装备时出现在同一按钮位。 */
    @property(Button) unequipAllButton: Button | null = null;
    /** 原版穿装和单件卸下音效的预制体音源。 */
    @property(AudioSource) equipmentAudio: AudioSource | null = null;
    /** 前后箭头沿进入详情时的名册顺序切换。 */
    @property(Button) previousHeroButton: Button | null = null;
    /** 最后一名英雄不显示下一名按钮。 */
    @property(Button) nextHeroButton: Button | null = null;
    /** 十星之前标题行里的金色或紫色星标。 */
    @property([Node]) heroStars: Node[] = [];
    /** 十星起显示的翼徽，觉醒星级改用独立徽记。 */
    @property(Node) heroRankBadge: Node | null = null;
    /** 十星翼徽中代表新增星数的原版数字图。 */
    @property([Node]) heroRankDigits: Node[] = [];
    /** 十四星时替换普通翼徽的原版觉醒图。 */
    @property(Node) heroAwakenedBadge: Node | null = null;
    /** 与模板职业对应的图标。 */
    @property(Node) professionIcon: Node | null = null;
    /** 用同源语言表显示英雄职业。 */
    @property(Label) professionLabel: Label | null = null;
    /** 由服务端按当前已恢复属性来源计算的个人战力。 */
    @property(Label) heroPowerLabel: Label | null = null;
    /** 展开服务器已同步的属性明细。 */
    @property(Button) attributeButton: Button | null = null;
    /** 末段使用同一个页签位置展示觉醒，避免挤占其他四个入口。 */
    @property(I18nText) starTabTitle: I18nText | null = null;
    /** 培养、升星或觉醒、宝石、神装、天赋。 */
    @property([Button]) growthTabs: Button[] = [];
    /** 通用页签负责按键点击以及当前页签的亮色贴图。 */
    @property(UITabGroup) growthTabGroup: UITabGroup | null = null;
    /** 各培养页签的提醒锚点，跟随按钮自身的可见性。 */
    @property([Node]) growthReminderAnchors: Node[] = [];
    /** 切换默认培养内容与其他页签共用内容。 */
    @property(UIStateSwitch) growthState: UIStateSwitch | null = null;
    /** 子面板处理培养选择，详情只交付当前英雄与页签。 */
    @property(HeroGrowthPanel) growthDetails: HeroGrowthPanel | null = null;
    /** 阶段图标未同步时，此处显示同步状态。 */
    @property(Label) stageLabel: Label | null = null;
    /** 原版六个强化印记，只显示当前星级可见的槽位。 */
    @property([Sprite]) stageMarks: Sprite[] = [];
    /** 打开当前英雄的独立设置。 */
    @property(Button) settingsButton: Button | null = null;
    /** 普通装备下面的两个符文入口，按英雄可达等级和星级显示。 */
    @property([Button]) lockedSlots: Button[] = [];
    /** 两个符文入口的等级或星级门槛。 */
    @property([Label]) lockLabels: Label[] = [];
    /** 戒指和项链的圣器格位，达到配置星级后显示。 */
    @property([Button]) artifactButtons: Button[] = [];
    /** 圣器格位图标，激活前显示原版部位剪影。 */
    @property([Node]) artifactIcons: Node[] = [];
    /** 实际佩戴圣器的物品品质底框。 */
    @property([Node]) artifactFrames: Node[] = [];
    /** 圣器尚未达到激活等级时的锁图标。 */
    @property([Node]) artifactLocks: Node[] = [];
    /** 对应格位要求的英雄等级。 */
    @property([Label]) artifactRequirements: Label[] = [];
    /** 各圣器格的提醒锚点，索引与圣器按钮一致。 */
    @property([Node]) artifactReminderAnchors: Node[] = [];
    /** 提交当前英雄实例的普通升级或到阶上限后的强化。 */
    @property(Button) upgradeButton: Button | null = null;
    /** 当前可升的级数或请求等待提示。 */
    @property(Label) upgradeLabel: Label | null = null;
    /** 普通升级或强化操作的提醒锚点。 */
    @property(Node) upgradeReminderAnchor: Node | null = null;
    /** 切换升级报价及其不可用说明。 */
    @property(UIStateSwitch) upgradeState: UIStateSwitch | null = null;
    /** 当前升级金币消耗，余额不足时按旧规则标红。 */
    @property(Label) upgradeGold: Label | null = null;
    /** 普通升级消耗英雄经验，强化时显示突破石数量。 */
    @property(Label) upgradeExperience: Label | null = null;
    /** 随当前培养动作切换英雄经验和突破石的图标。 */
    @property(Node) upgradeMaterialIcon: Node | null = null;
    /** 等级上限或配置未同步时取代升级栏。 */
    @property(Label) upgradeStatus: Label | null = null;
    /** 旧普通升级单次光效，静态挂在立绘上方。 */
    @property(Sprite) upgradeEffect: Sprite | null = null;
    /** 光效淡入通道，独立于立绘和详情控件。 */
    @property(UIOpacity) upgradeEffectOpacity: UIOpacity | null = null;
    /** 页面技能及装备按钮的解除函数，关闭时逐一释放。 */
    private skillStops: Array<() => void> = [];
    /** 当前详情以锚点复用的显示绑定，关闭时销毁节点并解除订阅。 */
    private readonly reminders = new Map<Node, RedDotBinding>();
    /** 本次打开的实例 ID；关闭清空，不能误用模板 ID 查找。 */
    private selectedId = "";
    /** 打开及翻页时回到培养，切到其他页签只影响详情自身。 */
    private growthTab = 0;
    /** 页面关闭后为true，阻止迟到的展示刷新和导航；账号变化由应用统一关闭页面。 */
    private closed = true;
    /** 页面持有的动态立绘节点，切换或关闭时销毁。 */
    private spineNode: Node | null = null;
    /** 当前立绘或回退骨骼的形态键，避免资产快照刷掉正在展示的立绘。 */
    private portraitKey = "";
    /** 当前全身立绘的资源范围，翻页或关闭时释放并防止迟到图片覆盖。 */
    private portraitScope: IAssetScope | null = null;
    /** 全身立绘的原版轻微呼吸，切换英雄时停止。 */
    private portraitMotion: Tween<Node> | null = null;
    /** 此次动画的资源持有，关闭或下一轮动画开始时释放。 */
    private upgradeEffectScope: IAssetScope | null = null;
    /** 已准备的有序升级帧；播放结束后清空。 */
    private upgradeFrames: readonly SpriteFrame[] = [];
    /** 从动画开始累计的显示秒数，保持原淡入时序。 */
    private upgradeEffectTime = 0;

    /** 仅将完整外根铺到画布，固定内容由Prefab Widget和ViewportScale处理。 */
    public onCreate(): void {
        ViewportLayoutUtils.bindVisibleRefresh(this.node, () => ViewportLayoutUtils.fitVisibleRoot(this.node));
    }

    /** 绑定当前英雄、培养按钮和其子窗，订阅唯一名册及装备库存。 */
    onOpen(args: HeroInfoArgs): void {
        if (!args?.heroId) {
            throw new Error("缺少英雄实例 ID");
        }
        this.clearListeners();
        this.stopUpgradeEffect();
        if (this.selectedId && this.selectedId !== args.heroId) {
            this.releaseDetailIcons();
        }
        this.closed = false;
        this.selectedId = args.heroId;
        this.growthTab = 0;
        this.listenDetail(this.backButton, () => this.goBack());
        this.listenDetail(this.upgradeButton, () => this.upgrade());
        this.skillStops.push(GlobalI18n.instance.subscribe(() => this.refresh()));
        GlobalEvent.instance.on(HeroRosterEvent.Updated, this, this.refresh);
        GlobalEvent.instance.on(HeroLevelEvent.Updated, this, this.onUpgradeChanged);
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refreshEquipmentActions);
        GlobalEvent.instance.on(BagEvent.BagUpdate, this, this.refreshArtifactSlots);
        GlobalEvent.instance.on(HeroEvent.EquipmentUpdated, this, this.onEquipmentChanged);
        this.listenDetail(this.previousHeroButton, () => this.moveHero(-1));
        this.listenDetail(this.nextHeroButton, () => this.moveHero(1));
        this.listenDetail(this.equipAllButton, () => HeroEquipmentController.instance.changeAll(this.selectedId, true));
        this.listenDetail(this.unequipAllButton, () => HeroEquipmentController.instance.changeAll(this.selectedId, false));
        this.listenDetail(this.attributeButton, () => this.openAttributes());
        this.listenDetail(this.settingsButton, () => this.openSettings());
        const tabs = this.growthTabGroup;
        if (tabs) {
            this.skillStops.push(tabs.onChange(key => this.selectGrowthTab(GROWTH_TAB_KEYS.indexOf(key))));
            tabs.onLockedClick = key => {
                if (key === GROWTH_TAB_KEYS[JEWEL_TAB]) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("hero.growth.jewelTabUnlock", JEWEL_TAB_OPEN_STAR));
                }
            };
            this.skillStops.push(() => { tabs.onLockedClick = undefined; });
        }
        this.lockedSlots.forEach((button, index) => this.listenDetail(button, () => this.showRuneHint(index)));
        this.artifactButtons.forEach((button, index) => {
            this.listenDetail(button, () => this.openArtifact(index + 1));
        });
        this.equipmentButtons.forEach((button, index) => this.listenDetail(button, () => this.openEquipment(index + 1)));
        this.skillButtons.forEach((button, slot) => {
            const click = () => {
                if (this.closed) {
                    return;
                }
                void GlobalUI.instance.openChild(this, HeroSkillView, { heroId: this.selectedId, slot })
                    .catch(error => {
                        if (!this.closed && !GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
                            GlobalLog.shared.classified("MODULE", "warn", "Hero", "技能详情未能打开：" + String(error));
                        }
                    });
            };
            this.listenDetail(button, click);
        });
        this.refresh();
    }

    /** 绑定本次详情点击，关页时从仍有效的原节点解绑。 */
    private listenDetail(button: Button | null, click: () => void): void {
        if (button) {
            this.skillStops.push(UIButton.bind(button.node, click));
        }
    }

    /** 返回当前选中英雄的权威快照条目。 */
    private currentHero(): OwnedHeroData | undefined {
        return HeroRosterModel.instance.snapshot.heroes.find(row => row.id === this.selectedId);
    }

    /** 沿本次名册顺序切换英雄，切换时结束旧英雄的局部光效。 */
    private moveHero(step: -1 | 1): void {
        const order = this.args?.heroIds ?? [];
        const index = order.indexOf(this.selectedId);
        const heroId = index < 0 ? undefined : order[index + step];
        if (!this.closed && heroId && HeroRosterModel.instance.snapshot.heroes.some(hero => hero.id === heroId)) {
            this.stopUpgradeEffect();
            this.releaseDetailIcons();
            this.selectedId = heroId;
            this.growthTab = 0;
            this.refresh();
        }
    }

    /** 打开权威属性明细，跟随本页关闭。 */
    private openAttributes(): void {
        void GlobalUI.instance.openChild(this, HeroAttributesView, { heroId: this.selectedId })
            .catch(() => { /* GlobalUI 报告开窗失败。 */ });
    }

    /** 切换已对当前英雄显示的页签，不发请求或修改资产。 */
    private selectGrowthTab(index: number): void {
        const hero = this.currentHero();
        if (hero && this.growthTabs[index]?.node.active) {
            this.growthTab = index;
            this.refreshGrowthTabs(hero);
        }
    }

    /** 将当前英雄实例交给设置菜单，锁定和分享均不改变详情布局。 */
    private openSettings(): void {
        const hero = this.currentHero();
        if (hero) {
            void GlobalUI.instance.openChild(this, HeroSettingsDialog, { heroId: hero.id })
                .catch(() => { /* GlobalUI 报告开窗失败。 */ });
        }
    }

    /** 未达门槛时提示旧解锁条件，已达门槛明确当前符文开放状态。 */
    private showRuneHint(index: number): void {
        const hero = this.currentHero();
        if (!hero) {
            return;
        }
        const required = HeroGrowthDisplayUtils.forHero(hero).runeLevels[index];
        if (required !== null) {
            const current = index === 0 ? hero.level : hero.star;
            GlobalUI.instance.toast(current >= required ? GlobalI18n.instance.t("hero.detail.runeUnavailable")
                : GlobalI18n.instance.t(index === 0 ? "hero.detail.runeLevel" : "hero.detail.runeStar", required));
        }
    }

    /** 按当前英雄更新页签、权威数据派生的提醒和符文，再填入当前内容。 */
    private refreshGrowthTabs(hero: OwnedHeroData): void {
        if (!this.growthTabs.length) {
            return;
        }
        const data = HeroGrowthDisplayUtils.forHero(hero);
        this.starTabTitle?.setKey(data.awaken ? "hero.awaken.tab" : "hero.detail.ascend");
        const jewelLocked = hero.star < JEWEL_TAB_OPEN_STAR;
        if (!data.tabs[this.growthTab] || (jewelLocked && this.growthTab === JEWEL_TAB)) {
            this.growthTab = 0;
        }
        this.growthTabs.forEach((button, index) => {
            button.node.active = data.tabs[index];
        });
        this.growthTabGroup?.select(GROWTH_TAB_KEYS[this.growthTab], false);
        this.growthTabGroup?.setLocked(GROWTH_TAB_KEYS[JEWEL_TAB], jewelLocked);
        const paths = [GameRedDotKey.heroUpgrade(hero.id), GameRedDotKey.heroStar(hero.id),
            GameRedDotKey.heroJewel(hero.id), GameRedDotKey.heroGodEquipment(hero.id), GameRedDotKey.heroTalent(hero.id)];
        this.growthReminderAnchors.forEach((anchor, index) => {
            this.reminderAt(anchor)?.bindPath(data.tabs[index] ? (paths[index] ?? null) : null);
        });
        this.lockedSlots.forEach((button, index) => {
            const requirement = data.runeLevels[index];
            const reached = requirement !== null && (index === 0 ? hero.level : hero.star) >= requirement;
            button.node.active = requirement !== null;
            this.lockLabels[index].string = reached ? GlobalI18n.instance.t("hero.detail.rune")
                : GlobalI18n.instance.t(index === 0 ? "hero.detail.runeLevel" : "hero.detail.runeStar", requirement ?? "");
        });
        this.growthState?.setState(this.growthTab === 0 ? "cultivate" : "feature");
        this.growthDetails?.show(this, this.growthTab, hero);
    }

    /** 为有效锚点复用本次开窗的公共显示绑定，旧资源缺少装饰时仍能使用详情。 */
    private reminderAt(anchor?: Node | null): RedDotBinding | undefined {
        if (!anchor?.isValid) {
            return undefined;
        }
        let binding = this.reminders.get(anchor);
        if (!binding) {
            binding = RedDotBinding.atAnchor(anchor);
            this.reminders.set(anchor, binding);
        }
        return binding;
    }

    /** 按实际星级、激活记录和佩戴实例刷新两个圣器格，并更新已绑定的红点。 */
    private refreshArtifactSlots(): void {
        if (this.closed) {
            return;
        }
        const hero = this.currentHero();
        const roster = HeroRosterModel.instance.snapshot;
        const state = roster.artifacts;
        const controller = HeroArtifactController.instance;
        if (!hero) {
            return;
        }
        this.artifactButtons.forEach((button, index) => {
            const slot = index + 1;
            const rule = HeroArtifactUtils.slot(slot);
            button.node.active = !!rule && hero.star >= rule.star;
            button.interactable = !!state && button.node.active;
            if (!rule || !button.node.active) {
                return;
            }
            const item = HeroArtifactUtils.worn(state, hero.id, slot);
            const locked = hero.level < rule.level;
            this.artifactLocks[index].active = locked;
            this.artifactRequirements[index].node.active = locked;
            this.artifactRequirements[index].string = GlobalI18n.instance.t("hero.detail.runeLevel", rule.level);
            this.reminderAt(this.artifactReminderAnchors[index])?.setVisible(HeroArtifactUtils.reminder(hero, slot, state,
                itemId => controller.balance(itemId), roster.heroes));
            this.artifactIcons[index].active = !locked;
            const emptyIcon = GameAssetPathUtils.gear(index === 0 ? "artifacts_jiezhi" : "artifacts_xianglian");
            GlobalRes.setSprite(this.artifactIcons[index], locked ? null : item ? GameAssetPathUtils.item(item.templateId) : emptyIcon);
            const rarity = item && ProjectConfigStore.instance.getConfig(GlobalConfig.Item, item.templateId)?.rare_mark;
            this.artifactFrames[index].active = rarity !== undefined;
            GlobalRes.setSprite(this.artifactFrames[index], rarity === undefined ? null : GameAssetPathUtils.artifactFrame(rarity));
        });
    }

    /** 点击圣器格打开对应部位，激活、换装和升星共用该部位的真实状态。 */
    private openArtifact(slot: number): void {
        const hero = this.currentHero();
        const rule = HeroArtifactUtils.slot(slot);
        if (this.closed || !hero || !rule || hero.star < rule.star) {
            return;
        }
        if (hero.level < rule.level) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.detail.artifactUnlock", rule.level));
            return;
        }
        void GlobalUI.instance.openChild(this, HeroArtifactView, { heroId: hero.id, slot })
            .catch(() => { /* 框架统一处理开窗失败。 */ });
    }

    /** 空槽直接选装，已穿槽沿旧版先显示换装或卸下的共享装备详情。 */
    private openEquipment(slot: number): void {
        const equipment = this.currentHero()?.equipment;
        if (!equipment) {
            return;
        }
        if (!equipment.items.some(item => item.slot === slot)) {
            this.openEquipmentPicker(slot);
            return;
        }
        void GlobalUI.instance.openChild(this, EquipmentInfoView, {
            heroId: this.selectedId, slot, onReplace: () => this.openEquipmentPicker(slot),
        }).catch(() => { /* GlobalUI 报告开窗失败。 */ });
    }

    /** 由空槽或更换入口打开同一部位选择窗。 */
    private openEquipmentPicker(slot: number): void {
        if (!this.closed) {
            void GlobalUI.instance.openChild(this, HeroEquipmentPickerView, { heroId: this.selectedId, slot })
                .catch(() => { /* GlobalUI 报告开窗失败。 */ });
        }
    }

    /** 按当前英雄的装备提升条件控制一键穿装，存在红点挂点时同步刷新。 */
    private refreshEquipmentActions(): void {
        if (this.closed) {
            return;
        }
        const worn = this.currentHero()?.equipment?.items;
        const ready = !!worn && BagModel.instance.snapshot.synced;
        const dots = GlobalRedDot.instance;
        const better = ready && dots.isVisible(GameRedDotKey.heroEquipment(this.selectedId));
        const busy = HeroEquipmentController.instance.busy;
        this.equipmentButtons.forEach(button => { button.interactable = ready && !busy; });
        this.equipmentReminderAnchors.forEach((anchor, index) => {
            this.reminderAt(anchor)?.setVisible(better && dots.isVisible(GameRedDotKey.heroEquipment(this.selectedId, index + 1)));
        });
        if (this.equipAllButton) {
            this.equipAllButton.node.active = better;
            this.equipAllButton.interactable = !busy;
        }
        this.reminderAt(this.equipAllReminderAnchor)?.setVisible(better);
        if (this.unequipAllButton) {
            this.unequipAllButton.node.active = ready && !better && worn.length > 0;
            this.unequipAllButton.interactable = !busy;
        }
    }

    /** 装备操作回包刷新按钮，穿装音效遵循设备偏好，具体属性由统一快照刷新。 */
    private onEquipmentChanged(receipt?: { heroId: string; changed: boolean; action: string }): void {
        this.refreshEquipmentActions();
        const source = this.equipmentAudio;
        if (!source || this.closed || !receipt?.changed || receipt.heroId !== this.selectedId || receipt.action === "UNEQUIP_ALL") {
            return;
        }
        void ResourceAssetsUtils.forNode(this.node).loadPath("audio/equip-wear-1", "AudioClip").then(clip => {
            if (!this.closed && source.isValid && receipt.heroId === this.selectedId) {
                source.clip = clip;
                AudioPreferences.playEffect(source);
            }
        }).catch(error => GlobalLog.shared.warnOnce("MODULE", "HeroInfoView", "EQUIP_SOUND", String(error)));
    }
    /** 读取最新实例、服务器属性和当前模板行；不为刷新建立配置索引，实例移除时关闭或返回。 */
    private refresh(): void {
        if (this.closed) {
            return;
        }
        const state = HeroRosterModel.instance.snapshot;
        const hero = this.currentHero();
        if (!hero) {
            if (state.status === "ready") {
                this.goBack();
            } else {
                this.close();
            }
            return;
        }
        const template = HeroCatalog.find(hero.templateId);
        const elem = template?.elem;
        if (this.elementIcon) {
            this.elementIcon.active = !!elem;
            if (elem) {
                GlobalRes.setSprite(this.elementIcon, GameAssetPathUtils.heroElement(elem));
            }
        }
        this.show({ templateId: hero.templateId, name: template?.name || GlobalI18n.instance.t("hero.detail.unknownHero"), level: hero.level,
            star: hero.star, evolution: hero.evolution, fashionId: hero.fashionId });
        const levelLimit = this.refreshUpgrade();
        if (this.summary) {
            const level = levelLimit === null ? String(hero.level) : `${hero.level}/${levelLimit}`;
            const resonance = hero.resonance;
            const i18n = GlobalI18n.instance;
            this.summary.color = resonance !== undefined ? new Color(0, 107, 90) : new Color(147, 76, 35);
            this.summary.string = resonance !== undefined
                ? `${i18n.t("magicCube.level", hero.level)}  |  ${i18n.t("magicCube.rawLevel", resonance.rawLevel)}`
                : i18n.t("hero.detail.level", level);
        }
        this.refreshStageMarks(hero);
        this.refreshGrowthTabs(hero);
        this.refreshHeader(hero);
        const stats = hero.panelStats?.values;
        const values = stats ? [stats.atk, stats.hp, stats.def, stats.spd] : [];
        this.attributes.forEach((label, index) => {
            const name = GlobalI18n.instance.t(ATTRIBUTE_NAMES[index]);
            label.string = GlobalI18n.instance.t("hero.detail.attributeLine", name, values[index] ?? GlobalI18n.instance.t("hero.detail.pendingSync"));
        });
        const version = ++this.paintVersion;
        this.refreshEquipment(hero, version);
        this.refreshEquipmentActions();
        this.refreshArtifactSlots();
        this.refreshSkills(hero, version);
    }

    /** 按旧版星级展示可见强化印记，已达到的阶级使用亮色。 */
    private refreshStageMarks(hero: OwnedHeroData): void {
        const stage = hero.stage;
        if (this.stageLabel) {
            this.stageLabel.string = stage === undefined ? GlobalI18n.instance.t("hero.detail.enhanceSync") : GlobalI18n.instance.t("hero.detail.enhanceLabel");
        }
        this.stageMarks.forEach((mark, index) => {
            mark.node.active = stage !== undefined && index < hero.star;
            if (mark.node.active && stage !== undefined) {
                const art = index < stage ? "hero-info_spr-quality-2" : "hero-info_spr-quality-1";
                GlobalRes.setSprite(mark.node, GameAssetPathUtils.ui("hero", art));
            }
        });
    }

    /** 已学技能展示数字角标，图标沿用当前帧直至新版资源就绪。 */
    private refreshSkills(hero: OwnedHeroData, version: number): void {
        if (!this.skillIcons.length) {
            return;
        }
        HeroSkillUtils.present(hero).forEach((skill, index) => {
            const icon = this.skillIcons[index];
            const sprite = icon?.getComponent(Sprite);
            if (sprite) {
                sprite.grayscale = skill.id > 0 && skill.level === 0;
            }
            const learned = skill.available && (skill.level ?? 0) > 0;
            const current = () => this.paintVersion === version && this.selectedId === hero.id;
            GlobalRes.setSprite(icon, skill.icon || GameAssetPathUtils.sharedControl("hero-info_spr-new-9"), current);
            if (this.skillNames[index]) {
                this.skillNames[index].string = skill.name;
            }
            if (this.skillLevels[index]) {
                this.skillLevels[index].string = skill.id && !learned ? HeroSkillUtils.status(skill) : "";
            }
            if (this.skillBadges[index]) {
                this.skillBadges[index].active = learned;
                this.skillBadgeLabels[index].string = learned ? String(skill.level) : "";
            }
            if (this.skillButtons[index]) {
                this.skillButtons[index].interactable = skill.id > 0 && skill.available;
            }
        });
    }

    /** 显示真实星级、职业、个人战力以及当前名册顺序的翻页状态。 */
    private refreshHeader(hero: OwnedHeroData): void {
        const config = ProjectConfigStore.instance;
        const occupation = config.getConfig(GlobalConfig.HeroType, hero.templateId)?.occupation;
        if (this.professionLabel) {
            const job = occupation && config.getConfig(GlobalConfig.Language, 111000 + occupation)?.value;
            this.professionLabel.string = job ? GlobalI18n.instance.t("hero.detail.profession", job) : "";
        }
        if (this.professionIcon) {
            this.professionIcon.active = !!occupation;
            GlobalRes.setSprite(this.professionIcon, occupation ? GameAssetPathUtils.ui("hero", "hero-info_icon-occup-" + occupation) : null);
        }
        this.refreshStars(hero.star);
        if (this.heroPowerLabel) {
            const power = hero.panelStats?.power;
            this.heroPowerLabel.node.parent!.active = power !== undefined;
            // 战力位图字库仅含数字与正负号。保留完整数值，显示洗炼保存后的实际增量。
            this.heroPowerLabel.string = power === undefined ? "" : String(power);
        }
        if (this.attributeButton) {
            this.attributeButton.interactable = !!hero.panelStats;
        }
        const order = this.args?.heroIds ?? [];
        const index = order.indexOf(hero.id);
        if (this.previousHeroButton) {
            this.previousHeroButton.interactable = index > 0;
            this.previousHeroButton.node.active = this.previousHeroButton.interactable;
        }
        if (this.nextHeroButton) {
            this.nextHeroButton.interactable = index >= 0 && index < order.length - 1;
            this.nextHeroButton.node.active = this.nextHeroButton.interactable;
        }
    }

    /** 沿用日服星级分组，十星以上切换到对应的翼徽和数字。 */
    private refreshStars(starLevel: number): void {
        const appearance = HeroGrowthDisplayUtils.starAppearance(starLevel);
        this.heroStars.forEach((star, index) => {
            star.active = index < appearance.count;
            if (star.active) {
                GlobalRes.setSprite(star, appearance.frame);
            }
        });
        if (this.heroRankBadge) {
            this.heroRankBadge.active = appearance.badge !== null && !appearance.awakened;
        }
        if (this.heroAwakenedBadge) {
            this.heroAwakenedBadge.active = appearance.awakened;
        }
        this.heroRankDigits.forEach((digit, index) => {
            digit.active = appearance.badgeDigit === index + 1;
        });
    }

    /** 普通升级与强化共用培养行，等待回包期间保留报价，禁用提交按钮。 */
    private refreshUpgrade(): number | null {
        if (this.closed || !this.upgradeButton || !this.upgradeLabel
            || !this.upgradeGold || !this.upgradeExperience || !this.upgradeStatus) {
            return null;
        }
        const controller = HeroLevelController.instance;
        const quote = controller.describe(this.selectedId);
        const stage = quote.status === "max" ? controller.describeStage(this.selectedId) : null;
        const advancing = stage?.status === "ready";
        const ready = quote.status === "ready" || advancing;
        const pending = controller.busy;
        this.upgradeState?.setState(ready ? "ready" : "unavailable");
        this.upgradeButton.interactable = ready && !pending;
        this.upgradeLabel.string = pending ? (advancing ? GlobalI18n.instance.t("hero.detail.enhanceWorking") : GlobalI18n.instance.t("hero.detail.levelUpWorking"))
            : advancing ? GlobalI18n.instance.t("hero.detail.enhance") : quote.jumpLabel ? GlobalI18n.instance.t("hero.detail.levelUpJump", quote.levels) : GlobalI18n.instance.t("hero.detail.levelUp");
        this.reminderAt(this.upgradeReminderAnchor)?.setVisible(ready && GlobalRedDot.instance.isVisible(GameRedDotKey.heroUpgrade(this.selectedId)));
        this.upgradeGold.string = LocalizedNumberUtils.formatCompact(advancing ? stage.gold : quote.gold);
        this.upgradeGold.color = (advancing ? stage.goldEnough : quote.goldEnough) ? Color.WHITE : new Color(255, 0, 0);
        this.upgradeExperience.string = LocalizedNumberUtils.formatCompact(advancing ? stage.stone : quote.heroExp);
        this.upgradeExperience.color = (advancing ? stage.stoneEnough : quote.heroExpEnough) ? Color.WHITE : new Color(255, 0, 0);
        GlobalRes.setSprite(this.upgradeMaterialIcon, GameAssetPathUtils.item(advancing
            ? HeroLevelQuoteUtils.STAGE_STONE_ITEM_ID : HeroLevelQuoteUtils.EXPERIENCE_ITEM_ID));
        this.upgradeStatus.string = quote.status === "resonating" ? GlobalI18n.instance.t("magicCube.training")
            : stage?.status === "locked" && stage.requiredStar
            ? GlobalI18n.instance.t("hero.detail.enhanceAtStar", stage.requiredStar)
            : quote.status === "max" ? GlobalI18n.instance.t("hero.detail.stageLevelCap") : GlobalI18n.instance.t("hero.detail.growthSync");
        return quote.levelLimit;
    }

    /** 当前阶已满时先确认强化费用，其余直接交给普通升级。 */
    private upgrade(): void {
        if (!this.closed && this.upgradeButton?.interactable) {
            const controller = HeroLevelController.instance;
            const heroId = this.selectedId;
            if (controller.describe(heroId).status !== "max") {
                controller.upgrade(heroId);
                return;
            }
            const quote = controller.describeStage(heroId);
            if (!quote.goldEnough || !quote.stoneEnough) {
                controller.advanceStage(heroId);
                return;
            }
            void GlobalUI.instance.openChild(this, ConfirmView, {
                title: GlobalI18n.instance.t("hero.detail.enhanceTitle"),
                message: GlobalI18n.instance.t("hero.detail.enhanceConfirm", quote.nextStage, LocalizedNumberUtils.formatCompact(quote.gold), LocalizedNumberUtils.formatCompact(quote.stone)),
                confirmText: GlobalI18n.instance.t("hero.detail.enhance"),
                onConfirm: () => {
                    if (!this.closed && this.selectedId === heroId) {
                        controller.advanceStage(heroId);
                    }
                },
            }).catch(() => { /* GlobalUI 报告开窗失败。 */ });
        }
    }

    /** 按请求忙态重绘培养栏，当前英雄实际升阶或升级后播放光效。 */
    private onUpgradeChanged(event?: { heroId?: string; fromLevel?: number; toLevel?: number; fromStage?: number; toStage?: number }): void {
        if (this.closed) {
            return;
        }
        this.refreshUpgrade();
        if (event?.heroId !== this.selectedId) {
            return;
        }
        const advanced = (event.toStage ?? 0) > (event.fromStage ?? 0);
        if (advanced && event.toStage !== undefined) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("hero.detail.enhanceSuccess", event.toStage));
        }
        if (advanced || (event.toLevel ?? 0) > (event.fromLevel ?? 0)) {
            void this.playUpgradeEffect();
        }
    }

    /** 准备旧 upexp 00–29 帧；确认先于美术加载，资源异常仅影响当前光效。 */
    private async playUpgradeEffect(): Promise<void> {
        if (!this.upgradeEffect || !this.upgradeEffectOpacity) {
            return;
        }
        this.stopUpgradeEffect();
        const scope = ResourceAssetsUtils.createAssetScope();
        this.upgradeEffectScope = scope;
        try {
            const frames = await Promise.all(Array.from({ length: 30 }, (_, index) =>
                scope.load(ResourceAssetsUtils.sprite(GameAssetPathUtils.effectUi("hero", "upexp",
                    "hero-info-effect_upexp-" + String(index).padStart(2, "0"))))));
            if (this.upgradeEffectScope === scope) {
                this.upgradeFrames = frames;
                this.upgradeEffect.node.active = true;
                this.update(0);
            }
        } catch (error) {
            if (this.upgradeEffectScope === scope) {
                this.stopUpgradeEffect();
                GlobalLog.shared.classified("MODULE", "warn", "Hero", "升级光效加载失败：" + String(error));
            }
        }
    }

    /** 按原 60 毫秒每帧推进 30 帧，前 100 毫秒渐入，结束归还引用。 */
    public update(deltaSeconds: number): void {
        if (!this.upgradeFrames.length || !this.upgradeEffect || !this.upgradeEffectOpacity) {
            return;
        }
        this.upgradeEffectTime += Math.max(0, deltaSeconds);
        const index = Math.floor(this.upgradeEffectTime / UPGRADE_FRAME_SECONDS);
        if (index >= this.upgradeFrames.length) {
            this.stopUpgradeEffect();
            return;
        }
        this.upgradeEffect.spriteFrame = this.upgradeFrames[index];
        this.upgradeEffectOpacity.opacity = Math.round(255 * Math.min(1, this.upgradeEffectTime / UPGRADE_FADE_SECONDS));
    }

    /** 撤销迟到加载及帧引用，避免关页或切换实例后重放旧特效。 */
    private stopUpgradeEffect(): void {
        if (this.upgradeEffect?.isValid) {
            this.upgradeEffect.node.active = false;
            this.upgradeEffect.spriteFrame = null;
        }
        this.upgradeFrames = [];
        this.upgradeEffectTime = 0;
        this.upgradeEffectScope?.dispose();
        this.upgradeEffectScope = null;
    }

    /** 从统一名册绘制装备槽和品质框，由资源管理器在新帧就绪时替换当前帧。 */
    private refreshEquipment(hero: OwnedHeroData, version: number): void {
        if (!this.equipmentIcons.length) {
            return;
        }
        const config = ProjectConfigStore.instance;
        const items = hero.equipment ? HeroEquipmentUtils.readHeroEquipment(hero.equipment.items, config) : undefined;
        const empty = [1, 2, 3, 4].map(slot => GameAssetPathUtils.chrome("other_spr-equip-" + slot));
        this.equipmentIcons.forEach((icon, index) => {
            const item = items?.find(row => row.slot === index + 1);
            const frame = this.equipmentFrames[index];
            let path: string = empty[index];
            let quality = 0;
            let status = items ? "" : GlobalI18n.instance.t("hero.detail.pendingSync");
            if (item) {
                const template = config.requireConfig(GlobalConfig.EquipmentType, item.templateId);
                const itemConfig = config.requireConfig(GlobalConfig.Item, item.templateId);
                path = GameAssetPathUtils.equipment(item.templateId) || path;
                quality = itemConfig.rare_mark || 0;
                const stars = "★" + template.star;
                status = item.soulLevel ? GlobalI18n.instance.t("hero.detail.equipmentSoul", stars, item.soulLevel) : stars;
            }
            const current = () => this.paintVersion === version && this.selectedId === hero.id;
            GlobalRes.setSprite(icon, [path], current);
            if (frame) {
                frame.active = true;
                GlobalRes.setSprite(frame, [GameAssetPathUtils.qualityFrame(quality)], current);
            }
            if (this.equipmentLabels[index]) {
                this.equipmentLabels[index].string = status;
            }
        });
    }

    /** 切换或离开英雄时清除上一实例的技能、装备与品质框，并取消它们的在途赋图。 */
    private releaseDetailIcons(): void {
        for (const icon of [...this.skillIcons, ...this.equipmentIcons, ...this.equipmentFrames]) {
            GlobalRes.setSprite(icon, null);
        }
    }
    /** 返回已有列表，不触发升级、穿戴或扩容。 */
    private goBack(): void {
        if (this.closed) {
            return;
        }
        // 当前导航只保留主城根页面，详情必须显式打开列表，不能直接调用 back 回主城。
        void GlobalUI.instance.openById("hero").catch(error => GlobalLog.shared.classified("MODULE", "warn", "Hero", "返回英雄列表失败：" + String(error)));
    }
    /** 关页释放订阅、详情图标、立绘和升级光效，升级确认由控制器继续。 */
    onClose(): void {
        this.closed = true;
        this.clearListeners();
        this.stopUpgradeEffect();
        if (this.equipmentAudio?.isValid) {
            this.equipmentAudio.stop();
        }
        this.paintVersion++;
        this.selectedId = "";
        this.releaseDetailIcons();
        this.releasePortrait();
    }

    /** 清理本次打开绑定的事件、按钮和红点，重复打开不叠加回调。 */
    private clearListeners(): void {
        GlobalEvent.instance.offTarget(this);
        for (const stop of this.skillStops.splice(0)) {
            stop();
        }
        for (const reminder of this.reminders.values()) {
            reminder.dispose();
        }
        this.reminders.clear();
    }

    /** 显示显式传入的英雄资料，不读取其他角色仓库。 */
    show(hero: HeroPortraitData): void {
        this.writeName(hero);
        this.mountPortrait(hero);
    }

    /** 把传入名称写入既有标题控件，缺名时显示通用标题。 */
    private writeName(hero: HeroPortraitData): void {
        if (!this.nameLabel) return;
        const name = hero.name && hero.name.length > 0 ? hero.name : GlobalI18n.instance.t("hero.detail.title");
        this.nameLabel.string = name;
        this.nameLabel.node.active = true;
    }

    /** 穿戴皮肤优先使用旧版展示骨骼。星段图鉴的进化形态独立于名册皮肤。 */
    private mountPortrait(hero: HeroPortraitData): void {
        const host = this.portrait;
        if (!host) {
            GlobalLog.shared.classified("MODULE", "warn", "Hero", "HeroInfoLayer 没有 node_equip");
            return;
        }
        host.active = true;
        const key = `${hero.templateId}:${hero.fashionId ?? 0}:${hero.star ?? 1}:${hero.evolution?.type ?? 0}:${hero.evolution?.level ?? 0}`;
        if (this.portraitKey === key) {
            return;
        }
        this.releasePortrait();
        this.portraitKey = key;
        if (hero.fashionId && BattleSpineService.instance.runtimeReady()) {
            const asset = ResourceAssetsUtils.address("spine/" + hero.fashionId, "SkeletonData");
            if (assetManager.getBundle(asset.bundle)?.getInfoWithPath?.(asset.loadPath, sp.SkeletonData)) {
                this.mountSpine(host, hero.fashionId, () => this.mountTemplatePortrait(host, hero));
                return;
            }
        }
        this.mountTemplatePortrait(host, hero);
    }

    /** 穿戴为空或皮肤资源不可用时，恢复当前星段立绘及原有 Q 版兜底。 */
    private mountTemplatePortrait(host: Node, hero: HeroPortraitData): void {
        const art = this.portraitImage && HeroPortraitUtils.find(hero.templateId, hero.star ?? 1, hero.evolution);
        const image = this.portraitImage;
        if (!art || !image) {
            this.mountSpine(host, hero.templateId);
            return;
        }
        const scope = ResourceAssetsUtils.createAssetScope();
        this.portraitScope = scope;
        void scope.load(ResourceAssetsUtils.sprite(art.path)).then(frame => {
            if (this.portraitScope !== scope || !image.isValid) {
                return;
            }
            const transform = image.node.getComponent(UITransform)!;
            const [left, , right] = art.box;
            const width = Math.max(1, right - left);
            const scale = PORTRAIT_SUBJECT_WIDTH * art.zoom / width;
            // 与日服同样以透明画布顶部和人物像素中心定位，换形态仍保持立绘比例。
            image.spriteFrame = frame;
            transform.setContentSize(art.width, art.height);
            transform.setAnchorPoint((left + right) / 2 / art.width, 1);
            image.node.setPosition(art.offsetX, art.offsetY);
            image.node.setScale(scale, scale, 1);
            image.node.active = true;
            this.portraitBackdrop.forEach(node => { node.active = false; });
            this.portraitMotion = tween(image.node).repeatForever(tween<Node>()
                .to(2.5, { position: new Vec3(art.offsetX, art.offsetY + 3, 0), scale: new Vec3(scale * 1.004, scale * 1.006, 1) }, { easing: "sineInOut" })
                .to(2.5, { position: new Vec3(art.offsetX, art.offsetY, 0), scale: new Vec3(scale, scale, 1) }, { easing: "sineInOut" }));
            this.portraitMotion.start();
        }).catch(error => {
            if (this.portraitScope === scope) {
                scope.dispose();
                this.portraitScope = null;
                this.mountSpine(host, hero.templateId);
                GlobalLog.shared.warnOnce("MODULE", "HeroInfoView", "PORTRAIT:" + art.path, "立绘加载失败：" + String(error));
            }
        });
    }

    /** 只接受当前挂点的失败回调。服务可能同步失败，或在切英雄销毁旧节点后才报告取消。 */
    private mountSpine(host: Node, id: number, fallback?: () => void): void {
        const actor = BattleSpineService.instance.mountBattleSpine(host, String(id), () => {
            void Promise.resolve().then(() => {
                if (this.spineNode === actor.node && host.isValid) {
                    this.spineNode = null;
                    if (actor.node.isValid) {
                        actor.node.destroy();
                    }
                    fallback?.();
                }
            });
        }, fallback ? { seatY: -68, scale: 0.66 } : { seatY: -160, scale: 2.13 });
        this.spineNode = actor.node;
        if (this.spineNode.parent === host) {
            this.spineNode.setSiblingIndex(this.portraitImage ? 2 : 1);
        }
    }

    /** 清除当前图及呼吸动画，旧英雄的未完成加载不会覆盖新形态。 */
    private releasePortrait(): void {
        this.portraitMotion?.stop();
        this.portraitMotion = null;
        if (this.portraitImage?.isValid) {
            this.portraitImage.spriteFrame = null;
            this.portraitImage.node.active = false;
        }
        this.portraitBackdrop.forEach(node => {
            if (node.isValid) {
                node.active = true;
            }
        });
        this.portraitScope?.dispose();
        this.portraitScope = null;
        if (this.spineNode?.isValid) {
            this.spineNode.destroy();
        }
        this.spineNode = null;
        this.portraitKey = "";
    }
}
