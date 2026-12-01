/**
 * 女神契约培养页。沿用原版殿堂、五名女神、技能及四种培养页签。
 * 拥有状态、属性和培养报价由女神模块同步，余额来自统一角色和背包快照。
 */
import { _decorator, Button, Color, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { ResManager } from "../../../framework/assets/ResManager";
import { BaseView } from "../../../framework/ui/BaseView";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GoddessState } from "../../../platform/Protocol";
import type { AccountModel } from "../../account/AccountModel";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";

const { ccclass, property } = _decorator;

/** 培养报价由服务器交付，标签编号只决定布局顺序。 */
const trainingTabs = ["LEVEL", "SKILL", "BREAK", "REFINE"] as const;

/** 页签名与当前培养确认动作共享文字。 */
const actionLabels = { LEVEL: "提升等级", SKILL: "提升技能", BREAK: "突破", REFINE: "精炼" } as const;

/** 统一物品编号中的金币与钻石余额仍由角色快照负责。 */
const goldItem = 900001;
const diamondsItem = 900002;

export interface GoddessViewArgs {
    /** 应用使用的唯一角色模型，用于显示金币等培养花费的实时余额。 */
    readonly account: AccountModel;
}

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
    /** 左箭头切换前一位契约。 */
    @property(Button) private previousButton: Button | null = null;
    /** 右箭头切换下一位契约。 */
    @property(Button) private nextButton: Button | null = null;
    /** 五位女神各三个突破外观挂点，按原版类型和档位排列。 */
    @property([Node]) private portraitSlots: Node[] = [];
    /** 原版独立女神名牌。 */
    @property(Sprite) private nameplate: Sprite | null = null;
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
    /** 等级、技能、突破、精炼四个静态页签。 */
    @property([Button]) private tabs: Button[] = [];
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
    @property(Button) private trainButton: Button | null = null;
    /** 当前培养动作随页签变化。 */
    @property(Label) private trainText: Label | null = null;
    /** 新开的殿堂从第一位女神的契约开始预览。 */
    private portraitIndex = 0;
    /** 当前页签编号，关闭后重新打开时回到等级页签。 */
    private tabIndex = 0;
    /** 已挂载的女神外观资源编号，切换女神和突破外观时复用各自骨骼。 */
    private readonly mounted = new Set<number>();
    /** 页面打开后才接收同步更新，关闭时置为 false。 */
    private opened = false;

    /** 校验原版展示挂点并绑定跨模块的只读状态。 */
    public onOpen(args?: GoddessViewArgs): void {
        super.onOpen(args);
        if (!args?.account || !this.panel || !this.closeButton || !this.previousButton || !this.nextButton
            || this.portraitSlots.length !== 5 * GoddessPresentationUtils.appearanceCount
            || !this.nameplate || !this.skillIcon || !this.skillName
            || !this.skillDescription || !this.ownership || !this.attributes || this.tabs.length !== trainingTabs.length
            || !this.progressFill || !this.progressLabel || !this.trainingStatus || this.costIcons.length !== 2
            || this.costNumbers.length !== 2 || !this.trainButton || !this.trainText) {
            throw new Error("女神培养页的角色参数或静态预制体绑定不完整");
        }
        this.opened = true;
        this.portraitIndex = 0;
        this.tabIndex = 0;
        this.listen(this.closeButton, () => this.close());
        this.listen(this.previousButton, () => this.move(-1));
        this.listen(this.nextButton, () => this.move(1));
        this.listen(this.trainButton, () => this.train());
        this.tabs.forEach((button, index) => this.listen(button, () => {
            this.tabIndex = index;
            this.render();
        }));
        this.ownListener(EventDispatcher.instance.on(GoddessModel.Updated, this, this.render));
        this.ownListener(EventDispatcher.instance.on(BagEvent.BagUpdate, this, this.render));
        this.ownListener(args.account.subscribe(() => this.render()));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        this.render();
        GoddessController.instance.read();
    }

    /** 结束培养页的绘制，重新开窗会以新的骨骼挂点开始。 */
    public onClose(): void {
        this.opened = false;
        this.mounted.clear();
    }

    /** 按照安全区适配整体殿堂及窗口中的培养面板。 */
    private fit(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, visible.width * 0.97 / panel.width, visible.height * 0.90 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 只在当前页注册静态按钮监听，关页时解除。 */
    private listen(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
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
        const entry = state?.goddesses[this.portraitIndex];
        if (state && entry) {
            this.renderPortrait(state, entry);
        } else {
            this.previousButton!.node.active = this.nextButton!.node.active = false;
            this.ownership!.string = "正在读取女神契约";
        }
        this.renderTraining(state);
    }

    /** 根据突破档切换原版外观。不同档骨骼各占静态锚点，慢载不会覆盖当前展示。 */
    private renderPortrait(state: GoddessState, entry: GoddessState["goddesses"][number]): void {
        this.previousButton!.node.active = this.portraitIndex > 0;
        this.nextButton!.node.active = this.portraitIndex < state.goddesses.length - 1;
        const portraitSlot = this.portraitIndex * GoddessPresentationUtils.appearanceCount + entry.skin - 1;
        const skinType = GoddessPresentationUtils.skinType(entry.type, entry.skin);
        this.portraitSlots.forEach((slot, index) => { slot.active = index === portraitSlot; });
        if (!this.mounted.has(skinType)) {
            this.mounted.add(skinType);
            BattleSpineService.instance.mountNamedSpine(this.portraitSlots[portraitSlot], String(skinType), "stand");
        }
        const current = () => this.opened && GoddessModel.instance.snapshot?.goddesses[this.portraitIndex]?.type === entry.type;
        ResManager.setSprite(this.nameplate!.node, GameAssetPathUtils.ui("vip", `fetters-lang_fetter-${entry.type}`), current);
        ResManager.setSprite(this.skillIcon!.node, GoddessPresentationUtils.skillIcon(entry.skillId), current);
        const skill = GoddessPresentationUtils.skill(entry.skillId, entry.unlocked ? state.skillLevel : 1);
        this.skillName!.string = `${skill.name}　Lv.${entry.unlocked ? state.skillLevel : 1}`;
        this.skillDescription!.string = skill.description;
        this.ownership!.string = entry.unlocked ? `女神 VIP ${state.vipLevel}　已解锁` : `女神 VIP ${entry.requiredVip} 解锁`;
        this.attributes!.node.active = entry.unlocked;
        this.attributes!.string = `等级 ${state.level}　 攻击 ${state.attack}　 生命 ${state.maxHp}`;
    }

    /** 展示实际报价与材料余额，过期或受限的报价只供查看。 */
    private renderTraining(state: GoddessState | null): void {
        const operation = trainingTabs[this.tabIndex];
        const offer = state?.training.find(training => training.operation === operation);
        const entry = state?.goddesses[this.portraitIndex];
        const unlocked = !!entry?.unlocked;
        const available = !!offer && unlocked && !offer.blocked;
        this.tabs.forEach((button, index) => {
            button.interactable = index !== this.tabIndex;
            ResManager.setSprite(button.node, GameAssetPathUtils.ui("common",
                index === this.tabIndex ? "button_btn-tab-3" : "button_btn-tab-30"), () => this.opened);
        });
        const level = state ? { LEVEL: state.level, SKILL: state.skillLevel, BREAK: state.breakLevel, REFINE: state.refineLevel }[operation] : 0;
        this.progressLabel!.string = state ? offer?.targetPoints
            ? `Lv.${level}　${offer.points} / ${offer.targetPoints}` : `Lv.${level}` : "";
        this.progressFill!.fillRange = offer?.targetPoints ? Math.min(1, offer.points / offer.targetPoints) : 0;
        this.trainingStatus!.string = !state ? "" : !unlocked ? "解锁后可出阵"
            : offer?.blocked === "VIP" ? `培养于女神 VIP ${state.requiredTrainingVip} 开放`
                : offer?.blocked === "MAX" ? "当前培养已达上限"
                    : offer?.blocked === "LEVEL" ? `需要女神等级 ${offer.requiredLevel}` : "";
        this.trainText!.string = actionLabels[operation];
        this.trainButton!.node.active = unlocked;
        this.trainButton!.interactable = available && !GoddessController.instance.busy;
        for (let index = 0; index < this.costIcons.length; ++index) {
            const cost = unlocked ? offer?.costs[index] : undefined;
            const icon = this.costIcons[index];
            const amount = this.costNumbers[index];
            icon.node.parent!.active = !!cost;
            if (!cost) continue;
            const quantity = this.quantity(cost.itemId);
            ResManager.setSprite(icon.node, GameAssetPathUtils.item(cost.itemId), () => this.opened && trainingTabs[this.tabIndex] === operation);
            amount.string = `${quantity} / ${cost.quantity}`;
            amount.color = quantity >= cost.quantity ? new Color(255, 247, 219) : new Color(242, 118, 87);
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
        if (!this.opened || !entry?.unlocked || !this.trainButton!.interactable) return;
        GoddessController.instance.train(entry.type, trainingTabs[this.tabIndex]);
    }
}
