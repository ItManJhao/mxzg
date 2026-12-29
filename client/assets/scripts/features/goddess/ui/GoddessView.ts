/**
 * 女神契约培养页。沿用原版殿堂、五名女神与技能，展示共享培养和重置报价。
 * 拥有状态、属性和培养报价由女神模块同步，余额来自统一角色和背包快照。
 */
import type { GoddessViewArgs } from "../data/GoddessViewData";
import { _decorator, Button, Color, Label, Material, Node, Sprite, UITransform, sp } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { GoddessFashionEvent } from "../utils/GoddessFashionEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { PriceButton } from "../../common/ui/PriceButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { GoddessState } from "../../../game/protocol/Protocol";
import type { AccountModel } from "../../account/AccountModel";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";
import { GoddessEvent } from "../utils/GoddessEvent";
import { GoddessResetView } from "./GoddessResetView";
import { GoddessSoulView } from "./GoddessSoulView";

const { ccclass, property } = _decorator;

/** 培养报价由服务器交付，标签编号只决定布局顺序。 */
const trainingTabs = ["LEVEL", "SKILL", "BREAK", "REFINE", "WASH"] as const;

/** 页签名与当前培养确认动作共享文字。 */
const actionKeys = {
    LEVEL: "goddess.raiseLevel", SKILL: "goddess.raiseSkill", BREAK: "goddess.break", REFINE: "goddess.refine",
    WASH: "goddess.wash",
} as const;

/** 统一物品编号中的金币与钻石余额仍由角色快照负责。 */
const goldItem = 900001;
const diamondsItem = 900002;

