/** 漫画战场表现层。所有瞬时图形以单场逻辑时钟驱动，解绑时随根节点一起释放。 */
import { Color, Graphics, Label, Node, sp, Sprite, UIOpacity, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GoddessPresentationUtils } from "../../goddess/utils/GoddessPresentationUtils";
import type { BattleReplayGoddessData } from "../data/BattleUtilityData";
import { BattleSpineService } from "./BattleSpineService";
import type { ComicCast } from "../utils/ComicBattleTimelineUtils";

/** 唯一黑幕的持有者按施法实例登记。交叠时后一招接管，不在两次更新之间清零。 */
export class ComicBattleDimmer {
    private readonly owners = new Map<number, ComicCast>();
    public opacity = 0;

    public acquire(cast: ComicCast): void {
        if (cast.action === "skill1" || cast.action === "dragon" || cast.action === "goddess") {
            this.owners.set(cast.id, cast);
        }
    }

    public tick(now: number, delta: number): number {
        let target = 0;
        for (const [id, cast] of this.owners) {
            if (now >= cast.release + 100) {
                this.owners.delete(id);
            } else {
                target = now < cast.hit ? 0.55 : 0.30;
            }
        }
        const limit = delta * (target ? 0.00275 : 0.0015);
        this.opacity += Math.max(-limit, Math.min(limit, target - this.opacity));
        return this.opacity;
    }
}

interface Cue {
    readonly node: Node;
    readonly start: number;
    readonly duration: number;
    readonly animate: (progress: number) => void;
}

export class ComicBattleEffects {
    private readonly cues: Cue[] = [];
    private readonly top: Node;
    private readonly shade: UIOpacity;
    private readonly dim = new ComicBattleDimmer();

    /** 中线和遮罩均以设计单位绘制。黑幕留出平板宽屏余量，不吃触摸。 */
    public constructor(private readonly field: Node, pvp: boolean) {
        this.top = field.getChildByName("VFX_&_Damage_Top")!;
        const overlay = field.getChildByName("Dim_Overlay")!;
        this.shade = overlay.getComponent(UIOpacity)!;
        const bar = field.getChildByName("Center_Divider")!.getComponent(Graphics)!;
        bar.node.angle = 3.8;
        this.band(bar, -375, -10, 750, 20, Color.WHITE);
        if (pvp) {
            this.band(bar, -375, 10, 750, 5, new Color(127, 15, 42));
            this.band(bar, -375, -12, 750, 2, new Color(53, 183, 255));
        }
    }

    /** 全场共用一次时钟缩放。相同帧先收齐新技能，再计算黑幕透明度。 */
    public update(now: number, delta: number): void {
        const opacity = Math.round(255 * this.dim.tick(now, delta));
        if (this.shade.opacity !== opacity) {
            // Graphics 独立提交网格，着色器不读取父节点的顶点透明度。
            this.shade.opacity = opacity;
            const ink = this.shade.getComponent(Graphics)!;
            ink.clear();
            if (opacity > 0) {
                ink.fillColor = new Color(0, 0, 0, opacity);
                ink.rect(-2500, -2500, 5000, 5000);
                ink.fill();
            }
        }
        for (let i = this.cues.length - 1; i >= 0; i--) {
            const cue = this.cues[i];
            const t = (now - cue.start) / cue.duration;
            if (t >= 1) {
                cue.node.destroy();
                this.cues.splice(i, 1);
            } else if (t >= 0) {
                cue.node.active = true;
                cue.animate(t);
            }
        }
    }

