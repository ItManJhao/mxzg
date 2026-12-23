/**
 * 主城地图特效：序列帧轮播 + spine（dx / chuanghu）。
 * 特效绘制在地图底板上方，建筑入口由地图外的预制体层单独绘制。
 * 登录后准备的资源与播放共用帧范围。页面仅持有实际播放的资产和计时器。
 * dx 播不出来时改播 portrait 光球序列。失败打 GlobalLog。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { CityEffectSpotData, ICityEffectHandle } from "../data/CityViewData";
import { TrackedTimers } from "../../../kernel/framework/TrackedTimers";
import { ResourceAssetsUtils, IAssetScope } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { ResourceDescriptor } from "../../../kernel/framework/assets/ResourceTypes";
import { Node, Sprite, SpriteFrame, UITransform, Vec3 } from "cc";
import { GlobalLog } from "../../../kernel/core/GlobalLog";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { CITY_SPINE_FRAME_FALLBACK } from "../data/CityViewData";
import { CityMapLayoutUtils } from "../utils/CityMapLayoutUtils";
import { GlobalUiUtils } from "../../../kernel/framework/ui/GlobalUiUtils";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
const FRAME_MS = 80;
const FOLLOW_MS = 32;
const FRAME_WAIT_MS = 1200;
/** 当前地图使用的连续帧范围，以及 dx 的降级序列。各组均从第 0 帧开始。 */
const CITY_FRAME_COUNTS: Readonly<Record<string, number>> = {
    [GameAssetPathUtils.cityEffectStem("summon")]: 10,
    [GameAssetPathUtils.cityEffectStem("rivers1")]: 10,
    [GameAssetPathUtils.cityEffectStem("rivers2")]: 10,
    [GameAssetPathUtils.cityEffectStem("photosphere")]: 10,
    [GameAssetPathUtils.cityEffectStem("crack")]: 10,
    [CITY_SPINE_FRAME_FALLBACK.dx]: 10,
};
/** 地图实际使用的两套骨骼，与主城特效配置一致。 */
const CITY_SPINE_STEMS = ["dx", "chuanghu"] as const;
type PlaceFn = (node: Node, parent: Node, x: number, y: number) => void;
/** 主城动态特效工具：按布局描述挂载帧动画与骨骼，资源和计时器由返回的停止函数随页面释放。 */
export class CityEffectPlayUtils {
    /** 纯展示或数据转换入口，无需创建工具类实例。 */
    private constructor() { }

    /** 登录后需要准备的地图特效和降级帧。只描述资源，实际加载归应用。 */
    public static preloadAssets(): readonly ResourceDescriptor[] {
        const frames: ResourceDescriptor[] = [];
        for (const stem of Object.keys(CITY_FRAME_COUNTS)) {
            for (const path of CityEffectPlayUtils.framePaths(stem)) {
                frames.push(ResourceAssetsUtils.sprite(path));
            }
        }
        return [
            ...frames,
            ...CITY_SPINE_STEMS.map(stem => ResourceAssetsUtils.describe("spine", stem, "SkeletonData")),
        ];
    }

    /** 返回一组特效的连续帧地址，加载和播放共用边界。 */
    private static framePaths(stem: string): string[] {
        return Array.from({ length: CITY_FRAME_COUNTS[stem] ?? 0 }, (_, index) => `${stem}-${index}`);
    }

    /** 在已有 views（按节点名索引）上启动 layout.effects。 */
    public static startCityEffects(views: Map<string, Node>, effects: CityEffectSpotData[], placeBottomLeft: PlaceFn): ICityEffectHandle {
        const stops: Array<() => void> = [];
        for (let i = 0; i < effects.length; i++) {
            const spot = effects[i];
            const parent = views.get(spot.parent);
            if (!parent) {
                GlobalLog.shared.classified("MODULE", "warn", "CityFx", "missing parent " + spot.parent + " for " + spot.name);
                continue;
            }
            if (spot.kind === "spine" && spot.spine) {
                const stop = CityEffectPlayUtils.mountSpineEffect(views, parent, spot, placeBottomLeft);
                if (stop) {
                    stops.push(stop);
                }
                continue;
            }
            const stop = CityEffectPlayUtils.mountAnimEffect(views, parent, spot, placeBottomLeft);
            if (stop) {
                stops.push(stop);
            }
        }
        return {
            stop() {
                for (let i = 0; i < stops.length; i++) {
                    stops[i]();
                }
                stops.length = 0;
            },
        };
    }

