/**
 * 咖啡馆委托卡片。由 SuperContent 复用并绑定当前委托的星级、奖品、冒险点和状态。
 * 物品与操作各自响应点击，将当前卡片的交互交回委托列表。
 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { ResManager } from "../../../framework/assets/ResManager";
import type { BagItemDisplayData } from "../../bag/data/BagItemDataUtils";

const { ccclass, property } = _decorator;

/** 单张委托卡片的显示数据与点击回调；委托资格由列表和 Controller 核对。 */
export interface TavernDispatchCellFace {
    readonly taskId: string;
    readonly title: string;
    readonly stars: number;
    readonly time: string;
    readonly cost: string;
    readonly action: string;
    readonly state: "ready" | "running" | "claimable";
    readonly reward: BagItemDisplayData | null;
    readonly rewardQuantity: string;
    readonly available: boolean;
    readonly onAction?: () => void;
    readonly onReward?: () => void;
}

@ccclass("TavernDispatchCell")
export class TavernDispatchCell extends Component {
    /** 委托名称，取自对应委托的语言配置。 */
    @property(Label) private title: Label | null = null;

    /** 序列化的品质底图，从 1 星顺序排列。 */
    @property([SpriteFrame]) private qualityFrames: SpriteFrame[] = [];

    /** 根据星级选择的彩色角标底图，复用时重新设置。 */
    @property(Sprite) private qualityPlate: Sprite | null = null;

    /** 品质角标上的星标数量，从左到右显示有效的星。 */
    @property([Node]) private stars: Node[] = [];

    /** 未派遣显示所需时长，派遣中显示剩余时间。 */
    @property(Label) private time: Label | null = null;

    /** 计时图标及文字的挂点，已完成时隐藏。 */
    @property(Node) private timeGroup: Node | null = null;

    /** 冒险点图标及消耗文字的挂点，派遣后隐藏。 */
    @property(Node) private costGroup: Node | null = null;

    /** 未派遣状态下显示任务需要的冒险点。 */
    @property(Label) private cost: Label | null = null;

    /** 右侧真实的派遣或领奖入口，进行中改为状态文字。 */
    @property(Button) private actionButton: Button | null = null;

    /** 派遣或领取文案。 */
    @property(Label) private action: Label | null = null;

    /** 进行中时替代操作按钮的静态状态文案。 */
    @property(Label) private runningStatus: Label | null = null;

    /** 奖励卡片的独立点击区，查看详情不触发派遣。 */
    @property(Button) private rewardButton: Button | null = null;

    /** 当前奖励的稀有度边框。 */
    @property(Sprite) private rewardFrame: Sprite | null = null;

    /** 当前奖励的图标。 */
    @property(Sprite) private rewardIcon: Sprite | null = null;

    /** 奖励格右下角的配置数量。 */
    @property(Label) private rewardQuantity: Label | null = null;

    /** 当前格子绑定的委托和操作，重渲染会替换回调。 */
    private face: TavernDispatchCellFace | null = null;

    /** 当前奖励素材路径的签名，计时刷新复用相同的资源绑定。 */
    private rewardSignature: string | null = null;

    /** 绑定两个独立点击区，回调始终读取当前复用数据。 */
    protected onLoad(): void {
        this.actionButton?.node.on(Button.EventType.CLICK, this.chooseAction, this);
        this.rewardButton?.node.on(Button.EventType.CLICK, this.inspectReward, this);
    }

    /** 随格子销毁释放按钮监听和当前委托回调。 */
    protected onDestroy(): void {
        this.actionButton?.node?.off(Button.EventType.CLICK, this.chooseAction, this);
        this.rewardButton?.node?.off(Button.EventType.CLICK, this.inspectReward, this);
        this.face = null;
    }

    /** 将一条委托绑定到静态卡片，派遣中展示计时并禁止提交。 */
    public show(face: TavernDispatchCellFace): void {
        if (!this.title || !this.qualityPlate || this.qualityFrames.length !== this.stars.length
            || this.stars.length === 0 || !this.time || !this.timeGroup || !this.costGroup || !this.cost
            || !this.action || !this.actionButton || !this.runningStatus
            || !this.rewardButton || !this.rewardFrame || !this.rewardIcon || !this.rewardQuantity) {
            throw new Error("咖啡馆委托卡片缺少预制体绑定");
        }

        if (this.face?.taskId !== face.taskId) {
            // 虚拟格改绑时撤销旧任务的按压，抬手不会误点新的任务。
            this.actionButton.interactable = false;
            this.rewardButton.interactable = false;
        }
        this.face = face;
        this.title.string = face.title;
        this.qualityPlate.spriteFrame = this.qualityFrames[face.stars - 1] ?? null;
        this.stars.forEach((star, index) => {
            star.active = index < face.stars;
        });
        this.time.string = face.time;
        this.timeGroup.active = face.state !== "claimable";
        this.cost.string = face.cost;
        this.costGroup.active = face.state === "ready";
        this.action.string = face.action;
        this.actionButton.node.active = face.state !== "running";
        this.actionButton.interactable = face.available && !!face.onAction;
        this.runningStatus.node.active = face.state === "running";
        this.rewardButton.node.active = !!face.reward;
        this.rewardButton.interactable = !!face.onReward;
        this.rewardQuantity.string = face.rewardQuantity;
        this.showReward(face.reward);
    }

    /** 仅在奖励素材发生替换时重绑图片，拒绝复用前迟到的异步资源。 */
    private showReward(reward: BagItemDisplayData | null): void {
        const signature = reward ? JSON.stringify([reward.frame, reward.icon, reward.fallback]) : null;
        if (signature === this.rewardSignature) {
            return;
        }
        this.rewardSignature = signature;
        const frame = this.rewardFrame!;
        const icon = this.rewardIcon!;
        const isCurrent = (): boolean => this.isValid && this.rewardSignature === signature;
        frame.spriteFrame = null;
        icon.spriteFrame = null;
        ResManager.setSprite(frame.node, reward?.frame ?? null, isCurrent);
        ResManager.setSprite(icon.node, reward ? [reward.icon, reward.fallback] : null, isCurrent);
    }

    /** 触发当前可操作任务的派遣或领赏。 */
    private chooseAction(): void {
        if (this.face?.available && this.face.state !== "running") {
            this.face.onAction?.();
        }
    }

    /** 打开奖励物品详情，保留当前委托位置。 */
    private inspectReward(): void {
        this.face?.onReward?.();
    }
}
