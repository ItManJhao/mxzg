/**
 * 彩虹圣殿地图：显示六个神位，串起规则、挑战确认、独立出阵和战报。
 * 服务端快照及战报存取由圣殿模块负责，页面只拥有当前播放和待机骨骼。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { ISpineActor } from "../../battle/data/BattleViewData";
import type { RainbowViewArgs } from "../data/RainbowViewData";
import { _decorator, Button, Color, Label, Node, Sprite, UITransform } from "cc";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import type { AccountModel } from "../../account/AccountModel";
import { ComicBattleStage } from "../../battle/ui/ComicBattleStage";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { RulesView } from "../../common/ui/RulesView";
import type { MainFormation } from "../../hero/data/HeroSnapshotData";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { FormationView } from "../../hero/ui/FormationView";
import { RainbowController } from "../RainbowController";
import { RainbowModel } from "../RainbowModel";
import { RainbowChallengeView } from "./RainbowChallengeView";
import { RainbowHistoryView } from "./RainbowHistoryView";
import { RainbowPresentationUtils } from "../utils/RainbowPresentationUtils";
import { RainbowResultView } from "./RainbowResultView";
import { RainbowEvent } from "../utils/RainbowEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "rainbow", prefab: "bundles/module/rainbow/prefabs/RainbowView",
    layer: UILayer.Page, cache: false, allowMultiple: false,
})
@ccclass("RainbowView")
export class RainbowView extends BaseView<RainbowViewArgs> {
    /** 原地图背景覆盖可见区，本身不改变神位坐标。 */
    @property(UITransform) private background: UITransform | null = null;
    /** 固定六座台座和顶部、底部条件组的预制体根。 */
    @property(UITransform) private layout: UITransform | null = null;
    /** 播放期间覆盖等待区的战斗背景。 */
    @property(UITransform) private battleBackground: UITransform | null = null;
    /** 共用战报播放器的静态挂点。 */
    @property(Node) private battleHost: Node | null = null;
    /** 返回原副本大厅。 */
    @property(Button) private backButton: Button | null = null;
    /** 查看旧规则全文。 */
    @property(Button) private rulesButton: Button | null = null;
    /** 首次查询失败时重读，写操作中断时用原请求编号恢复。 */
    @property(Button) private retryButton: Button | null = null;
    /** 按固定座次 ID 1～6 排序的交互类型。 */
    @property([Button]) private seatButtons: Button[] = [];
    /** 与座次同序的玩家或空位标签。 */
    @property([Label]) private seatNames: Label[] = [];
    /** 与座次同序的称号图标。 */
    @property([Sprite]) private seatTitles: Sprite[] = [];
    /** 与座次同序的待机模型挂点。 */
    @property([Node]) private seatModels: Node[] = [];
    /** 加载与重试提示互斥。 */
    @property(UIStateSwitch) private mapState!: UIStateSwitch;
    /** 按称号类型依次显示服务器的竞技场名次条件。 */
    @property([Label]) private seatRequirements: Label[] = [];
    /** 打开的地图才可响应父页面操作和迟到回包。 */
    private opened = false;
    /** 当前站位到演员的映射；只在形象变化时替换，对应座次从 1 开始。 */
    private readonly actors = new Map<number, { skin: number; actor: ISpineActor }>();
    /** 当前战报 ID，用于防止关页后迟到的播放器提交状态。 */
    private activeBattleId: string | null = null;
    /** 战报返回的停止函数，退回地图或关闭时释放。 */
    private stopReplay: (() => void) | null = null;
    /** 实战通道与只读历史回放分别管理。 */
    private readonly stage = new BattleSessionStage();

    /** 监听已校验的独立状态并请求六个座位。 */
    public onOpen(args?: RainbowViewArgs): void {
        super.onOpen(args);
        if (!args?.account.snapshot.role || !this.background || !this.layout || !this.battleBackground
            || !this.battleHost || !this.backButton || !this.rulesButton || !this.retryButton
            || this.seatButtons.length !== 6 || this.seatNames.length !== 6 || this.seatModels.length !== 6
            || this.seatTitles.length !== 6 || this.seatRequirements.length !== 3) {
            throw new Error("彩虹圣殿地图参数或预制体绑定缺失");
        }
        this.opened = true;
        this.onClick(this.backButton, args.backToHall);
        this.onClick(this.rulesButton, () => this.showRules());
        this.onClick(this.retryButton, () => RainbowController.instance.refreshVisible());
        this.seatButtons.forEach((button, index) => {
            this.onClick(button, () => this.openSeat(index + 1));
        });
        this.ownListener(GlobalEvent.instance.on(RainbowEvent.Updated, this, this.paint));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.schedule(this.refreshSeats, 15);
        RainbowController.instance.setVisible(true);
        this.paint();
    }

    /** 离开圣殿时停止可见请求、作废迟到播放，并释放六座演员。 */
    public onClose(): void {
        this.opened = false;
        this.unschedule(this.refreshSeats);
        RainbowController.instance.setVisible(false);
        this.stage.detach();
        this.stopBattle();
        for (const row of this.actors.values()) {
            row.actor.node.destroy();
        }
        this.actors.clear();
    }

    /** 吸收其他玩家的占位变化，战斗播放中无需刷新不可见地图。 */
    private refreshSeats(): void {
        if (!this.activeBattleId && !GlobalUI.instance.isOpen(FormationView)
            && !RainbowController.instance.busy && RainbowModel.instance.state) {
            RainbowController.instance.refreshVisible();
        }
    }

    /** 地图底图铺满可见区，神位位置按旧设计百分比提供窄屏布局。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.background!.setContentSize(box.width, box.height);
        this.battleBackground!.setContentSize(box.width, box.height);
        this.layout!.node.setScale(box.width / this.layout!.width, box.height / this.layout!.height, 1);
    }

    /** 渲染一次权威快照，空位仍展示对应类型守军。 */
    private paint(): void {
        if (!this.opened) {
            return;
        }
        const session = BattleSessionManager.instance.get("rainbow");
        if (session && !this.activeBattleId) {
            this.playChallenge(session);
            return;
        }
        const state = RainbowModel.instance.state;
        const controller = RainbowController.instance;
        this.mapState.setState(controller.needsRetry || (!state && !controller.busy) ? "retry" : state ? "ready" : "loading");
        const rankKeys = ["rainbow.kingRank", "rainbow.knightRank", "rainbow.guardRank"];
        this.seatRequirements.forEach((label, index) => {
            const limit = state?.seats.find(seat => seat.type === index + 1)?.requiredRank ?? [10, 20, 50][index];
            label.string = GlobalI18n.instance.t(rankKeys[index], limit);
        });
        for (const [index, button] of this.seatButtons.entries()) {
            const seat = state?.seats.find(row => row.id === index + 1);
            button.node.parent!.active = !!seat;
            if (!seat) {
                continue;
            }
            RainbowPresentationUtils.paintTitle(this.seatTitles[index], seat.type);
            this.seatNames[index].string = seat.owner?.name ?? GlobalI18n.instance.t("rainbow.vacant");
            this.seatNames[index].color = seat.owner ? new Color(255, 223, 44) : Color.WHITE;
            const skin = RainbowPresentationUtils.skinId(seat);
            const last = this.actors.get(seat.id);
            if (last?.skin !== skin) {
                last?.actor.node.destroy();
                const actor = RainbowPresentationUtils.mountStand(this.seatModels[index], skin, 0.65);
                this.actors.set(seat.id, { skin, actor });
            }
        }
    }

    /** 展示服务器排名限制、称号加成以及被其他玩家取代的旧规则。 */
    private showRules(): void {
        void GlobalUI.instance.openChild(this, RulesView, {
            title: RainbowPresentationUtils.language(42054),
            message: RainbowPresentationUtils.language(42055).replace(/\\n/g, "\n"),
        }).catch(() => { /* 统一开窗入口反馈。 */ });
    }

    /** 通过唯一座次打开当前快照中的神位详情。 */
    private openSeat(seatId: number): void {
        const roleId = this.args?.account.snapshot.role?.id;
        if (!roleId || !RainbowModel.instance.state?.seats.some(row => row.id === seatId)) {
            return;
        }
        void GlobalUI.instance.openChild(this, RainbowChallengeView, {
            seatId,
            roleId,
            prepareFight: (id, count) => this.prepareFight(id, count),
            openHistory: () => this.openHistory(seatId),
            openArena: () => this.args?.openArena(),
        }).catch(() => { /* 统一开窗入口反馈。 */ });
    }

    /** 已占领其他神位时先确认换位规则，胜利时才由服务端释放旧神位。 */
    private prepareFight(seatId: number, evolution: number): void {
        const roleId = this.args?.account.snapshot.role?.id;
        if (RainbowModel.instance.state?.seats.some(row => row.owner?.roleId === roleId
            && row.owner && row.id !== seatId)) {
            void GlobalUI.instance.openChild(this, ConfirmView, {
                title: "",
                message: RainbowPresentationUtils.language(54264),
                onConfirm: () => this.openFormation(seatId, evolution),
            }).catch(() => { /* 统一开窗入口反馈。 */ });
            return;
        }
        this.openFormation(seatId, evolution);
    }

    /** 保存彩虹圣殿自己的阵容，请求用该次确认后的版本挑战。 */
    private openFormation(seatId: number, evolution: number): void {
        if (!this.opened || this.activeBattleId) {
            return;
        }
        const controller = RainbowController.instance;
        void GlobalUI.instance.openChild(this, FormationView, {
            title: GlobalI18n.instance.t("rainbow.formation"),
            closeAfterSave: true,
            formation: {
                read: () => this.readFormation(),
                save: (draft, done) => controller.saveFormation(draft, done),
                watch: changed => GlobalEvent.instance.on(RainbowEvent.Updated, this, changed),
            },
            complete: confirmed => {
                if (confirmed && this.opened) {
                    controller.challenge(seatId, evolution);
                }
            },
        }).catch(() => { /* 统一开窗入口反馈。 */ });
    }

    /** 可用阵型取共用解锁项，站位和版本只读该模式独立阵容。 */
    private readFormation(): MainFormation | null {
        const current = HeroRosterModel.instance.snapshot.mainFormation;
        const formation = RainbowModel.instance.state?.lineup;
        if (!current || !formation) {
            return null;
        }
        return {
            ...current,
            ...formation,
            assistanceUnlocked: false,
            options: current.options?.map(row => ({
                formationId: row.formationId,
                openPositions: row.openPositions.filter(position => position < 9),
            })),
        };
    }

    /** 通过神位读取冻结记录，旧战报回放不会进入挑战结算。 */
    private openHistory(seatId: number): void {
        void GlobalUI.instance.openChild(this, RainbowHistoryView, {
            seatId,
            replay: (battleId, stillOpen) => RainbowController.instance.loadReplay(seatId, battleId, bytes => {
                if (stillOpen()) {
                    this.playHistory(battleId, bytes);
                }
            }),
        }).catch(() => { /* 统一开窗入口反馈。 */ });
    }

    /** 前台宿主共用，读取历史记录不会改动任何实战通道。 */
    private showBattle(battleId: string): void {
        GlobalUI.instance.closeChildren(this);
        this.activeBattleId = battleId;
        this.layout!.node.active = false;
        this.battleBackground!.node.active = true;
        this.battleHost!.active = true;
    }

    /** 历史录像看完仅返回地图，关闭后异步加载结果立即释放。 */
    private playHistory(battleId: string, bytes: Uint8Array): void {
        if (!this.opened || this.activeBattleId) {
            return;
        }
        this.showBattle(battleId);
        const stale = () => !this.opened || this.activeBattleId !== battleId;
        const complete = async () => {
            if (!stale()) {
                this.stopBattle();
            }
        };
        void ComicBattleStage.open(this.battleHost!, bytes, {
            title: GlobalI18n.instance.t("city.rainbow"), complete, stale,
            formation: GlobalI18n.instance.t("rainbow.replayFormation"), fail: complete,
        }).then(stop => {
            if (stale()) {
                stop();
            } else {
                this.stopReplay = stop;
            }
        }, error => {
            if (!stale()) {
                GlobalLog.shared.classified("MODULE", "warn", "RainbowView", "彩虹圣殿战报播放失败：" + String(error));
                this.stopBattle();
            }
        });
    }

    /** 只在挑战获胜后显示原回执冻结的神位及加成；关页不消费未确认的结果。 */
    private playChallenge(session: BattleSession<"rainbow">): void {
        const result = session.payload;
        this.showBattle(result.battleId);
        const close = () => {
            if (this.opened && this.activeBattleId === result.battleId && BattleSessionManager.instance.get("rainbow") === session) {
                this.stage.confirm();
                this.stopBattle();
                this.paint();
            }
        };
        void this.stage.attach(session, this.battleHost!, async () => {
            if (!result.won) {
                GlobalUI.instance.toast(GlobalI18n.instance.t("progressUi.challengeFailed"));
                close();
                return;
            }
            const seat = result.state.seats.find(row => row.id === result.seatId)!;
            const { units, names } = session.report;
            await GlobalUI.instance.openChild(this, RainbowResultView, {
                seat, units, names, backToTemple: close,
            }).catch(close);
        }, GlobalI18n.instance.t("rainbow.replayFormation"));
    }

    /** 撤销唯一活动战场，停用地图后方的播放背景和挂点。 */
    private stopBattle(): void {
        this.activeBattleId = null;
        this.stopReplay?.();
        this.stopReplay = null;
        if (this.layout && this.battleHost && this.battleBackground) {
            this.layout.node.active = true;
            this.battleBackground.node.active = false;
            this.battleHost.active = false;
        }
    }
}
