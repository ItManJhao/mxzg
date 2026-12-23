/**
 * 战斗和加载层的动态 spine。
 * 原骨架由节点资源作用域持有，转换副本随最后使用节点销毁；加载失败或取消会结束调用方等待。
 * 英雄槽没有请求的动作时留在 stand / idle；攻击、技能和受击完整播放后按旧版自动回待机。
 * effect 模式给 batch2 命名特效：按名字播，没有这个动作就跳过，不拆站场。
 * 这些套是 Spine 3.7.94。播之前在内存里收成 spine-3.8 能读的皮和曲线，不改磁盘上的 json。
 * Creator 3.8.8 仍可能加载失败，失败只回调，攻击照旧。不播 bisha。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { ISpineActor, NamedSpinePlayData, SpineMountOptions } from "../data/BattleViewData";
import { EffectAsset, Material, Node, sp, sys } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { TrackedTimers } from "../../../kernel/framework/TrackedTimers";
import { SpineJsonUtils } from "../../../kernel/framework/assets/SpineJsonUtils";
import { GlobalUiUtils } from "../../../kernel/framework/ui/GlobalUiUtils";
import type { BattleAnimationClip } from "../data/BattleAnimationData";
/** 挂机行走中应固定身体根位移的旧动作名；不影响攻击、技能和待机。 */
const PLANTED_CLIPS = ["run", "walk", "run2"];
/** 旧资源可能使用的身体根骨骼名，仅移除上述行走动作的translate轨道。 */
const PLANTED_BONES = ["root", "root_1", "bone"];
/** 挂机行走修正需要的骨骼轨道子集；不替代完整Spine资源类型。 */
interface SpineLocomotionAnimation {
    /** 骨骼名到位移轨道；未定义时表示该动作不修改身体位移。 */
    bones?: {
        [name: string]: {
            translate?: unknown;
        };
    };
}
/** 同一运行骨架及可选旧预乘材质共用原有拥有者集合，最后节点释放后一起销毁。 */
interface RuntimeSpinePack {
    /** 原3.7数据转换副本，不修改源SkeletonData。 */
    data: sp.SkeletonData;
    /** 仍使用该副本的节点，最后一个销毁时释放data和material。 */
    owners: Set<Node>;
    /** 显式旧PNG预乘效果的材质；null表示沿现有默认材质，不影响其他英雄或特效。 */
    material: Material | null;
}
/** 战斗骨骼显示服务：唯一实例维护转换后骨架与使用节点的资源归属，动作工厂返回独立控制器，最后使用节点销毁时释放副本。 */
export class BattleSpineService {
    /** 当前资源服务唯一实例，统一持有节点、请求及清理状态。 */
    public static readonly instance = new BattleSpineService();
    /** 由唯一实例承担本模块状态，不从页面重复创建。 */
    private constructor() { }

    /** 骨架资源键到运行副本及使用节点；最后使用节点销毁后释放副本。 */
    private readonly runtimePacks = new Map<string, RuntimeSpinePack>();
    /**
     * 固定运行副本中挂机跑/走动作的身体根位移，避免英雄浮离地砖。
     * 调用方传入可修改的内存副本；原资源、攻击及待机轨道保持原样。
     */
    private plantHangLocomotion(raw: unknown): unknown {
        if (!raw || typeof raw !== "object") {
            return raw;
        }
        const animations = (raw as {
            animations?: {
                [name: string]: SpineLocomotionAnimation;
            };
        }).animations;
        if (!animations) {
            return raw;
        }
        for (const clip of PLANTED_CLIPS) {
            const animation = animations[clip];
            if (!animation?.bones) {
                continue;
            }
            for (const name of PLANTED_BONES) {
                const bone = animation.bones[name];
                if (bone?.translate) {
                    delete bone.translate;
                }
            }
        }
        return raw;
    }

    /** Web 引擎未初始化时，连原始 SkeletonData 的销毁都依赖 wasmUtil，必须在加载前结束。 */
    private runtimeReady(): boolean {
        if (sys.isNative || sp.spine.wasmUtil) {
            return true;
        }
        GlobalLog.shared.warnOnce("MODULE", "BattleSpine", "runtime", "Spine 运行时未初始化，无法显示骨骼");
        return false;
    }

