/** 主线及独立战报播放器：复用BattlePage及真实资源，开始骨骼到70%时并行出场、出场到60%时渐入模型；只展示战报，不请求奖励或修改资产。 */
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type {
    BattleAttackPlan,
    BattleNumberKind,
    BattleReplayGoddessData,
    BattleReplayStep,
} from "../data/BattleUtilityData";
import type { BattleBuffTipStyle, ISpineActor, SkillReplayFocusData } from "../data/BattleViewData";
import { AudioClip,AudioSource,Button,Color,director,Director,Graphics,instantiate,Label,Material,Node,sp,Sprite,SpriteFrame,Tween,tween,UIOpacity,UITransform,Vec3 } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils, type IAssetScope } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GlobalUiUtils } from "../../../kernel/framework/ui/GlobalUiUtils";
import { BattleReplayPlayer } from "../BattleReplayPlayer";
import { BattleAttackUtils } from "../utils/BattleAttackUtils";
import { BattleReplayUtils } from "../utils/BattleReplayUtils";
import { BattleInfoUtils } from "../utils/BattleInfoUtils";
import { GoddessPresentationUtils } from "../../goddess/utils/GoddessPresentationUtils";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { BattleNumberPaintUtils } from "./BattleNumberPaintUtils";
import { BATTLE_PREFAB_PATH, BattlePageUtils } from "./BattlePageUtils";
import { ChapterEndView } from "./ChapterEndView";
import { MainChapterIdleDisplay } from "./MainChapterIdleDisplay";
import { BattlePresentViewUtils } from "./BattlePresentViewUtils";
import { BattleSpineService } from "./BattleSpineService";

/** 同源配置行，只消费已核对的动作、音效、持续状态及飘字字段。 */
interface BuffRow {
    idx: number;
    type: number;
    ani_base: string;
    file: string;
    sound: string;
    buff_icon: number;
    /** 旧状态飘字文案键，0表示该状态没有名称飘字。 */
    buff_name_lang: number;
    /** 旧状态飘字颜色，RGB对象的JSON文本。 */
    buff_name_color: string;
    delay: number;
    shake: number;
    dimly: number;
}

export class BattleReplayPreview {
    /** 玩法列表显示后即可预热共用战场和开场，动态资源由列表宿主持有至关页。 */
    public static warmChallengeOpening(host: Node): void {
        const assets = ResourceAssetsUtils.forNode(host);
        void Promise.all([
            PrefabLoader.loadPrefab(BATTLE_PREFAB_PATH),
            assets.loadPath("spine/ZDKS", "SkeletonData"),
            BattleReplayPreview.loadChallengeOpening(assets),
        ]).catch(() => {
            // 预热未成功时，正式播放器沿同一资源入口重试并处理失败。
        });
    }

    /** 并行读取双方出场图，返回敌方、我方帧序列。开场骨骼可以独立播放。 */
    private static async loadChallengeOpening(assets: IAssetScope): Promise<readonly [SpriteFrame[], SpriteFrame[]]> {
        return Promise.all([
            BattleReplayPreview.loadAppearance(assets, "right"),
            BattleReplayPreview.loadAppearance(assets, "left"),
        ]);
    }

    /** 按原索引顺序取同一侧的 15 张出场帧，下载允许并行。 */
    private static loadAppearance(assets: IAssetScope, side: "left" | "right"): Promise<SpriteFrame[]> {
        return Promise.all(Array.from({ length: 15 }, (_, index) =>
            assets.loadPath(`battle/ui/battle-appear-${side}_${index}/spriteFrame`, "SpriteFrame")));
    }

