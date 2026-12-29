/** 十一条实战通道与已结算战报共用的漫画战场。只消费权威报告，退出时交还逻辑时钟。 */
import { _decorator, AudioSource, Component, Label, Node, Prefab, Sprite, SpriteFrame, UITransform } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GoddessPresentationUtils } from "../../goddess/utils/GoddessPresentationUtils";
import { BattleSpineService } from "./BattleSpineService";
import { HeroPortraitDisplayUtils } from "../../hero/utils/HeroPortraitDisplayUtils";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import type { BattleReplayPlaybackOptions } from "../data/BattleRuntimeData";
import type { BattleReplayStep, ParsedBattleReplayData } from "../data/BattleUtilityData";
import { BattleStatisticsUtils } from "../utils/BattleStatisticsUtils";
import { BattleReplayUtils } from "../utils/BattleReplayUtils";
import { ComicBattleSlotUtils } from "../utils/ComicBattleSlotUtils";
import { ComicBattleTimelineUtils, type ComicCast, type ComicTimeline } from "../utils/ComicBattleTimelineUtils";
import { ComicBattleEvent } from "../utils/ComicBattleEvent";
import { ComicBattleCardSlot } from "./ComicBattleCardSlot";
import { ComicBattleAudio } from "./ComicBattleAudio";
import { ComicDragonActor } from "./ComicDragonActor";
import { ComicBattleEffects } from "./ComicBattleEffects";
import { ComicBattleState } from "./ComicBattleState";

const { ccclass } = _decorator;
const PREFABS = "bundles/module/battle/prefabs/";

interface StageOptions {
    title: string;
    defenderKey?: number;
    complete: (won: boolean) => Promise<void>;
    stale: () => boolean;
    formation?: string | ((names: ParsedBattleReplayData["names"]) => string);
    fail: (error: unknown) => void;
    playback?: Omit<BattleReplayPlaybackOptions, "onStepIndex"> & {
        timeline: ComicTimeline;
        channel: string;
        startMs: number;
        onStepIndex: (index: number, logicalMs?: number) => void;
    };
}

@ccclass("ComicBattleStage")
export class ComicBattleStage extends Component {
    private options!: StageOptions;
    private report!: ParsedBattleReplayData;
    private plan!: ComicTimeline;
    private state!: ComicBattleState;
    private stepIndex = 0;
    private speed = 1;
    private time = 0;
    private done = false;
    private released = false;
    private field!: Node;
    private effects!: ComicBattleEffects;
    private round!: Label;
    private speedText!: Label;
    private readonly cards = new Map<string, ComicBattleCardSlot>();
    private readonly units = new Map<number, ComicBattleCardSlot>();
    private readonly active = new Map<number, ComicCast>();
    private readonly weights = new Map<number, number>();
    private readonly ready = new Set<number>();
    private readonly home = new Map<ComicBattleCardSlot, Node>();
    private readonly impact = new Set<number>();
    private audio?: ComicBattleAudio;
    private sound: AudioSource | null = null;
    private unbind: (() => void) | null = null;
    private withDock = false;
    private source: Sprite | null = null;
    private backdrop!: Sprite;
    private mapFrame?: SpriteFrame;
    private boss?: number;
    private elite?: number;
    private pvp = false;
    private group?: ComicCast;
    private dragon?: ComicDragonActor;

    /** 日常副本空闲帧只预取新版两个模板，不唤起旧出场动画。 */
    public static warmChallengeOpening(host: Node): void {
        void this.templates().catch(error => {
            if (host.isValid) {
                GlobalLog.shared.warnOnce("MODULE", "ComicBattleStage", "warm", String(error));
            }
        });
    }

    private static templates(): Promise<[Prefab, Prefab]> {
        return Promise.all([PrefabLoader.loadPrefab(PREFABS + "ComicBattleStage"),
            PrefabLoader.loadPrefab(PREFABS + "ComicBattleCardSlot")]);
    }

