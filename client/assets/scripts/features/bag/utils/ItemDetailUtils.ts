/**
 * 普通道具、精英碎片及英雄材料的只读详情投影，语言直接查询唯一ProjectConfigStore。
 * 旧mode决定类型和按钮，库存上下文只决定入口是否可见；实际操作由View转交Controller，未恢复能力仍提示未开放。
 * 不保存玩家数量、期限、英雄或配置索引，不发请求；期限倒计时继续使用BagModel的真实服务器时间。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type {
    ItemDetailContext,
    ItemDetailDisplay,
    ItemPieceDisplay,
    ItemPieceProgress,
} from "../data/BagUtilityData";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig, ItemRow } from "../../../game/config/GlobalConfig";
import { GlobalLog } from "../../../kernel/core/GlobalLog";

/** 无状态展示工具，不维护另一份图标、配置或库存清单。 */
export class ItemDetailUtils {
    /** 工具仅提供静态查询，不创建实例。 */
    private constructor() {
    }

    /**
     * 读取旧isPiece样式；旧mode3和8才是碎片，mode9即使star为5也没有此样式。
     * 当前真实配置只有mode8；非法星级或需求返回null并按物品记录缺配置，不猜默认值。
     */
    public static piece(row: ItemRow): ItemPieceDisplay | null {
        if (row.mode !== 3 && row.mode !== 8) {
            return null;
        }
        if (!Number.isInteger(row.star) || row.star! < 1 || row.star! > 5 ||
            !Number.isSafeInteger(row.use_value) || row.use_value! <= 0) {
            ItemDetailUtils.warn(row.idx, "PIECE_CONFIG", "Invalid shard star count or fusion requirement");
            return null;
        }
        return { star: row.star!, required: row.use_value! };
    }

    /** 用真实库存数量计算格子完成度；非法数量返回null，不将未知数量冒充0。 */
    public static progress(piece: ItemPieceDisplay, quantity: number): ItemPieceProgress | null {
        if (!Number.isSafeInteger(quantity) || quantity < 0 ||
            !Number.isSafeInteger(piece.required) || piece.required <= 0) {
            return null;
        }
        return {
            current: quantity,
            required: piece.required,
            ratio: Math.min(1, quantity / piece.required),
            text: quantity + "/" + piece.required,
        };
    }

    /**
     * 生成当前mode2/8/9及原有期限mode17详情；其他模块返回null，不借此替代装备、精灵或灵器专页。
     * 缺正文允许显示明确占位，其余决定操作可见性的配置损坏则拒绝投影并记录一次。
     */
    public static read(row: ItemRow, context: ItemDetailContext,
        config = ProjectConfigStore.instance): ItemDetailDisplay | null {
        if (row.mode !== 2 && row.mode !== 8 && row.mode !== 9 && row.mode !== 17) {
            return null;
        }
        try {
            if (!Number.isSafeInteger(row.idx) || row.idx <= 0) {
                throw new Error("物品ID无效");
            }
            if (!Number.isInteger(row.use_type) || row.use_type! < 0 ||
                (row.decomposition !== 0 && row.decomposition !== 1)) {
                throw new Error("使用或分解显示条件缺失");
            }
            const piece = ItemDetailUtils.piece(row);
            if (row.mode === 8 && !piece) {
                return null;
            }
            const typeKey = row.mode === 8 ? 47530 : row.mode === 9 ? 47723 : 47215;
            const floating = ItemDetailUtils.floatingSource(row);
            const hasSource = ItemDetailUtils.hadesProduct(row) !== undefined || row.idx === 902036 || row.idx === 902037 || ItemDetailUtils.hasSource(row.source);
            const showDetail = piece !== null && context.inventory && context.specificHero === true;
            const bottomAction = showDetail ? "detail" : hasSource ? "source" : null;
            // 旧表的限时礼包与本服道具摊不同，说明和来源按钮应给出同一条获取路径。
            const description = row.idx === 902036 ? GlobalI18n.instance.t("goddess.fashion.heartSource")
                : ItemDetailUtils.hadesProduct(row) ? GlobalI18n.instance.t("hades.ticket.source")
                : ItemDetailUtils.findWord(config, row.content);
            const plain = description === null ? "" : ItemDetailUtils.plainText(description);
            const missingDescription = plain.trim().length === 0;
            if (missingDescription) {
                ItemDetailUtils.warn(row.idx, "CONTENT:" + row.content, "Description missing; other item details remain available");
            }
            const typePrefix = ItemDetailUtils.word(config, 47086);
            const typeName = ItemDetailUtils.word(config, typeKey);
            const typeSeparator = GlobalI18n.instance.locale === "en" ? " " : "";
            return {
                itemId: row.idx,
                typeLine: typePrefix + typeSeparator + typeName,
                description: missingDescription ? GlobalI18n.instance.t("bag.noDescription") : plain,
                richDescription: missingDescription ? GlobalI18n.instance.t("bag.noDescription") : ItemDetailUtils.richText(description!),
                missingDescription,
                piece,
                bottomAction,
                showSourceIcon: showDetail && hasSource,
                showUse: context.inventory && row.use_type! > 0,
                showDecompose: context.inventory && !context.timed && row.mode !== 17 && row.decomposition === 1,
                useLabel: ItemDetailUtils.word(config, 5327),
                detailLabel: !showDetail && ItemDetailUtils.hasSource(row.source, 77) ? GlobalI18n.instance.t("timetower.title")
                    : !showDetail && floating ? GlobalI18n.instance.t(floating === 76 ? "floating.title" : "floating.shop")
                    : ItemDetailUtils.fromItemStall(row) ? GlobalI18n.instance.t("bag.source.blackMarketItems")
                    : row.idx === 902037 ? GlobalI18n.instance.t("goddess.fashion.smelt")
                    : ItemDetailUtils.word(config, showDetail ? 47610 : 47243),
                decomposeLabel: ItemDetailUtils.word(config, 3921),
            };
        } catch (error) {
            ItemDetailUtils.warn(row.idx, "DISPLAY", error instanceof Error ? error.message : String(error));
            return null;
        }
    }

