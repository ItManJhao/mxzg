/** 发送时的英雄镜像。由分享详情回包和聊天卡片中的发送者昵称组成，独立于当前登录角色名册。 */
export interface HeroShareDetailState {
    readonly roleId: string;
    readonly shareId: string;
    readonly senderRoleId: string;
    readonly senderName: string;
    readonly hero: {
        readonly id: string;
        readonly templateId: number;
        /** 发送时的外观；旧镜像未带此字段。 */
        readonly fashionId?: number;
        readonly level: number;
        readonly star: number;
        readonly locked?: boolean;
        readonly deployed?: boolean;
        readonly stage?: number;
        readonly baseStats?: SharedStats;
        readonly panelStats?: {
            readonly values: SharedStats;
            readonly power?: number;
            readonly includedSources: readonly string[];
            readonly pendingSources: readonly string[];
            readonly complete: boolean;
        };
        readonly evolution?: { readonly type: number; readonly level: number; readonly skill?: SharedSkill };
        readonly equipment?: { readonly items: readonly (SharedItem & {
            readonly soulLevel: number;
            readonly soulSkill?: SharedSkill;
        })[] };
        readonly gems?: { readonly items: readonly SharedItem[] };
        readonly talents?: { readonly slots: readonly {
            readonly slot: number;
            readonly skillType: number;
            readonly level: number;
        }[] };
    };
    readonly skills: readonly SharedSkill[];
    readonly godEquipment: readonly (SharedItem & {
        readonly star: number;
        readonly quality: number;
        readonly modifiers: readonly { readonly type: number; readonly level: number }[];
        readonly attributes: readonly SharedAttribute[];
    })[];
    readonly artifacts: readonly SharedItem[];
    readonly artifactSlots: readonly { readonly slot: number; readonly heroId: string }[];
    readonly attributes: readonly SharedAttribute[];
}

interface SharedItem {
    readonly instanceId: string;
    readonly templateId: number;
    readonly slot: number;
    readonly heroId?: string;
}

interface SharedSkill {
    readonly skillId: number;
    readonly level: number;
}

interface SharedStats {
    readonly hp: number;
    readonly atk: number;
    readonly def: number;
    readonly spd: number;
}

interface SharedAttribute {
    readonly type: number;
    readonly value: number;
}
