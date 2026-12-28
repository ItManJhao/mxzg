/** 背包物品格子：由所属页面传入条目、显示配置和可选状态，不拥有库存或页面点击回调。 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import type { BagItemData, BagListItem } from "../data/BagItemData";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import type { BagFaceData } from "../data/BagItemData";
import { ItemDetailUtils } from "../utils/ItemDetailUtils";

const { ccclass, property } = _decorator;

/**
 * BagItemCell 上的格子。框、图标、数量、选中都是预制里绑好的。
 */
@ccclass("BagItemView")
export class BagItemView extends Component {
    /** 空槽底图由预制体绑定，格子复用为空槽时恢复，不再单独加载。 */
    @property(SpriteFrame)
    emptyFrame: SpriteFrame | null = null;
    /** Prefab 绑定的点击按钮，未绑定时为 null。 */
    @property(Button)
    button: Button | null = null;
    /** 稀有度底框或空槽节点，由 Prefab 绑定。 */
    @property(Node)
    frame: Node | null = null;

    /** Prefab 绑定的图标节点，未绑定时为 null。 */
    @property(Node)
    icon: Node | null = null;

    /** 精英碎片独立的大图标槽，尺寸保存在Prefab，普通图标尺寸不随类别改变。 */
    @property(Node)
    shardIcon: Node | null = null;

    /** 精英碎片右上角拼图标记，英雄材料和空槽隐藏。 */
    @property(Node)
    shardCorner: Node | null = null;

    /** 保留碎片红点位置和尺寸的预制体锚点。 */
    @property(Node)
    shardReminderAnchor: Node | null = null;

    /** 碎片和显式启用的装备奖励共用五颗金星，位置、居中和原图由Prefab保存。 */
    @property([Node])
    shardStars: Node[] = [];

    /** 仅背包库存启用的完成度区域；奖励与产物格不显示此区域。 */
    @property(Node)
    shardProgress: Node | null = null;

    /** 完成度的水平填充图，按当前持有量显示0至1，不修改库存。 */
    @property(Sprite)
    shardProgressFill: Sprite | null = null;

    /** 当前持有数/真实合成所需数，不以截顶比例替换实际数量。 */
    @property(Label)
    shardProgressLabel: Label | null = null;

    /** 普通数量标签，精灵、空槽及背包精英碎片进度模式隐藏；奖励格仍显示本次数量。 */
    @property(Label)
    count: Label | null = null;

    /** 圣物星级占用底边，堆叠数量改用右上角标签。 */
    @property(Label)
    relicCount: Label | null = null;

    /** 格子选中标记，由页面传入选中态。 */
    @property(Node)
    selectMark: Node | null = null;

    /** 格子绘制代次，show 和销毁时递增，使异步旧图片失效；与库存版本无关。 */
    private revision = 0;
    /** 当前条目是否显示碎片提醒，供虚拟格先赋数据再激活。 */
    private shardReminderVisible = false;
    /** 每个格子最多挂载一份公共红点，切换条目时复用。 */
    private shardReminder: RedDotBinding | null = null;

    /** 检查物品格子必需绑定，缺失时报告具体字段。 */
    public validateBindings(): void {
        for (const [field, value] of Object.entries({
            button: this.button,
            frame: this.frame,
            icon: this.icon,
            count: this.count,
            selectMark: this.selectMark,
            emptyFrame: this.emptyFrame,
            shardIcon: this.shardIcon,
            shardCorner: this.shardCorner,
            shardProgress: this.shardProgress,
            shardProgressFill: this.shardProgressFill,
            shardProgressLabel: this.shardProgressLabel
        })) {
            if (!value) {
                throw new Error("BagItemView.prefab [" + this.node.name + "]: 缺失绑定 " + field);
            }
        }
        if (!this.frame!.getComponent(Sprite) || !this.icon!.getComponent(Sprite)
            || !this.shardIcon!.getComponent(Sprite) || this.shardStars.length !== 5 || this.shardStars.some(star => !star)) {
            throw new Error("BagItemView.prefab [" + this.node.name + "]: frame/icon 缺少 Sprite");
        }
    }

