/** 漫画单卡视图。舞台提供冻结战报快照和游戏时间，卡槽只持有当前演员与局部演出。 */
import { Color, Graphics, Label, Node, Sprite, UIOpacity } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { BattleReplayUnitData } from "../data/BattleUtilityData";
import type { ComicBattleSlotData } from "../data/ComicBattleSlotData";
import { BattleAttackUtils } from "../utils/BattleAttackUtils";
import type { ComicAction } from "../utils/ComicBattleTimelineUtils";
import { ComicBattleCardSkin } from "./ComicBattleCardSkin";
import { ComicRoleActor } from "./ComicRoleActor";

interface CardState {
    readonly pvp: boolean;
    readonly boss?: boolean;
    readonly elite?: boolean;
    readonly ready?: boolean;
    readonly hp: number;
    readonly maxHp: number;
    readonly damaged: boolean;
    /** 舞台按展示权重排序后的全部配置 ID。 */
    readonly buffs: readonly number[];
}

interface CardLayers {
    readonly backs: Node;
    readonly surfaces: Node;
    readonly levels: Node;
}

interface BuffArt {
    readonly idx: number;
    readonly buff_icon: number;
    readonly effecttype: number;
}

/** 同一份表只建一次展示索引。换表时旧索引随旧表释放。 */
const iconTables = new WeakMap<object, Map<number, BuffArt>>();

export class ComicBattleCardSlot {
    private readonly skin: ComicBattleCardSkin;
    private readonly body: Node;
    private readonly layer: Node;
    private readonly background: Node;
    private readonly border: Node;
    private readonly level: Node;
    private raised = false;
    private shared = false;
    private special = false;
    private readonly normal: Node;
    private readonly actorHost: Node;
    private readonly breakout: Node;
    private readonly hud: Node;
    private readonly health: Sprite;
    private readonly buffGrid: Node;
    private readonly badge: Node;
    private readonly dead: Node;
    private readonly glow: Node;
    private readonly motes: Node;
    private readonly sweep: Node;
    private readonly lines: Node;
    private readonly flash: Node;
    private actor: ComicRoleActor | null = null;
    private unitId: number | null = null;
    private speed = 1;
    private idleScale = 1;
    private elapsed = 0;
    private deathTime = -1;
    private hitTime = -1;
    private motion: { action: ComicAction; elapsed: number; release: number } | null = null;
    private buffIds: readonly number[] = [];
    private damaged = false;
    private glowAlpha = 0;

    /** 普通卡共用三个同原点容器，角色仍在原行独立裁切。Boss 保持在常规网格最上方。 */
    public static createLayers(grid: Node): CardLayers {
        const layer = (name: string) => {
            const node = new Node(name);
            node.layer = grid.layer;
            node.setParent(grid);
            return node;
        };
        const backs = layer("CardBacks");
        backs.setSiblingIndex(0);
        const surfaces = layer("CardSurfaces");
        const levels = layer("CardLevels");
        grid.getChildByName("Boss")?.setSiblingIndex(-1);
        return { backs, surfaces, levels };
    }