    /** 单节点特效沿原资源池加载；显式旧PNG预乘保持原slot混合，材质归同一运行副本，失败回调且不假成功。 */
    public mountNamedSpine(host: Node, stem: string, clip: string, play?: NamedSpinePlayData): void {
        if (!this.runtimeReady()) {
            play?.onFail?.();
            return;
        }
        const loop = !play || play.loop !== false;
        let loading = true;
        host.once(Node.EventType.NODE_DESTROYED, () => {
            if (!loading) {
                return;
            }
            loading = false;
            play?.onFail?.();
        });
        const fail = (): void => {
            if (!loading) {
                return;
            }
            loading = false;
            GlobalLog.shared.classified("MODULE", "warn", "BattleSpine", "named miss spine/" + stem + " clip=" + clip);
            if (play && play.onFail) {
                play.onFail();
            }
        };
        /** 原资源与可选shader均就绪才挂载，关页迟到不建材质或重新播放。 */
        const attach = (asset: sp.SkeletonData, legacyEffect?: EffectAsset): void => {
            if (!loading || !host.isValid) {
                return;
            }
            try {
                const view = host.getComponent(sp.Skeleton) || host.addComponent(sp.Skeleton);
                view.premultipliedAlpha = !!legacyEffect;
                view.skeletonData = BattleSpineService.instance.runtimeSpineData(host, stem, asset, legacyEffect);
                const skinned = view as sp.Skeleton & { setSkin?: (name: string) => void };
                if (typeof skinned.setSkin === "function") {
                    try {
                        skinned.setSkin("default");
                    } catch (_skinErr) {
                        /* no default skin */
                    }
                }
                arm(view);
                loading = false;
                play?.onReady?.();
            } catch (_err) {
                fail();
            }
        };
        const arm = (view: sp.Skeleton): void => {
            view.setAnimation(0, clip, loop);
            if (loop || !play || !play.onComplete) {
                return;
            }
            const done = play.onComplete;
            const listen = view as sp.Skeleton & {
                setCompleteListener?: (cb: (() => void) | null) => void;
            };
            if (typeof listen.setCompleteListener === "function") {
                listen.setCompleteListener(() => done());
            }
            else {
                const timer = TrackedTimers.timeout(() => { if (host.isValid) {
                    done();
                } }, 2400);
                host.once(Node.EventType.NODE_DESTROYED, () => TrackedTimers.clear(timer));
            }
        };
        try {
            ResourceAssetsUtils.loadForNode(host, "spine/" + stem, "SkeletonData", (err, asset) => {
                if (!host.isValid) {
                    return;
                }
                if (err || !asset) {
                    fail();
                    return;
                }
                if (!play?.legacyPmaTexture) {
                    attach(asset);
                    return;
                }
                ResourceAssetsUtils.loadForNode(host, GameAssetPathUtils.effectShader("legacy-spine-pma"), "EffectAsset", (effectError, effect) => {
                    if (effectError || !effect) {
                        fail();
                        return;
                    }
                    attach(asset, effect);
                });
            });
        }
        catch (_err) {
            fail();
        }
    }