    /** 按配置挂载主城帧动画，返回停止函数，缺少资源参数时返回null。 */
    private static mountAnimEffect(views: Map<string, Node>, parent: Node, spot: CityEffectSpotData, placeBottomLeft: PlaceFn): (() => void) | null {
        let stem = CityMapLayoutUtils.effectFrameStem(spot.name);
        if (!stem && spot.frame) {
            stem = spot.frame.replace(/-\d+$/, "");
        }
        if (!stem) {
            GlobalLog.shared.classified("MODULE", "warn", "CityFx", "no frame stem for " + spot.name);
            return null;
        }
        const node = CityEffectPlayUtils.ensureFxNode(views, parent, spot.name);
        const stopFollow = CityEffectPlayUtils.followLayer(node, parent, spot.x, spot.y, placeBottomLeft);
        const stopFrames = CityEffectPlayUtils.playFrameStem(node, stem);
        return () => {
            stopFollow();
            stopFrames();
        };
    }

    /** 按配置挂载主城骨骼特效，返回随页面关闭释放资源的停止函数。 */
    private static mountSpineEffect(views: Map<string, Node>, parent: Node, spot: CityEffectSpotData, placeBottomLeft: PlaceFn): (() => void) | null {
        const stem = spot.spine as string;
        const node = CityEffectPlayUtils.ensureFxNode(views, parent, spot.name);
        const stopFollow = CityEffectPlayUtils.followLayer(node, parent, spot.x, spot.y, placeBottomLeft);
        let stopFrames: (() => void) | null = null;
        BattleSpineService.instance.mountNamedSpine(node, stem, "stand", {
            onFail: () => {
                const fallback = CITY_SPINE_FRAME_FALLBACK[stem];
                if (!fallback) {
                    return;
                }
                GlobalLog.shared.classified("MODULE", "warn", "CityFx", "spine miss " + stem + " → " + fallback);
                stopFrames = CityEffectPlayUtils.playFrameStem(node, fallback);
            },
        });
        return () => {
            stopFollow();
            if (stopFrames) {
                stopFrames();
            }
            if (node.isValid) {
                node.destroy();
            }
        };
    }

    /** 复用现有特效节点，缺少时创建对应动态挂点并登记到页面索引。 */
    private static ensureFxNode(views: Map<string, Node>, parent: Node, name: string): Node {
        let node = views.get("fx-" + name) || parent.getChildByName("fx-" + name);
        if (!node) {
            node = GlobalUiUtils.uiNode("fx-" + name);
            const ui = node.addComponent(UITransform);
            ui.setContentSize(64, 64);
            ui.setAnchorPoint(0.5, 0.5);
            node.parent = parent;
            views.set("fx-" + name, node);
        }
        return node;
    }

    /**
     * 将特效绘制在视差地图底板之后，每拍用配置所在图层换算世界坐标，滚动仍跟着原层。
     * 建筑入口层在视差地图外绘制，特效的排序只影响地图内部。
     */
    private static followLayer(node: Node, layer: Node, x: number, y: number, placeBottomLeft: PlaceFn): () => void {
        const host = layer.parent;
        const ui = layer.getComponent(UITransform) as (UITransform & {
            convertToWorldSpaceAR?: (point: Vec3) => Vec3;
        }) | null;
        if (!host || !ui || typeof ui.convertToWorldSpaceAR !== "function") {
            placeBottomLeft(node, layer, x, y);
            if (node.parent) {
                node.setSiblingIndex(Math.max(0, node.parent.children.length - 1));
            }
            return () => undefined;
        }
        const convert = ui.convertToWorldSpaceAR.bind(ui);
        node.parent = host;
        node.setSiblingIndex(Math.max(0, host.children.length - 1));
        let alive = true;
        const sync = () => {
            if (!alive || !node.isValid || !layer.isValid) {
                return;
            }
            const size = ViewportLayoutUtils.uiSize(ui) || { width: 0, height: 0 };
            const ax = typeof ui.anchorX === "number" ? ui.anchorX : 0.5;
            const ay = typeof ui.anchorY === "number" ? ui.anchorY : 0.5;
            const world = convert(new Vec3(x - size.width * ax, y - size.height * ay, 0));
            const setter = node as Node & {
                setWorldPosition?: (pos: Vec3) => void;
            };
            if (world && typeof setter.setWorldPosition === "function") {
                setter.setWorldPosition(world);
            }
            const scale = layer.scale;
            if (scale) {
                node.setScale(scale.x, scale.y, 1);
            }
        };
        sync();
        const timer = TrackedTimers.interval(sync, FOLLOW_MS);
        return () => {
            alive = false;
            TrackedTimers.clear(timer);
        };
    }