    /** root 始终由舞台定位与提层，横震只移动卡内图层。 */
    public constructor(public readonly root: Node, private readonly layers?: CardLayers, private readonly first?: number) {
        this.skin = root.getComponent(ComicBattleCardSkin)!;
        this.body = root.getChildByName("Living_Card")!;
        this.layer = this.body.getChildByName("Slot_Mask_Group")!;
        this.normal = this.layer.getChildByName("Role_Clipped_Layer")!;
        this.actorHost = this.normal.getChildByName("Actor")!;
        this.breakout = this.body.getChildByName("Role_Breakout_BottomClip")!;
        this.breakout.setPosition(0, -ComicBattleCardSkin.CLIP_HALF_HEIGHT, 0);
        this.hud = this.body.getChildByName("Bottom_UI_Layer")!;
        this.health = this.hud.getChildByName("HP_Bar_Node")!.getChildByName("HP_Fill")!.getComponent(Sprite)!;
        this.buffGrid = this.hud.getChildByName("Buff_Grid_Layout")!;
        this.badge = this.hud.getChildByName("Badge_Boss_or_Elite")!;
        this.dead = root.getChildByName("Defeated_Frame")!;
        this.background = this.layer.getChildByName("Card_BG")!;
        this.border = this.body.getChildByName("Slot_Frame_Layer")!;
        this.glow = this.border.getChildByName("Ready_Glow")!;
        this.level = this.hud.getChildByName("Label_Level")!;
        // CHAR 将两侧描边也算入每个字符的步进，扣回这段间距，避免等级和 +N 提前缩字。
        for (const node of [this.level, this.buffGrid.getChildByName("Overflow")!]) {
            const label = node.getComponent(Label)!;
            label.cacheMode = Label.CacheMode.CHAR;
            label.spacingX = -Math.round(2 * label.outlineWidth);
        }
        // 随卡提层时底条、血条与属性标保持相邻，文字仍在徽章和状态图标下方。
        this.level.setSiblingIndex(3);
        this.motes = this.layer.getChildByName("SSR_Mote_Particles")!;
        this.sweep = this.layer.getChildByName("Card_Sweep_VFX")!;
        this.lines = this.layer.getChildByName("Speed_Lines")!;
        this.flash = this.body.getChildByName("Card_Hit_VFX_Anchor")!;
        this.drawVfx();
    }

    /** 断点恢复时 immediate 直接画灰框。助战换人清除旧演出，复活沿用本场战损。 */
    public render(cell: ComicBattleSlotData<BattleReplayUnitData>, state: CardState, immediate = false): void {
        const unit = cell.unit;
        if (!unit) {
            if (this.root.active) {
                this.dispose();
            }
            return;
        }
        if (unit.unitId !== this.unitId) {
            this.reset();
            this.root.active = true;
            this.unitId = unit.unitId;
            const boss = unit.faction === 2 && !state.pvp && !!state.boss;
            this.idleScale = boss ? 1.2 : 1;
            this.skin.paint(cell, state.pvp, boss, !!state.elite);
            this.special = boss || !!state.elite;
            // 常规底纹自带透明斜边。首领和精英可能用加宽的跨列底纹，仍须梯形裁切。
            if (!this.special) {
                this.background.setParent(this.body);
                this.background.setSiblingIndex(0);
            }
            this.placeActor(this.idleScale, boss);
        }
        if (cell.state === "Defeated" && this.deathTime >= 0.5) {
            return;
        }
        if (cell.state === "Defeated" && (immediate || !this.actor)) {
            this.die(true);
            return;
        }
        if (cell.state !== "Defeated" && this.deathTime >= 0) {
            this.showLiving();
        }
        if (!this.actor) {
            const front = cell.row === "Row_1" || cell.row === "Row_2";
            this.actor = new ComicRoleActor(this.actorHost, unit, unit.unitId === this.first ? 0 : front ? 1 : 2);
            this.actor.setSpeed(this.speed);
        }
        if (state.damaged && !this.damaged) {
            this.actor.setDamaged();
            this.damaged = true;
        }
        this.glow.active = !!state.ready;
        this.health.fillRange = state.hp / state.maxHp;
        if (this.buffIds.length !== state.buffs.length || this.buffIds.some((id, i) => id !== state.buffs[i])) {
            this.paintBuffs(state.buffs);
        }
        if (cell.state === "Defeated") {
            this.die();
        } else {
            this.syncLayers();
        }
    }

    /** 舞台切换高亮层或施法层时把静态部分一起带走，回原层后才允许合批。 */
    public setRaised(raised: boolean): void {
        this.raised = raised;
        this.syncLayers();
    }

    /** 只在边界重挂。行、卡体和 HUD 原点一致，平移一次即可保持世界位置与斜边翻转。 */
    private syncLayers(): void {
        const share = !!this.actor && !this.special && !this.raised && !this.motion && this.hitTime < 0 && this.deathTime < 0;
        if (this.shared === share || !this.layers) {
            return;
        }
        this.shared = share;
        const { x, y } = this.root.position;
        const move = (node: Node, parent: Node) => {
            node.setParent(parent);
            node.setPosition(node.position.x + (share ? x : -x), node.position.y + (share ? y : -y), 0);
        };
        move(this.background, share ? this.layers.backs : this.body);
        move(this.border, share ? this.layers.surfaces : this.body);
        move(this.hud, share ? this.layers.surfaces : this.body);
        move(this.level, share ? this.layers.levels : this.hud);
        if (!share) {
            this.background.setSiblingIndex(0);
            this.border.setSiblingIndex(2);
            this.hud.setSiblingIndex(4);
            this.level.setSiblingIndex(3);
        }
    }

