/** 漫画卡槽的角色显示。ComicBattleCardSlot 持有实例并负责破框与局部顿帧。
 * 角色独占本格的图像、轨道和命中闸门，命中只通知演出，数值始终由战报决定。
 */
import { assetManager, Color, director, Director, Node, sp, Sprite, SpriteFrame, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { HeroPortraitUtils } from "../../hero/utils/HeroPortraitUtils";
import type { BattleReplayUnitData } from "../data/BattleUtilityData";
import { ComicAction, ComicBattleTimelineUtils } from "../utils/ComicBattleTimelineUtils";
import { BattleSpineService } from "./BattleSpineService";

type RoleAction = ComicAction | "idle" | "hit";

interface RoleCast {
    readonly id: string | number;
    readonly notify: (segment: number) => void;
    readonly eventTimes: Map<number, number>;
    readonly fallback: number;
}

/** 演出秒数仅用于立绘动作回正、可选动作缺失和无事件保底。原生轨道由完成回调收尾。 */
const duration = { idle: Infinity, hit: 0.35, attack: 0.65, skill1: 2, skill3: 1.4 };


export class ComicRoleActor {
    private static readonly pending = new Map<ComicRoleActor, sp.SkeletonData>();
    private static readonly warm = new WeakSet<sp.SkeletonData>();

    private readonly assets = ResourceAssetsUtils.createAssetScope();
    private readonly consumed = new Map<string | number, Set<number>>();
    private skeleton: sp.Skeleton | null = null;
    private actorId: number;
    private image: Sprite | null = null;
    private damagedSkin = false;
    private damaged = false;
    private gray = false;
    private disposed = false;
    private speed = 1;
    private action: Exclude<RoleAction, "passive"> = "idle";
    private current: RoleCast | null = null;
    private elapsed = 0;
    private idleTime = 0;
    private sampledTime = 0;
    private track: sp.spine.TrackEntry | null = null;
    private slots: sp.spine.Slot[] = [];

    /** 登录阶段已加载 spine 包。先查包索引，缺少新标准骨架时不发缺失资源请求。 */
    public constructor(private readonly host: Node, private readonly unit: BattleReplayUnitData, private readonly order = 0) {
        host.once(Node.EventType.NODE_DESTROYED, this.dispose, this);
        this.actorId = unit.fashionId || unit.templateId;
        void this.mount();
    }

    public get usesSpine(): boolean {
        return this.skeleton !== null;
    }

    /** 主动攻击持有当前轨道，被动仅在战报时点反馈，不覆盖在播轨道。 */
    public play(action: RoleAction, castId: string | number, onHit?: (segment: number) => void): void {
        if (this.disposed) {
            return;
        }
        if (action === "passive") {
            if (onHit) {
                this.consume({ id: castId, notify: onHit, eventTimes: new Map(), fallback: 0 }, 1);
            }
            return;
        }
        this.current = action !== "idle" && action !== "hit" && onHit
            ? { id: castId, notify: onHit, eventTimes: new Map(), fallback: ComicBattleTimelineUtils.timing(action, false).hit / 1000 }
            : null;
        this.action = action;
        this.elapsed = 0;
        this.sampledTime = 0;
        this.idleTime = 0;
        this.animate();
    }

    /** 接收真实秒。近端和非待机轨道交由引擎实时更新，远端待机累积真实秒按 30 Hz 提交。 */
    public update(dt: number): void {
        if (this.disposed || this.speed === 0) {
            return;
        }
        const seconds = dt * this.speed;
        this.elapsed += seconds;
        const cast = this.current;
        // Creator 的 Spine 在组件 update 后才求值并派发事件。只在已求值的轨道越过命中点后补缺。
        if (cast && !this.consumed.get(cast.id)?.has(1) && (this.track?.trackTime ?? this.elapsed) >= cast.fallback) {
            this.consume(cast, 1);
        }
        if (!this.track && this.elapsed >= duration[this.action]) {
            this.play("idle", 0);
        }
        if (this.action !== "idle") {
            return;
        }
        if (this.image) {
            this.idleTime = (this.idleTime + seconds) % 2.2;
            this.image.node.setScale(1, 1 + 0.01 * (1 - Math.cos(this.idleTime * Math.PI / 1.1)), 1);
        }
        const skeleton = this.skeleton;
        if (skeleton && this.unit.faction === 2) {
            // 保留不足一拍的相位，实际提交两次采样间的全部时间，低帧时不补跑多次。
            this.idleTime += dt;
            this.sampledTime += dt;
            const ticks = Math.floor(this.idleTime * 30 + 1e-6);
            if (ticks > 0) {
                this.idleTime -= ticks / 30;
                skeleton.paused = false;
                skeleton.updateAnimation(this.sampledTime);
                skeleton.paused = true;
                this.sampledTime = 0;
            }
        }
    }

    /** 0 为单卡受击暂停。骨骼使用真实秒与 timeScale，保底时钟仅在 update 中缩放一次。 */
    public setSpeed(speed: number): void {
        this.speed = speed;
        if (this.skeleton) {
            this.skeleton.timeScale = speed;
            this.skeleton.paused = speed === 0 || (this.action === "idle" && this.unit.faction === 2);
        }
    }

    /** 不可逆换肤只重置插槽。坐标、缩放、轨道时间及事件监听保持原样。 */
    public setDamaged(): void {
        if (this.damaged || this.disposed) {
            return;
        }
        this.damaged = true;
        if (this.skeleton && this.damagedSkin) {
            this.applyDamageSkin(this.skeleton);
        } else {
            this.paint();
        }
    }

    /** 恢复插槽初始附件会抹掉当帧眨眼与闭眼透明度，顿帧时原样保留，禁止二次求值。 */
    private applyDamageSkin(view: sp.Skeleton): void {
        const opacity = this.slots.map(slot => slot.color.a);
        view.setSkin("damaged");
        view.setSlotsToSetupPose();
        this.slots.forEach((slot, i) => { slot.color.a = opacity[i]; });
    }

    /** 阵亡独立处理，复活时回到当前战损外观。 */
    public setGrayscale(enabled: boolean): void {
        this.gray = enabled;
        this.paint();
    }

    /** 关闭或换人时先失效旧回调，再释放本格创建的节点与资源引用。 */
    public dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.host.off(Node.EventType.NODE_DESTROYED, this.dispose, this);
        this.dequeue();
        this.current = null;
        this.track = null;
        this.slots = [];
        this.consumed.clear();
        const node = this.skeleton?.node ?? this.image?.node;
        this.skeleton = null;
        this.image = null;
        if (node?.isValid) {
            node.active = false;
            node.destroy();
        }
        this.assets.dispose();
    }

    /** 仅查二代漫画演员目录。战报冻结皮肤缺专属演员时再查模板，旧展示骨骼不进战损轨。 */
    private async mount(): Promise<void> {
        const path = GameAssetPathUtils.comicRole(this.actorId);
        const address = ResourceAssetsUtils.address(path, "SkeletonData");
        const bundle = assetManager.getBundle(address.bundle);
        if (bundle?.getInfoWithPath?.(address.loadPath, sp.SkeletonData) && BattleSpineService.instance.runtimeReady()) {
            try {
                const data = await this.assets.loadPath(path, "SkeletonData");
                if (this.disposed || !this.host.isValid) {
                    return;
                }
                this.schedule(data);
                return;
            } catch (error) {
                if (this.disposed || !this.host.isValid) {
                    return;
                }
                this.warn(path, error);
            }
        }
        await this.fallback();
    }

    /** 查无资源或挂载失败时只回退一级，同一格不会重复冷解析相同演员。 */
    private fallback(): Promise<void> {
        if (this.actorId !== this.unit.templateId) {
            this.actorId = this.unit.templateId;
            return this.mount();
        }
        return this.portrait();
    }

    /** 只标记已解析的数据对象。释放后重新加载的同名资源仍须占用冷解析预算。 */
    private schedule(data: sp.SkeletonData): void {
        if (ComicRoleActor.warm.has(data)) {
            this.bind(data);
            return;
        }
        if (!ComicRoleActor.pending.size) {
            director.on(Director.EVENT_BEFORE_UPDATE, ComicRoleActor.drain);
        }
        ComicRoleActor.pending.set(this, data);
    }

    /** 所有战场合计每帧只选一份冷数据。同一模板只解析一次，正在出手的角色优先。 */
    private static drain(): void {
        const pending = ComicRoleActor.pending;
        let selected: ComicRoleActor | undefined;
        for (const actor of pending.keys()) {
            if (!selected || actor.priority < selected.priority) {
                selected = actor;
            }
        }
        if (!selected) {
            return;
        }
        const data = pending.get(selected)!;
        selected.dequeue();
        selected.bind(data);
        if (ComicRoleActor.warm.has(data)) {
            for (const [actor, item] of pending) {
                if (item === data) {
                    actor.dequeue();
                    actor.bind(item);
                }
            }
        }
    }

    private get priority(): number {
        return this.current ? -1 : this.order;
    }

    /** 最后一个角色离队时同步移除帧监听，暂停或换号均不留待执行任务。 */
    private dequeue(): void {
        if (ComicRoleActor.pending.delete(this) && !ComicRoleActor.pending.size) {
            director.off(Director.EVENT_BEFORE_UPDATE, ComicRoleActor.drain);
        }
    }

    /** 加载后的下一帧仍可能已切页。解析失败隔离在当前角色，其他角色继续按帧处理。 */
    private bind(data: sp.SkeletonData): void {
        if (this.disposed || !this.host.isValid) {
            return;
        }
        try {
            this.attach(data);
            ComicRoleActor.warm.add(data);
        } catch (error) {
            this.skeleton?.node.destroy();
            this.skeleton = null;
            this.warn(GameAssetPathUtils.comicRole(this.actorId), error);
            void this.fallback();
        }
    }

    /** 在首帧渲染前确立 idle 基准。挂点骨已含父骨变换，读取一次相对 root 的位移即可。 */
    private attach(data: sp.SkeletonData): void {
        const runtime = data.getRuntimeData(true);
        if (!runtime || (runtime.version && runtime.version !== "3.8.99")) {
            throw new Error("需要 Spine 3.8.99");
        }
        const view = this.child("Role_Spine").addComponent(sp.Skeleton);
        this.skeleton = view;
        view.setAnimationCacheMode(sp.Skeleton.AnimationCacheMode.REALTIME);
        view.premultipliedAlpha = false;
        view.skeletonData = data;
        if (runtime.findSkin("normal")) {
            view.setSkin("normal");
            view.setSlotsToSetupPose();
        }
        this.damagedSkin = !!runtime.findSkin("damaged");
        if (!view.findAnimation("idle")) {
            throw new Error("缺少 idle");
        }
        view.setAnimation(0, "idle", true);
        const focus = view.findBone("anchor_focus");
        const root = view.findBone("root");
        if (!focus || !root || focus.worldY <= root.worldY) {
            throw new Error("缺少有效的 anchor_focus 或 root");
        }
        const x = focus.worldX - root.worldX;
        const y = focus.worldY - root.worldY;
        this.slots = root.skeleton.slots;
        // 标准 750px 角色在 226×248 卡槽内取半身构图。胸口固定在格心，底部由卡槽裁切。
        const scale = 261 / y;
        view.node.setScale(scale, scale, 1);
        view.node.setPosition(-x * scale, -y * scale, 0);
        if (this.damaged && this.damagedSkin) {
            this.applyDamageSkin(view);
        }
        this.paint();
        this.setSpeed(this.speed);
        if (this.action !== "idle") {
            this.animate();
        }
    }

    /** 原生轨道只响应本次施法。未填段序时，以同一轨道上的事件时间归并重复通知。 */
    private animate(): void {
        const view = this.skeleton;
        this.track = null;
        if (!view) {
            return;
        }
        this.setSpeed(this.speed);
        const name = this.action;
        if (!view.findAnimation(name)) {
            view.setAnimation(0, "idle", true);
            return;
        }
        const track = view.setAnimation(0, name, name === "idle");
        if (!track || name === "idle") {
            return;
        }
        this.track = track;
        const cast = this.current;
        if (this.elapsed > 0) {
            track.trackTime = this.elapsed;
        }
        if (cast) {
            view.setTrackEventListener(track, (_, event: sp.spine.Event) => {
                if (cast !== this.current || event.data.name !== "hit") {
                    return;
                }
                const segment = event.intValue > 0 ? event.intValue
                    : cast.eventTimes.get(event.time) ?? cast.eventTimes.size + 1;
                cast.eventTimes.set(event.time, segment);
                this.consume(cast, segment);
            });
        }
        view.setTrackCompleteListener(track, () => {
            if (this.track === track) {
                this.play("idle", 0);
            }
        });
    }

    /** 先登记后通知，原生事件、回退秒点、回调重入共用施法 ID 与段号。 */
    private consume(cast: RoleCast, segment: number): void {
        const seen = this.consumed.get(cast.id) ?? new Set<number>();
        if (seen.has(segment)) {
            return;
        }
        seen.add(segment);
        this.consumed.set(cast.id, seen);
        cast.notify(segment);
    }

    /** 穿戴时优先还原冻结头像。无皮肤或旧战报沿用星段立绘，最终保留模板和公共默认头像。 */
    private async portrait(): Promise<void> {
        const unit = this.unit;
        const art = HeroPortraitUtils.find(unit.templateId, unit.star ?? 1);
        const fallback = GameAssetPathUtils.heroAsset("spr-default");
        const icon = GameAssetPathUtils.heroAsset(String(unit.templateId < 10000000 ? unit.templateId : unit.templateId + 10000000));
        const frozen = unit.portraitIconId ? GameAssetPathUtils.portrait(unit.portraitIconId) : null;
        const priority = unit.fashionId ? [frozen, art?.path] : [art?.path, frozen];
        for (const path of new Set([...priority, icon, fallback])) {
            if (!path) {
                continue;
            }
            const descriptor = ResourceAssetsUtils.sprite(path);
            const bundle = assetManager.getBundle(descriptor.bundle);
            if (bundle?.getInfoWithPath && !bundle.getInfoWithPath(descriptor.loadPath, SpriteFrame)) {
                continue;
            }
            try {
                const frame = await this.assets.load(descriptor);
                if (this.disposed || !this.host.isValid) {
                    return;
                }
                const node = this.child("Role_Portrait");
                this.image = node.addComponent(Sprite);
                this.image.sizeMode = Sprite.SizeMode.CUSTOM;
                this.image.spriteFrame = frame;
                const full = art && path === art.path;
                const width = full ? art.width : 1;
                const height = full ? art.height : 1;
                const scale = full ? Math.min(286 / width, 330 / height) : 218;
                node.getComponent(UITransform)!.setContentSize(width * scale, height * scale);
                node.setPosition(0, full ? 124 - height * scale / 2 : 4, 0);
                this.paint();
                return;
            } catch (error) {
                if (this.disposed || !this.host.isValid) {
                    return;
                }
                this.warn(path, error);
            }
        }
    }

    /** 缺少双皮时用暖红受创色，头像与原画沿用同一锚点。 */
    private paint(): void {
        const image = this.image;
        const view = this.skeleton;
        const color = this.damaged && (!view || !this.damagedSkin)
            ? new Color(255, 145, 143) : new Color(255, 255, 255);
        if (image) {
            image.color = color;
            image.grayscale = this.gray;
        }
        if (view) {
            view.color = this.gray ? new Color(98, 98, 98) : color;
        }
    }

    private child(name: string): Node {
        const node = new Node(name);
        node.layer = this.host.layer;
        node.parent = this.host;
        node.addComponent(UITransform);
        return node;
    }

    private warn(path: string, error: unknown): void {
        GlobalLog.shared.warnOnce("MODULE", "ComicRoleActor", path, "角色资源加载失败，尝试回退 " + path + " " + String(error));
    }
}
