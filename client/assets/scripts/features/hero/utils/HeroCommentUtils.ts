/** 英雄评论输入提示与服务端业务失败翻译。正式内容审查和额度判定由服务端负责。 */
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";

export class HeroCommentUtils {
    /** 对齐 system 276，供输入区计数。 */
    public static get MAX_LENGTH(): number {
        const system = ProjectConfigStore.instance.getFileByPath("config/system") as {
            readonly rows: readonly { key: string; value: unknown }[];
        };
        return system.rows.find(row => row.key === "hero_comment_context_length")!.value as number;
    }

    private constructor() {}

    /** 单行评论不保留回车、换行和首尾空白。 */
    public static clean(content: string): string {
        return content.trim().replace(/[\r\n]/g, "");
    }

    /** 按 Unicode 码点计数，Latin-1 占一格，其余占两格。 */
    public static showLength(content: string): number {
        let length = 0;
        for (const character of this.clean(content)) {
            length += character.charCodeAt(0) <= 0xff ? 1 : 2;
        }
        return length;
    }

    /** 仅处理本模块的业务错误码。 */
    public static failure(code: string): string {
        return GlobalI18n.instance.t("hero.comment.failure." + code);
    }
}