    /** 倍速由舞台统一管理，受击冻结期间记住新倍速，解冻后生效。 */
    public setSpeed(speed: number): void {
        this.speed = speed;
        if (this.hitTime < 0 || this.hitTime >= 0.06) {
            this.actor?.setSpeed(speed);
        }
    }

    /** 被动不覆盖正在播放的主动轨道。抢跑点以本次战报的单体或群体配置为准，单位秒。 */
    public cast(action: ComicAction, castId: string | number, onHit?: (segment: number) => void,
        releaseAt = action === "skill1" ? 1.65 : action === "skill3" ? 1.15 : 0.5): void {
        if (!this.actor || this.deathTime >= 0) {
            return;
        }
        if (action !== "passive") {
            this.motion = { action, elapsed: 0, release: releaseAt };
            this.syncLayers();
            this.paintMotion();
        }
        this.actor.play(action, castId, onHit);
    }

    /** 局部顿帧 60ms、闪白 80ms、横震 180ms。被命中不抢走尚未出手的主动轨道。 */
    public hit(): void {
        if (!this.actor || this.deathTime >= 0.5) {
            return;
        }
        if (!this.motion) {
            this.actor.play("hit", this.unitId!);
        }
        this.actor.setSpeed(0);
        this.hitTime = 0;
        this.syncLayers();
        this.flash.active = true;
        this.skin.overlay(this.flash, new Color(255, 255, 255, 230));
    }

    /** 同一阵亡步骤重复交付不重启动画。 */
    public die(immediate = false): void {
        if (this.deathTime >= 0 && !immediate) {
            return;
        }
        this.deathTime = immediate ? 0.5 : 0;
        this.syncLayers();
        this.glow.active = false;
        this.actor?.setGrayscale(true);
        this.paintDeath();
    }

    /** dt 是舞台已缩放的游戏秒。演员接收真实秒，避免 Spine 时钟和兜底回调二次倍速。 */
    public update(dt: number): void {
        if (!this.actor || this.deathTime >= 0.5) {
            return;
        }
        if (this.deathTime >= 0) {
            this.deathTime += dt;
            this.paintDeath();
            if (this.deathTime >= 0.5) {
                return;
            }
        }
        if (this.hitTime >= 0) {
            const paused = Math.min(dt, Math.max(0, 0.06 - this.hitTime));
            this.hitTime += dt;
            dt -= paused;
            if (paused > 0 && this.hitTime >= 0.06) {
                this.actor.setSpeed(this.speed);
            }
            this.flash.active = this.hitTime < 0.08;
            if (this.flash.active) {
                const alpha = Math.round(230 * (1 - this.hitTime / 0.08));
                this.skin.overlay(this.flash, new Color(255, 255, 255, alpha));
            }
            const shake = this.hitTime < 0.18 ? 12 * Math.sin(this.hitTime / 0.18 * 6 * Math.PI) : 0;
            this.body.setPosition(shake, 0, 0);
            if (this.hitTime >= 0.18) {
                this.hitTime = -1;
                this.syncLayers();
            }
        }
        if (dt <= 0) {
            return;
        }
        this.elapsed += dt;
        // 首领的骨架可能排队数帧才就绪，首个待机帧即从立绘中心切至骨架底边支点。
        if (!this.motion && this.idleScale > 1 && this.actor.usesSpine && this.actorHost.position.y === ComicBattleCardSkin.CLIP_HALF_HEIGHT) {
            this.placeActor(this.idleScale, true);
        }
        if (this.motion) {
            this.motion.elapsed += dt;
            this.paintMotion();
        }
        if (this.glow.active) {
            const alpha = 165 + 10 * Math.round(8.5 * Math.sin(this.elapsed * 4));
            if (this.glowAlpha !== alpha) {
                this.glowAlpha = alpha;
                this.skin.overlay(this.glow, new Color(255, 215, 106, 9), new Color(255, 220, 107, alpha));
            }
        }
        if (this.motes.active) {
            this.motes.setPosition(0, 8 * Math.sin(this.elapsed * 2.3), 0);
        }
        this.actor.update(dt / this.speed);
    }

