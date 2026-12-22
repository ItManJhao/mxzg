/** 录像馆刷新、失权和跨模块展示事件。页面所有者决定播放与镜像的生命周期。 */
import type { BaseView } from "../../../kernel/framework/ui/BaseView";

export const VideoEvent = {
    CHANGED: "video.changed",
    INVALID: "video.invalid",
    RECONNECTED: "video.reconnected",
    SHARED: "video.shared",
    REPLAY: "video.replayReady",
    DETAIL: "video.detailReady",
} as const;

declare module "../../../kernel/framework/GlobalEvent" {
    interface EventPayloads {
        [VideoEvent.CHANGED]: undefined;
        [VideoEvent.INVALID]: undefined;
        [VideoEvent.RECONNECTED]: undefined;
        [VideoEvent.SHARED]: undefined;
        [VideoEvent.REPLAY]: { owner: BaseView; bytes: Uint8Array; videoType: number };
        [VideoEvent.DETAIL]: BaseView;
    }
}
