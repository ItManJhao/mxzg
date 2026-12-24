/** 主城角色等级变化时通知已打开的玩法目录，门槛和红点仍以当前快照为准。 */
export const CityDirectoryEvent = {
    LevelChanged: "home.cityDirectory.levelChanged",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [CityDirectoryEvent.LevelChanged]: undefined;
    }
}