    /** 挂入战场即播放正式开场，同时准备单位与首组动作。开场到70%且出场资源就绪后出场，出场到60%渐入模型。
     * 后续动作按战报分组预取，整组素材就绪才开始本组计时；关闭或播放失败沿原宿主清理。
     * 只读结果传原冻结名册，回合栏采用该玩法的上限；遇敌可借行军骨骼，关闭先归还再销毁。
     * @param formalTitle 其他正式玩法的左侧称谓，或从冻结战报名册选择称谓的函数；传入时跳过主线专用信息栏布局及按钮。
     * @param onPlaybackError 活跃播放失败并清理后调用一次，由外层展示已确认的业务结果。 */
    public static async open(
        parent: Node,
        bytes: Uint8Array,
        defeatPresentation = false,
        onClosed?: () => void,
        audit?: SkillReplayFocusData,
        lineupTitle?: string,
        persistentChapter = false,
        onCompleted?: (won: boolean) => Promise<void>,
        idleEncounter = false,
        isCancelled: () => boolean = () => false,
        retainedIdle?: MainChapterIdleDisplay,
        onIdleDeath?: (world: Readonly<Vec3>) => void,
        formalTitle?: string | ((names: ReturnType<typeof BattleReplayUtils.parse>["names"]) => string),
        onPlaybackError?: (error: unknown) => void,
    ): Promise<() => void> {
        const report = BattleReplayUtils.parse(bytes);
        const { steps, units, names, maxRounds } = report;
        const goddesses = new Map((report.goddesses ?? []).map(unit => [unit.unitId, unit]));
        const guildWar = report.scenario.startsWith("guild-war:");
        const config = ProjectConfigStore.instance.getFileByPath("config/buff");
        const rows = new Map((config as { rows: BuffRow[] }).rows.map(row => [row.idx, row]));
        const elementPaths = ["hero/ui/hero-icon_elem-1/spriteFrame", "hero/ui/hero-icon_elem-2/spriteFrame",
            "hero/ui/hero-icon_elem-3/spriteFrame", "hero/ui/hero-icon_elem-4/spriteFrame",
            "hero/ui/hero-icon_elem-5/spriteFrame"];
        // 子动作编号可能与原始逻辑 Buff 同号，预载按行去重，播放分开寻址。
        const layers = new Map<number, BuffRow>();
        const selected = new Map<number, BuffRow>();
        // 一个旧Buff可展开多个并行表现，索引仅供本页资源缓存使用，不修改权威事件。
        const expanded = new Map<number, readonly BuffRow[]>();
        const attackPlans = new Map<number, BattleAttackPlan>();
        // 每个技能和相邻的技能外事件各有一个起点，群攻的所有命中共用同一道准备条件。
        const actionGroups = new Map<number, Set<BuffRow>>();
        const healthChanges = new Set<number>();
        const namedStatuses = new Set<number>();
        let groupStart = 0;
        for (const [index, step] of steps.entries()) {
            if (step.kind === "skill.begin") {
                groupStart = index;
            } else if (step.kind === "skill.end") {
                groupStart = index + 1;
            }
            if (step.kind === "presentation" || step.kind === "buff.upsert" || step.kind === "damage"
                || step.kind === "recovery" || step.kind === "revival") {
                const row = rows.get(step.configId);
                if (!row) throw new Error("缺少战斗表现配置：" + step.configId);
                let group = actionGroups.get(groupStart);
                if (!group) {
                    group = new Set();
                    actionGroups.set(groupStart, group);
                }
                if (step.kind === "damage" || step.kind === "recovery" || step.kind === "revival") {
                    healthChanges.add(row.idx);
                }
                if (step.kind === "buff.upsert" && row.buff_name_lang > 0 && !idleEncounter) {
                    namedStatuses.add(row.idx);
                }
                if (step.kind === "damage" && row.type === 100) BattleAttackUtils.damageSounds(row);
                // 旧自体重生和队友复活共用回放事件，按对应的原 Buff 类型校验资源。
                if (step.kind === "revival" && row.type !== (BattleReplayUtils.isSelfRebirthBuff(step.configId) ? 150 : 154)) {
                    throw new Error("战报复活表现与旧技能类型不符：" + step.configId);
                }
                if (step.kind === "presentation") {
                    const actions = expanded.get(row.idx) ?? BattleAttackUtils.legacyActions(row);
                    for (const action of actions) {
                        if (!attackPlans.has(action.idx)) {
                            attackPlans.set(action.idx, BattleAttackUtils.plan(action));
                            layers.set(action.idx, action);
                        }
                        group.add(layers.get(action.idx)!);
                    }
                    if (actions[0].idx !== row.idx) {
                        expanded.set(row.idx, actions);
                    }
                } else {
                    selected.set(row.idx, row);
                    group.add(row);
                }
            }
        }
        if (isCancelled() || !parent.isValid) throw new Error("战场打开已取消");
        const shell = await BattlePageUtils.mountBattlePrefab(parent);
        GlobalUiUtils.setText(shell.roundLabel, GlobalI18n.instance.t("battle.roundCounter", 1, maxRounds));
        // 正式挑战先播旧 ZDKS 开场；加载期间不提前露出英雄和血条。
        const formalOpening = persistentChapter && !idleEncounter;
        if (idleEncounter) {
            // 整个准备阶段不可见，不能让Prefab默认血条或异步骨骼先闪一帧。
            shell.layerField.active = false;
            shell.root.getChildByPath("LayerHud/HpBars")!.active = false;
        }
        // 只加速正式挑战的战报段；开场、挂机和结算继续使用各自的时钟。
        let playbackScale = 1;
        if (formalOpening) {
            shell.layerField.active = false;
            shell.root.getChildByPath("LayerHud/HpBars")!.active = false;
            const hud = shell.root.getChildByName("LayerHud")!;
            const speedButton = hud.getChildByPath("TopBar/BtnSpeed")!;
            speedButton.active = formalTitle === undefined;
            if (speedButton.active) {
                const explainSpeed = () => GlobalUI.instance.toast(BattleInfoUtils.speedLockedNotice());
                const stopSpeed = UIButton.bind(speedButton, explainSpeed);
                shell.root.once(Node.EventType.NODE_DESTROYED, stopSpeed);
            }
            hud.getChildByName("BtnSkip")!.active = formalTitle === undefined && BattleInfoUtils.mainChapterSkipVisible();
        }
        if (persistentChapter) {
            ViewportLayoutUtils.bindVisibleRefresh(shell.root, () => {
                const scale = BattleInfoUtils.contentScale(ViewportLayoutUtils.readVisibleBox().width);
                shell.root.setScale(scale, scale, 1);
                if (formalOpening && formalTitle === undefined) {
                    BattlePageUtils.alignChapterInfo(shell, parent);
                }
            });
            // 正式主线复用主页背景；测试开始/撤退/调试文字不混入玩家战场。
            for (const path of ["Bg", "CampaignFloor", "LayerHud/Log", "LayerHud/LogBg",
                "LayerHud/BtnRetreat", "LayerHud/TopBar/BtnClose"]) {
                const node = shell.root.getChildByPath(path);
                if (node) {
                    node.active = false;
                }
            }
        }
        if (idleEncounter) {
            for (const path of ["LayerHud/MatchInfo", "LayerHud/TopBar", "LayerHud/BtnSpeed", "LayerHud/BtnSkip"]) {
                const node = shell.root.getChildByPath(path);
                if (node) node.active = false;
            }
        }
        // 提供结束回调时，结果窗口归调用方；播放器不能改宿主或清理调用方后来交接的结算。
        const ownsSettlement = !idleEncounter && !onCompleted;
        const unregisterEnd = !ownsSettlement ? () => {} : UIRegistry.bindViewRuntime(ChapterEndView, {
            hostId: persistentChapter ? "remake-modal" : "battle-settlement",
        });
        // 正常结算必须在应用弹层，避免完整旧胜利页被挂机面板遮挡；技能台仍归本地战场清理。
        const releaseEndHost = !ownsSettlement || persistentChapter ? () => {} : GlobalUI.instance.setResidentHost("battle-settlement", () => shell.root.isValid ? shell.root : null);
        for (const path of ["LayerAppear", "LayerHud/SkillBars"]) {
            const node = shell.root.getChildByPath(path);
            if (node) node.active = false;
        }
        const declaredTitle = typeof formalTitle === "function" ? formalTitle(names) : formalTitle;
        const allyTitle = declaredTitle ?? (persistentChapter ? GlobalI18n.instance.t("battle.replayMainLineup") : lineupTitle ? GlobalI18n.instance.t("battle.replaySavedLineup") : GlobalI18n.instance.t("battle.replayTestLineup"));
        GlobalUiUtils.setText(shell.root.getChildByPath("LayerHud/MatchInfo/AllyNameLabel")!, allyTitle);
        GlobalUiUtils.setText(shell.root.getChildByPath("LayerHud/MatchInfo/EnemyNameLabel")!, names.defender || lineupTitle || (units.some(unit => unit.templateId === 10105011) ? GlobalI18n.instance.t("battle.testCharm") : units.every(unit => unit.templateId === 10505005) ? GlobalI18n.instance.t("battle.testBleed") : units.every(unit => unit.templateId === 10205023) ? GlobalI18n.instance.t("battle.testNanako") : units.length === 4 ? GlobalI18n.instance.t("battle.testMultiTarget") : units.length === 3 ? GlobalI18n.instance.t("battle.mainStage", 3) : units.find(unit => unit.faction === 2)!.templateId === 10505005 ? GlobalI18n.instance.t("battle.mainStage", 2) : GlobalI18n.instance.t("battle.mainStage", 1)));
        const actors = new Map<number, ISpineActor>();
        // 借用的我方骨骼在所有退出路径先归还，不能随临时战场销毁。
        const returnActors: (() => void)[] = [];
        const slots = new Map<number, Node>();
        /** 当前出场单位的血条和 Buff 图标行，随英雄槽移动，关场时随预制体销毁。 */
        const hpRows = new Map<number, Node>();
        // 第九位的英雄和血条先挂到独立的预制体槽副本，替换时才进入战场。
        const positions = new Map(units.map(unit => [unit.unitId, unit.position]));
        // 入场上限是初值，助战接替不覆盖，按逐条生命上限事件调整血条比例。
        const maximumHp = new Map(units.map(unit => [unit.unitId, unit.maxHp]));
        // 挂机挂点和模型比例独立保存在Prefab；正式八槽及技能台保持各自布局。
        const idleLayout = shell.root.getChildByName("IdleLayout")!;
        const heroScale = idleEncounter ? idleLayout.getChildByName("ModelScale")!.scale.x : 0.48;
        const hpOffset = idleEncounter ? idleLayout.getChildByName("HpOffset")!.position.y : 120;
        /** 血条和 Buff 共用 HUD 锚点，每帧跟随槽世界坐标，绘制在全场骨骼之上。 */
        const syncHpRows = () => {
            for (const [id, row] of hpRows) {
                const slot = slots.get(id);
                if (!slot?.isValid || !row.isValid || !row.parent) continue;
                const world = slot.getComponent(UITransform)!.convertToWorldSpaceAR(new Vec3(0, hpOffset, 0));
                row.setPosition(row.parent.getComponent(UITransform)!.convertToNodeSpaceAR(world));
            }
        };
        director.on(Director.EVENT_AFTER_UPDATE, syncHpRows);
        const origins = new Map<number, Vec3>();
        const sounds = new Map<string, AudioClip>();
        const icons = new Map<number, SpriteFrame>();
        /** 预载各效果真实帧，整页共享；临时特效节点在结束/取消时销毁。 */
        const frames = new Map<number, SpriteFrame[]>();
        const effects = new Set<Node>();
        /** 单位ID:状态类型到共享持续帧节点；同类型最后一份实例解除才移除，关场清空。 */
        const roundEffects = new Map<string, Node>();
        /** 本场实际需要的持续状态帧，类型作键，资源仍归原节点作用域。 */
        const roundFrames = new Map<number, SpriteFrame[]>();
        /** 冰冻1004/石化1006材质只归本战场持有，退出时释放，不修改共享骨架。 */
        const controlMaterials = new Map<number, Material>();
        /** 受shader控制的单位到原材质与当前控制类型；解除最后控制恢复原材质和动画。 */
        const controlledActors = new Map<number, { original: Material | null; type: number }>();
        const activeBuffs = new Map<number, Map<string, number>>(units.map(unit => [unit.unitId, new Map<string, number>()]));
        const audio = shell.root.addComponent(AudioSource);
        audio.node.on(AudioSource.EventType.STARTED, () => {
            GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview", "audio.started " + audio.clip?.name);
        });
        let closed = false;
        /** 每个并行效果单独登记等待；停止时全部结束，代次使后续回调失效。 */
        const waits = new Set<() => void>();
        let effectEpoch = 0;
        const rootOrigin = shell.root.position.clone();
        const dimNode = shell.root.getChildByPath("LayerVfx/VfxScreen/DimOverlay")!;
        const dimOpacity = dimNode.getComponent(UIOpacity)!;
        const viewport = shell.root.getComponent(UITransform)!;
        dimNode.getComponent(UITransform)!.setContentSize(viewport.width + 50, viewport.height + 50);
        let player: BattleReplayPlayer | null = null;
        /** 窗口关闭与节点销毁共用一次清理，避免重复访问已销毁组件。 */
        let stopped = false;
        /** 本场首个播放异常已经报告；并行帧序列取消后不再重复报告同一失败。 */
        let failureReported = false;
        /** 停止动画等待、声音并恢复站位；不更改服务器数据。 */
        const stop = () => {
            if (stopped) return;
            stopped = true;
            for (const actor of actors.values()) {
                actor.setTransformed(false);
                const opacity = actor.node.getComponent(UIOpacity);
                if (opacity) Tween.stopAllByTarget(opacity);
            }
            for (const release of returnActors) release();
            director.off(Director.EVENT_AFTER_UPDATE, syncHpRows);
            Tween.stopAllByTarget(shell.root);
            effectEpoch++;
            Tween.stopAllByTarget(dimOpacity);
            if (dimOpacity.isValid) dimOpacity.opacity = 0;
            if (shell.root.isValid) shell.root.setPosition(rootOrigin);
            const pending = Array.from(waits);
            waits.clear();
            for (const [id, slot] of slots) {
                Tween.stopAllByTarget(slot);
                if (slot.isValid) slot.setPosition(origins.get(id)!);
            }
            for (const node of effects) {
                Tween.stopAllByTarget(node);
                if (node.isValid) node.destroy();
            }
            effects.clear();
            roundEffects.clear();
            for (const [id, saved] of controlledActors) {
                const skeleton = actors.get(id)?.node.getComponent(sp.Skeleton);
                if (skeleton?.isValid) {
                    skeleton.customMaterial = saved.original;
                    skeleton.paused = false;
                }
            }
            controlledActors.clear();
            for (const material of controlMaterials.values()) {
                if (material.isValid) material.destroy();
            }
            controlMaterials.clear();
            if (audio.isValid) audio.stop();
            for (const finish of pending) finish();
        };
        /** 活跃战场失败时记录一次原因，停止表现并通知外层；关页或取消后的迟到失败直接丢弃。 */
        const failPlayback = (error: unknown) => {
            if (failureReported || closed || isCancelled() || !shell.root.isValid) {
                return;
            }
            failureReported = true;
            GlobalUiUtils.setText(shell.logLabel, GlobalI18n.instance.t("battle.replayFailed"));
            const detail = error instanceof Error ? error.stack || error.message : String(error);
            GlobalLog.shared.classified("MODULE", "error", "BattleReplayPreview", "播放失败：" + detail.slice(0, 4096));
            player?.stop();
            stop();
            onPlaybackError?.(error);
        };
        /** 只读演示释放自己装配的结算入口；带结束回调的主线/遇敌只清播放器，不接管外层结果。 */
        const releaseSettlement = () => {
            if (ownsSettlement) {
                GlobalUI.instance.closeById("chapter-end");
            }
            releaseEndHost();
            unregisterEnd();
        };
        // 异步开场尚未交出取消口时，父窗口销毁也必须释放计时与资源。
        shell.root.once(Node.EventType.NODE_DESTROYED, () => {
            closed = true;
            player?.stop();
            stop();
            releaseSettlement();
        });
        /** 延迟使用本场战报倍率与引擎时钟，随Creator暂停；关页结束等待，不改变全局导演速度。 */
        const wait = (seconds: number) => new Promise<void>(resolve => {
            if (closed || isCancelled() || !shell.root.isValid) { resolve(); return; }
            const finish = () => { waits.delete(finish); resolve(); };
            waits.add(finish);
            tween(shell.root).delay(seconds / playbackScale).call(finish).start();
        });
        /** 位移完成后才进入动作或收尾。关场与其他表现一样释放等待。 */
        const move = (slot: Node, position: Vec3, seconds: number) => new Promise<void>(resolve => {
            const finish = () => { waits.delete(finish); resolve(); };
            waits.add(finish);
            tween(slot).to(seconds / playbackScale, { position }).call(finish).start();
        });
        /** 用当前上限与已校验的实际生命更新血条，候补席仍隐藏。 */
        const hp = (id: number, value: number) => {
            const label = hpRows.get(id)?.getChildByName("Label");
            if (!label?.parent) throw new Error("战斗血条挂点缺失");
            label.parent.active = value > 0 && positions.get(id) !== 9;
            // 等级来自整包校验后的服务器快照，不按关卡或模板猜测。
            GlobalUiUtils.setText(label, String(units.find(unit => unit.unitId === id)!.level));
            const fill = label.parent.getChildByName("Fill")!;
            const max = maximumHp.get(id)!;
            fill.active = value > 0;
            fill.getComponent(Sprite)!.fillRange = Math.max(0, Math.min(1, value / max));
        };
        /** 按完整实例维护状态；同配置共用一格并显示层数，循环装饰按类型共享，shader沿旧增减顺序选取。 */
        const paintBuffs = (id: number, change?: { kind: "upsert" | "remove"; type: number }) => {
            const row = hpRows.get(id)?.getChildByName("BuffRow");
            if (!row) throw new Error("战斗Buff挂点缺失");
            const values = Array.from(activeBuffs.get(id)!.values());
            const counts = new Map<number, number>();
            for (const configId of values) {
                if (BattleAttackUtils.buffIconPath(selected.get(configId)?.buff_icon ?? 0)) {
                    counts.set(configId, (counts.get(configId) ?? 0) + 1);
                }
            }
            const visible = Array.from(counts);
            row.active = visible.length > 0;
            const skeleton = actors.get(id)?.node.getComponent(sp.Skeleton);
            const shaderTypes = values.map(configId => selected.get(configId)?.type)
                .filter(type => type === 1004 || type === 1006) as number[];
            const saved = controlledActors.get(id);
            // 旧addHeroShader立即采用新shader；removeHeroShader从仍在的列表选第一项，不能直接解除其他控制。
            const changedShader = change?.type === 1004 || change?.type === 1006;
            const selectedType = change?.kind === "upsert" && changedShader ? change.type
                : change?.kind === "remove" && changedShader ? shaderTypes[0]
                : saved && shaderTypes.includes(saved.type) ? saved.type : shaderTypes[shaderTypes.length - 1];
            if (skeleton && selectedType !== undefined) {
                if (!saved) controlledActors.set(id, { original: skeleton.customMaterial, type: selectedType });
                else saved.type = selectedType;
                skeleton.customMaterial = controlMaterials.get(selectedType)!;
                skeleton.paused = true;
            } else if (skeleton && saved) {
                skeleton.customMaterial = saved.original;
                skeleton.paused = false;
                controlledActors.delete(id);
                actors.get(id)!.play("stand");
            }
            for (const type of BattleAttackUtils.roundEffectTypes) {
                // 旧挂机省略回合盾罩，普通及独立战报保留真实护盾表现。
                if (idleEncounter && type === 1008) continue;
                const active = values.some(configId => selected.get(configId)?.type === type);
                const key = id + ":" + type;
                const previous = roundEffects.get(key);
                if (!active && previous) {
                    Tween.stopAllByTarget(previous);
                    effects.delete(previous);
                    previous.destroy();
                    roundEffects.delete(key);
                } else if (active && !previous) {
                    const definition = BattleAttackUtils.roundEffect(type);
                    const sequence = roundFrames.get(type)!;
                    const node = new Node(definition.nodeName);
                    node.layer = row.layer;
                    node.parent = slots.get(id)!;
                    // 旧NODE_SIZE.height=120，节点缩放0.65，顶部额外50*0.65。
                    node.setPosition(0, (120 + 50 * 0.65) * 0.65, 0);
                    node.setScale(0.65 * definition.scale, 0.65 * definition.scale, 1);
                    node.addComponent(UITransform).setAnchorPoint(0.5, definition.anchorY);
                    const sprite = node.addComponent(Sprite);
                    sprite.sizeMode = Sprite.SizeMode.RAW;
                    sprite.trim = false;
                    sprite.spriteFrame = sequence[0];
                    let cycle = tween(node);
                    for (const frame of sequence) {
                        cycle = cycle.call(() => { sprite.spriteFrame = frame; }).delay(definition.interval / playbackScale);
                    }
                    tween(node).repeatForever(cycle).start();
                    effects.add(node);
                    roundEffects.set(key, node);
                }
            }
            for (let i = 0; i < 3; i++) {
                const chip = row.getChildByName("Buff_" + i);
                if (!chip) throw new Error("战斗Buff槽缺失");
                chip.active = i < visible.length;
                if (i < visible.length) {
                    const [configId, count] = visible[i];
                    const sprite = chip.getComponent(Sprite);
                    if (!sprite) throw new Error("战斗Buff槽缺少Sprite");
                    sprite.color = Color.WHITE;
                    sprite.spriteFrame = icons.get(configId)!;
                    let countLabel = chip.getChildByName("BuffLayerCount")?.getComponent(Label);
                    if (!countLabel) {
                        // 复用预制体的图标槽位，层数随实时实例变化，退出时随槽销毁。
                        const countNode = new Node("BuffLayerCount");
                        countNode.layer = chip.layer;
                        countNode.parent = chip;
                        countNode.setPosition(0, chip.getComponent(UITransform)!.height / 2, 0);
                        countLabel = countNode.addComponent(Label);
                        countLabel.horizontalAlign = 1;
                        countLabel.verticalAlign = 1;
                        countLabel.fontSize = 16;
                        countLabel.lineHeight = 18;
                        countLabel.enableOutline = true;
                        countLabel.outlineWidth = 2;
                    }
                    countLabel.string = String(count);
                }
            }
        };
        const assets = ResourceAssetsUtils.forNode(shell.root);
        try {
            let buffTipStyle: BattleBuffTipStyle | undefined;
            /** 首组具名状态出现前准备旧飘字底图、字体和显示时长。 */
            const loadBuffTip = async (): Promise<void> => {
                const system = ProjectConfigStore.instance.getFileByPath("config/system") as
                    { rows: readonly { key: string; value: number }[] };
                const [background, font] = await Promise.all([
                    assets.loadPath("battle/ui/hero_spr-bg-1/spriteFrame", "SpriteFrame"),
                    assets.loadPath("font/CloudYuanCuGBK", "TTFFont"),
                ]);
                buffTipStyle = { background, font, seconds: system.rows.find(row => row.key === "hero_buff_tip_last")?.value ?? 1 };
            };
            /** 冰冻和石化只为本场需要的状态准备材质，其他任务失败后不再创建。 */
            const loadControlMaterial = async ([type, path]: readonly [number, string]) => {
                const effect = await assets.loadPath(path, "EffectAsset");
                if (stopped || isCancelled() || !shell.root.isValid) return;
                const material = new Material();
                material.initialize({ effectAsset: effect });
                controlMaterials.set(type, material);
                if (type === 1004 && !lineupTitle && !persistentChapter && !names.defender
                    && !units.every(unit => unit.templateId === 10205023)) {
                    GlobalUiUtils.setText(shell.root.getChildByPath("LayerHud/MatchInfo/EnemyNameLabel")!, GlobalI18n.instance.t("battle.testFreeze"));
                }
            };
            /** 同时载入动作的帧和声音，或载入旧状态栏实际会显示的 Buff 图标。 */
            const loadActionAssets = async (row: BuffRow) => {
                if (BattleAttackUtils.isActionType(row.type) || row.type === 100) {
                    const plan = row.type === 100 ? null : attackPlans.get(row.idx) ?? BattleAttackUtils.plan(row);
                    const actionSounds = plan?.sounds ?? BattleAttackUtils.damageSounds(row);
                    const effectFrames = plan?.effect?.paths.map(path => assets.loadPath(path, "SpriteFrame"));
                    await Promise.all([
                        effectFrames && Promise.all(effectFrames).then(sequence => { frames.set(row.idx, sequence); }),
                        ...actionSounds.map(async name => { sounds.set(name, await assets.loadPath("audio/" + name, "AudioClip")); }),
                    ]);
                    return;
                }
                const iconPath = BattleAttackUtils.buffIconPath(row.buff_icon);
                if (iconPath) {
                    icons.set(row.idx, await assets.loadPath(iconPath, "SpriteFrame"));
                }
            };
            for (const side of ["ally", "enemy"] as const) {
                for (let index = 0; index < 8; index++) {
                    shell.slot(side, index).active = false;
                    const label = shell.hpLabel(side, index);
                    if (label?.parent) label.parent.active = false;
                }
            }
            const reserveSlots = new Map<number, { slot: Node; hpRow: Node }>();
            for (const unit of units.filter(unit => unit.position === 9)) {
                const side = unit.faction === 1 ? "ally" : "enemy";
                const fieldTemplate = shell.slot(side, 0);
                const rowTemplate = shell.hpLabel(side, 0)!.parent!;
                const slot = instantiate(fieldTemplate);
                const hpRow = instantiate(rowTemplate);
                slot.name = side === "ally" ? "AllyReserveSlot" : "EnemyReserveSlot";
                hpRow.name = side === "ally" ? "AllyReserveHp" : "EnemyReserveHp";
                slot.parent = fieldTemplate.parent;
                hpRow.parent = rowTemplate.parent;
                reserveSlots.set(unit.unitId, { slot, hpRow });
            }
            /** 装配双方骨骼和血条。助阵英雄也预加载骨骼，避免接替位置时临时读取资源。 */
            const loadUnit = async (unit: typeof units[number]): Promise<void> => {
                if (isCancelled()) throw new Error("战场打开已取消");
                const side = unit.faction === 1 ? "ally" : "enemy";
                const id = unit.unitId;
                const index = unit.position - 1;
                const reserve = reserveSlots.get(id);
                const slot = reserve?.slot ?? shell.slot(side, index);
                const hpRow = reserve?.hpRow ?? shell.hpLabel(side, index)!.parent!;
                slot.active = !(idleEncounter && unit.faction === 2);
                hpRow.active = !reserve && !formalOpening && !(idleEncounter && unit.faction === 2);
                if (idleEncounter && unit.faction === 2) {
                    const order = units.filter(value => value.faction === 2).indexOf(unit) + 1;
                    slot.setPosition(idleLayout.getChildByName("Enemy" + order)!.position);
                }
                const template = ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType, unit.templateId);
                const elem = template?.elem;
                // 模板允许说明行省略元素，但真实战斗单位必须有1～5的已知元素，不能猜默认图标。
                if (typeof elem !== "number" || !Number.isInteger(elem) || elem < 1 || elem > 5) {
                    throw new Error("战斗英雄元素配置缺失");
                }
                const element = hpRow.getChildByName("ElementIcon")!;
                hpRows.set(id, hpRow);
                // 血条不再移入人物槽，保留预制体HUD层，避免被本方或其他骨骼遮挡。
                slots.set(id, slot);
                origins.set(id, slot.position.clone());
                for (const name of ["Placeholder", "Label"]) {
                    const node = slot.getChildByName(name);
                    if (node) node.active = false;
                }
                // 等敌方骨骼和出场帧全部就绪再一次性移交，资源加载期间行军英雄保持可见。
                const borrowed = idleEncounter && unit.faction === 1 && !!retainedIdle;
                const actorReady = borrowed ? null : new Promise<ISpineActor>((resolve, reject) => {
                    const actor = BattleSpineService.instance.mountBattleSpine(slot, String(unit.templateId),
                        () => reject(new Error("英雄骨骼加载失败")), {
                            face: unit.faction === 1 ? 1 : -1,
                            scale: heroScale,
                            seatY: 0,
                            onReady: () => resolve(actor),
                        });
                    // 在骨骼资源完成前就隐藏模型，揭开战场或慢载出场图片时都不能先闪出角色。
                    if (formalOpening || (idleEncounter && unit.faction === 2)) {
                        (actor.node.getComponent(UIOpacity) || actor.node.addComponent(UIOpacity)).opacity = 0;
                    }
                });
                const [elementFrame, actor] = await Promise.all([
                    assets.loadPath(elementPaths[elem - 1], "SpriteFrame"), actorReady,
                ]);
                if (stopped || isCancelled() || !shell.root.isValid) return;
                element.getComponent(Sprite)!.spriteFrame = elementFrame;
                element.active = true;
                if (actor) {
                    actors.set(id, actor);
                    // 阵亡者和待命助阵均保留骨骼，后续由战报事件决定现身时机。
                    if (unit.initialHp === 0 || reserve) {
                        actor.node.active = false;
                        const opacity = actor.node.getComponent(UIOpacity);
                        if (opacity) {
                            opacity.opacity = 255;
                        }
                    }
                    if (idleEncounter && unit.faction === 2) slot.active = true;
                }
                hp(id, unit.initialHp);
                if (formalOpening || (idleEncounter && unit.faction === 2)) hpRow.active = false;
                paintBuffs(id);
            };
            /** 根据玩法选择双方或仅敌方的出场图；普通只读战报直接显示模型。 */
            const loadEntry = async (): Promise<readonly [SpriteFrame[], SpriteFrame[]]> => {
                if (formalOpening) return BattleReplayPreview.loadChallengeOpening(assets);
                return [idleEncounter ? await BattleReplayPreview.loadAppearance(assets, "right") : [], []];
            };
            let numberFonts: Promise<void> | undefined;
            let buffTip: Promise<void> | undefined;
            const statusResources = new Map<number, Promise<void>>();
            const actionResources = new Map<BuffRow, Promise<void>>();
            /** 同类型的持续特效和材质共用一份；加载器只在该状态首次进入预取范围时启动。 */
            const loadStatusResources = async (type: number): Promise<void> => {
                if (type === 1004 || type === 1006) {
                    await loadControlMaterial([type, type === 1004 ? "effects/legacy-frozen" : "effects/legacy-stone"]);
                }
                const roundType = BattleAttackUtils.roundEffectTypes.find(value => value === type);
                if (roundType !== undefined && !(idleEncounter && roundType === 1008)) {
                    const sequence = await Promise.all(BattleAttackUtils.roundEffect(roundType).paths
                        .map(path => assets.loadPath(path, "SpriteFrame")));
                    roundFrames.set(type, sequence);
                }
            };
            /** 读取一行实际动作的全部素材；共享飘字与持续效果在同一场中只装配一次。 */
            const prepareAction = (row: BuffRow): Promise<void> => {
                let ready = actionResources.get(row);
                if (!ready) {
                    const id = row.idx;
                    const tasks = [loadActionAssets(row)];
                    if (healthChanges.has(id)) {
                        numberFonts ??= BattleNumberPaintUtils.preload(shell.root).then(fonts => {
                            if (!stopped) {
                                shell.present.numberFonts = fonts;
                            }
                        });
                        tasks.push(numberFonts);
                    }
                    if (namedStatuses.has(id)) {
                        buffTip ??= loadBuffTip();
                        tasks.push(buffTip);
                    }
                    if (row.type === 1004 || row.type === 1006
                        || BattleAttackUtils.roundEffectTypes.some(type => type === row.type)) {
                        let status = statusResources.get(row.type);
                        if (!status) {
                            status = loadStatusResources(row.type);
                            statusResources.set(row.type, status);
                        }
                        tasks.push(status);
                    }
                    ready = Promise.all(tasks).then(() => {});
                    actionResources.set(row, ready);
                }
                return ready;
            };
            const groups = Array.from(actionGroups);
            let groupIndex = 0;
            let upcoming: Promise<void> | undefined;
            /** 正式战斗只提前准备下一组。当组读取失败时，播放到对应边界才报告错误。 */
            const prefetchGroup = (): void => {
                const group = groups[groupIndex];
                if (group && !stopped && !isCancelled()) {
                    upcoming = Promise.all(Array.from(group[1], prepareAction)).then(() => {});
                    void upcoming.catch(() => {});
                }
            };
            /** 关闭场景立即结束等待，即使冷素材仍在由引擎下载。迟到结果由节点作用域处理。 */
            const whileOpen = <T>(work: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
                const cancel = () => reject(new Error("战场已关闭"));
                if (stopped || closed || isCancelled()) {
                    cancel();
                } else {
                    waits.add(cancel);
                }
                work.then(value => {
                    waits.delete(cancel);
                    resolve(value);
                }, error => {
                    waits.delete(cancel);
                    reject(error);
                });
            });
            /** 开始骨骼保留完整播放；70%后与人物出场并行，关页由原waits同时释放两条等待。 */
            let openingComplete = Promise.resolve();
            let openingProgress = Promise.resolve();
            if (formalOpening) {
                // 原ZDKS/stand实际仅约1.2333秒；按真实轨道70%接出场，不再沿旧2.5秒固定空等。
                const opening = new Node("ChallengeOpeningEffect");
                opening.layer = shell.root.layer;
                opening.parent = shell.root;
                opening.setPosition(0, shell.root.getComponent(UITransform)!.height * 0.1, 0);
                effects.add(opening);
                const openingEpoch = effectEpoch;
                let releaseComplete = () => {};
                openingComplete = new Promise<void>(resolve => {
                    const finish = () => { waits.delete(finish); resolve(); };
                    releaseComplete = finish;
                    waits.add(finish);
                });
                openingProgress = new Promise<void>((resolve, reject) => {
                    let finished = false;
                    /** 进度门只放行一次；兑现或失败后立即移除引擎监听，不留下每帧回调。 */
                    const detach = () => {
                        director.off(Director.EVENT_AFTER_UPDATE, observeProgress);
                        waits.delete(finish);
                    };
                    /** 关闭释放等待不代表成功；下方仍检查战场代次和取消状态。 */
                    const finish = () => {
                        if (finished) return;
                        finished = true;
                        detach();
                        resolve();
                    };
                    /** 读取Spine实际轨道时间，暂停/变速/慢帧均跟随动画，不另起墙钟计时。 */
                    const observeProgress = () => {
                        if (closed || isCancelled() || openingEpoch !== effectEpoch || !opening.isValid) {
                            finish();
                            return;
                        }
                        const entry = opening.getComponent(sp.Skeleton)?.getCurrent(0);
                        const duration = entry ? entry.animationEnd - entry.animationStart : NaN;
                        if (!entry || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(entry.trackTime)) {
                            finished = true;
                            detach();
                            releaseComplete();
                            reject(new Error("挑战开场骨骼缺少有效播放进度"));
                            return;
                        }
                        if (entry.trackTime >= duration * 0.7) {
                            GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview",
                                "opening.zdks.progress progress=0.7 time=" + entry.trackTime + " duration=" + duration);
                            finish();
                        }
                    };
                    waits.add(finish);
                    BattleSpineService.instance.mountNamedSpine(opening, "ZDKS", "stand", {
                        loop: false,
                        onReady: () => {
                            if (finished) return;
                            director.on(Director.EVENT_AFTER_UPDATE, observeProgress);
                            observeProgress();
                        },
                        onComplete: () => {
                            // 低帧率跨过70%时完成事件也可放行；完整骨骼结束后才销毁自己。
                            finish();
                            releaseComplete();
                            effects.delete(opening);
                            if (opening.isValid) opening.destroy();
                        },
                        onFail: () => {
                            if (finished) return;
                            finished = true;
                            detach();
                            releaseComplete();
                            reject(new Error("挑战开场骨骼加载失败"));
                        },
                    });
                });
            }
            // 先提交开场骨骼，再启动模型与首招的读取。后段技能不参与入场条件。
            const entry = loadEntry();
            const unitsReady = Promise.all(units.map(loadUnit));
            const helperEffect = steps.some(step => step.kind === "helper-enter")
                ? Promise.all(Array.from({ length: 11 }, (_, frame) => assets.loadPath(
                    `effects/skill-effect/skill-effect-revive/skill-effect-revive_${frame}/spriteFrame`, "SpriteFrame")))
                : Promise.resolve([]);
            const goddessStems = new Set<string>();
            for (const step of steps) {
                const source = goddesses.get(step.sourceId);
                if (step.kind === "goddess-energy" && step.goddessEnergy === 0 && source) {
                    goddessStems.add("jiban");
                    goddessStems.add(String(source.goddess.type + Math.max(1, source.goddess.skin) - 1));
                }
            }
            if (formalOpening) {
                prefetchGroup();
            }
            const [[rightFrames, leftFrames], helperFrames] = await whileOpen(Promise.all([
                entry, helperEffect, unitsReady, openingProgress,
                Promise.all(Array.from(goddessStems, stem => assets.loadPath(`spine/${stem}`, "SkeletonData"))),
                formalOpening ? undefined : Promise.all(Array.from(layers.values(), prepareAction)
                    .concat(Array.from(selected.values(), prepareAction))),
            ]));
            if (closed || isCancelled() || !shell.root.isValid) {
                throw new Error("战斗进场已取消");
            }
            syncHpRows();
            if (formalOpening) {
                shell.layerField.active = true;
                GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview", "opening.effects.started");
            }
            if (idleEncounter || formalOpening) {
                if (closed || isCancelled()) throw new Error("战斗进场已取消");
                if (idleEncounter) {
                    for (const unit of units.filter(value => value.faction === 1)) {
                        if (!retainedIdle) continue;
                        const slot = slots.get(unit.unitId)!;
                        const retained = retainedIdle.borrow(unit.position, slot);
                        returnActors.push(retained.release);
                        actors.set(unit.unitId, retained.actor);
                        origins.set(unit.unitId, slot.position.clone());
                    }
                    if (retainedIdle) retainedIdle.root.active = false;
                    shell.layerField.active = true;
                    shell.root.getChildByPath("LayerHud/HpBars")!.active = true;
                    syncHpRows();
                }
                const entering = units.filter(unit => unit.position !== 9 && unit.initialHp > 0
                    && (formalOpening || unit.faction === 2));
                // 双方全部出场特效并行；正式挑战在特效60%处开始模型渐入，HP等待两路全部完成。
                await Promise.all(entering.map(async unit => {
                    const slot = slots.get(unit.unitId)!;
                    const node = new Node(unit.faction === 1 ? "AllyAppearEffect" : "EnemyAppearEffect");
                    node.layer = slot.layer;
                    node.parent = slot;
                    effects.add(node);
                    node.addComponent(UITransform).setAnchorPoint(0.5, 0.25);
                    const sprite = node.addComponent(Sprite);
                    sprite.sizeMode = Sprite.SizeMode.RAW;
                    sprite.trim = false;
                    const actorNode = actors.get(unit.unitId)!.node;
                    const opacity = actorNode.getComponent(UIOpacity) || actorNode.addComponent(UIOpacity);
                    opacity.opacity = 0;
                    // 挂机保留旧0时刻并行淡入；正式挑战的渐入等待由下方独立任务承担。
                    if (idleEncounter) tween(opacity).to(1, { opacity: 255 }).start();
                    const entryFrames = unit.faction === 1 ? leftFrames : rightFrames;
                    const frameSeconds = 0.05;
                    const fadeAfterFrames = Math.ceil(entryFrames.length * 0.6);
                    const entryEpoch = effectEpoch;
                    /** 出场进度和渐入共享本战场代次，失败stop释放gate后也不能迟到创建Tween。 */
                    const entryCancelled = () => closed || isCancelled() || entryEpoch !== effectEpoch;
                    let releaseFadeProgress = () => {};
                    // gate归原waits持有；关页/失败stop与第9帧完成均可释放，Promise只兑现一次。
                    const fadeProgress = !formalOpening ? Promise.resolve() : new Promise<void>(resolve => {
                        const finish = () => { waits.delete(finish); resolve(); };
                        releaseFadeProgress = finish;
                        waits.add(finish);
                    });
                    // 帧序列保留完整15帧和原寿命，不为60%渐入阈值裁掉最后的出场帧。
                    const appearance = (async () => {
                        for (let index = 0; index < entryFrames.length; index++) {
                            if (entryCancelled() || !node.isValid) break;
                            sprite.spriteFrame = entryFrames[index];
                            await wait(frameSeconds);
                            if (formalOpening && index + 1 === fadeAfterFrames) releaseFadeProgress();
                        }
                        effects.delete(node);
                        if (node.isValid) node.destroy();
                        releaseFadeProgress();
                    })();
                    // 必须等完整第9帧结束；名义9*.05=.45秒，真实帧调度变慢时不能用独立墙钟提前渐入。
                    const fading = !formalOpening ? Promise.resolve() : (async () => {
                        await fadeProgress;
                        if (entryCancelled() || !node.isValid || !actorNode.isValid || !opacity.isValid) return;
                        GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview",
                            "opening.fade.started unit=" + unit.unitId + " progress=0.6");
                        tween(opacity).to(1, { opacity: 255 }).start();
                        await wait(1);
                        if (!entryCancelled() && opacity.isValid) opacity.opacity = 255;
                    })();
                    // 立即持有两路拒绝与取消，避免渐入异步失败在帧序列结束前成为未处理拒绝。
                    await Promise.all([appearance, fading]);
                    if (idleEncounter && actorNode.isValid && !closed && !isCancelled()) {
                        await wait(0.25);
                        if (opacity.isValid) opacity.opacity = 255;
                        if (idleEncounter && hpRows.get(unit.unitId)?.isValid) hpRows.get(unit.unitId)!.active = true;
                    }
                }));
                if (closed || isCancelled() || !shell.root.isValid) throw new Error("战斗进场已取消");
                if (formalOpening) {
                    await openingComplete;
                    if (closed || isCancelled() || !shell.root.isValid) throw new Error("挑战开场已取消");
                    GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview", "opening.effects-and-fade.completed");
                    // 所有单位的出场帧与1秒渐入均已结束，才放行双方HP和下方原战报入口。
                    for (const unit of entering) {
                        hpRows.get(unit.unitId)!.active = unit.initialHp > 0;
                    }
                    shell.root.getChildByPath("LayerHud/HpBars")!.active = true;
                }
                GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview",
                    formalOpening ? "opening.completed ZDKS; both teams ready" : "idle.entry.completed");
            }
            /** 交换战场挂点与对应位置，助阵现身后其动作、归位和血条沿用新位置。 */
            const promoteReserve = (step: BattleReplayStep): Node => {
                const incoming = step.sourceId;
                const outgoing = step.targetId;
                const fieldPosition = origins.get(outgoing)!;
                const reservePosition = origins.get(incoming)!;
                const activeSlot = slots.get(incoming)!;
                positions.set(incoming, positions.get(outgoing)!);
                positions.set(outgoing, 9);
                origins.set(incoming, fieldPosition);
                origins.set(outgoing, reservePosition);
                activeSlot.setPosition(fieldPosition);
                slots.get(outgoing)!.setPosition(reservePosition);
                actors.get(outgoing)!.node.active = false;
                const actor = actors.get(incoming)!;
                actor.node.active = true;
                actor.play("stand");
                hp(incoming, step.hpByUnit[incoming]);
                hp(outgoing, step.hpByUnit[outgoing]);
                syncHpRows();
                return activeSlot;
            };
            /** 1451 先于变身施法安装，到期先移除。相同 type 13 动作据此决定正播或恢复。 */
            const inForm = (id: number) => Array.from(activeBuffs.get(id)!.values())
                .some(configId => rows.get(configId)!.type === 1451);
            /** 跳过动画时恢复所选技能前已记录的站位、生命上限和状态。 */
            const restore = (step: typeof steps[number]) => {
                if (step.maxHpAfter !== undefined) {
                    maximumHp.set(step.targetId, step.maxHpAfter);
                }
                if (step.kind === "helper-enter") {
                    promoteReserve(step);
                }
                for (const unit of units) {
                    const value = step.hpByUnit[unit.unitId];
                    hp(unit.unitId, value);
                    actors.get(unit.unitId)!.node.active = value > 0 && positions.get(unit.unitId) !== 9;
                }
                if (step.kind === "buff.upsert" || step.kind === "buff.remove") {
                    const active = activeBuffs.get(step.targetId)!;
                    if (step.kind === "buff.upsert") active.set(step.buffInstanceId!, step.configId);
                    else active.delete(step.buffInstanceId!);
                    paintBuffs(step.targetId);
                    if (rows.get(step.configId)!.type === 1451) {
                        actors.get(step.targetId)!.setTransformed(inForm(step.targetId));
                    }
                }
            };
            const process: string[] = [];
            /** 展示最近三个真实事件，不把开发日志或推算结果当成战报。 */
            const record = (text: string) => {
                process.push(text);
                if (process.length > 3) process.shift();
                GlobalUiUtils.setText(shell.logLabel, (audit ? audit.name + " Lv." + audit.level + " · " : "") + process.join(" → "));
            };
            /** 原版羁绊出手为暗屏、背景骨骼和女神入画，动画可与本次伤害同时播放。 */
            const playGoddess = async (unit: BattleReplayGoddessData): Promise<void> => {
                const epoch = effectEpoch;
                const effect = new Node("GoddessCastEffect");
                const field = shell.root.getComponent(UITransform)!;
                effect.layer = shell.root.layer;
                effect.parent = shell.root;
                effects.add(effect);
                const shade = new Node("GoddessCastDim");
                shade.layer = effect.layer;
                shade.parent = effect;
                shade.addComponent(UITransform).setContentSize(field.width, field.height);
                const dim = shade.addComponent(Graphics);
                dim.fillColor = new Color(0, 0, 0, 170);
                dim.rect(-field.width / 2, -field.height / 2, field.width, field.height);
                dim.fill();
                const opacity = shade.addComponent(UIOpacity);
                opacity.opacity = 0;
                tween(opacity).to(0.1 / playbackScale, { opacity: 255 })
                    .delay(1.1 / playbackScale).to(0.1 / playbackScale, { opacity: 0 }).start();
                const pattern = new Node("GoddessCastPattern");
                const actor = new Node("GoddessCastActor");
                pattern.layer = actor.layer = effect.layer;
                pattern.parent = actor.parent = effect;
                const side = unit.faction === 1 ? -1 : 1;
                pattern.setPosition(0, field.height * 0.10, 0);
                pattern.setScale(field.width / 640, field.width / 640, 1);
                actor.setScale(1.1, 1.1, 1);
                actor.setPosition(side * (field.width / 2 + 200), field.height * 0.05, 0);
                const stem = String(unit.goddess.type + Math.max(1, unit.goddess.skin) - 1);
                for (const [node, name] of [[pattern, "jiban"], [actor, stem]] as const) {
                    BattleSpineService.instance.mountNamedSpine(node, name, "stand", {
                        onReady: () => { node.getComponent(sp.Skeleton)!.timeScale = playbackScale; },
                    });
                }
                effect.once(Node.EventType.NODE_DESTROYED, () => {
                    Tween.stopAllByTarget(actor);
                    Tween.stopAllByTarget(opacity);
                });
                tween(actor).to(0.3 / playbackScale, { position: new Vec3(side * field.width * 0.2, 0) },
                    { easing: "expoOut" }).delay(0.8 / playbackScale)
                    .to(0.3 / playbackScale, { position: new Vec3(side * (field.width / 2 + 400), 0) },
                        { easing: "expoOut" }).start();
                await wait(1.4);
                effects.delete(effect);
                if (epoch === effectEpoch && effect.isValid) {
                    effect.destroy();
                }
            };
            // 每轮最多一个进行中的施法表现，技能结束后等它完结再启动下一段。
            let goddessAction: Promise<void> | null = null;
            /** 按目标站位和伤害类型绘制数字，沿用旧角色挂点 120×0.65 的头顶高度。 */
            const showHealthChange = (step: typeof steps[number], kind: BattleNumberKind) => {
                const unit = units.find(candidate => candidate.unitId === step.targetId)!;
                BattlePresentViewUtils.showHealthChange(shell.present, slots.get(step.targetId)!, 78,
                    step.reportedHpChange!, kind, unit.faction === 1, playbackScale, effects);
            };
            /** 配对后的命中可由动作到位或关场完成，按当前技能的出手和目标独立保存。 */
            let impacts = new Map<string, { ready: Promise<void>; finish: () => void }>();
            const hitReadiness = new WeakMap<BattleReplayStep, Promise<void>>();
            const pairedFoxShots = new WeakSet<BattleReplayStep>();
            /** 本次技能已播放的共享伤害表现，键为施法者和伤害配置。 */
            let sharedDamageEffects = new Set<string>();
            /** 同一群攻动作按来源和每个目标各自确认到达。 */
            const impactKey = (actionId: number, sourceId: number, targetId: number) => `${actionId}:${sourceId}:${targetId}`;
            player = new BattleReplayPlayer({
                stop,
                restore,
                /** 当前组在开场或上一组播放时已开始加载；到齐后再一起启动施法、位移和伤害。 */
                beforeStep(index) {
                    if (!formalOpening || groups[groupIndex]?.[0] !== index || !upcoming) {
                        return;
                    }
                    return whileOpen(upcoming).then(() => {
                        groupIndex++;
                        prefetchGroup();
                    });
                },
                /** 配对同技能、同来源且同目标的可见命中，并重置当前施法的共享伤害表现。 */
                prepareSkill(events) {
                    impacts = new Map();
                    sharedDamageEffects = new Set();
                    const actions = events.filter(step => step.kind === "presentation");
                    // 狐火普攻的旧动作已内含投射。只合并同次同轨的第二条，独立投射仍照常播放。
                    for (const shot of actions) {
                        if (shot.configId === 4130200 && actions.some(first => first.configId === 4130100
                            && first.sourceId === shot.sourceId && first.targetId === shot.targetId)) {
                            pairedFoxShots.add(shot);
                        }
                    }
                    for (const step of events) {
                        const damage = selected.get(step.configId);
                        if (step.kind !== "damage" || damage?.type !== 100) {
                            continue;
                        }
                        const damageDelay = BattleAttackUtils.delaySeconds(damage);
                        let matched: BuffRow | undefined;
                        let earliest = Infinity;
                        for (const action of actions) {
                            if (action.sourceId !== step.sourceId || action.targetId !== step.targetId || pairedFoxShots.has(action)) {
                                continue;
                            }
                            for (const row of expanded.get(action.configId) ?? [layers.get(action.configId)!]) {
                                const plan = attackPlans.get(row.idx)!;
                                const offset = BattleAttackUtils.impactSeconds(plan);
                                if (offset === null) {
                                    continue;
                                }
                                const at = BattleAttackUtils.delaySeconds(row) + offset;
                                if (at < earliest && (!plan.effectOnly || at <= damageDelay)) {
                                    matched = row;
                                    earliest = at;
                                }
                            }
                        }
                        if (!matched) {
                            continue;
                        }
                        const key = impactKey(matched.idx, step.sourceId, step.targetId);
                        let gate = impacts.get(key);
                        if (!gate) {
                            let finish!: () => void;
                            const ready = new Promise<void>(resolve => {
                                finish = () => { waits.delete(finish); resolve(); };
                                waits.add(finish);
                            });
                            gate = { ready, finish };
                            impacts.set(key, gate);
                        }
                        hitReadiness.set(step, gate.ready);
                    }
                },
                /** 剩余伤害数字和状态飘字播完再进入结算，关场销毁节点会立即解除等待。 */
                async finish() {
                    await Promise.all(shell.present.floatRoot.children.filter(child => effects.has(child))
                        .map(child => new Promise<void>(resolve => child.once(Node.EventType.NODE_DESTROYED, () => resolve()))));
                },
                // 旧格挡盾189在damage前耗尽；图像等这次命中完成才撤，不泛化其他trigger-limit。
                waitForFollowingHit: step => step.removalReason === "trigger-limit"
                    && selected.get(step.configId)?.type === 234,
                /**
                 * 播放真实步骤或旧覆盖子动作；type8按战场比例往返，空动作仅等待配置延迟。
                 * 伤害、治疗和复活各自使用报告值生成独立数字，血条仍用实际血量；具名状态采用旧版飘字。
                 * 末日使者的同组命中共用一次震屏、暗屏和伤害音效，各目标仍独立扣血及受击。
                 * 骨骼与配置都到收尾时才开始归位；直接伤害同时等原延迟和可见命中。
                 * 助阵接手时播放复活帧，女神按原能量事件施法并播放空动作音效，上限事件只改变血条分母。
                 * 关闭后丢弃迟到回调，活跃帧失败统一取消。
                 */
                play: async function play(step, targets = [step]) {
                    if (step.configId === 4130200) {
                        targets = targets.filter(hit => !pairedFoxShots.has(hit));
                        if (!targets.length) return;
                        step = targets[0];
                    }
                    const actions = step.kind === "presentation" ? expanded.get(step.configId) : undefined;
                    if (actions) {
                        await Promise.all(actions.map(action => play({ ...step, configId: action.idx }, targets)));
                        return;
                    }
                    const epoch = effectEpoch;
                    const cancelled = () => closed || epoch !== effectEpoch;
                    if (cancelled()) return;
                    const skillImpacts = impacts;
                    const skillDamageEffects = sharedDamageEffects;
                    const effectRow = (step.kind === "presentation" ? layers : selected).get(step.configId);
                    const empty = step.kind === "presentation" && effectRow?.type === 1;
                    let playSharedEffect = true;
                    if (effectRow && step.kind !== "buff.remove") {
                        const delay = BattleAttackUtils.delaySeconds(effectRow);
                        if (!empty || delay > 0) await wait(delay);
                        const hitReady = hitReadiness.get(step);
                        if (hitReady) await hitReady;
                        if (cancelled()) return;
                        if (step.kind === "damage" && step.configId >= 5061301 && step.configId <= 5061303) {
                            // 旧EffectInfo将这三个等级的群攻各自打包，再对整组播放一次公共效果。
                            const key = `${step.sourceId}:${step.configId}`;
                            playSharedEffect = !skillDamageEffects.has(key);
                            skillDamageEffects.add(key);
                        }
                        if (playSharedEffect && effectRow.shake === 1) {
                            let shake = tween(shell.root);
                            // 旧Lua的0..5为六次，最后幅度保持1；每组位移净值为0。
                            for (let index = 0; index <= 5; index++) {
                                const range = Math.max(1, 5 - index);
                                shake = shake.by(0.016 / playbackScale, { position: new Vec3(range, range, 0) })
                                    .by(0.032 / playbackScale, { position: new Vec3(-2 * range, -2 * range, 0) })
                                    .by(0.016 / playbackScale, { position: new Vec3(range, range, 0) });
                            }
                            shake.start();
                        }
                        if (playSharedEffect && effectRow.dimly === 1) {
                            Tween.stopAllByTarget(dimOpacity);
                            if (dimOpacity.isValid) dimOpacity.opacity = 0;
                            const times = BattleAttackUtils.dimly(effectRow);
                            tween(dimOpacity).to(times[0] / playbackScale, { opacity: 128 }, { easing: "expoOut" })
                                .delay(times[1] / playbackScale).to(times[2] / playbackScale, { opacity: 0 }, { easing: "expoOut" }).start();
                        }
                        GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview",
                            (empty ? "effect.empty " : "effect.start ") + step.configId + " delay=" + delay);
                        if (step.kind === "presentation") {
                            for (const sound of attackPlans.get(step.configId)!.sounds) {
                                audio.clip = sounds.get(sound)!;
                                AudioPreferences.playEffect(audio);
                                GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview",
                                    "sound " + sound + " playing=" + audio.playing);
                            }
                            if (empty) {
                                return;
                            }
                        }
                    }
                    GlobalUiUtils.setText(shell.roundLabel, GlobalI18n.instance.t("battle.roundCounter", step.round, maxRounds));
                    if (step.kind === "skill.begin") record(step.skillType === 2 ? GlobalI18n.instance.t("battle.normalShort") : GlobalI18n.instance.t("battle.castSkill"));
                    else if (step.kind === "round.ready") record(GlobalI18n.instance.t("battle.round", step.round));
                    if (step.kind === "round.ready") {
                        await wait(step.readySeconds!);
                    } else if (step.kind === "goddess-energy") {
                        const goddess = goddesses.get(step.sourceId)!;
                        const name = GoddessPresentationUtils.displayName(goddess.goddess.type);
                        if (step.goddessEnergy === 0) {
                            record(GlobalI18n.instance.t("battle.castBond", name));
                            goddessAction = playGoddess(goddess).catch(failPlayback);
                        } else {
                            record(GlobalI18n.instance.t("battle.bondEnergy", name, step.goddessEnergy));
                        }
                    } else if (step.kind === "skill.end" && !idleEncounter) {
                        if (goddessAction) {
                            await goddessAction;
                            goddessAction = null;
                        }
                        await wait(BattleInfoUtils.attackIntervalSeconds);
                    } else if (step.maxHpAfter !== undefined) {
                        maximumHp.set(step.targetId, step.maxHpAfter);
                        hp(step.targetId, step.hpByUnit[step.targetId]);
                    } else if (step.kind === "helper-enter") {
                        const slot = promoteReserve(step);
                        record(GlobalI18n.instance.t("battle.reserveEnter", step.sourceId));
                        const node = new Node("HelperEntryEffect");
                        node.layer = slot.layer;
                        node.parent = slot;
                        effects.add(node);
                        node.addComponent(UITransform).setAnchorPoint(0.5, 0.25);
                        const sprite = node.addComponent(Sprite);
                        sprite.sizeMode = Sprite.SizeMode.RAW;
                        sprite.trim = false;
                        for (const frame of helperFrames) {
                            if (cancelled() || !node.isValid) break;
                            sprite.spriteFrame = frame;
                            await wait(0.075);
                        }
                        effects.delete(node);
                        if (node.isValid) node.destroy();
                    } else if (step.kind === "presentation") {
                        const plan = attackPlans.get(step.configId)!;
                        const slot = slots.get(step.sourceId)!;
                        const moving = plan.melee || plan.moveOffset !== null;
                        if (moving) {
                            let world: Vec3;
                            if (plan.moveOffset) {
                                // 旧type8按整张战场比例定位，敌方镜像X；不能借某个命中目标的站位代替。
                                const field = shell.root.getComponent(UITransform)!;
                                const ratioX = units.find(unit => unit.unitId === step.sourceId)!.faction === 2
                                    ? 1 - plan.moveOffset[0] : plan.moveOffset[0];
                                world = field.convertToWorldSpaceAR(new Vec3(
                                    field.width * (ratioX - field.anchorX),
                                    field.height * (plan.moveOffset[1] - field.anchorY), 0));
                            } else {
                                world = slots.get(step.targetId)!.worldPosition.clone();
                                world.x += units.find(unit => unit.unitId === step.targetId)!.faction === 1 ? 100 : -100;
                            }
                            // 转回施法者槽的父坐标，保留双方槽组和战场缩放，不手写屏幕坐标。
                            const point = slot.parent!.getComponent(UITransform)!.convertToNodeSpaceAR(world);
                            await move(slot, point, plan.moveSeconds);
                        }
                        if (cancelled()) return;
                        let clipSeconds = 0;
                        if (!plan.effectOnly) {
                            const actor = actors.get(step.sourceId)!;
                            const played = effectRow!.type === 13
                                ? actor.setTransformed(inForm(step.sourceId), true) : actor.gesture(plan.action);
                            if (!played) throw new Error("缺少英雄动作：" + plan.action);
                            const track = actor.node.getComponent(sp.Skeleton)?.getCurrent?.(0);
                            const duration = track ? track.animationEnd - track.animationStart : 0;
                            if (Number.isFinite(duration) && duration > 0) {
                                clipSeconds = duration;
                            }
                        }
                        // 独立效果继续播完整段；与直接伤害配对的标记在近身到位、挂帧或投射到达时兑现。
                        const targetEffects = (async () => {
                            if (plan.attackSeconds > 0) {
                                await wait(plan.attackSeconds);
                            }
                            if (cancelled()) return;
                            if (plan.melee) {
                                for (const hit of targets) {
                                    skillImpacts.get(impactKey(step.configId, step.sourceId, hit.targetId))?.finish();
                                }
                            }
                            if (!plan.effect) return;
                            const definition = plan.effect;
                            const fieldThrow = plan.projectileOffset !== null;
                            await Promise.all((plan.onSource || fieldThrow ? [step] : targets).map(async hit => {
                                if (cancelled()) return;
                                const layer = shell.root.getChildByPath("LayerVfx")!;
                                const transform = layer.getComponent(UITransform)!;
                                const pointOf = (id: number, center: boolean) => {
                                    const world = slots.get(id)!.worldPosition.clone();
                                    // 旧BattleHeroNode中心高度由缩放后单位高度的一半确定。
                                    if (center) world.y += 120 * 0.65 / 2;
                                    return transform.convertToNodeSpaceAR(world);
                                };
                                const from = pointOf(step.sourceId, true);
                                if (fieldThrow) {
                                    // 旧type10从站位中心投掷，并行动作移动角色时不偏移起点。
                                    const origin = origins.get(step.sourceId)!.clone();
                                    origin.y += 120 * 0.65 / 2;
                                    const parentTransform = slot.parent!.getComponent(UITransform)!;
                                    from.set(transform.convertToNodeSpaceAR(parentTransform.convertToWorldSpaceAR(origin)));
                                }
                                const effectUnit = plan.onSource ? step.sourceId : hit.targetId;
                                const to = pointOf(effectUnit, plan.projectile);
                                const battlefieldPoint = plan.projectileOffset ?? plan.battlefieldOffset;
                                const sourceEnemy = units.find(unit => unit.unitId === step.sourceId)!.faction === 2;
                                if (battlefieldPoint) {
                                    // 旧type9/10用战场尺寸定位一次，敌方特效层镜像横向比例。
                                    const field = shell.root.getComponent(UITransform)!;
                                    const ratioX = sourceEnemy ? 1 - battlefieldPoint[0] : battlefieldPoint[0];
                                    const world = field.convertToWorldSpaceAR(new Vec3(
                                        field.width * (ratioX - field.anchorX),
                                        field.height * (battlefieldPoint[1] - field.anchorY), 0));
                                    to.set(transform.convertToNodeSpaceAR(world));
                                }
                                const node = new Node("SkillEffect");
                                node.layer = layer.layer;
                                node.parent = layer;
                                effects.add(node);
                                const ui = node.addComponent(UITransform);
                                ui.setAnchorPoint(definition.anchorX, definition.anchorY);
                                const sprite = node.addComponent(Sprite);
                                sprite.sizeMode = Sprite.SizeMode.RAW;
                                sprite.trim = false;
                                const sequence = frames.get(step.configId)!;
                                sprite.spriteFrame = sequence[0];
                                // 将旧敌方先旋转后镜像换算到统一坐标层，沿世界方向旋转后再翻转局部Y。
                                const flipEffect = plan.effectOnly && units.find(unit => unit.unitId === effectUnit)!.faction === 2;
                                node.setScale(definition.scaleX * (flipEffect ? -1 : 1),
                                    definition.scaleY * (fieldThrow && sourceEnemy ? -1 : 1), 1);
                                node.setPosition(plan.projectile ? from : to);
                                const impact = skillImpacts.get(impactKey(step.configId, step.sourceId, hit.targetId));
                                if (plan.projectile) {
                                    node.angle = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
                                    const flight = tween(node).to(definition.flightSeconds / playbackScale, { position: to });
                                    if (impact) flight.call(impact.finish);
                                    flight.start();
                                    if (fieldThrow) {
                                        GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview",
                                            "effect.throw " + step.configId + " from=" + from + " to=" + to + " seconds=" + definition.flightSeconds);
                                    }
                                } else {
                                    impact?.finish();
                                }
                                GlobalLog.shared.classified("MODULE", "debug", "BattleReplayPreview",
                                    "effect.frames " + step.configId + " target=" + hit.targetId + " count=" + sequence.length);
                                // type5连续帧循环至飞行结束，旧type10序列单次播放后自删。
                                const count = plan.projectile && !fieldThrow ? sequence.length + 1 : sequence.length;
                                for (let index = 0; index < count && !cancelled(); index++) {
                                    sprite.spriteFrame = sequence[index % sequence.length];
                                    await wait(definition.interval);
                                }
                                if (impact) await impact.ready;
                                Tween.stopAllByTarget(node);
                                effects.delete(node);
                                if (node.isValid) node.destroy();
                            }));
                        })();
                        const actorSeconds = Math.max(clipSeconds,
                            plan.attackSeconds + plan.attackDelaySeconds + plan.actionSeconds + plan.beforeReturnSeconds);
                        // 独立序列帧由战场持有，只有匹配的受击事件会等待命中，不拉长无关角色动作。
                        // 立即接住独立任务异常，角色完成后发生的帧失败仍停止整场，关场后不重复报告。
                        void targetEffects.catch(error => {
                            if (!cancelled()) {
                                failPlayback(error);
                            }
                        });
                        if (actorSeconds > 0) {
                            await wait(actorSeconds);
                        }
                        if (cancelled()) return;
                        if (moving) {
                            await move(slot, origins.get(step.sourceId)!, plan.moveSeconds);
                        }
                    } else if (step.kind === "damage") {
                        const row = selected.get(step.configId)!;
                        // 回合伤害不冒充直接伤害100；这里只恢复已核对的伤害音效来源。
                        if (playSharedEffect && row.type === 100) {
                            for (const name of BattleAttackUtils.damageSounds(row)) {
                                audio.clip = sounds.get(name)!;
                                AudioPreferences.playEffect(audio);
                                GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview", "damage.sound " + name);
                            }
                        }
                        record(GlobalI18n.instance.t("battle.unitDamage", step.targetId, LocalizedNumberUtils.formatCompact(Math.abs(step.actualHpChange || 0))));
                        hp(step.targetId, step.hpByUnit[step.targetId]);
                        const target = slots.get(step.targetId)!;
                        showHealthChange(step, step.activeSkillDamage ? "skill" : "dmg");
                        // 非致死反弹只浮字，避免打断受反弹者正在播放的施法。
                        const react = step.dead || row.type !== 236;
                        if (react) actors.get(step.targetId)!.play(step.dead ? "die" : "hit");
                        if (idleEncounter && step.dead && !cancelled()) {
                            onIdleDeath?.(target.worldPosition.clone());
                        }
                        await wait(0.35);
                        if (!cancelled()) {
                            if (step.dead) actors.get(step.targetId)!.node.active = false;
                            else if (react) actors.get(step.targetId)!.play("stand");
                        }
                    } else if (step.kind === "recovery" || step.kind === "revival") {
                        if (step.kind === "revival") {
                            const actor = actors.get(step.targetId)!;
                            actor.node.active = true;
                            actor.play("stand");
                            record(GlobalI18n.instance.t("battle.unitRevive", step.targetId));
                        } else {
                            record(GlobalI18n.instance.t("battle.unitHeal", step.targetId, LocalizedNumberUtils.formatCompact(step.reportedHpChange ?? 0)));
                        }
                        // 治疗与复活共用旧报告值飘字；实际血量单独驱动血条和胜负。
                        hp(step.targetId, step.hpByUnit[step.targetId]);
                        showHealthChange(step, "heal");
                        await wait(0.35);
                    } else if (step.kind === "buff.upsert" || step.kind === "buff.remove") {
                        const active = activeBuffs.get(step.targetId)!;
                        if (step.kind === "buff.upsert") active.set(step.buffInstanceId!, step.configId);
                        else active.delete(step.buffInstanceId!);
                        const row = selected.get(step.configId)!;
                        const type = row.type;
                        paintBuffs(step.targetId, { kind: step.kind === "buff.upsert" ? "upsert" : "remove", type });
                        const configuredName = row.buff_name_lang > 0
                            ? ProjectConfigStore.instance.getConfig(GlobalConfig.Language, row.buff_name_lang)?.value : undefined;
                        if (buffTipStyle && configuredName && step.kind === "buff.upsert") {
                            const { R = 255, G = 253, B = 178 } = JSON.parse(row.buff_name_color || "{}");
                            BattlePresentViewUtils.showBuffTip(shell.present, slots.get(step.targetId)!, configuredName,
                                new Color(R, G, B), buffTipStyle, playbackScale, effects);
                        }
                        const name = configuredName ?? (type === 1203 ? GlobalI18n.instance.t("battle.poison") : type === 1205 ? GlobalI18n.instance.t("battle.bleed")
                            : type === 1004 ? GlobalI18n.instance.t("battle.freeze") : type === 1005 ? GlobalI18n.instance.t("battle.stun")
                            : type === 1006 ? GlobalI18n.instance.t("battle.petrify") : type === 1001 ? GlobalI18n.instance.t("battle.silence") : type === 1014 ? GlobalI18n.instance.t("battle.sleep") : type === 234 ? GlobalI18n.instance.t("battle.blockShield")
                            : step.configId >= 2233301 && step.configId <= 2233303 ? GlobalI18n.instance.t("battle.attackDown")
                            : step.configId >= 2231201 && step.configId <= 2231203 ? GlobalI18n.instance.t("battle.armorDown") : GlobalI18n.instance.t("battle.statusEffect"));
                        record(GlobalI18n.instance.t(step.kind === "buff.remove" ? "battle.buffRemove" : "battle.buffApply", step.targetId, name));
                        GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview", "buff " + step.kind + " config=" + step.configId + " round=" + step.round + " target=" + step.targetId + " instance=" + step.buffInstanceId + " visible=" + active.size);
                    }
                }
            });
            // 复用已有按钮启动，确保浏览器用户手势允许音频，不自动绕过音频策略。
            GlobalUiUtils.setText(shell.logLabel, audit ? audit.name + " Lv." + audit.level + (audit.passive ? GlobalI18n.instance.t("battle.testCompletePlayback") : GlobalI18n.instance.t("battle.testCastPlayback")) : persistentChapter ? GlobalI18n.instance.t("battle.battleReady") : lineupTitle ? GlobalI18n.instance.t("battle.testNoReward") : GlobalI18n.instance.t("battle.testReady"));
            const button = shell.root.getChildByPath("LayerHud/BtnSkip")!;
            GlobalUiUtils.setText(button.getChildByName("Label")!, defeatPresentation ? GlobalI18n.instance.t("battle.defeatPreview") : GlobalI18n.instance.t("battle.startReplay"));
            let started = false;
            let replayReady = false;
            /** 启动一次已校验战报；正式主线默认档统一驱动骨骼、位移和帧等待。 */
            const startPlayback = () => {
                if (closed) return;
                if (replayReady && audit) {
                    audit.replay();
                    return;
                }
                if (started) return;
                if (defeatPresentation) {
                    void GlobalUI.instance.open(ChapterEndView, { won: false, presentationOnly: true }).catch(error => {
                        GlobalLog.shared.classified("MODULE", "error", "BattleReplayPreview", "失败样式打开失败：" + String(error));
                    });
                    return;
                }
                started = true;
                button.active = false;
                playbackScale = formalOpening ? BattleInfoUtils.defaultTimeScale() : 1;
                for (const actor of actors.values()) {
                    actor.node.getComponent(sp.Skeleton)!.timeScale = playbackScale;
                }
                void player!.play(report, audit && !audit.passive ? { skillId: audit.skillId, level: audit.level } : undefined).then(async completed => {
                    if (!closed && completed) {
                        const last = steps[steps.length - 1];
                        const allyHp = units.filter(unit => unit.faction === 1)
                            .reduce((total, unit) => total + last.hpByUnit[unit.unitId], 0);
                        const enemyHp = units.filter(unit => unit.faction === 2)
                            .reduce((total, unit) => total + last.hpByUnit[unit.unitId], 0);
                        GlobalUiUtils.setText(shell.logLabel, GlobalI18n.instance.t("battle.replayHealth", LocalizedNumberUtils.formatCompact(allyHp)));
                        if (audit) {
                            replayReady = true;
                            button.active = true;
                            GlobalUiUtils.setText(button.getChildByName("Label")!, GlobalI18n.instance.t("battle.replayAgain"));
                        }
                        const won = guildWar ? report.outcome === "ATTACKER_WIN" : allyHp > 0 && enemyHp === 0;
                        if (persistentChapter && !idleEncounter) {
                            // 主线结束先撤下双方单位和头顶信息，再弹结算；主页背景与导航继续保留。
                            shell.root.getChildByName("LayerHud")!.active = false;
                            for (const actor of actors.values()) {
                                if (actor.node.isValid) {
                                    actor.node.active = false;
                                }
                            }
                            for (const slot of slots.values()) {
                                if (slot.isValid) {
                                    slot.active = false;
                                }
                            }
                            for (const row of hpRows.values()) {
                                if (row.isValid) {
                                    row.active = false;
                                }
                            }
                        }
                        if (onCompleted) {
                            await onCompleted(won);
                        } else {
                            await GlobalUI.instance.open(ChapterEndView, {
                                won, persistentChapter, units, names,
                            });
                        }
                        GlobalLog.shared.classified("MODULE", "info", "BattleReplayPreview",
                            "completed hp=" + JSON.stringify(last.hpByUnit) + " round=" + last.round);
                    }
                }).catch(failPlayback);
            };
            shell.bindSkip(startPlayback);
            // 正常主线由已确认的出战操作启动；只读技能台保留手动开始和重播。
            if (isCancelled()) throw new Error("战场打开已取消");
            if (persistentChapter) {
                startPlayback();
            }
            const close = () => {
                if (closed) return;
                closed = true;
                releaseSettlement();
                player?.stop();
                stop();
                if (shell.root.isValid) shell.root.destroy();
                onClosed?.();
            };
            shell.bindRetreat(close);
            shell.bindClose(close);
        } catch (error) {
            releaseSettlement();
            stop();
            if (shell.root.isValid) shell.root.destroy();
            throw error;
        }
        // 退出按钮与应用切换可能先后调用同一清理函数；已关闭后不得再次操作销毁的节点。
        return () => {
            if (closed) {
                return;
            }
            closed = true;
            releaseSettlement();
            player?.stop();
            stop();
            if (shell.root.isValid) {
                shell.root.destroy();
            }
        };
    }
}
