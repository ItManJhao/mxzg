/**
 * 试炼地图点开关卡或宝箱的详情。按服务器快照展示关卡守军、继承生命和奖励，
 * 出阵转交父页，领宝箱走试炼控制器。
 */
import type { TrialRewardPreview } from "../data/TrialUtilityData";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { RewardStrip } from "../../common/ui/RewardStrip";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { TrialStageArgs } from "../data/TrialViewData";
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { TrialNode } from "../../../game/protocol/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { TrialController } from "../TrialController";
import { TrialModel } from "../TrialModel";
import { TrialViewUtils } from "../utils/TrialViewUtils";
import { TrialEvent } from "../utils/TrialEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({ id: "trial-stage", prefab: "bundles/module/trial/prefabs/TrialStageView",
    layer: UILayer.Popup, hostId: "remake-modal", cache: false, allowMultiple: false,
    modal: { mask: true, closeOnOutside: true } })
@ccclass("TrialStageView")
export class TrialStageView extends BaseView<TrialStageArgs> {
    /** 两种详情在预制体内分别使用原版尺寸。 */
    @property(UITransform) private battlePanel: UITransform | null = null;
    /** 宝箱保留独立短面板。 */
    @property(UITransform) private chestPanel: UITransform | null = null;
    /** 战斗详情的关闭入口。 */
    @property(Button) private battleClose: Button | null = null;
    /** 宝箱详情的关闭入口。 */
    @property(Button) private chestClose: Button | null = null;
    /** 出阵，或关闭已通关的详情。 */
    @property(Button) private battleAction: Button | null = null;
    /** 领取，或关闭未达到条件的详情。 */
    @property(Button) private chestAction: Button | null = null;
    /** 当前能挑战时显示「出阵」。 */
    @property(Label) private battleActionLabel: Label | null = null;
    /** 按宝箱资格显示「领取」或「确定」。 */
    @property(Label) private chestActionLabel: Label | null = null;
    /** 对外显示的关数，不包含宝箱占用的编号。 */
    @property(Label) private stageLabel: Label | null = null;
    /** 守军角色头像。 */
    @property(Sprite) private avatar: Sprite | null = null;
    /** 守军角色名称。 */
    @property(Label) private opponentName: Label | null = null;
    /** 守军角色等级。 */
    @property(Label) private opponentLevel: Label | null = null;
    /** 服务端从敌方阵容计算的战力。 */
    @property(Label) private opponentPower: Label | null = null;
    /** 由站位 1 至 8 顺序索引的头像节点。 */
    @property([Node]) private opponentSlots: Node[] = [];
    /** 与八个头像同序的剩余生命填充。 */
    @property([Sprite]) private healthBars: Sprite[] = [];
    /** 战斗关卡配置奖励，保留固定二格。 */
    @property(RewardStrip) private battleRewards: RewardStrip | null = null;
    /** 宝箱配置奖励，按实际数量显示预制体格。 */
    @property(RewardStrip) private chestRewards: RewardStrip | null = null;
    /** 关卡详情与宝箱详情互斥。 */
    @property(UIStateSwitch) private panels: UIStateSwitch | null = null;
    /** 当前头像加载代次，切换状态或销毁时拒绝旧资源。 */
    private avatarRevision = 0;
    /** 已点击领取，确认到账后自动关闭原窗口。 */
    private claiming = false;

