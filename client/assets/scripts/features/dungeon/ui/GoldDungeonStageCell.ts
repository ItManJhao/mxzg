/** 五类日常副本关卡列表的共用卡片。使用服务端状态投影更新原关卡牌匾、奖励和操作按钮。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { PriceButton } from "../../common/ui/PriceButton";
import { RewardStrip } from "../../common/ui/RewardStrip";
import type { DailyDungeonItem } from "../data/DungeonModelData";
import type { GoldDungeonStageDisplay } from "../data/DungeonViewData";
import { _decorator, Button, Component, Label, Sprite, SpriteFrame } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("GoldDungeonStageCell")
export class GoldDungeonStageCell extends Component {
    /** 关卡配置里的原语言名。 */
    @property(Label) private _title: Label | null = null;
    /** 按配置编号替换的旧版关卡牌匾。 */
    @property(Sprite) private _ribbon: Sprite | null = null;
    /** 按原牌匾编号从 1 顺序绑定的美术。 */
    @property([SpriteFrame]) private _ribbons: SpriteFrame[] = [];
    /** 服务端确认的等级、战力、前置关卡或共享次数限制。 */
    @property(Label) private _condition: Label | null = null;
    /** 共享次数决定的当前钻石报价。 */
    @property(PriceButton) private _price: PriceButton | null = null;
    /** 当前复用格的实际挑战或扫荡按钮。 */
    @property(Button) private _challenge: Button | null = null;
    /** 操作按钮上的当前状态文案。 */
    @property(Label) private _action: Label | null = null;
    /** 未扫荡时使用的原橙色按钮。 */
    @property(SpriteFrame) private _challengeArt: SpriteFrame | null = null;
    /** 已通关后使用的原绿色按钮。 */
    @property(SpriteFrame) private _sweepArt: SpriteFrame | null = null;
    /** 两个关卡产物的说明入口，复用时重设当前条目。 */
    @property([Button]) private _rewardButtons: Button[] = [];
    @property(RewardStrip) private _rewardStrip: RewardStrip = null!;
    /** 产物图标，索引与奖励按钮一致。 */
    @property([Sprite]) private _rewardIcons: Sprite[] = [];
    /** 产物品质框，索引与奖励按钮一致。 */
    @property([Sprite]) private _rewardFrames: Sprite[] = [];
    /** 产物配置数量，索引与奖励按钮一致。 */
    @property([Label]) private _rewardCounts: Label[] = [];

    /** 绘制真实关卡与当日共享报价，清空不存在的奖励槽及上一关的回调。 */
    public render(stage: GoldDungeonStageDisplay, challenge: () => void, preview: (item: DailyDungeonItem) => void): void {
        this._title!.string = stage.title;
        this._ribbon!.spriteFrame = this._ribbons[stage.ribbon - 1] ?? null;
        this._condition!.string = stage.condition;
        this._action!.string = stage.action;
        const buttonArt = this._challenge!.node.getComponent(Sprite)!;
        buttonArt.spriteFrame = stage.cleared ? this._sweepArt : this._challengeArt;
        const price = stage.price;
        this._price!.configure(price > 0
            ? { kind: "currency", itemId: 900002, amount: price, amountText: LocalizedNumberUtils.formatCompact(price),
                affordable: stage.affordable, disabled: !stage.canChallenge }
            : { kind: "free", disabled: !stage.canChallenge }, challenge);
        buttonArt.grayscale = !stage.unlocked;
        this._rewardStrip.configure(stage.rewards, preview, (node, item) => {
            const index = this._rewardButtons.findIndex(button => button.node === node);
            const face = item && BagItemCatalog.face(item.itemId, item.quantity);
            this._rewardCounts[index].string = item ? LocalizedNumberUtils.formatCompact(item.quantity) : "";
            GlobalRes.setSprite(this._rewardIcons[index].node, face ? [face.icon, face.fallback] : null);
            GlobalRes.setSprite(this._rewardFrames[index].node, face ? face.frame : null);
        });
    }
}
