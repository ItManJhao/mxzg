/**
 * 主线结算展示：正式胜利复用旧BattleEnd布局，失败与只读演示保留ChapterEnd底板。
 * 由 GlobalUI 打开，展示已验证战报结果和控制器确认的奖励；不自行请求结算、不发奖、不开放养成跳转。
 * 最高伤害、经验动画和统计入口只消费冻结快照；下一目标只展示调用方已校验结果，不查询当前领取状态。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BagInfoArgs } from "../../bag/data/BagViewData";
import type { MainChapterExperienceData } from "../data/BattleModelData";
import type { BattleReplayUnitData, ChapterMilestoneHintData } from "../data/BattleUtilityData";
import type { ChapterEndArgs } from "../data/BattleViewData";
import {
    _decorator, AudioSource, Label, Node, RichText, Sprite, SpriteFrame,
    tween, Tween, UIOpacity, UITransform, Vec3,
} from "cc";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { BagItemData } from "../../bag/data/BagItemData";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { BattleSpineService } from "./BattleSpineService";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BattleInfoUtils } from "../utils/BattleInfoUtils";
import { ChapterSettlementUtils } from "../utils/ChapterSettlementUtils";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { BattleDetailLayer } from "./BattleDetailLayer";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "chapter-end",
    prefab: "bundles/module/battle/prefabs/ChapterEndView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ChapterEndView")
export class ChapterEndView extends BaseView<ChapterEndArgs> {
    /** 旧 640×400 主体，负责入场缩放与淡入。 */
    @property(Node) panel: Node | null = null;
    /** 旧BattleEnd静态胜利布局；仅正常主线胜利启用，失败布局独立保留。 */
    @property(Node) mainVictoryPanel: Node | null = null;
    /** 胜利 chibang 骨骼挂点，随窗口销毁。 */
    @property(Node) victory: Node | null = null;
    /** 失败翅膀静态资源，旧版失败分支没有胜利骨骼。 */
    @property(Node) defeatWing: Node | null = null;
    /** 失败标题，使用旧语言资源。 */
    @property(Node) defeatTitle: Node | null = null;
    /** 失败原因与四个只读养成图标，禁止跳转。 */
    @property(Node) defeatContent: Node | null = null;
    /** 无奖励数据时明确提示只读，不显示虚构物品。 */
    @property(Node) readonlyNotice: Node | null = null;
    /** 胜利关闭提示或失败倒计时。 */
    @property(Label) closeHint: Label | null = null;
    /** 旧主线eff_battle_end序列帧挂点；只读演示仍使用原奖励彩带，失败不播放。 */
    @property(Sprite) confetti: Sprite | null = null;
    /** 旧show_rich位置的独立下一目标，只用于正式主线胜利，不替代下方本次获得区域。 */
    @property(RichText) nextTarget: RichText | null = null;
    /** 真实奖励列表；普通底板横排、主线胜利四列，布局与格子预制体由Prefab维护。 */
    @property(SuperScroll) rewardScroll: SuperScroll | null = null;
    /** 本窗口音源；关闭立即停止，不影响战场背景音。 */
    private audio: AudioSource | null = null;
    /** 主线胜利额外音效，独立音源便于关页立即停止，不修改全局音乐。 */
    private mainAudio: AudioSource | null = null;
    /** 关闭后为 true，拒绝迟到的资源播放；不涉及网络会话隔离。 */
    private released = false;
    /** 剩余关闭秒数；开页时胜利设4、失败设5，资源就绪后每秒递减，关闭取消定时器。 */
    private seconds = 5;
    /** 本次已加载的结算帧，关闭清空引用。 */
    private frames: SpriteFrame[] = [];
    /** 当前结算帧序号，播放一遍后隐藏。 */
    private frameIndex = 0;
    /** 当前视口下主体等比缩放值；重排时更新，入场动画按此值结束。 */
    private panelScale = 1;
    /** 已确认真实主线胜利时启用四秒关闭；结算未确认或只读演示不自动关闭。 */
    private victoryCountdown = false;
    /** 准备失败或未展示就被撤销的结算不等同于用户确认。 */
    private presented = false;
    /** 本页经验动画已推进的0.1秒步数，关闭停止调度。 */
    private experienceTick = 0;

    /** 绑定已校验目标、关闭和适配监听，并异步准备结算表现；空白关闭走共享模态。 */
    public onOpen(args?: ChapterEndArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.victory || !this.defeatWing || !this.defeatTitle
            || !this.defeatContent || !this.readonlyNotice || !this.closeHint || !this.confetti) {
            throw new Error("主线结算参数或预制体绑定缺失");
        }
        this.beginOpen();
        this.released = false;
        this.presented = false;
        if (args.persistentChapter && args.won) {
            this.bindMainVictory();
        }
        if (this.rewardScroll) {
            this.bindScroll(this.rewardScroll, this.onRewardRender, this.onRewardSelect);
        }
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fitViewport()));
        this.victoryCountdown = !!args.persistentChapter && args.won && (args.rewards?.length || 0) > 0;
        this.victory.active = args.won;
        this.defeatWing.active = !args.won;
        this.defeatTitle.active = !args.won;
        this.defeatContent.active = !args.won && !args.settledBattle;
        this.readonlyNotice.active = args.won || !!args.settledBattle;
        const notice = this.readonlyNotice.getComponent(Label) || this.readonlyNotice.getComponentInChildren(Label);
        if (notice) {
            notice.string = args.notice || GlobalI18n.instance.t(args.persistentChapter ? "battle.replaySaved" : "battle.readOnly");
        }
        this.paintNextTarget(args);
        this.showRewards(args);
        this.seconds = this.victoryCountdown ? 4 : 5;
        this.closeHint.string = (args.won && !this.victoryCountdown) || args.settledBattle
            ? GlobalI18n.instance.t("battle.tapToClose") : GlobalI18n.instance.t("battle.closeSeconds", this.seconds);
        if (args.presentationOnly) {
            this.closeHint.string = GlobalI18n.instance.t("battle.defeatCloseSeconds", this.seconds);
        }
        const close = () => this.close();
        const confirm = this.mainVictoryPanel?.active
            ? this.panel.getChildByPath("VictoryButtons/ConfirmButton")! : this.panel.getChildByName("ConfirmButton")!;
        confirm.active = !!args.settledBattle || args.won && (args.persistentChapter === true || args.rewards !== undefined);
        if (args.settledBattle) {
            this.bindSettledReport(args);
        }
        if (confirm.active) {
            const anchor = this.panel.getChildByName(this.mainVictoryPanel?.active ? "MainVictoryCloseHintAnchor" : "VictoryCloseHintAnchor")!;
            this.closeHint.node.setPosition(anchor.position);
        }
        this.onClick(confirm, close);
        void this.prepare(args).then(() => {
            if (!this.released) {
                this.presented = true;
                this.finishOpen();
            }
        }).catch(error => {
            if (!this.released) {
                this.failOpen(error instanceof Error ? error : new Error(String(error)));
            }
        });
    }

    /** 其他已结算玩法共享统计按钮，播放历史不改变原结果。 */
    private bindSettledReport(args: ChapterEndArgs): void {
        const button = this.panel!.getChildByName("SettledReportButton");
        if (!button) {
            throw new Error("战斗结算预制体缺少统计入口");
        }
        button.active = !!args.units?.length;
        this.onClick(button, this.openStatistics);
    }

    /** 切换到旧胜利布局并隐藏加载内容，资源就绪后统一淡入；统计按钮打开独立只读弹层。 */
    private bindMainVictory(): void {
        if (!this.mainVictoryPanel || !this.nextTarget) {
            throw new Error("主线胜利预制体绑定缺失");
        }
        this.panel!.active = false;
        this.mainVictoryPanel.active = true;
        this.panel = this.mainVictoryPanel;
        // 头像、骨骼和经验均异步准备，避免先露出空白文案与默认满经验条。
        this.panel.getComponent(UIOpacity)!.opacity = 0;
        this.victory = this.panel.getChildByName("MainVictoryAnimation");
        this.closeHint = this.panel.getChildByName("CloseHint")!.getComponent(Label);
        this.confetti = this.panel.getChildByName("MainVictoryConfetti")!.getComponent(Sprite);
        this.rewardScroll = this.panel.getChildByName("MainVictoryRewards")!.getComponent(SuperScroll);
        const reportButton = this.panel.getChildByPath("VictoryButtons/ReportButton")!;
        this.onClick(reportButton, this.openStatistics);
    }

    /**
     * 只展示调用方已核实的安全Cocos富文本；全部已领隐藏，状态缺失明确提示，不假定已领集为空。
     * 失败和只读演示不显示目标，也不改变胜利倒计时、奖励列表或统计窗口归属。
     */
    private paintNextTarget(args: ChapterEndArgs): void {
        const target = this.nextTarget;
        if (!target) {
            return;
        }
        target.node.active = false;
        target.string = "";
        if (!args.persistentChapter || !args.won || args.presentationOnly) {
            return;
        }
        const hint = args.nextTarget;
        if (hint?.kind === "complete") {
            return;
        }
        if (hint && ((hint.kind !== "target" && hint.kind !== "unavailable")
            || typeof hint.text !== "string" || !hint.text)) {
            throw new Error("主线下一目标展示参数无效");
        }
        target.string = hint?.text || GlobalI18n.instance.t("battle.targetMissing");
        target.node.active = true;
    }

    /** 打开本场冻结统计；沿旧版独立弹层，结算倒计时继续，已打开统计不会随其关闭。 */
    private openStatistics(): void {
        if (this.released || !this.args?.units?.length) {
            return;
        }
        const ui = GlobalUI.instance;
        const result = { units: this.args.units, won: this.args.won, names: this.args.names };
        const opening = this.args.settledBattle ? ui.openChild(this, BattleDetailLayer, result) : ui.open(BattleDetailLayer, result);
        void opening.catch(() => {
            // GlobalUI已统一记录打开失败及玩家提示，不重复打印或伪装打开成功。
        });
    }

    /** 主体按视口等比收窄，不累计缩放；全屏遮罩由GlobalUI统一持有。 */
    private fitViewport(): void {
        if (this.released || !this.panel) {
            return;
        }
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        this.panelScale = BattleInfoUtils.contentScale(box.width);
        Tween.stopAllByTarget(this.panel);
        this.panel.setScale(this.panelScale, this.panelScale, 1);
        this.panel.setPosition(-320 * this.panelScale, (this.mainVictoryPanel?.active ? -365 : -200) * this.panelScale, 0);
    }

    /** 绘制调用方确认的奖励；竞技场等真实败场奖励由服务端明细提供。 */
    private showRewards(args: ChapterEndArgs): void {
        if (!this.rewardScroll) {
            return;
        }
        const rewards = args.won || args.settledBattle ? (args.rewards || []).filter(row => row.quantity > 0) : [];
        this.rewardScroll.node.active = rewards.length > 0;
        if (!rewards.length) {
            return;
        }
        this.rewardScroll.validateBindings();
        this.rewardScroll.list.setData(rewards);
        this.rewardScroll.toStart();
    }

    /** 奖励列表创建或复用格子时只绘制当前回执条目，不传页面回调。 */
    private onRewardRender(node: Node, reward: Readonly<BagItemData>): void {
        if (this.released) {
            return;
        }
        const cell = node.getComponent(BagItemView);
        if (!cell) {
            throw new Error("奖励格子组件缺失");
        }
        cell.show(reward, false, BagItemCatalog.face(reward.itemId, reward.quantity));
    }

    /** 选择本次奖励打开随本结算关闭的只读说明；归属转移及末次参数由GlobalUI处理，不手动重开。 */
    private onRewardSelect(reward: Readonly<BagItemData>): void {
        if (this.released) {
            return;
        }
        const args: BagInfoArgs = {
            source: "description",
            face: { ...BagItemCatalog.face(reward.itemId, reward.quantity), typeLine: GlobalI18n.instance.t("battle.obtainedCount", LocalizedNumberUtils.formatCompact(reward.quantity)) },
        };
        void GlobalUI.instance.openChild(this, BagInfoView, args)
            .catch(() => { /* 加载失败或取消由GlobalUI统一处理。 */ });
    }

    /** 预载胜负音频；真实主线胜利使用旧14帧光效与双音源，播放遵循本机音效开关。 */
    private async prepare(args: ChapterEndArgs): Promise<void> {
        const assets = ResourceAssetsUtils.forNode(this.node);
        const clipPromise = assets.loadPath("audio/battle-end-" + (args.won ? "1" : "0"), "AudioClip");
        const mainVictory = !!args.persistentChapter && args.won;
        const mainClipPromise = mainVictory ? assets.loadPath("audio/battle-main-end-1", "AudioClip") : Promise.resolve(null);
        const framesPromise = Promise.all(Array.from({ length: args.won ? (mainVictory ? 14 : 11) : 0 }, (_, index) => {
            const path = mainVictory ? GameAssetPathUtils.effectBattleStage("victory", "battle-end_effect-" + index)
                : GameAssetPathUtils.rewardBurst(index);
            return assets.loadPath(path + "/spriteFrame", "SpriteFrame");
        }));
        const [clip, frames, mainClip] = await Promise.all([clipPromise, framesPromise, mainClipPromise]);
        if (this.released || !this.node.isValid) {
            return;
        }
        if (args.won) {
            await new Promise<void>((resolve, reject) => BattleSpineService.instance.mountNamedSpine(this.victory!, "chibang", "idle", {
                loop: true, onReady: resolve, onFail: () => reject(new Error("主线胜利翅膀加载失败"))
            }));
        }
        if (mainVictory && !this.released) {
            await this.prepareMainVictory(args);
        }
        if (this.released || !this.node.isValid) {
            return;
        }
        this.frames = frames;
        this.frameIndex = 0;
        this.confetti!.sizeMode = Sprite.SizeMode.RAW;
        this.confetti!.spriteFrame = frames[0] || null;
        this.confetti!.node.active = frames.length > 0;
        if (mainVictory) {
            const anchor = this.panel!.getChildByName("MainVictoryEffectAnchor")!;
            this.confetti!.node.setPosition(anchor.position);
            this.confetti!.node.setScale(anchor.scale);
        }
        if (frames.length > 0) {
            this.schedule(this.advanceConfetti, mainVictory ? 0.06 : 0.08);
        }
        this.panel!.setScale(1.01 * this.panelScale, 1.01 * this.panelScale, 1);
        tween(this.panel!).to(0.15, { scale: new Vec3(this.panelScale, this.panelScale, 1) }, { easing: "backOut" }).start();
        const opacity = this.panel!.getComponent(UIOpacity)!;
        opacity.opacity = 0;
        tween(opacity).to(0.08, { opacity: 255 }).start();
        this.audio = this.node.getComponent(AudioSource) || this.node.addComponent(AudioSource);
        this.audio.clip = clip;
        const onAudioStarted = () => GlobalLog.shared.classified("MODULE", "info", "ChapterEndView", "audio.started " + clip.name);
        this.node.on(AudioSource.EventType.STARTED, onAudioStarted);
        this.ownListener(() => {
            if (this.node?.isValid) {
                this.node.off(AudioSource.EventType.STARTED, onAudioStarted);
            }
        });
        AudioPreferences.playEffect(this.audio);
        if (mainClip) {
            this.mainAudio = this.node.addComponent(AudioSource);
            this.mainAudio.clip = mainClip;
            AudioPreferences.playEffect(this.mainAudio);
        }
        if ((!args.won && !args.settledBattle) || this.victoryCountdown) {
            this.schedule(this.tickClose, 1);
        }
        GlobalLog.shared.classified("MODULE", "info", "ChapterEndView",
            "结算展示 " + (args.won ? "胜利" : "失败") + " sound=" + clip.name
            + " mainSound=" + (mainClip?.name || "none") + " presentationOnly=" + !!args.presentationOnly);
    }

    /** 从ProjectConfigStore读取已安装配置并按冻结头像加载最高伤害英雄骨骼；历史外观缺失标注基础外观，不查当前名册或资产。 */
    private async prepareMainVictory(args: ChapterEndArgs): Promise<void> {
        const config = ProjectConfigStore.instance;
        const skins = config.getFileByPath("config/skin");
        const evolutions = config.getFileByPath("config/heroevolvelevel");
        if (this.released || !this.node.isValid) {
            return;
        }
        const best = ChapterSettlementUtils.highestDamage(args.units || []);
        const panel = this.panel!;
        if (args.roleAppearance) {
            RolePortraitUtils.paint(panel.getChildByName("RolePortrait"), panel.getChildByName("RolePortraitBorder"),
                args.roleAppearance.headId, args.roleAppearance.borderId);
        }
        const heroName = panel.getChildByName("HeroName")!.getComponent(Label)!;
        const damage = panel.getChildByName("HeroDamage")!.getComponent(Label)!;
        const host = panel.getChildByName("HighestHero")!;
        host.active = !!best;
        if (best) {
            const template = HeroCatalog.find(best.templateId, config);
            const historicalSpine = ChapterSettlementUtils.historicalSpine(best.fashionId || best.portraitIconId || null,
                (skins as { rows: { skin: string }[] }).rows,
                (evolutions as { rows: { evolve_icon_id: number; evolve_fashion_id: number }[] }).rows);
            heroName.string = (template?.name || GlobalI18n.instance.t("battle.heroId", best.templateId))
                + (historicalSpine === null ? "\n" + GlobalI18n.instance.t("battle.historicalAppearance") : "");
            // 结算独立待机挂点避开右侧称号与伤害栏，不向漫画战损演员加载旧骨架。
            if (best.fashionId && historicalSpine) {
                host.setPosition(180, 644, 0);
                host.setScale(0.51, 0.51, 1);
            }
            damage.string = LocalizedNumberUtils.formatCompact(best.totalDamage);
            await new Promise<void>((resolve, reject) => BattleSpineService.instance.mountNamedSpine(host, historicalSpine || String(best.templateId), "stand", {
                loop: true, onReady: resolve, onFail: () => reject(new Error("最高伤害英雄骨骼加载失败")),
            }));
        } else {
            heroName.string = GlobalI18n.instance.t("battle.historicalStatsNone");
            damage.string = "—";
        }
        if (this.released || !this.node.isValid) {
            return;
        }
        this.experienceTick = 0;
        this.paintExperience(0);
        if (args.experience) {
            this.schedule(this.advanceExperience, 0.1);
        }
    }

    /** 按旧0.1秒节奏推进1秒动画；窗口关闭统一取消，不写角色等级或经验。 */
    private advanceExperience(): void {
        this.experienceTick++;
        this.paintExperience(Math.min(1, this.experienceTick / 10));
        if (this.experienceTick >= 10) {
            this.unschedule(this.advanceExperience);
        }
    }

    /** 仅更新静态经验条及文字；中间门槛直接查询已安装配置，不在开窗时复制整表索引。 */
    private paintExperience(progress: number): void {
        const panel = this.panel!;
        const level = panel.getChildByName("RoleLevel")!.getComponent(Label)!;
        const text = panel.getChildByName("RoleExperience")!.getComponent(Label)!;
        const fill = panel.getChildByName("ExperienceFill")!;
        const snapshot = this.args?.experience;
        fill.active = !!snapshot;
        if (!snapshot) {
            level.string = GlobalI18n.instance.t("battle.expMissing");
            text.string = "—";
            return;
        }
        const levels = ProjectConfigStore.instance.getFileByPath("config/mainlevel") as {
            readonly rows: readonly { readonly level: number; readonly exp: number }[];
        };
        const frame = ChapterSettlementUtils.experienceFrame(snapshot, progress,
            value => levels.rows.find(row => row.level === value)?.exp || 0);
        level.string = "Lv " + frame.level;
        text.string = frame.threshold ? frame.exp + "/" + frame.threshold : GlobalI18n.instance.t("battle.maxLevel");
        fill.getComponent(Sprite)!.fillRange = frame.ratio;
    }

    /** 按各自旧effect2间隔推进一帧，结束隐藏而不保留尾帧。 */
    private advanceConfetti(): void {
        this.frameIndex++;
        if (this.frameIndex >= this.frames.length) {
            this.unschedule(this.advanceConfetti);
            this.confetti!.node.active = false;
            return;
        }
        this.confetti!.spriteFrame = this.frames[this.frameIndex];
    }

    /** 失败按旧LoseCell五秒关闭，主线胜利按BattleEnd先减一次后四秒关闭；暂停时同步暂停。 */
    private tickClose(): void {
        this.seconds--;
        if (this.seconds <= 0) {
            this.close();
            return;
        }
        this.closeHint!.string = GlobalI18n.instance.t(this.args?.presentationOnly ? "battle.defeatCloseSeconds" : "battle.closeSeconds", this.seconds);
    }

    /** 关闭本页详情并清空仍存活的目标内容、动画、音频与定时器，最后通知来源页。 */
    public onClose(): void {
        if (this.released) {
            return;
        }
        this.released = true;
        GlobalUI.instance.closeChildren(this);
        this.unscheduleAllCallbacks();
        if (this.audio?.isValid) {
            this.audio.stop();
            this.audio.clip = null;
        }
        if (this.mainAudio?.isValid) {
            this.mainAudio.stop();
            this.mainAudio.clip = null;
        }
        if (this.confetti?.isValid) {
            this.confetti.spriteFrame = null;
        }
        const target = this.nextTarget;
        if (target?.isValid && target.node?.isValid) {
            target.string = "";
            target.node.active = false;
        }
        this.frames = [];
        if (this.panel?.isValid) {
            Tween.stopAllByTarget(this.panel);
            const opacity = this.panel.getComponent(UIOpacity);
            if (opacity) {
                Tween.stopAllByTarget(opacity);
            }
        }
        this.finishOpen();
        if (this.presented) {
            this.args?.onClosed?.();
        }
    }
}