    /** 名牌下方宽 136、高 51 的空白区，徽章与 HUD 使用同一缩放，不占用卡槽。 */
    public goddessBadge(header: Node, faction: number, goddess: BattleReplayGoddessData["goddess"]): void {
        const ally = faction === 1;
        const side = ally ? -1 : 1;
        const badge = this.drawing(header, ally ? "AllyGoddessBadge" : "EnemyGoddessBadge");
        badge.node.setPosition(side * 185, -39);
        this.band(badge, -57, -19, 114, 38, new Color(29, 19, 47, 235));
        this.band(badge, -57, -21, 114, 3, ally ? new Color(98, 212, 255) : new Color(255, 117, 127));
        const portrait = this.child(badge.node, "Portrait");
        portrait.setPosition(side * 27, 0);
        portrait.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
        portrait.getComponent(UITransform)!.setContentSize(40, 40);
        GlobalRes.setSprite(portrait, GoddessPresentationUtils.portrait(goddess.type, goddess.skin, goddess.fashionId));
        const caption = this.text(badge.node, GlobalI18n.instance.t("goddess.fashion.entry"), 20, new Color(255, 232, 170), 49);
        caption.getComponent(UITransform)!.setContentSize(49, 29);
        caption.setPosition(-side * 23, 0);
    }

    /** 公会战按冻结原技能挂载法阵和立绘，后台切回与倍速切换均按施法绝对时间采样。 */
    public goddessCast(cast: ComicCast, unit: BattleReplayGoddessData, title: string): void {
        const root = this.child(this.field.getChildByName("Active_Caster_Breakout")!, "GoddessCastEffect");
        const pattern = this.child(root, "GoddessCastPattern");
        const actor = this.child(root, "GoddessCastActor");
        const side = unit.faction === 1 ? -1 : 1;
        pattern.setPosition(0, 133);
        pattern.setScale(750 / 640, 750 / 640, 1);
        actor.setScale(1.1, 1.1, 1);
        this.cast(cast, root, title);
        const duration = cast.release - cast.start;
        const samples: { view: sp.Skeleton; elapsed: number }[] = [];
        const stem = GoddessPresentationUtils.frozenStem(unit.goddess);
        for (const [host, name] of [[pattern, "jiban"], [actor, stem]] as const) {
            BattleSpineService.instance.mountNamedSpine(host, name, "stand", {
                onReady: () => {
                    const view = host.getComponent(sp.Skeleton)!;
                    view.paused = true;
                    samples.push({ view, elapsed: 0 });
                },
            });
        }
        this.run(root, cast.start, duration, progress => {
            const ms = progress * duration;
            const enter = Math.max(0, (300 - ms) / 300);
            const leave = Math.max(0, (ms - 1100) / 300);
            actor.setPosition(side * (150 + 425 * enter ** 4 + 625 * leave ** 4), 0);
            for (const sample of samples) {
                sample.view.paused = false;
                sample.view.updateAnimation((ms - sample.elapsed) / 1000);
                sample.view.paused = true;
                sample.elapsed = ms;
            }
        }, 0.88);
    }

    /** 速度线置于施法卡背面，横幅固定在腰际。轻技能只扫过卡面。 */
    public cast(cast: ComicCast, actor: Node, title: string): void {
        const { action, start, release } = cast;
        const { x, y } = actor.position;
        const core = action === "skill1";
        this.dim.acquire(cast);
        if (core) {
            const line = this.drawing(this.field.getChildByName("Active_Caster_Breakout")!, "SpeedLines");
            line.node.setSiblingIndex(0);
            line.fillColor = new Color(255, 232, 159, 220);
            for (let i = 0; i < 32; i++) {
                const a = i * Math.PI / 16;
                const r = 163 + i % 5 * 13;
                line.moveTo(Math.cos(a - .026) * 107, Math.sin(a - .026) * 112);
                line.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                line.lineTo(Math.cos(a + .026) * 107, Math.sin(a + .026) * 112);
                line.close();
            }
            line.fill();
            line.node.setPosition(x, y);
            this.run(line.node, start, cast.hit - start, t => {
                line.node.setScale(.85 + .23 * t, .85 + .23 * t, 1);
            });
        }
        if (title && action !== "attack") {
            const ribbon = this.drawing(this.field.getChildByName("Skill_Name_Banner")!, "SkillTitle");
            const companion = action === "dragon" || action === "goddess";
            const width = companion ? 320 : core ? 219 : 178;
            const height = companion ? 55 : core ? 43 : 32;
            this.band(ribbon, -width / 2, -height / 2, width, height, new Color(33, 21, 44, core || companion ? 245 : 184));
            this.band(ribbon, -width / 2, -height / 2, width, 3, new Color(255, 200, 77));
            this.text(ribbon.node, title, companion ? 33 : core ? 29 : 22, new Color(255, 236, 166), width - 20);
            ribbon.node.angle = core ? 4 : 0;
            this.run(ribbon.node, start + (core ? 250 : 0), Math.max(600, release - start), t => {
                const slide = Math.max(0, 1 - t * 9) * 97;
                ribbon.node.setPosition((companion ? 0 : x) - slide, companion ? -16 : y - 54);
            });
        }
    }

