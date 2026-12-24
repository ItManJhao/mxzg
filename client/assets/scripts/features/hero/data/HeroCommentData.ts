/** 本服英雄评论的展示和请求关联数据。模板池和投票排序均以服务端列表为准。 */
export interface HeroCommentArgs {
    readonly templateId: number;
}

export interface HeroCommentEntry {
    readonly commentId: string;
    readonly authorRoleId: string;
    readonly authorName: string;
    readonly authorAvatar: number;
    readonly authorLevel: number;
    readonly content: string;
    readonly likes: number;
    readonly dislikes: number;
    readonly createdAt: number;
    readonly myVote: number;
    readonly hot: boolean;
}

export interface HeroCommentState extends HeroCommentArgs {
    readonly roleId: string;
    readonly heroLikeCount: number;
    readonly heroLiked: boolean;
    readonly myPostCount: number;
    readonly maxPostCount: number;
    readonly requiredReadLevel: number;
    readonly requiredWriteLevel: number;
    readonly entries: readonly HeroCommentEntry[];
}

export interface HeroCommentReceipt extends HeroCommentArgs {
    readonly requestId: string;
    readonly roleId: string;
}
