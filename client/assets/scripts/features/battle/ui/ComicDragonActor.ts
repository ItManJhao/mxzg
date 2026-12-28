/** 漫画战场的一次圣龙施法。只持有浮层与表现时钟，不参与卡槽、血量、回合或结算。 */
import { assetManager, Node, sp, Sprite, SpriteFrame, UIOpacity, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { BattleReplayDragonData, BattleReplayStep } from "../data/BattleUtilityData";
import type { ComicCast } from "../utils/ComicBattleTimelineUtils";
import { BattleSpineService } from "./BattleSpineService";

export class ComicDragonActor {
    public readonly root: Node;
    private readonly opacity: UIOpacity;
    private readonly layers: Node[];
    private readonly frames: SpriteFrame[] = [];
    private readonly bursts = new Map<Node, { sprite: Sprite; start: number }>();
    private skeleton?: sp.Skeleton;
    private sampled = 0;
    private closed = false;

    /** 只取本场冻结外观。首轮长版 attack 剪去与 attack2 相差的 40 个前置空帧。 */
    public constructor(field: Node, dragon: BattleReplayDragonData, public readonly cast: ComicCast,
        step: BattleReplayStep, private readonly anchor?: Node) {
        this.layers = ["Panel_Grid_Normal", "Target_Highlight_Layer", "VFX_&_Damage_Top"]
            .map(name => field.getChildByName(name)!);
        this.root = this.node(field.getChildByName("Active_Caster_Breakout")!, "Dragon-" + dragon.relicUnlock);
        this.opacity = this.root.addComponent(UIOpacity);
        const side = dragon.faction === 1 ? 1 : -1;
        // 四阶双翼展开约 1,400 设计单位，两侧留白，龙首与中线横幅错开。
        const scale = dragon.relicUnlock === 4 ? 0.44 : 0.52;
        this.root.setScale(scale * side, scale, 1);
        this.root.setPosition(-23 * side, -305 * side);
        const long = step.round === 1;
        this.sampled = long ? -40 / 30 : 0;
        BattleSpineService.instance.mountNamedSpine(this.root, this.root.name, long ? "attack" : "attack2", {
            loop: false,
            onReady: () => {
                this.skeleton = this.root.getComponent(sp.Skeleton)!;
                this.skeleton.paused = true;
            },
        });
        this.loadFrames("skill-" + step.configId);
    }

    /** 只在收到真实伤害、治疗或增益时显示序列帧，同一轮施法同一目标共用一层。 */
    public impact(target: Node, at: number): void {
        if (this.bursts.has(target)) {
            return;
        }
        const node = this.node(this.layers[2], "DragonImpact");
        node.setPosition(target.position.x, target.position.y);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        node.getComponent(UITransform)!.setContentSize(224, 224);
        this.bursts.set(target, { sprite, start: at });
    }

    /** 从绝对逻辑毫秒求值。骨架迟到或后台切回只追到当前姿势，不补播历史目标反馈。 */
    public update(now: number): void {
        const elapsed = now - this.cast.start;
        const seconds = elapsed / 1000;
        const view = this.skeleton;
        if (view && this.sampled < seconds) {
            view.paused = false;
            view.updateAnimation(seconds - this.sampled);
            view.paused = true;
            this.sampled = seconds;
        }
        this.opacity.opacity = Math.round(255 * Math.max(0, Math.min(1, (1900 - elapsed) / 400)));
        const zoom = Math.max(0, 1 - Math.abs(now - this.cast.hit) / 590);
        this.focus(0.045 * zoom * zoom);
        for (const { sprite, start } of this.bursts.values()) {
            const frame = this.frames[Math.floor((now - start) / 50)] ?? null;
            if (sprite.spriteFrame === frame) {
                continue;
            }
            sprite.spriteFrame = frame;
            if (frame) {
                const { width, height } = frame.originalSize;
                const scale = 224 / Math.max(width, height);
                sprite.node.getComponent(UITransform)!.setContentSize(width * scale, height * scale);
            }
        }
    }

    /** 只推英雄网格与反馈层，不改变 HUD、跳过按钮和安全区的基准。 */
    private focus(zoom: number): void {
        const x = this.anchor?.position.x ?? 0;
        const y = this.anchor?.position.y ?? 0;
        for (const layer of this.layers) {
            layer.setScale(1 + zoom, 1 + zoom, 1);
            layer.setPosition(-x * zoom, -y * zoom);
        }
    }

    /** 先加载首帧使包索引就绪，再按末级目录查询同源实际帧数，不为每招维护第二张数量表。 */
    private loadFrames(file: string): void {
        const load = (i: number) => {
            const path = GameAssetPathUtils.effectBattleSkill(file, i, false);
            ResourceAssetsUtils.loadForNode(this.root, path + "/spriteFrame", "SpriteFrame", (err, frame) => {
                if (this.closed) {
                    return;
                }
                if (!frame) {
                    GlobalLog.shared.warnOnce("MODULE", "ComicDragonActor", path, String(err));
                    return;
                }
                this.frames[i] = frame;
                if (i === 0) {
                    const { bundle, loadPath } = ResourceAssetsUtils.address(path, "SpriteFrame");
                    const dir = loadPath.slice(0, loadPath.lastIndexOf("/"));
                    const count = assetManager.getBundle(bundle)!.getDirWithPath(dir, SpriteFrame).length;
                    for (let j = 1; j < count; j++) {
                        load(j);
                    }
                }
            });
        };
        load(0);
    }

    private node(parent: Node, name: string): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
        return node;
    }

    /** 新施法接管前归还镜头。节点作用域随原场战报释放，第二波重新挂载。 */
    public dispose(): void {
        this.closed = true;
        this.focus(0);
        this.root.destroy();
        this.bursts.forEach(({ sprite }) => sprite.node.destroy());
    }
}