    /** 挂载骨架并持有其播放状态；异步加载完成前暂存播放请求，节点销毁后丢弃结果。 */
    public mountBattleSpine(parent: Node, stem: string, onFail: () => void, options?: SpineMountOptions): ISpineActor {
        const effect = !!(options && options.effect);
        const node = GlobalUiUtils.uiNode("spine-" + stem);
        const accent = stem === "zhandoujijian" || stem === "battle-sword";
        const namedScale = VFX_SCALE[stem];
        const asked = options && typeof options.scale === "number" && options.scale > 0 ? options.scale : 0;
        const scale = effect ? (typeof namedScale === "number" ? namedScale : 0.4) : accent ? 0.16 : asked > 0 ? asked : 0.58;
        const face = options && options.face === -1 ? -1 : 1;
        node.setScale(scale * face, scale, 1);
        const seatY = options && typeof options.seatY === "number" ? options.seatY : effect || accent ? 0 : -36;
        GlobalUiUtils.place(node, parent, 0, seatY);
        let skel: sp.Skeleton | null = null;
        let dead = false;
        let loading = true;
        // 加载中的节点销毁也结束调用方等待，不能让战场打开Promise永远悬挂。
        node.once(Node.EventType.NODE_DESTROYED, () => {
            if (!loading || dead) {
                return;
            }
            loading = false;
            dead = true;
            onFail();
        });
        let pending: string | null = null;
        let pendingHero: BattleAnimationClip | null = null;
        let transformed = false;
        let exact: string | null = null;
        const fail = (): void => {
            if (dead) {
                return;
            }
            dead = true;
            GlobalLog.shared.classified("MODULE", "warn", "BattleSpine", "hero/vfx miss spine/" + stem);
            onFail();
        };
        const playNamed = (name: string, hero: boolean): void => {
            if (!skel || !node.isValid) {
                return;
            }
            const chosen = hero ? this.pickClip(skel, name as BattleAnimationClip, transformed) : this.pickNamed(skel, name);
            if (!chosen) {
                return;
            }
            const loop = chosen === "stand" || chosen === "stand_l" || chosen === "idle";
            try {
                skel.setAnimation(0, chosen, loop);
            }
            catch (err) {
                fail();
            }
        };
        /** 查询真实骨架的动作能力，供可选动作回退使用，不将缺少可选动作报告为加载错误。 */
        const hasGesture = (name: string): boolean => {
            if (!skel || !node.isValid) {
                return false;
            }
            try {
                return !!skel.findAnimation(name);
            }
            catch (_err) {
                return false;
            }
        };
        /** 精确播放必需动作；不存在时保留警告并返回 false。 */
        const playExact = (name: string): boolean => {
            if (!skel || !node.isValid) {
                return false;
            }
            let found = false;
            try {
                found = !!skel.findAnimation(name);
            }
            catch (err) {
                return false;
            }
            if (!found) {
                GlobalLog.shared.classified("MODULE", "warn", "BattleSpine", "clip miss spine/" + stem + " " + name);
                return false;
            }
            const loop = name === "run" || name === "walk" || name === "stand" || name === "idle";
            try {
                skel.setAnimation(0, name, loop);
                return true;
            }
            catch (err) {
                fail();
                return false;
            }
        };
        const play = (clip: BattleAnimationClip): void => {
            if (clip === "die") transformed = false;
            exact = null;
            pendingHero = clip;
            playNamed(clip, true);
        };
        const burst = (name: string): void => {
            pending = name;
            playNamed(name, false);
        };
        const gesture = (name: string): boolean => {
            if (transformed && name.startsWith("attack")) {
                // 欧西里斯默认骨架只有 attack2_l，投射段缺失的 attack_l 回到原攻击轨。
                if (hasGesture(name + "_l")) name += "_l";
                else if (!hasGesture(name)) name = "attack";
            }
            exact = name;
            pendingHero = null;
            if (!skel) {
                return true;
            }
            const played = playExact(name);
            if (!played) {
                exact = null;
            }
            return played;
        };
        /** 按当前形态选后续动作。过渡完成回待机时沿用新形态，重复清理不打断其他动作。 */
        const setTransformed = (active: boolean, animate = false): boolean => {
            if (!animate && active === transformed) return true;
            transformed = active;
            if (animate) return gesture(active ? "skill" : "skill_l");
            play("stand");
            return true;
        };
        if (!this.runtimeReady()) {
            loading = false;
            dead = true;
            onFail();
            return { node, stem, play, burst, gesture, hasGesture, setTransformed };
        }
        try {
            ResourceAssetsUtils.loadForNode(node, "spine/" + stem, "SkeletonData", (err, asset) => {
                if (!node.isValid) {
                    return;
                }
                loading = false;
                if (err || !asset) {
                    fail();
                    return;
                }
                try {
                    const view = node.addComponent(sp.Skeleton);
                    view.premultipliedAlpha = false;
                    view.skeletonData = BattleSpineService.instance.runtimeSpineData(node, stem, asset);
                    const skinned = view as sp.Skeleton & {
                        setSkin?: (name: string) => void;
                    };
                    if (typeof skinned.setSkin === "function") {
                        try {
                            skinned.setSkin("default");
                        }
                        catch (skinErr) {
                            /* 缺省皮仍可播站场和攻击 */
                        }
                    }
                    // 骨架挂上后再写朝向，避免缩放被组件清掉。
                    node.setScale(scale * face, scale, 1);
                    skel = view;
                    if (!effect) {
                        // 旧BattleHeroNode在Complete事件回待机，而不是等位移/战报整段结束才回待机。
                        view.setCompleteListener(entry => {
                            if (!node.isValid || !view.isValid) {
                                return;
                            }
                            const name = entry.animation?.name;
                            // WASM返回的TrackEntry包装对象可能不同，按当前轨道动作核对，不能比较JS引用。
                            if (view.getCurrent(0)?.animation?.name !== name) {
                                return;
                            }
                            if (name && ["attack", "attack2", "attack3", "hit", "skill",
                                "attack_l", "attack2_l", "attack3_l", "hit_l", "skill_l"].includes(name)) {
                                play("stand");
                            }
                        });
                        node.once(Node.EventType.NODE_DESTROYED, () => {
                            if (view.isValid) {
                                // 引擎支持null解除监听，当前声明未包含该有效清理参数。
                                view.setCompleteListener(null!);
                            }
                        });
                    }
                    if (effect) {
                        if (pending) {
                            burst(pending);
                        }
                        return;
                    }
                    const ready = options && options.onReady;
                    if (exact) {
                        if (playExact(exact)) {
                            if (ready && !dead) {
                                ready();
                            }
                            return;
                        }
                    }
                    const opening = pendingHero || OPENING[stem] || "stand";
                    if (!BattleSpineService.instance.pickClip(view, opening)) {
                        fail();
                    }
                    else {
                        play(opening);
                        if (ready && !dead) {
                            ready();
                        }
                    }
                }
                catch (loadErr) {
                    fail();
                }
            });
        }
        catch (err) {
            fail();
        }
        return { node, stem, play, burst, gesture, hasGesture, setTransformed };
    }

