/** 录像馆列表、聊天分享和回执契约。战报按入口或分享编号单独获取，不存入列表。 */
export interface VideoParticipant {
    readonly roleId: string;
    readonly name: string;
    readonly level?: number;
    readonly avatarId?: number;
    readonly borderId?: number;
    readonly power?: number;
}

export interface VideoSummary {
    readonly entryId?: string;
    readonly replayId: string;
    readonly videoType: number;
    readonly scenario: string;
    readonly attacker: VideoParticipant;
    readonly defender: VideoParticipant;
    readonly won: boolean;
    readonly createdAtSeconds: number;
}

export type VideoShareArgs = { readonly entryId: string } | { readonly heroId: string };

export interface VideoHallState {
    readonly videoType: number;
    readonly enabledTypes: readonly number[];
    readonly entries: readonly VideoSummary[];
}

export interface VideoPersonalState {
    readonly kind: number;
    readonly entries: readonly VideoSummary[];
}

export interface VideoReplayState {
    readonly summary: VideoSummary;
    readonly battleReport: object;
}

export interface VideoShareReceipt {
    readonly requestId: string;
    readonly entryId?: string;
}
