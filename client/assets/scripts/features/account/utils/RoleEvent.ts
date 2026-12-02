/** 命名、个人空间子窗口和新手赠礼的界面通知。 */
import type { OwnedRoleTitleData, RoleDecorationsData } from "../data/AccountControllerData";

/** 仅通知命名窗口更新随机输入或恢复确认按钮，角色资料仍来自快照。 */
export const RoleNameEvent = {
    Suggested: "role-name:suggested",
    Submitted: "role-name:submitted",
} as const;

/** 个人空间子窗口的操作确认和只读目录通知。 */
export const RoleProfileEvent = {
    AppearanceSaved: "role-profile:appearance-saved",
    Images: "role-profile:images",
    Titles: "role-profile:titles",
    Decorations: "role-profile:decorations",
    DecorationSaved: "role-profile:decoration-saved",
    Renamed: "role-profile:renamed",
} as const;

/** 新手赠礼回包处理结束，供领取窗口恢复按钮。 */
export const WelcomeGiftFinished = "role-welcome-gift:finished";

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [RoleNameEvent.Suggested]: string | null;
        [RoleNameEvent.Submitted]: void;
        [RoleProfileEvent.AppearanceSaved]: boolean;
        [RoleProfileEvent.Images]: readonly number[] | null;
        [RoleProfileEvent.Titles]: readonly OwnedRoleTitleData[] | null;
        [RoleProfileEvent.Decorations]: RoleDecorationsData | null;
        [RoleProfileEvent.DecorationSaved]: boolean;
        [RoleProfileEvent.Renamed]: boolean;
        [WelcomeGiftFinished]: void;
    }
}
