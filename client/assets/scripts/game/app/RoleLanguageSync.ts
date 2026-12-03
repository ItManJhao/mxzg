/** 主城认证完成后把设备语种上报给当前角色，角色回包不修改本机偏好。 */
import { GlobalLog } from "../../kernel/core/GlobalLog";
import type { RoleProfile } from "../../features/account/data/AccountModelData";

export class RoleLanguageSync {
    private reported: { roleId: string; languageId: number } | null = null;

    public constructor(private readonly send: (languageId: number) => Promise<unknown>) {}

    /** 网络恢复后的角色资料更新可重试；同角色和语种的在途及成功上报复用同一意图。 */
    public observe(role: RoleProfile | null, languageId: number): void {
        if (!role) {
            this.reported = null;
            return;
        }
        if (!languageId || role.basics?.language === languageId
            || (this.reported?.roleId === role.id && this.reported.languageId === languageId)) {
            return;
        }
        const report = this.reported = { roleId: role.id, languageId };
        void this.send(languageId).catch(error => {
            if (this.reported === report) {
                this.reported = null;
                GlobalLog.shared.classified("APP", "warn", "RoleLanguageSync", "角色语言上报失败：" + String(error));
            }
        });
    }
}
