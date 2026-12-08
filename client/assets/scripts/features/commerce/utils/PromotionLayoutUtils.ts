/** 商业化壳按设计坐标布局顶部，子页下沿贴合主城底栏的实际视口高度。 */
export class PromotionLayoutUtils {
    public static readonly WIDTH = 640;
    public static readonly HEIGHT = 1015;
    public static readonly TOP_ROW_CENTER = 74;
    public static readonly TAB_TOP = 128;
    public static readonly TAB_WIDTH = 190;
    public static readonly TAB_HEIGHT = 132;
    public static readonly HEADER_HEIGHT = this.TAB_TOP + this.TAB_HEIGHT;

    private constructor() {}

    /** 底栏高度使用视口单位，其余栏位使用舞台设计单位。 */
    public static layout(visible: { width: number; height: number }, navigationHeight: number) {
        const scale = Math.min(visible.width / this.WIDTH, visible.height / this.HEIGHT);
        const height = (visible.height - navigationHeight) / scale;
        const top = height / 2;
        return { scale, height, top, contentY: -this.HEADER_HEIGHT / 2, contentHeight: height - this.HEADER_HEIGHT };
    }
}