@UIRegistry.view({
    id: "goddess",
    prefab: "bundles/module/goddess/prefabs/GoddessView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessView")
export class GoddessView extends BaseView<GoddessViewArgs> {
    /** 女神殿堂的设计尺寸，按安全区等比缩放。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 返回进入女神殿堂之前的页面。 */
    @property(Button) private closeButton: Button | null = null;
    /** 幻化入口独立于培养解锁，VIP 预览页也可点击查看门槛。 */
    @property(Button) private fashionButton!: Button;
    @property(Node) private fashionDot!: Node;
    @property(Node) private fashionBadge!: Node;
    @property(Sprite) private fashionPortrait!: Sprite;
    /** 左箭头切换前一位契约。 */
    @property(Button) private previousButton: Button | null = null;
    /** 右箭头切换下一位契约。 */
    @property(Button) private nextButton: Button | null = null;
    /** 五位女神各三个突破外观挂点，按原版类型和档位排列。 */
    @property([Node]) private portraitSlots: Node[] = [];
    @property(I18nText) private nameplate!: I18nText;
    @property(I18nText) private pageTitle!: I18nText;
    @property(Node) private detail!: Node;
    @property(Node) private overview!: Node;
    @property([I18nText]) private overviewNames: I18nText[] = [];
    @property([I18nText]) private overviewRequirements: I18nText[] = [];
    @property([Node]) private previewSlots: Node[] = [];
    @property([Node]) private previewFallbacks: Node[] = [];
    @property(Material) private previewGray!: Material;
    /** 展示对应女神当前技能的图标。 */
    @property(Sprite) private skillIcon: Sprite | null = null;
    /** 技能名称和已培养等级或一级预览说明。 */
    @property(Label) private skillName: Label | null = null;
    /** 技能配置给出的描述。 */
    @property(Label) private skillDescription: Label | null = null;
    /** 展示当前契约拥有状态或需要的 VIP 等级。 */
    @property(Label) private ownership: Label | null = null;
    /** 等级、当前攻击与最大生命，可在拥有后展示。 */
    @property(Label) private attributes: Label | null = null;
    @property(Label) private soulSummary!: Label;
    @property(UIButton) private soulButton!: UIButton;
    @property(UIButton) private resetButton!: UIButton;
    @property(Node) private washDetails!: Node;
    @property(Label) private washHeading!: Label;
    @property([Label]) private washColumns: Label[] = [];
    @property(I18nText) private washEmpty!: I18nText;
    @property(UITabGroup) private tabs: UITabGroup | null = null;
    /** 静态培养进度滑轨填充，最大值或等待时不推算。 */
    @property(Sprite) private progressFill: Sprite | null = null;
    /** 当前训练档的等级及进度。 */
    @property(Label) private progressLabel: Label | null = null;
    /** VIP、等级或满级造成的明确培养状态。 */
    @property(Label) private trainingStatus: Label | null = null;
    /** 培养报价内的物品格，原版每次展示至多两种材料。 */
    @property([Sprite]) private costIcons: Sprite[] = [];
    /** 各物品的已持有数量与这次消耗。 */
    @property([Label]) private costNumbers: Label[] = [];
    /** 按权威报价申请单次培养。 */
    @property(PriceButton) private trainButton: PriceButton | null = null;
    /** 未解锁时隐藏培养操作，保持进度与门槛说明。 */
    @property(UIStateSwitch) private trainingState: UIStateSwitch | null = null;
    /** 新开的殿堂从第一位女神的契约开始预览。 */
    private portraitIndex = 0;
    /** 当前页签编号，关闭后重新打开时回到等级页签。 */
    private tabIndex = 0;
    /** 已挂载的女神外观资源编号，切换女神和突破外观时复用各自骨骼。 */
    private readonly mounted = new Set<Node>();
    /** 页面打开后才接收同步更新，关闭时置为 false。 */
    private opened = false;

    /** 校验原版展示挂点并绑定跨模块的只读状态。 */
    public onOpen(args?: GoddessViewArgs): void {
        super.onOpen(args);
        if (!args?.account || !this.panel || !this.closeButton || !this.previousButton || !this.nextButton
            || this.portraitSlots.length !== 5 * GoddessPresentationUtils.appearanceCount
            || !this.nameplate || !this.skillIcon || !this.skillName
            || !this.skillDescription || !this.ownership || !this.attributes || this.tabs?.tabs.length !== trainingTabs.length
            || !this.progressFill || !this.progressLabel || !this.trainingStatus || this.costIcons.length !== 2
            || this.costNumbers.length !== 2 || !this.trainButton || !this.trainingState) {
            throw new Error("女神培养页的角色参数或静态预制体绑定不完整");
        }
        if (this.opened) {
            this.render();
            return;
        }
        this.opened = true;
        this.portraitIndex = 0;
        this.tabIndex = 0;
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.fashionButton, () => GlobalEvent.instance.emit(GoddessFashionEvent.OPEN, undefined));
        this.onEvent(GoddessFashionEvent.STALL, this.close);
        const dot = RedDotBinding.atAnchor(this.fashionDot, GameRedDotKey.GODDESS_FASHION);
        this.ownListener(() => dot.dispose());
        this.onClick(this.previousButton, () => this.move(-1));
        this.onClick(this.nextButton, () => this.move(1));
        this.ownListener(this.soulButton.onClick(() => this.openTraining("SOUL")));
        this.ownListener(this.resetButton.onClick(() => this.openTraining("RESET")));
        this.tabs.select(trainingTabs[this.tabIndex], false);
        this.ownListener(this.tabs.onChange(key => {
            this.tabIndex = trainingTabs.findIndex(tab => tab === key);
            this.render();
        }));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.onEvent(GoddessEvent.Updated, this.render);
        this.onEvent(BagEvent.BagUpdate, this.render);
        this.ownListener(args.account.subscribe(() => this.render()));
        this.bindPanelScale(this.panel!, 0.97, 0.9);
        this.fitPanelScale(this.panel!, 0.97, 0.9);
        this.render();
        GoddessController.instance.read();
    }

    /** 结束培养页的绘制，重新开窗会以新的骨骼挂点开始。 */
    public onClose(): void {
        this.opened = false;
        this.mounted.clear();
    }

    /** 按服务器女神目录的顺序切换已拥有或预览的契约。 */
    private move(offset: number): void {
        const total = GoddessModel.instance.snapshot?.goddesses.length ?? 0;
        const index = this.portraitIndex + offset;
        if (!this.opened || index < 0 || index >= total) return;
        this.portraitIndex = index;
        this.render();
    }

    /** 读取当前女神状态，未同步时保持等待并停用培养操作。 */
    private render(): void {
        if (!this.opened) return;
        const state = GoddessModel.instance.snapshot;
        const preview = state?.vipLevel === 0;
        this.pageTitle.setKey(preview ? "goddess.overviewTitle" : "goddess.title");
        this.detail.active = !preview;
        this.overview.active = preview;
        if (preview) {
            state.goddesses.forEach((goddess, index) => {
                this.overviewNames[index].setKey("vip.portrait." + goddess.type);
                this.overviewRequirements[index].setKey("goddess.vipRequirement", goddess.requiredVip);
                const host = this.previewSlots[index];
                if (!this.mounted.has(host)) {
                    this.mounted.add(host);
                    BattleSpineService.instance.mountNamedSpine(host, String(goddess.type), "stand", {
                        onReady: () => {
                            const portrait = host.getComponent(sp.Skeleton)!;
                            portrait.premultipliedAlpha = true;
                            portrait.customMaterial = this.previewGray;
                            this.previewFallbacks[index].active = false;
                        },
                    });
                }
            });
            return;
        }
        const entry = state?.goddesses[this.portraitIndex];
        if (state && entry) {
            this.renderPortrait(state, entry);
        } else {
            this.previousButton!.node.active = this.nextButton!.node.active = false;
            this.ownership!.string = GlobalI18n.instance.t("goddess.loading");
            this.attributes!.node.active = false;
            this.soulSummary.node.active = false;
        }
        this.renderTraining(state);
    }

    /** 根据突破档切换原版外观。不同档骨骼各占静态锚点，慢载不会覆盖当前展示。 */
    private renderPortrait(state: GoddessState, entry: GoddessState["goddesses"][number]): void {
        this.previousButton!.node.active = this.portraitIndex > 0;
        this.nextButton!.node.active = this.portraitIndex < state.goddesses.length - 1;
        // 独立穿戴标记保留五位女神原突破立绘与技能浏览，换装时拒绝旧头像回填。
        const fashion = state.equippedFashionId;
        this.fashionBadge.active = !!fashion;
        if (fashion) {
            GlobalRes.setSprite(this.fashionPortrait.node, GoddessPresentationUtils.portrait(entry.type, entry.skin, fashion),
                () => this.opened && GoddessModel.instance.snapshot?.equippedFashionId === fashion);
        }
        const portraitSlot = this.portraitIndex * GoddessPresentationUtils.appearanceCount + entry.skin - 1;
        const skinType = GoddessPresentationUtils.skinType(entry.type, entry.skin);
        this.portraitSlots.forEach((slot, index) => { slot.active = index === portraitSlot; });
        const host = this.portraitSlots[portraitSlot];
        if (!this.mounted.has(host)) {
            this.mounted.add(host);
            BattleSpineService.instance.mountNamedSpine(host, String(skinType), "stand");
        }
        const current = () => this.opened && GoddessModel.instance.snapshot?.goddesses[this.portraitIndex]?.type === entry.type;
        this.nameplate.setKey("vip.portrait." + entry.type);
        GlobalRes.setSprite(this.skillIcon!.node, GoddessPresentationUtils.skillIcon(entry.skillId), current);
        const skill = GoddessPresentationUtils.skill(entry.skillId, entry.unlocked ? state.skillLevel : 1);
        const i18n = GlobalI18n.instance;
        this.skillName!.string = i18n.t("goddess.skillLevel", skill.name, entry.unlocked ? state.skillLevel : 1);
        this.skillDescription!.string = skill.description;
        this.ownership!.string = entry.unlocked ? i18n.t("goddess.unlocked", state.vipLevel) : i18n.t("goddess.vipRequirement", entry.requiredVip);
        this.attributes!.node.active = entry.unlocked;
        this.attributes!.string = i18n.t("goddess.attributes", state.level, state.attack, state.maxHp);
        this.soulSummary.node.active = entry.unlocked;
        this.soulSummary.string = i18n.t("goddess.summary", state.soulCount, state.soulLimit,
            state.soulCount * state.soulAttackPerPoint, state.soulCount * state.soulHpPerPoint, state.washLevel);
    }

    /** 展示实际报价与材料余额，过期或受限的报价只供查看。 */
    private renderTraining(state: GoddessState | null): void {
        const operation = trainingTabs[this.tabIndex];
        const offer = state?.training.find(training => training.operation === operation);
        const entry = state?.goddesses[this.portraitIndex];
        const unlocked = !!entry?.unlocked;
        const available = !!offer && unlocked && !offer.blocked;
        const wash = operation === "WASH";
        this.washDetails.active = wash && unlocked;
        for (const skill of [this.skillIcon!, this.skillName!, this.skillDescription!]) {
            skill.node.active = !this.washDetails.active;
        }
        if (state && this.washDetails.active) {
            this.renderWash(state);
        }
        const level = state ? {
            LEVEL: state.level, SKILL: state.skillLevel, BREAK: state.breakLevel,
            REFINE: state.refineLevel, WASH: state.washLevel,
        }[operation] : 0;
        const target = wash ? state?.washMaxLevel : offer?.targetPoints;
        const current = wash ? state?.washLevel : state?.experience;
        const progress = wash ? `Lv.${level} / ${target}` : target ? `Lv.${level}　${current} / ${target}` : `Lv.${level}`;
        this.progressLabel!.string = state ? progress : "";
        this.progressFill!.fillRange = target ? (current ?? 0) / target : 0;
        this.trainingStatus!.string = this.trainingMessage(state, offer, unlocked);
        this.trainButton!.configure({
            kind: "free", textKey: actionKeys[operation], disabled: !available || GoddessController.instance.busy,
        }, () => this.train());
        this.trainingState!.setState(unlocked ? "unlocked" : "locked");
        for (let index = 0; index < this.costIcons.length; ++index) {
            const cost = unlocked ? offer?.costs[index] : undefined;
            const icon = this.costIcons[index];
            const amount = this.costNumbers[index];
            icon.node.parent!.active = !!cost;
            if (!cost) continue;
            const quantity = this.quantity(cost.itemId);
            GlobalRes.setSprite(icon.node, GameAssetPathUtils.item(cost.itemId), () => this.opened && trainingTabs[this.tabIndex] === operation);
            amount.string = `${quantity} / ${cost.quantity}`;
            amount.color = quantity >= cost.quantity ? new Color(255, 247, 219) : new Color(242, 118, 87);
        }
    }

    /** 技能纸面切换为累计属性。满级不显示下一级预览。 */
    private renderWash(state: GoddessState): void {
        const i18n = GlobalI18n.instance;
        const title = i18n.t("goddess.washTotal");
        const next = state.nextWashAddAttributes.map(GoddessPresentationUtils.washText);
        this.washHeading.string = state.washLevel === state.washMaxLevel ? title
            : title + "　·　" + i18n.t("goddess.washNext", next.join("、"));
        this.washEmpty.node.active = !state.washLevel;
        this.washColumns.forEach((column, index) => {
            column.node.active = !this.washEmpty.node.active;
            column.string = state.washAttributes.slice(index * 5, index * 5 + 5)
                .map(GoddessPresentationUtils.washText).join("\n");
        });
    }

    /** 只在当前契约可用时打开子窗。洗炼保留，不单独构成可重置进度。 */
    private openTraining(action: "SOUL" | "RESET"): void {
        const state = GoddessModel.instance.snapshot;
        const entry = state?.goddesses[this.portraitIndex];
        if (!state || !entry?.unlocked || GoddessController.instance.busy) {
            return;
        }
        const ui = GlobalUI.instance;
        const i18n = GlobalI18n.instance;
        if (state.vipLevel < state.requiredTrainingVip || state.reset?.blocked === "VIP") {
            ui.toast(i18n.t("goddess.trainingVip", state.requiredTrainingVip));
        } else if (action === "SOUL") {
            void ui.openChild(this, GoddessSoulView, entry.type).catch(() => {});
        } else if (state.reset?.blocked === "INITIAL") {
            ui.toast(i18n.t("goddess.initial"));
        } else if (state.reset) {
            void ui.openChild(this, GoddessResetView, { type: entry.type, account: this.args!.account }).catch(() => {});
        }
    }

    /** 按权威报价说明培养入口的限制。 */
    private trainingMessage(state: GoddessState | null, offer: GoddessState["training"][number] | undefined, unlocked: boolean): string {
        if (!state) {
            return "";
        }
        const i18n = GlobalI18n.instance;
        if (!unlocked) {
            return i18n.t("goddess.deployAfterUnlock");
        }
        switch (offer?.blocked) {
            case "VIP": return i18n.t("goddess.trainingVip", state.requiredTrainingVip);
            case "MAX": return i18n.t("goddess.trainingMax");
            case "LEVEL": return i18n.t("goddess.trainingLevel", offer.requiredLevel);
            default: return "";
        }
    }

    /** 钱包和库存各从权威状态读取，不在预览中改写扣费结果。 */
    private quantity(itemId: number): number {
        const role = this.args!.account.snapshot.role;
        if (itemId === goldItem) return role?.gold ?? 0;
        if (itemId === diamondsItem) return role?.diamonds ?? 0;
        return BagModel.instance.quantity(itemId);
    }

    /** 发起当前已开启的培养请求，控制器负责版本、限次和错误提示。 */
    private train(): void {
        const entry = GoddessModel.instance.snapshot?.goddesses[this.portraitIndex];
        if (!this.opened || !entry?.unlocked || GoddessController.instance.busy) {
            return;
        }
        GoddessController.instance.train(entry.type, trainingTabs[this.tabIndex]);
    }
}