    /** 关场先撤回演员、特效与图标请求，节点交由舞台销毁。 */
    public dispose(): void {
        this.reset();
        this.root.active = false;
    }

    private reset(): void {
        this.actor?.dispose();
        this.actor = null;
        this.unitId = null;
        this.syncLayers();
        if (this.background.parent !== this.layer) {
            this.background.setParent(this.layer);
            this.background.setSiblingIndex(0);
        }
        this.elapsed = 0;
        this.damaged = false;
        this.paintBuffs([]);
        this.showLiving();
    }

    /** 撤销死亡半透与旧角色局部震动，恢复不随舞台提层而变的本地原点。 */
    private showLiving(): void {
        this.motion = null;
        this.layer.active = true;
        this.hitTime = -1;
        this.deathTime = -1;
        this.dead.active = false;
        this.body.active = true;
        this.body.setPosition(0, 0, 0);
        this.body.getComponent(UIOpacity)!.opacity = 255;
        this.glowAlpha = 0;
        this.lines.active = false;
        this.sweep.active = false;
        this.flash.active = false;
        this.actor?.setGrayscale(false);
        this.actor?.setSpeed(this.speed);
        for (const sprite of this.body.getComponentsInChildren(Sprite)) {
            sprite.grayscale = false;
        }
        this.placeActor(this.idleScale, this.idleScale > 1);
        this.syncLayers();
    }

    /** 战损换肤与死亡灰度独立。死亡完成释放演员，避免隐形 Spine 继续更新。 */
    private paintDeath(): void {
        const alpha = Math.min(1, Math.max(0, (this.deathTime - 0.15) / 0.35));
        this.body.getComponent(UIOpacity)!.opacity = Math.round(255 * (1 - alpha));
        this.dead.active = alpha > 0;
        if (this.dead.active) {
            this.dead.getComponent(UIOpacity)!.opacity = Math.round(64 * alpha);
        }
        if (this.deathTime >= 0.5) {
            this.body.active = false;
            this.actor?.dispose();
            this.actor = null;
            this.damaged = false;
            this.paintBuffs([]);
        } else if (this.deathTime === 0) {
            for (const sprite of this.body.getComponentsInChildren(Sprite)) {
                sprite.grayscale = true;
            }
        }
    }

    /** 破框层原点在格底。骨骼绕底边中点放大，立绘沿用原中心构图。 */
    private placeActor(scale: number, breakout: boolean): void {
        const container = breakout ? this.breakout : this.normal;
        if (this.actorHost.parent !== container) {
            this.breakout.active = true;
            this.actorHost.setParent(container);
        }
        const pivot = ComicBattleCardSkin.CLIP_HALF_HEIGHT * (this.actor?.usesSpine ? scale : 1);
        this.actorHost.setPosition(0, breakout ? pivot : 0, 0);
        this.breakout.active = breakout;
        this.actorHost.setScale(scale, scale, 1);
    }

    /** 核心技快速弹出并缓推，轻技扫光，普通攻击留在框内。回收从抢跑点开始，历时 300ms。 */
    private paintMotion(): void {
        const { action, elapsed: t, release } = this.motion!;
        const core = action === "skill1";
        const light = action === "skill3";
        const retreat = t >= release + 0.3 ? 1 : Math.max(0, (t - release) / 0.3);
        const push = this.actor?.usesSpine ? 0 : 0.03 * Math.max(0, Math.min(1, (t - 0.25) / 0.70));
        const target = core ? 1.35 + push
            : this.idleScale * (light ? 1.12 : 1.07);
        const x = Math.min(1, t / 0.25) - 1;
        const pulse = this.actor?.usesSpine ? 1 + x * x * x : 1 + 2.2 * x * x * x + 1.2 * x * x;
        const size = this.idleScale + (target - this.idleScale) * pulse * (1 - retreat * retreat * (3 - 2 * retreat));
        this.placeActor(size, this.idleScale > 1 || ((core || light) && retreat < 1));
        this.lines.active = core && retreat < 1;
        this.sweep.active = !core && t < 0.52;
        if (this.lines.active) {
            const rush = 1 + 0.12 * Math.sin(t * 31);
            this.lines.setScale(rush, rush, 1);
        }
        if (this.sweep.active) {
            this.sweep.setPosition(-220 + 440 * t / 0.52, 0, 0);
        }
        // 普通卡的角色已破框且没有粒子或光带时，空模板无需清除、写入。
        this.layer.active = !this.breakout.active || this.special || this.motes.active || this.lines.active || this.sweep.active;
        if (retreat >= 1) {
            this.motion = null;
            this.syncLayers();
        }
    }