    /** 资源返回时复核绑定代次。历史播放只持有本节点，不登记可恢复会话。 */
    public static async open(parent: Node, bytes: Uint8Array, options: StageOptions): Promise<() => void> {
        const report = options.playback?.report ?? BattleReplayUtils.parse(bytes);
        const [layout, card] = await this.templates();
        if (!parent.isValid || options.stale()) {
            return () => {};
        }
        const root = PrefabLoader.spawnPrefab(layout, parent);
        const stage = root.getComponent(ComicBattleStage)!;
        const stop = () => stage.release();
        try {
            stage.mount(options, report, card);
            options.playback?.onDetachReady?.(stop);
            return stop;
        } catch (error) {
            stop();
            throw error;
        }
    }

    /** 初始化直接跳转已播断点，不补播历史音效、数字或阵亡动画。 */
    private mount(options: StageOptions, report: ParsedBattleReplayData, template: Prefab): void {
        // 宿主直接销毁时，组件 onDestroy 晚于子节点析构。趁共享层仍在先收回卡面并退队。
        this.node.once(Node.EventType.NODE_DESTROYED, this.cleanup, this);
        this.options = options;
        this.report = report;
        const playback = options.playback;
        this.plan = playback?.timeline ?? ComicBattleTimelineUtils.plan(report);
        this.time = playback?.startMs ?? 0;
        this.stepIndex = playback?.startStepIndex ?? 0;
        this.speed = playback?.speed ?? 1;
        this.state = new ComicBattleState(report, this.stepIndex);
        this.pvp = ComicBattleTimelineUtils.versus(report.scenario);
        this.field = this.node.getChildByPath("Battle_Grid_Root/Field")!;
        this.effects = new ComicBattleEffects(this.field, this.pvp);
        this.syncDock();
        const rows = ProjectConfigStore.instance.getFileByPath("config/buff") as {
            rows: { idx: number; type: number; effecttype: number; buff_icon: number; sound: string }[];
        };
        for (const row of rows.rows) {
            this.weights.set(row.idx, row.effecttype === 3 ? 5 : [215, 219].includes(row.type) ? 4
                : row.effecttype === 2 ? 3 : row.buff_icon ? 2 : 1);
        }
        this.background();
        this.unbind = ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.resize());
        const enemies = report.units.filter(unit => unit.faction === 2).sort((a, b) => b.maxHp - a.maxHp);
        if (!this.pvp && enemies.length) {
            this.boss = enemies[0].unitId;
            if (enemies.length > 2 && enemies[1].maxHp > enemies[2].maxHp) {
                this.elite = enemies[1].unitId;
            }
        }
        const grid = this.field.getChildByName("Panel_Grid_Normal")!;
        const layers = ComicBattleCardSlot.createLayers(grid);
        const first = Array.from(this.plan.casts.values()).find(cast => cast.id >= this.stepIndex && cast.action !== "passive");
        for (const slot of ComicBattleSlotUtils.replay(report, this.stepIndex)) {
            const parent = grid.getChildByName(slot.unit && slot.unit.unitId === this.boss ? "Boss" : slot.row)!;
            const root = PrefabLoader.spawnPrefab(template, parent);
            root.name = slot.id;
            root.setPosition(slot.x, slot.y);
            const card = new ComicBattleCardSlot(root, layers, first?.source);
            this.home.set(card, parent);
            this.cards.set(slot.id, card);
            card.setSpeed(this.speed);
        }
        this.hud();
        this.warmGoddessCasts();
        this.paint(true);
        for (const cast of this.plan.casts.values()) {
            if (cast.id < this.stepIndex && cast.release > this.time) {
                this.cast(cast, true);
            }
        }
        this.layers();
        this.dragon?.update(this.time);
        this.effects.update(this.time, 250);
        this.audio = new ComicBattleAudio(this.node, rows.rows);
        this.sound = this.node.addComponent(AudioSource);
        ResourceAssetsUtils.loadForNode(this.node, "audio/beattack", "AudioClip", (_, clip) => {
            if (!this.released && this.sound && clip) {
                this.sound.clip = clip;
            }
        });
    }

    /** PageLayer 内保留导航。独立历史窗口和模态战场使用整个安全区。 */
    private underPage(): boolean {
        for (let parent = this.node.parent; parent; parent = parent.parent) {
            if (parent.name === "PageLayer") {
                return true;
            }
            if (parent.name === "WindowLayer") {
                return false;
            }
        }
        return false;
    }

    /** 页面首次打开时模板可早于宿主入树，首帧再核对一次导航占位。 */
    protected start(): void {
        if (!this.released) {
            this.syncDock();
            this.resize();
        }
    }

    private syncDock(): void {
        const dock = this.underPage();
        if (dock !== this.withDock) {
            this.withDock = dock;
            GlobalEvent.instance.emit(ComicBattleEvent.Visible, { owner: this, visible: dock });
        }
    }

    private resize(): void {
        const { width, height } = ViewportLayoutUtils.readVisibleBox();
        const scale = Math.min(width / 750, height / 1334);
        const dock = this.withDock ? 132 : 0;
        const ratio = Math.min(1, (height - dock) / (1334 * scale));
        this.field.setScale(ratio, ratio, 1);
        this.field.setPosition(0, dock / (2 * scale));
    }

    /** 复用宿主已选的章节、竞技场或玩法地图，独立历史页采用兜底战场。 */
    private background(): void {
        this.backdrop = this.node.getChildByPath("Battle_BG/Backdrop")!.getComponent(Sprite)!;
        this.source = this.mapSource();
        this.refreshMap();
    }

    /** Creator 仅编辑器发出换帧事件。挑战图可在挂载后才到达，借用宿主旧图期间独立持有一份引用。 */
    private refreshMap(): void {
        const frame = this.source?.spriteFrame ?? this.backdrop.spriteFrame;
        if (!frame?.isValid || this.mapFrame === frame) {
            return;
        }
        const previous = this.mapFrame;
        frame.addRef();
        this.mapFrame = frame;
        this.backdrop.spriteFrame = frame;
        const { width, height } = frame.originalSize;
        const k = Math.max(750 / width, 1720 / height);
        this.backdrop.getComponent(UITransform)!.setContentSize(width * k, height * k);
        previous?.decRef();
    }

    private releaseMap(): void {
        this.source = null;
        this.mapFrame?.decRef();
        this.mapFrame = undefined;
    }

    private mapSource(): Sprite | null {
        for (let parent = this.node.parent; parent && parent.name !== "PageHost"; parent = parent.parent) {
            for (const name of ["BattleBackground", "PalaceBackground", "ReplayBackground", "PlunderMap", "ArenaMap", "BattleMap"]) {
                const map = parent.getChildByName(name);
                if (map?.active) {
                    return map.getComponent(Sprite);
                }
            }
        }
        return null;
    }

    private hud(): void {
        const hud = this.field.getChildByName("HUD_&_Controls_Top")!;
        const header = hud.getChildByName("HUD_Top")!;
        const { names, units } = this.report;
        const { formation, title } = this.options;
        const team = typeof formation === "function" ? formation(names) : formation;
        header.getChildByPath("Round/Title")!.getComponent(Label)!.string = title;
        this.round = header.getChildByPath("Round/Count")!.getComponent(Label)!;
        header.getChildByPath("AllyName/Name")!.getComponent(Label)!.string = names.attacker || team || GlobalI18n.instance.t("battle.replayMainLineup");
        const defender = units.find(unit => unit.unitId === this.boss) ?? units.find(unit => unit.faction === 2);
        const enemy = defender && HeroCatalog.find(defender.templateId);
        header.getChildByPath("EnemyName/Name")!.getComponent(Label)!.string = this.defenderName(enemy?.name);
        for (const faction of [1, 2]) {
            const first = faction === 2 ? defender : units.find(unit => unit.faction === faction);
            const icon = first && HeroCatalog.find(first.templateId)?.icon;
            const head = header.getChildByPath((faction === 1 ? "Ally" : "Enemy") + "Portrait/Circle/Head")!;
            const fashion = first?.fashionId ? first.portraitIconId || first.fashionId : undefined;
            GlobalRes.setSprite(head, HeroPortraitDisplayUtils.faces(fashion, icon));
        }
        this.goddessBadges(header);
        const controls = hud.getChildByName("Bottom_Controls")!;
        const speed = controls.getChildByName("BtnSpeed")!;
        const skip = controls.getChildByName("BtnSkip")!;
        this.speedText = speed.getChildByName("Text")!.getComponent(Label)!;
        this.speedText.string = this.speed + "X";
        skip.getChildByName("Text")!.getComponent(Label)!.string = GlobalI18n.instance.t("battle.comicSkip");
        speed.on(Node.EventType.TOUCH_END, this.toggleSpeed, this);
        skip.on(Node.EventType.TOUCH_END, () => this.finish(true));
    }

    /** 普通场只画冻结徽章。无穿戴时连容器也不创建，公会战由实际技能驱动。 */
    private goddessBadges(header: Node): void {
        if (this.report.scenario.startsWith("guild-war:")) {
            return;
        }
        for (const { faction, goddess } of this.report.goddesses ?? []) {
            if (goddess.fashionId) {
                this.effects.goddessBadge(header, faction, goddess);
            }
        }
    }

    /** 按实际剩余施法预热，资源随本次舞台解绑。 */
    private warmGoddessCasts(): void {
        if (!this.report.scenario.startsWith("guild-war:")) {
            return;
        }
        const stems = new Set<string>();
        for (const cast of this.plan.casts.values()) {
            if (cast.action === "goddess" && cast.release > this.time) {
                const unit = this.report.goddesses.find(row => row.unitId === cast.source)!;
                stems.add("jiban");
                stems.add(GoddessPresentationUtils.frozenStem(unit.goddess));
            }
        }
        if (stems.size && BattleSpineService.instance.runtimeReady()) {
            stems.forEach(stem => ResourceAssetsUtils.loadForNode(this.node, "spine/" + stem, "SkeletonData", () => {}));
        }
    }

    /** 只重译配置敌方名。玩家昵称、掠夺与公会战冻结名称始终按原报展示。 */
    private defenderName(heroName?: string): string {
        const { scenario, names } = this.report;
        const config = ProjectConfigStore.instance;
        const language = (key: number) => config.getConfig(GlobalConfig.Language, key)?.value;
        const fallback = names.defender || heroName || this.options.title;
        const chapter = /^chapter:lineup:([0-9]+)$/.exec(scenario);
        if (chapter) {
            return BattleStatisticsUtils.chapterOpponent(Number(chapter[1]), fallback);
        }
        const robot = /^arena:([0-9]+)$/.exec(scenario);
        if (robot) {
            return language(970000000 + Number(robot[1])) || fallback;
        }
        if (this.options.defenderKey) {
            return language(this.options.defenderKey) || fallback;
        }
        return this.pvp ? fallback : heroName || fallback;
    }

    private toggleSpeed(): void {
        if (!this.done) {
            this.speed = this.speed === 1 ? 2 : 1;
            this.speedText.string = this.speed + "X";
            this.cards.forEach(card => card.setSpeed(this.speed));
            this.options.playback?.onSpeed?.(this.speed);
        }
    }

    /** 每帧用逻辑毫秒提交连续步骤，Spine 早到的首段命中也只推进本次施法。 */
    protected update(dt: number): void {
        if (this.done || !this.state || this.options.stale()) {
            return;
        }
        try {
            this.refreshMap();
            const delta = dt * 1000 * this.speed;
            const before = this.time;
            this.time += delta;
            for (const cast of this.active.values()) {
                if (cast.action === "skill1" && before < cast.start + 250 && this.time >= cast.start + 250) {
                    this.speak(cast.source, "skill1");
                }
            }
            this.audio?.update(delta);
            this.cards.forEach(card => card.update(delta / 1000));
            const { steps } = this.report;
            const previous = this.stepIndex;
            while (this.stepIndex < steps.length) {
                const due = this.plan.times[this.stepIndex];
                const hit = this.group && this.impact.has(this.group.id) && due === this.group.hit;
                if (!hit && due > this.time) {
                    break;
                }
                const i = this.stepIndex++;
                const cast = this.plan.casts.get(i);
                if (cast) {
                    this.cast(cast, false);
                }
                this.consume(steps[i]);
            }
            if (previous !== this.stepIndex) {
                this.paint(false);
            }
            this.options.playback?.onStepIndex?.(this.stepIndex, this.time);
            this.layers();
            this.updateDragon(before);
            this.effects.update(this.time, delta);
            if (this.time >= this.plan.duration) {
                this.finish(false);
            }
        } catch (error) {
            this.done = true;
            this.options.fail(error);
            this.release();
        }
    }

    /** 施法音只跨过吐息时间点时消费，恢复时不重放已过的飞入音与吐息。 */
    private updateDragon(before: number): void {
        const actor = this.dragon;
        if (!actor) {
            return;
        }
        const { start, hit, release, id } = actor.cast;
        if (this.time >= release) {
            actor.dispose();
            this.dragon = undefined;
            return;
        }
        // 飞入前 200 ms 是骨架的屏外空段。首个逻辑刻度可能已由后台提交。
        if (before < hit && this.time >= hit) {
            this.audio?.dragon(this.report.steps[id].configId);
        } else if (before < start + 200 && this.time >= start + 200) {
            this.audio?.dragon();
        }
        actor.update(this.time);
    }

    private cast(cast: ComicCast, restore: boolean): void {
        this.group = cast;
        const title = cast.nameKey ? ProjectConfigStore.instance.getConfig(GlobalConfig.Language, cast.nameKey)?.value : "";
        if (cast.action === "goddess") {
            const unit = this.report.goddesses.find(row => row.unitId === cast.source)!;
            this.effects.goddessCast(cast, unit, title ?? "");
            return;
        }
        if (cast.action === "dragon") {
            const dragon = this.report.dragons!.find(row => row.unitId === cast.source)!;
            const step = this.report.steps[cast.id];
            this.dragon?.dispose();
            this.dragon = new ComicDragonActor(this.field, dragon, cast, step, this.units.get(step.targetId)?.root);
            this.effects.cast(cast, this.dragon.root, title ?? "");
            return;
        }
        const card = this.units.get(cast.source);
        if (!card) {
            return;
        }
        this.active.set(cast.id, cast);
        this.effects.cast(cast, card.root, title ?? "");
        card.cast(cast.action, cast.id, segment => {
            if (segment === 1 && this.group === cast && !this.released) {
                this.impact.add(cast.id);
            }
        }, (cast.release - cast.start) / 1000);
        if (restore) {
            card.update((this.time - cast.start) / 1000);
        }
    }

    private speak(id: number, action: "skill1" | "damaged"): void {
        const unit = this.report.units.find(row => row.unitId === id);
        if (unit && (unit.faction === 1 || this.pvp || this.boss === id || this.elite === id)) {
            this.audio?.speak(unit.templateId, action);
        }
    }

    private consume(step: BattleReplayStep): void {
        if (step.kind === "presentation") {
            this.audio?.play(step.configId);
        }
        for (const id of this.state.apply(step)) {
            const actor = this.units.get(id);
            if (actor) {
                this.effects.flash(actor.root, this.time);
                this.speak(id, "damaged");
            }
        }
        if (step.kind === "skill.end") {
            if (this.group) {
                this.impact.delete(this.group.id);
            }
            this.group = undefined;
        }
        if (step.kind === "helper-enter") {
            this.paint(true);
        }
        const target = this.units.get(step.targetId);
        if (target && this.dragon?.cast === this.group && this.dragon?.cast.source === step.sourceId
            && ["damage", "recovery", "revival", "buff.upsert"].includes(step.kind)) {
            this.dragon.impact(target.root, this.time);
        }
        if (target && step.reportedHpChange !== null) {
            if (step.kind === "damage") {
                target.hit();
                if (this.sound?.clip && !this.sound.playing) {
                    AudioPreferences.playEffect(this.sound);
                }
            }
            this.effects.hit(target.root, this.time, step.reportedHpChange, !!step.activeSkillDamage);
        }
    }

    /** 死亡与助战接管始终复用同一槽位。战损、上限和 Buff 实例由事件历史恢复。 */
    private paint(immediate: boolean): void {
        const step = this.report.steps[this.stepIndex - 1];
        const round = step?.round || 1;
        this.round.string = GlobalI18n.instance.t("battle.roundCounter", round, this.report.maxRounds);
        this.ready.clear();
        for (const cast of this.plan.casts.values()) {
            if (cast.id >= this.stepIndex && cast.action === "skill1" && this.report.steps[cast.id].round === round) {
                this.ready.add(cast.source);
            }
        }
        this.units.clear();
        for (const cell of ComicBattleSlotUtils.replay(this.report, this.stepIndex)) {
            const card = this.cards.get(cell.id)!;
            const id = cell.unit?.unitId;
            if (id !== undefined) {
                this.units.set(id, card);
            }
            const buffs = Array.from(this.state.buffs.get(id!)?.values() ?? []);
            buffs.sort((a, b) => (this.weights.get(b) ?? 0) - (this.weights.get(a) ?? 0));
            card.render(cell, {
                pvp: this.pvp, boss: id === this.boss, elite: id === this.elite, ready: this.ready.has(id!),
                maxHp: this.state.maxHp.get(id!) ?? 1, hp: this.state.hp.get(id!) ?? 0,
                damaged: this.state.damaged.has(id!), buffs,
            }, immediate);
        }
    }

    /** 各层共用同一原点。退场与下一施法重叠时先算目标，再由施法者覆盖目标优先级。 */
    private layers(): void {
        const raised = new Map<Node, Node>();
        for (const [id, cast] of this.active) {
            if (this.time >= cast.release + 300) {
                this.active.delete(id);
            } else if (cast.action === "skill1" && this.time >= cast.hit && this.time < cast.hit + 800) {
                for (const target of cast.targets) {
                    const card = this.units.get(target);
                    if (card) {
                        raised.set(card.root, this.field.getChildByName("Target_Highlight_Layer")!);
                    }
                }
            }
        }
        for (const cast of this.active.values()) {
            if (cast.action === "skill1" || cast.action === "skill3") {
                const actor = this.units.get(cast.source);
                if (actor) {
                    raised.set(actor.root, this.field.getChildByName("Active_Caster_Breakout")!);
                }
            }
        }
        for (const [card, home] of this.home) {
            const node = card.root;
            const parent = raised.get(node) ?? home;
            if (node.parent !== parent) {
                card.setRaised(parent !== home);
                node.parent = parent;
            }
        }
    }

    /** 跳过交给原玩法幂等结算。历史战报跳过与自然播完都只回原界面。 */
    private finish(skip: boolean): void {
        if (this.done || this.options.stale()) {
            return;
        }
        this.done = true;
        this.dragon?.dispose();
        this.dragon = undefined;
        this.sound?.stop();
        this.audio?.stop();
        if (skip && this.options.playback?.onSkip) {
            this.options.playback.onSkip();
        } else {
            void this.options.complete(this.report.outcome === "ATTACKER_WIN").catch(this.options.fail);
        }
    }

    private release(): void {
        if (!this.released) {
            this.cleanup();
            this.node.active = false;
            this.node.destroy();
        }
    }

    protected onDestroy(): void {
        this.cleanup();
    }

    /** 换号、关闭、宿主被销毁三条路径合流，清理不回调结算。 */
    private cleanup(): void {
        if (this.released) {
            return;
        }
        this.released = this.done = true;
        this.unbind?.();
        this.releaseMap();
        this.dragon?.dispose();
        this.dragon = undefined;
        this.sound?.stop();
        this.audio?.stop();
        this.cards.forEach(card => card.dispose());
        if (this.withDock) {
            GlobalEvent.instance.emit(ComicBattleEvent.Visible, { owner: this, visible: false });
        }
    }
}