    /** 绑定两个面板的操作，按当前关卡类型和进度选择显示。 */
    public onOpen(args?: TrialStageArgs): void {
        super.onOpen(args);
        if (!this.battlePanel || !this.chestPanel || !this.battleClose || !this.chestClose
            || !this.battleAction || !this.chestAction || !this.battleActionLabel || !this.chestActionLabel
            || !this.stageLabel || !this.avatar || !this.opponentName || !this.opponentLevel || !this.opponentPower
            || this.opponentSlots.length !== 8 || this.healthBars.length !== 8 || !this.stage) {
            throw new Error("勇者试炼关卡窗口绑定或关卡数据不完整");
        }
        for (const button of [this.battleClose, this.chestClose]) {
            this.onClick(button, this.close);
        }
        this.onClick(this.battleAction, this.confirmBattle);
        this.onClick(this.chestAction, this.confirmChest);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.paint()));
        this.ownListener(GlobalEvent.instance.on(TrialEvent.Updated, this, this.paint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.paint();
    }

    /** 关掉当前详情时使迟到的头像结果失效。 */
    public onClose(): void {
        this.avatarRevision++;
    }

    /** 直接读取唯一状态中的节点，跨日后不再用旧关卡领奖。 */
    private get stage(): TrialNode | undefined {
        return TrialModel.instance.snapshot?.state.nodes.find(row => row.node === this.args?.stageId);
    }

    /** 关卡与宝箱面板分别按自身宽高适配。 */
    private fit(): void {
        const panel = this.stage?.type === "chest" ? this.chestPanel : this.battlePanel;
        TrialViewUtils.fit(this.node, panel!);
    }

    /** 同步奖励、阵型和可用操作；宝箱只有可领时显示领取，其余状态只作预览。 */
    private paint(): void {
        const stage = this.stage;
        if (!stage || (this.claiming && stage.status === "cleared")) {
            this.close();
            return;
        }
        const chest = stage.type === "chest";
        this.panels!.setState(chest ? "chest" : "battle");
        const i18n = GlobalI18n.instance;
        const controller = TrialController.instance;
        const blocked = controller.busy || controller.awaitingResult;
        if (chest) {
            this.chestActionLabel!.string = i18n.t(stage.status === "available" ? "trial.claim" : "ui.confirm");
            this.chestAction!.interactable = !blocked;
            this.chestRewards!.configure(stage.rewards, this.openReward);
            return;
        }
        this.stageLabel!.string = i18n.t("trial.stage", stage.displayLevel);
        const combatBlocked = stage.status === "blocked";
        this.battleActionLabel!.string = i18n.t(combatBlocked ? "trial.stagePending"
            : stage.status === "available" ? "trial.deploy" : "ui.confirm");
        this.battleAction!.interactable = !blocked && !combatBlocked;
        this.battleRewards!.configure(stage.rewards, this.openReward);
        const opponent = stage.opponent;
        this.opponentName!.string = opponent?.name ?? "";
        this.opponentLevel!.string = opponent ? String(opponent.level) : "";
        this.opponentPower!.string = opponent ? String(opponent.power) : "";
        const portrait = ++this.avatarRevision;
        if (opponent) {
            GlobalRes.setSprite(this.avatar!.node, [GameAssetPathUtils.head(opponent.avatarId), GameAssetPathUtils.head(0)]
                .filter((path): path is string => path !== null), () => portrait === this.avatarRevision && this.node.isValid);
        }
        this.opponentSlots.forEach((slot, index) => {
            const unit = opponent?.heroes.find(hero => hero.position === index + 1);
            TrialViewUtils.hero(slot, unit);
            const fill = this.healthBars[index];
            fill.node.parent!.active = !!unit;
            fill.fillRange = unit && unit.maxHp > 0 ? Math.min(1, Math.max(0, unit.hp / unit.maxHp)) : 0;
        });
    }

    /** 把当前可战关交给阵容窗；其他状态仅关详情。 */
    private confirmBattle(): void {
        const start = this.stage?.status === "available";
        const formation = this.args?.formation;
        this.close();
        if (start) {
            formation?.();
        }
    }

    /** 用当前可领节点提交宝箱回执，播报实际发放由应用处理。 */
    private confirmChest(): void {
        const stage = this.stage;
        if (stage?.status === "available") {
            this.claiming = true;
            TrialController.instance.act("claim", { choice: stage.node });
        } else {
            this.close();
        }
    }

    /** 查看当前关卡的配置奖励，由详情弹窗负责资源和生命周期。 */
    private readonly openReward = (item: TrialRewardPreview): void => {
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(item.itemId, item.quantity),
        }).catch(() => { /* GlobalUI 负责开窗错误反馈。 */ });
    };
}