    /**
     * 绘制当前条目并保护异步贴图，背包显式传入碎片完成度及红点状态。
     * @param showShardProgress true使用库存持有数显示碎片完成度；奖励和候选产物保持false。
     * @param canComposeShard true表示当前库存碎片已达到合成条件。
     * @param equipmentStars 调用方从装备配置取到的金星数，默认为零，碎片使用自身星级。
     * @param readyIcon 首屏已由页面持有的图标；同一帧先显示，GlobalRes 随后接管持有。
     */
    public show(item: Readonly<BagItemData | BagListItem> | null, selected: boolean, face?: BagFaceData,
        selectable = item !== null, showShardProgress = false, canComposeShard = false, equipmentStars = 0,
        readyIcon?: SpriteFrame): void {
        this.validateBindings();
        if (item && !face) {
            throw new Error("BagItemView: 有物品时必须提供配置展示数据 face");
        }
        const revision = ++this.revision;
        const current = () => this.isValid && this.revision === revision;
        this.button!.interactable = selectable;
        this.selectMark!.active = selected;
        const shard = item && face?.shard;
        const progress = shard && showShardProgress ? ItemDetailUtils.progress(shard, item!.quantity) : null;
        if (shard && showShardProgress && !progress) {
            throw new Error("BagItemView碎片持有数或需求无效");
        }
        this.shardCorner!.active = !!shard;
        this.shardReminderVisible = !!progress && canComposeShard;
        if (this.enabled && this.node.activeInHierarchy) {
            this.refreshShardReminder();
        }
        const stackedStars = item && face?.relicStars;
        const stars = shard?.star ?? stackedStars ?? (item ? equipmentStars : 0);
        if (this.relicCount) {
            this.relicCount.node.active = !!stackedStars;
            this.relicCount.string = stackedStars ? String(item.quantity) : "";
        }
        for (const [index, star] of this.shardStars.entries()) {
            star.active = index < stars;
        }
        this.shardProgress!.active = !!progress;
        this.shardProgressFill!.fillRange = progress?.ratio || 0;
        this.shardProgressLabel!.string = progress?.text || "";
        this.shardIcon!.active = !!shard;
        GlobalRes.setSprite(shard ? this.icon : this.shardIcon, null);
        if (!item) {
            GlobalRes.setSprite(this.frame, null);
            GlobalRes.setSprite(this.icon, null);
            this.frame!.active = true;
            this.frame!.getComponent(Sprite)!.spriteFrame = this.emptyFrame;
            this.icon!.active = false;
            this.count!.node.active = false;
            this.count!.string = "";
        } else {
            GlobalRes.setSprite(this.frame, [face!.frame], current);
            this.icon!.active = !shard;
            const target = shard ? this.shardIcon! : this.icon!;
            target.getComponent(Sprite)!.spriteFrame = readyIcon ?? null;
            GlobalRes.setSprite(target, [face!.icon, face!.fallback], current);
            const instance = item as BagListItem;
            const text = instance.spirit || instance.godEquipment || stackedStars || progress || item.quantity <= 0
                ? "" : String(item.quantity);
            this.count!.string = text;
            this.count!.node.active = text.length > 0;
        }
    }

    /** 虚拟列表激活复用格后，显示当前条目的碎片提醒。 */
    public onEnable(): void {
        this.refreshShardReminder();
    }

    /** 离开视口时隐藏红点，已挂载实例留给本格下一条数据使用。 */
    public onDisable(): void {
        this.shardReminder?.setVisible(false);
    }

    /** 只为可合成的库存碎片加载公共红点，奖励和空格始终隐藏。 */
    private refreshShardReminder(): void {
        if (this.shardReminderVisible && !this.shardReminder && this.shardReminderAnchor?.isValid) {
            this.shardReminder = RedDotBinding.atAnchor(this.shardReminderAnchor);
        }
        this.shardReminder?.setVisible(this.shardReminderVisible);
    }

    /** 销毁时释放红点并撤回本格赋图；列表选择监听由所属列表解除。 */
    public onDestroy(): void {
        this.revision++;
        this.shardReminder?.dispose();
        GlobalRes.setSprite(this.frame, null);
        GlobalRes.setSprite(this.icon, null);
        GlobalRes.setSprite(this.shardIcon, null);
    }
}