    /** 原wasm缓存按UUID区分3.8副本；显式旧PNG预乘再分开材质模式，最后原拥有者释放时一并销毁。 */
    private runtimeSpineData(owner: Node, stem: string, asset: sp.SkeletonData, legacyEffect?: EffectAsset): sp.SkeletonData {
        const key = (asset.uuid || stem) + (legacyEffect ? "#legacy-pma" : "");
        const keep = (entry: RuntimeSpinePack): sp.SkeletonData => {
            if (entry.material) {
                owner.getComponent(sp.Skeleton)!.customMaterial = entry.material;
            }
            if (!entry.owners.has(owner)) {
                entry.owners.add(owner);
                owner.once(Node.EventType.NODE_DESTROYED, () => {
                    entry.owners.delete(owner);
                    if (entry.owners.size === 0 && BattleSpineService.instance.runtimePacks.get(key) === entry) {
                        BattleSpineService.instance.runtimePacks.delete(key);
                        if (entry.material?.isValid) {
                            entry.material.destroy();
                        }
                        if (entry.data.isValid) {
                            entry.data.destroy();
                        }
                    }
                });
            }
            return entry.data;
        };
        const cached = BattleSpineService.instance.runtimePacks.get(key);
        if (cached) {
            return keep(cached);
        }
        let created: sp.SkeletonData | null = null;
        let material: Material | null = null;
        try {
            const src = asset as sp.SkeletonData & {
                skeletonJson?: unknown;
                _skeletonJson?: unknown;
                atlasText?: string;
                textures?: unknown;
                textureNames?: unknown;
                scale?: number;
                _uuid?: string;
            };
            const raw = src.skeletonJson || src._skeletonJson;
            if (!raw || !src.atlasText) {
                if (legacyEffect) {
                    throw new Error("旧PNG预乘特效缺少完整骨架与图集：" + stem);
                }
                if (raw) {
                    try {
                        (src as {
                            skeletonJson?: unknown;
                        }).skeletonJson = SpineJsonUtils.upgradeSpine37Json(raw);
                    }
                    catch (assignErr) {
                        /* 写不回去就仍用原套 */
                    }
                }
                return asset;
            }
            const copy = new sp.SkeletonData();
            created = copy;
            const dst = copy as sp.SkeletonData & {
                skeletonJson?: unknown;
                atlasText?: string;
                textures?: unknown;
                textureNames?: unknown;
                scale?: number;
                _uuid?: string;
            };
            const uuid = (src._uuid || stem) + "#38" + (legacyEffect ? ":legacy-pma" : "");
            dst._uuid = uuid;
            dst.atlasText = src.atlasText;
            dst.textures = src.textures;
            dst.textureNames = src.textureNames;
            if (typeof src.scale === "number") {
                dst.scale = src.scale;
            }
            dst._uuid = uuid;
            const upgraded = SpineJsonUtils.upgradeSpine37Json(raw);
            dst.skeletonJson = BattleSpineService.instance.plantHangLocomotion(upgraded === raw ? JSON.parse(JSON.stringify(upgraded)) : upgraded) as typeof copy.skeletonJson;
            if (legacyEffect) {
                material = new Material();
                material.initialize({ effectAsset: legacyEffect });
            }
            const entry: RuntimeSpinePack = { data: copy, owners: new Set<Node>(), material };
            BattleSpineService.instance.runtimePacks.set(key, entry);
            return keep(entry);
        }
        catch (err) {
            if (material?.isValid) {
                material.destroy();
            }
            if (created?.isValid) {
                created.destroy();
            }
            if (legacyEffect) {
                throw err;
            }
            return asset;
        }
    }

