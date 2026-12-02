import type { SmithPreview } from "./data/SmithModelData";
export class SmithModel {
    /** 同会话各铁匠铺窗口共用的预演状态。 */
    public static readonly instance = new SmithModel();

    /** 上一次通过校验的预演；再次预演、提交结算或切换身份时清空。 */
    private currentPreview: SmithPreview | null = null;

    /** 返回当前可供界面确认的服务端预演。 */
    public get preview(): SmithPreview | null {
        return this.currentPreview;
    }

    /** 只接受控制器已核对本次请求后提交的预演，空值表示原预演已经失效。 */
    public replacePreview(preview: SmithPreview | null): void {
        this.currentPreview = preview;
    }
}