    /** 仅反馈已确认的实际事件，强击样式来自主动技能标志，不推断暴击。 */
    public hit(target: Node, now: number, value: number, heavy: boolean): void {
        const { x, y } = target.position;
        const heal = value > 0;
        const tint = heal ? new Color(118, 255, 152) : heavy ? new Color(255, 193, 56) : Color.WHITE;
        const group = this.drawing(this.top, "Impact");
        if (!heal && heavy) {
            const word = this.text(group.node, GlobalI18n.instance.t("battle.comicImpact"), 27, Color.WHITE, 108);
            word.setPosition(-40, 39);
            word.angle = 14;
        }
        const caption = this.text(group.node, (heal ? "+" : "") + value, heavy ? 42 : 33, tint, 211);
        caption.angle = 6;
        this.run(group.node, now, heavy ? 820 : 570, t => {
            const scale = 1 + .26 * Math.sin(Math.min(1, t * 3) * Math.PI);
            group.node.setScale(scale, scale, 1);
            group.node.setPosition(x, y + 14 + t * 72);
        });
        const strike = this.drawing(this.top, heal ? "Healing" : "Slashes");
        for (let i = -1; i <= 1; i++) {
            this.band(strike, i * 22 - 3, -87, 6, 174, tint);
        }
        strike.node.angle = heal ? 0 : -52;
        this.run(strike.node, now, 230, t => strike.node.setPosition(x, y + t * 40));
    }

    /** 首次战损闪光与碎片独立于立绘，换肤不受几何变换影响。 */
    public flash(target: Node, now: number): void {
        const { x, y } = target.position;
        const flash = this.drawing(this.top, "DamageFlash");

        flash.node.setPosition(x, y);
        this.run(flash.node, now, 250, t => {
            flash.clear();
            this.band(flash, -108, -117, 216, 234, new Color(255, 255, 255, Math.round((1 - t) * 238)));
        }, 0);
        const smoke = this.drawing(this.top, "Dust");
        smoke.fillColor = new Color(250, 235, 220, 170);
        for (let i = 0; i < 12; i++) {
            smoke.circle(Math.sin(i * 7) * 73, Math.cos(i * 7) * 62, 2 + i % 6);
        }
        smoke.fill();
        this.run(smoke.node, now, 460, t => {
            smoke.node.setPosition(x, y + t * 64);
            smoke.node.setScale(.65 + t, .65 + t, 1);
        }, 0);
    }

    private band(g: Graphics, x: number, y: number, w: number, h: number, tint: Color): void {
        g.fillColor = tint;
        g.moveTo(x + 8, y);
        g.lineTo(x + w, y);
        g.lineTo(x + w - 8, y + h);
        g.lineTo(x, y + h);
        g.close();
        g.fill();
    }

    private child(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
        return node;
    }

    private drawing(parent: Node, name: string): Graphics {
        return this.child(parent, name).addComponent(Graphics);
    }

    private text(parent: Node, text: string, size: number, color: Color, width: number): Node {
        const node = this.child(parent, "Caption");
        node.getComponent(UITransform)!.setContentSize(width, 58);
        const label = node.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        label.isBold = true;
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.enableOutline = true;
        label.outlineWidth = 3;
        label.outlineColor = new Color(25, 16, 32);
        label.color = color;
        label.string = text;
        return node;
    }

    private run(node: Node, start: number, duration: number, move: (t: number) => void, fade = .7): void {
        node.active = false;
        const alpha = node.addComponent(UIOpacity);
        this.cues.push({ node, start, duration, animate: t => {
            move(t);
            alpha.opacity = Math.round(255 * Math.min(1, (1 - t) / (1 - fade)));
        } });
    }
}
