/**
 * 使用预制体绑定的品质底框、星星和等级，统一英雄名册与出阵阵位的头像外观。
 * 只绘制这一格的数据，无页面状态、阵容规则或协议依赖。
 */
import type { HeroPortraitRankBindingsData } from "../data/HeroUtilityData";
import { assetManager, Color, Label, Node, Sprite, SpriteFrame } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { HERO_FACE_FALLBACK } from "../ui/HeroListPresentation";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroGrowthDisplayUtils } from "./HeroGrowthDisplayUtils";

export class HeroPortraitDisplayUtils {
    /** 头像绘制工具不持有实例。 */
    private constructor() {}

    /** 只用调用方提供的名册或冻结外观。已加载图标包缺图时直接走模板，避免发起失败请求。 */
    public static faces(fashionId: number | undefined, template: string | null | undefined): string[] {
        const faces = template ? [template, HERO_FACE_FALLBACK] : [HERO_FACE_FALLBACK];
        const skin = fashionId && GameAssetPathUtils.portrait(fashionId);
        if (skin) {
            const asset = ResourceAssetsUtils.sprite(skin);
            const bundle = assetManager.getBundle(asset.bundle);
            if (!bundle?.getInfoWithPath || bundle.getInfoWithPath(asset.loadPath, SpriteFrame)) {
                faces.unshift(skin);
            }
        }
        return faces;
    }

    /** 核对品质框、普通星与高星翼徽的预制体资源是否完整。 */
    public static hasRankBindings(view: HeroPortraitRankBindingsData): boolean {
        return !!view.rosterFrame
            && view.rosterFrames.length === 6 && view.rosterFrames.every(frame => !!frame)
            && view.rosterStarFrames.length === 2 && view.rosterStarFrames.every(frame => !!frame)
            && view.stars.length === 5 && view.stars.every(node => !!node?.getComponent(Sprite))
            && !!view.rosterStarBadge?.getComponent(Sprite)
            && !!view.rosterStarBadgeNumber?.getComponent(Sprite);
    }

    /** 名册、布阵和主线静态卡片共用同一套六档品质底图。 */
    public static qualityIndex(star: number): number {
        return star <= 0 ? 0 : star >= 10 ? 5 : Math.min(4, Math.max(1, star - 1));
    }

    /**
     * 按名册星级规则更新品质、金紫星和高星翼徽。
     * @param isCurrent 异步翼徽赋图时判断列表格是否仍显示这轮数据；阵位由同节点请求栅栏负责取消旧图。
     */
    public static paintRank(view: HeroPortraitRankBindingsData, star: number, isCurrent?: () => boolean): void {
        const rarity = HeroPortraitDisplayUtils.qualityIndex(star);
        view.rosterFrame!.spriteFrame = view.rosterFrames[rarity];
        const appearance = HeroGrowthDisplayUtils.starAppearance(star);
        const frame = view.rosterStarFrames[star > 5 ? 1 : 0];
        HeroPortraitDisplayUtils.paintStars(view.stars, appearance.count, frame);
        HeroPortraitDisplayUtils.paintBadge(view.rosterStarBadge!, appearance.badge, isCurrent);
        HeroPortraitDisplayUtils.paintBadge(view.rosterStarBadgeNumber!, appearance.number, isCurrent);
    }

    /** 只显示当前档位需要的星星，实际位置交给预制体内的水平布局。 */
    public static paintStars(stars: readonly Node[], count: number, frame?: SpriteFrame): void {
        const visibleCount = Math.min(5, Math.max(0, count));
        for (const [index, node] of stars.entries()) {
            node.active = index < visibleCount;
            if (node.active && frame) {
                node.getComponent(Sprite)!.spriteFrame = frame;
            }
        }
    }

    /** 共鸣等级用青绿色，格子复用或清空时恢复正常白字。 */
    public static paintLevel(label: Label, level: number | null, resonating = false): void {
        label.color = resonating ? new Color(65, 255, 204) : Color.WHITE;
        label.node.active = level !== null;
        label.string = level === null ? "" : String(level);
    }

    /** 先清除旧翼徽图，再交给 GlobalRes 复用同图或加载当前星级的资源。 */
    private static paintBadge(node: Node, source: string | null, isCurrent?: () => boolean): void {
        node.active = source !== null;
        node.getComponent(Sprite)!.spriteFrame = null;
        GlobalRes.setSprite(node, source, isCurrent);
    }
}
