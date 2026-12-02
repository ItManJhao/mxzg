/**
 * 可见区域、窄屏收拢比例与横向边距计算，坐标基准由设计分辨率或调用方提供。
 */
import { DESIGN_HEIGHT, DESIGN_WIDTH } from "./DesignResolution";
export interface VisibleBox {
    width: number;
    height: number;
}
export interface HorizontalFill {
    left: number;
    right: number;
    width: number;
}
/** 通用视口布局计算，不保留页面实例。 */
export class ChromeLayoutUtils {
    /** 仅通过静态入口使用，禁止创建无意义的工具实例。 */
    private constructor() {
    }

    /** 非正数退回设计分辨率，避免把栏宽收成 0。 */
    public static visibleBox(width: number, height: number): VisibleBox {
        return {
            width: ChromeLayoutUtils.positive(width, DESIGN_WIDTH),
            height: ChromeLayoutUtils.positive(height, DESIGN_HEIGHT),
        };
    }

    /** 可见宽小于布局设计宽时等比收拢，最大比例为 1。 */
    public static widthSqueeze(visibleW: number, designW: number): number {
        const design = ChromeLayoutUtils.positive(designW, DESIGN_WIDTH);
        const visible = ChromeLayoutUtils.positive(visibleW, design);
        if (visible >= design) {
            return 1;
        }
        return visible / design;
    }

    /**
     * Widget 左 + 右对齐后的边距。父节点居中放在可见区域上。
     * 父节点比可见区域窄时边距为负，栏会伸出父节点，铺满屏幕。
     */
    public static horizontalFillMargins(parentW: number, visibleW: number): HorizontalFill {
        const parent = ChromeLayoutUtils.positive(parentW, DESIGN_WIDTH);
        const visible = ChromeLayoutUtils.positive(visibleW, parent);
        const inset = (parent - visible) / 2;
        return { left: inset, right: inset, width: visible };
    }

    /** 保留有效正数，否则返回指定的设计尺寸回退值。 */
    private static positive(value: number, fallback: number): number {
        return typeof value === "number" && isFinite(value) && value > 0 ? value : fallback;
    }
}