    /** 只在列表变化时切换贴图。无旧图标时用草稿增减益符号；第八格溢出计数含被替换的那一项。 */
    private paintBuffs(ids: readonly number[]): void {
        const count = ids.length > 8 ? 7 : ids.length;
        const overflow = ids.length > 8;
        const label = this.buffGrid.getChildByName("Overflow")!;
        label.active = overflow;
        this.buffGrid.getChildByName("Overflow_BG")!.active = overflow;
        if (overflow) {
            label.getComponent(Label)!.string = "+" + (ids.length - 7);
        }
        // 首领图标居中。状态开始侵占图标范围时，将标识移至圆标上方。
        const crowded = count > 1;
        this.badge.setPosition(crowded ? this.buffGrid.position.x - 162 : 0, crowded ? -64 : -78, 0);
        this.badge.setScale(crowded ? 0.8 : 1, crowded ? 0.8 : 1, 1);
        for (let i = 0; i < 8; i++) {
            const node = this.buffGrid.getChildByName("Buff_" + (i + 1))!;
            const visible = i < count;
            if (node.active === visible && ids[i] === this.buffIds[i]) {
                continue;
            }
            node.active = visible;
            GlobalRes.setSprite(node, null);
            if (visible) {
                const art = this.buffArt(ids[i]);
                node.getComponent(Sprite)!.spriteFrame = this.skin.status[art?.effecttype === 2 || art?.effecttype === 3 ? 1 : 0];
                const path = BattleAttackUtils.buffIconPath(art?.buff_icon ?? 0);
                if (path) {
                    GlobalRes.setSprite(node, path.replace(/\/spriteFrame$/, ""));
                }
            }
        }
        this.buffIds = ids.slice();
    }

    /** 只读取当前配置包中的效果与图标，权重排序由舞台提供。 */
    private buffArt(id: number): BuffArt | undefined {
        const table = ProjectConfigStore.instance.getFileByPath("config/buff") as { rows: BuffArt[] };
        let icons = iconTables.get(table);
        if (!icons) {
            icons = new Map(table.rows.map(row => [row.idx, row]));
            iconTables.set(table, icons);
        }
        return icons.get(id);
    }

    /** 交付切图无速度线与扫光，采用一次绘制的矢量光带，逐帧只改变位置与缩放。 */
    private drawVfx(): void {
        const pen = this.lines.getComponent(Graphics)!;
        pen.fillColor = new Color(255, 243, 185, 204);
        for (let i = 0; i < 42; i++) {
            const angle = 2 * Math.PI * i / 42;
            const r = 35 + i % 5 * 11;
            pen.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
            pen.lineTo(Math.cos(angle - 0.03) * 184, Math.sin(angle - 0.03) * 184);
            pen.lineTo(Math.cos(angle + 0.03) * 184, Math.sin(angle + 0.03) * 184);
            pen.close();
        }
        pen.fill();
        const sweep = this.sweep.getComponent(Graphics)!;
        sweep.fillColor = new Color(255, 254, 223, 143);
        sweep.moveTo(-74, -130);
        sweep.lineTo(-34, -130);
        sweep.lineTo(74, 130);
        sweep.lineTo(34, 130);
        sweep.close();
        sweep.fill();
        const bg = this.buffGrid.getChildByName("Overflow_BG")!.getComponent(Graphics)!;
        bg.fillColor = new Color(22, 20, 33, 200);
        bg.roundRect(-14, -14, 28, 28, 4);
        bg.fill();
    }
}
