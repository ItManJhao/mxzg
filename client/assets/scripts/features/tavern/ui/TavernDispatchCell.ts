/**
 * 咖啡馆委托卡片。由 SuperContent 复用并绑定当前委托的星级、奖品、冒险点和状态。
 * 物品与操作各自响应点击，将当前卡片的交互交回委托列表。
 */
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { TavernDispatchCellFaceData } from "../data/TavernViewData";
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BagItemDisplayData } from "../../bag/data/BagItemData";

const { ccclass, property } = _decorator;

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
    @property(CountdownLabel) private countdown!: CountdownLabel;
    @property(UIStateSwitch) private states!: UIStateSwitch;
    @property(RewardStrip) private rewardStrip!: RewardStrip;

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
    private face: TavernDispatchCellFaceData | null = null;

    /** 当前奖励素材路径的签名，计时刷新复用相同的资源绑定。 */
    private rewardSignature: string | null = null;
    private stopAction?: () => void;

    /** 绑定两个独立点击区，回调始终读取当前复用数据。 */
    protected onLoad(): void {
        if (this.actionButton) {
            this.stopAction = UIButton.bind(this.actionButton.node, () => this.chooseAction());
        }
    }

    /** 随格子销毁释放按钮监听和当前委托回调。 */
    protected onDestroy(): void {
        this.stopAction?.();
        this.face = null;
    }

    /** 将一条委托绑定到静态卡片，派遣中展示计时并禁止提交。 */
    public show(face: TavernDispatchCellFaceData): void {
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
        this.states.setState(face.state);
        if (face.state === "running") {
            this.countdown.startUntil(face.deadline);
        } else {
            this.countdown.stop();
            this.time.string = face.duration;
        }
        this.cost.string = face.cost;
        this.action.string = face.action;
        this.actionButton.interactable = face.available && !!face.onAction;
        this.rewardButton.interactable = !!face.onReward;
        this.rewardStrip.configure(face.rewardItem ? [face.rewardItem] : [], face.onReward, (_, item) => {
            this.rewardQuantity!.string = item ? LocalizedNumberUtils.formatCompact(item.quantity) : "";
            this.showReward(face.reward);
        });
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
        GlobalRes.setSprite(frame.node, reward?.frame ?? null, isCurrent);
        GlobalRes.setSprite(icon.node, reward ? [reward.icon, reward.fallback] : null, isCurrent);
    }

    /** 触发当前可操作任务的派遣或领赏。 */
    private chooseAction(): void {
        if (this.face?.available && this.face.state !== "running") {
            this.face.onAction?.();
        }
    }

}