    /** 从骨架已存在的动作中选择请求动作及其允许的回退，全部缺失返回null。 */
    private pickClip(skel: sp.Skeleton, clip: BattleAnimationClip, transformed = false): string | null {
        const order = transformed ? [clip + "_l", clip] : [clip];
        if (clip === "hit") {
            order.push("stand");
            order.push("idle");
        }
        else if (clip === "attack" || clip === "die") {
            order.push("stand");
            order.push("idle");
        }
        else if (clip === "stand") {
            order.push("idle");
        }
        else {
            order.push("stand");
        }
        for (let i = 0; i < order.length; i++) {
            try {
                if (skel.findAnimation(order[i])) {
                    return order[i];
                }
            }
            catch (err) {
                return null;
            }
        }
        return null;
    }

    /** 优先选择指定动作，再按已核实的待机候选回退，缺失时返回null。 */
    private pickNamed(skel: sp.Skeleton, name: string): string | null {
        const order = [name, "stand", "idle", "act1", "act", "attack"];
        const seen: {
            [key: string]: boolean;
        } = {};
        for (let i = 0; i < order.length; i++) {
            const clip = order[i];
            if (seen[clip]) {
                continue;
            }
            seen[clip] = true;
            try {
                if (skel.findAnimation(clip)) {
                    return clip;
                }
            }
            catch (err) {
                return null;
            }
        }
        return null;
    }
}
/** 挂机站场骨架。比森林战斗的 0.58 小，对齐日服挂机小人。 */
export const HANG_ACTOR_SCALE = 0.36;
const OPENING: {
    [stem: string]: BattleAnimationClip;
} = {
    zhandoujijian: "idle",
};
/** 大图缩小，光柱这类小图放大。没写的用 0.4。 */
const VFX_SCALE: {
    [stem: string]: number;
} = {
    yanwu: 0.12,
    chaihong: 0.1,
    hytx: 0.18,
    zhihuanfazhen: 0.14,
    "Dragon-1": 0.3,
    "Dragon-2": 0.28,
    "Dragon-3": 0.26,
    "Dragon-4": 0.22,
    zadan: 0.48,
    zadan_tx: 0.55,
    heidong: 0.5,
    guangzhu: 1.4,
    act: 0.4,
};