    /** 按帧组路径开始循环播放，返回解除计时器和资源作用域的函数。 */
    private static playFrameStem(node: Node, stem: string): () => void {
        const sprite = node.getComponent(Sprite) || node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        const trimable = sprite as Sprite & {
            trim?: boolean;
        };
        if (typeof trimable.trim === "boolean") {
            trimable.trim = false;
        }
        let timer: ReturnType<typeof setInterval> | null = null;
        let alive = true;
        const stop = () => {
            alive = false;
            if (timer) {
                TrackedTimers.clear(timer);
                timer = null;
            }
        };
        void CityEffectPlayUtils.loadFrameSequence(stem, ResourceAssetsUtils.forNode(node)).then((frames) => {
            if (!alive || !node.isValid) {
                return;
            }
            if (frames.length === 0) {
                GlobalLog.shared.classified("MODULE", "warn", "CityFx", "anim frames empty " + stem);
                return;
            }
            CityEffectPlayUtils.applyFrame(node, sprite, frames[0]);
            if (frames.length === 1) {
                return;
            }
            let index = 0;
            timer = TrackedTimers.interval(() => {
                if (!alive || !node.isValid) {
                    stop();
                    return;
                }
                index = (index + 1) % frames.length;
                CityEffectPlayUtils.applyFrame(node, sprite, frames[index]);
            }, FRAME_MS);
        });
        return stop;
    }

    /** 将特效帧写到有效节点并同步绘制尺寸，不改变父级布局。 */
    private static applyFrame(node: Node, sprite: Sprite, frame: SpriteFrame): void {
        sprite.spriteFrame = frame;
        let w = 0;
        let h = 0;
        try {
            const size = frame.originalSize;
            if (size && typeof size.width === "number") {
                w = size.width;
            }
            if (size && typeof size.height === "number") {
                h = size.height;
            }
        }
        catch (_err) {
            w = 0;
            h = 0;
        }
        const ui = node.getComponent(UITransform);
        if (w > 0 && h > 0) {
            ViewportLayoutUtils.assignContentSize(ui, w, h);
        }
        const dirty = sprite as Sprite & {
            markForUpdateRenderData?: (force?: boolean) => void;
        };
        if (typeof dirty.markForUpdateRenderData === "function") {
            dirty.markForUpdateRenderData(true);
        }
    }

    /** 取得计划中的完整帧组。资源仍由节点持有，单帧失败时保留可播放的连续部分。 */
    private static async loadFrameSequence(stem: string, scope: IAssetScope): Promise<SpriteFrame[]> {
        const frames = await Promise.all(CityEffectPlayUtils.framePaths(stem)
            .map(path => CityEffectPlayUtils.loadOne(path, scope)));
        return CityMapLayoutUtils.takeFrameRun(frames);
    }

    /** 在给定资源作用域加载一帧，超时或缺失返回null，不取消其它资源。 */
    private static loadOne(path: string, scope: IAssetScope): Promise<SpriteFrame | null> {
        return new Promise((resolve) => {
            let settled = false;
            const finish = (frame: SpriteFrame | null) => {
                if (settled) {
                    return;
                }
                settled = true;
                resolve(frame);
            };
            const timer = TrackedTimers.timeout(() => finish(null), FRAME_WAIT_MS);
            try {
                scope.load(ResourceAssetsUtils.sprite(path)).then(asset => {
                    TrackedTimers.clear(timer);
                    finish(asset);
                }, () => {
                    TrackedTimers.clear(timer);
                    finish(null);
                });
            }
            catch (_e) {
                TrackedTimers.clear(timer);
                finish(null);
            }
        });
    }
}
