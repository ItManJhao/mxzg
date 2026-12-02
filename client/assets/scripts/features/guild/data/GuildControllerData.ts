/** 请求、回执与操作契约，供模块逻辑和装配入口共享。 */
/** 服务端校验的公会变更意图，模板字段只随实际操作发送。 */
export type GuildChange =
    | { readonly action: "CREATE"; readonly name: string; readonly description?: string; readonly badgeId?: number }
    | { readonly action: "UPDATE_NOTICE"; readonly guildId: string; readonly description: string }
    | { readonly action: "APPLY"; readonly guildId: string }
    | { readonly action: "APPROVE" | "REJECT"; readonly guildId: string; readonly applicantId: string }
    | { readonly action: "SET_DEPUTY" | "REMOVE_DEPUTY"; readonly guildId: string; readonly memberId: string }
    | { readonly action: "LEAVE"; readonly guildId: string };