    /** 双券当前原表未填来源，补入来源 99 后仍按券种定位商品，不能仅凭来源跳转。 */
    public static hadesProduct(row: ItemRow): 22 | 23 | undefined {
        if (row.idx !== 901826 && row.idx !== 901827) {
            return undefined;
        }
        if (row.source && !ItemDetailUtils.hasSource(row.source, 99)) {
            return undefined;
        }
        return row.idx === 901826 ? 22 : 23;
    }

    /** 单服道具摊可直接获取的材料与门票。 */
    public static fromItemStall(row: ItemRow): boolean {
        return ItemDetailUtils.hadesProduct(row) !== undefined
            || row.idx === 902036
            || (row.idx === 902047 && ItemDetailUtils.hasSource(row.source, 87))
            || (row.idx === 906201 && ItemDetailUtils.hasSource(row.source, 86))
            || (row.idx === 901807 && ItemDetailUtils.hasSource(row.source, 34))
            || (row.idx === 901903 && ItemDetailUtils.hasSource(row.source, 78))
            || (row.idx === 902054 && ItemDetailUtils.hasSource(row.source, 99));
    }

    /** 来源 76 指向挑战，79 指向独立常驻商店，不受货架排序影响。 */
    public static floatingSource(row: ItemRow): 76 | 79 | undefined {
        if (ItemDetailUtils.hasSource(row.source, 76)) {
            return 76;
        }
        return ItemDetailUtils.hasSource(row.source, 79) ? 79 : undefined;
    }

    /** source为同源导出的JSON数组；未配置或空数组没有来源，损坏值不按字符串长度猜真。 */
    public static hasSource(raw: string | undefined, source?: number | "dragonShop"): boolean {
        if (raw === undefined || raw.trim() === "") {
            return false;
        }
        const value: unknown = JSON.parse(raw);
        if (!Array.isArray(value) || value.some(entry => entry === null || typeof entry !== "object" || Array.isArray(entry))) {
            throw new Error("物品来源配置不是有效数组");
        }
        if (source === "dragonShop") {
            return value.some(entry => entry.buy === 1 && entry.shop === 102000);
        }
        return source === undefined ? value.length > 0 : value.some(entry => entry.source === source);
    }

    /** 通过统一主键索引读取语言，不扫描整表，不把缺失键自身当作正文。 */
    private static findWord(config: ProjectConfigStore, key: number | string | undefined): string | null {
        if (key === undefined) {
            return null;
        }
        const row = config.getConfig(GlobalConfig.Language, key);
        return typeof row?.value === "string" && row.value.length > 0 ? row.value : null;
    }

    /** 类型及操作语言缺失会使展示语义不明，拒绝整次详情，不填任意名称。 */
    private static word(config: ProjectConfigStore, key: number): string {
        const value = ItemDetailUtils.findWord(config, key);
        if (value === null || value.trim() === "") {
            throw new Error("详情语言缺失：" + key);
        }
        return value;
    }

    /**
     * 将旧正文转为Cocos RichText，仅允许font的六位十六进制颜色和br换行。
     * 未支持标签只保留文字，不把原来的图片、事件或已存在的Cocos标记交给引擎执行。
     */
    public static richText(value: string): string {
        const fonts: boolean[] = [];
        const content = value.replace(/\\n/g, "\n").replace(/<[^>]*>/g, tag => {
            if (/^<br\s*\/?>$/i.test(tag)) {
                return "\n";
            }
            const color = /^<font\s+color\s*=\s*(['"])(#[0-9a-f]{6})\1\s*>$/i.exec(tag);
            if (color) {
                fonts.push(true);
                return "<color=" + color[2] + ">";
            }
            if (/^<font(?:\s[^>]*)?>$/i.test(tag)) {
                fonts.push(false);
            } else if (/^<\/font\s*>$/i.test(tag)) {
                return fonts.pop() ? "</color>" : "";
            }
            return "";
        });
        return content + fonts.reverse().filter(Boolean).map(() => "</color>").join("");
    }

    /** 先还原br及配置中的换行，再去旧标签，供纯文本显示及日志使用，不拼接相邻选项。 */
    private static plainText(value: string): string {
        return value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").replace(/\\n/g, "\n");
    }

    /** 配置缺失按物品和原因限频，不在本工具创建日志缓存或玩家提示。 */
    private static warn(itemId: number, reason: string, message: string): void {
        GlobalLog.shared.warnOnce("MODULE", "ItemDetailUtils", "ITEM_DISPLAY_MISSING:" + itemId + ":" + reason,
            "物品详情未完整展示：itemId=" + itemId + "；" + message);
    }
}
