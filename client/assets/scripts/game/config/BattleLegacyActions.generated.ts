/** 由 tools/export_battle_legacy_actions.py 生成。旧版与日服 battle/actions.lua 同源，行号见各键。
 * actions.lua SHA-256 644e2429db1ab41d0d501dc81f2b45c4424fad426561ba5a1f97554c9b8e9be0
 * herotype.json SHA-256 aa30d54813352a70c114852411d6020ed71dfa8b3e4fc00b89de4d189d982bf6
 * heroskill.json SHA-256 a973d71d8c65ce57cdc0a87a301dcaf1e1cc424d8ffc283919dcadecbd75f612
 * buffart.json SHA-256 920555eea013f15cd2a409ad33c465b3812a88f69bbcebccea8d98e28aa2298f
 * buff.json SHA-256 d349dbc935ff5627e41124e4c228bf39ab3aa827408a3bbeb9e24418a99c4c5b
 * effects/battle/skill SHA-256 36f96c5dc3e4684eb8f577ec30aa7960c3bc7164ed8c92e4fa8de45bb110b435
 * audio SHA-256 4389dc862c0521f9adae0e1dd1835db904a444801f26335341760b77b659a4e4
 */
export interface BattleLegacyAction {
    readonly idx: number;
    readonly type: number;
    readonly delay: number;
    readonly dimly: number;
    readonly shake: number;
    readonly ani_base: string;
    readonly file: string;
    readonly sound: string;
}

export const BATTLE_BUFF_ACTION_IDS: readonly number[] = [1130200,1135104,1135105,1135106,1150200,2050300,2121301,2121302,2121303,2130300,2160300,2220300,2220400,4096101,4096102,4096103,4130200,4131201,4131202,4131203,4161104,4161105,4161106,4163104,4163105,4163106,5131201,5131202,5131203];
export const BATTLE_MISSING_LAYER = 51701001;
export const BATTLE_MISSING_FORMAT = "skill-105050170/%d.png";
export const BATTLE_MISSING_SOUNDS: readonly string[] = ["skill-101050201-2","skill-102050073","skill-102050201-2","skill-103040120","skill-103040121","skill-103050191-2","skill-103050200-2","skill-103050210-2","skill-103050230","skill-103050231-3","skill-104050150-1","skill-104050151-1","skill-104050151-2","skill-105050090-1","skill-105050090-2","skill-105050091-2","skill-105050101-1","skill-105050111-1","skill-105050113-1","skill-105050113-2","skill-105050215"];
export const BATTLE_SKILL_FRAMES: Readonly<Record<string, number>> = {
    "skill-101010011/%d.png": 9,
    "skill-101020021/%d.png": 11,
    "skill-101030030/%d.png": 6,
    "skill-101040050/%d.png": 7,
    "skill-101040051/%d.png": 6,
    "skill-101040120-1/%d.png": 8,
    "skill-101040120-2/%d.png": 14,
    "skill-101040121/%d.png": 21,
    "skill-101050060/%d.png": 11,
    "skill-101050061/%d.png": 23,
    "skill-101050071/%d.png": 26,
    "skill-101050073/%d.png": 19,
    "skill-101050080-1/%d.png": 6,
    "skill-101050080-2/%d.png": 12,
    "skill-101050081-1/%d.png": 29,
    "skill-101050081/%d.png": 25,
    "skill-101050083/%d.png": 11,
    "skill-101050090/%d.png": 18,
    "skill-101050091-1/%d.png": 22,
    "skill-101050091/%d.png": 24,
    "skill-101050100/%d.png": 23,
    "skill-101050101/%d.png": 21,
    "skill-101050110/%d.png": 10,
    "skill-101050111/%d.png": 10,
    "skill-101050130/%d.png": 8,
    "skill-101050131-1/%d.png": 66,
    "skill-101050131/%d.png": 22,
    "skill-101050140/%d.png": 11,
    "skill-101050141-1/%d.png": 48,
    "skill-101050141/%d.png": 12,
    "skill-101050150/%d.png": 9,
    "skill-101050151-1/%d.png": 48,
    "skill-101050151/%d.png": 28,
    "skill-101050153/%d.png": 13,
    "skill-101050181/%d.png": 13,
    "skill-101050190/%d.png": 8,
    "skill-101050191/%d.png": 12,
    "skill-101050200-1/%d.png": 8,
    "skill-101050200-2/%d.png": 8,
    "skill-101050201-1/%d.png": 10,
    "skill-101050201-2/%d.png": 23,
    "skill-101050201-3/%d.png": 11,
    "skill-101050203/%d.png": 21,
    "skill-101050210-1/%d.png": 6,
    "skill-101050211-1/%d.png": 11,
    "skill-101050211-2/%d.png": 5,
    "skill-101050213/%d.png": 17,
    "skill-101050220-1/%d.png": 4,
    "skill-101050220-2/%d.png": 16,
    "skill-101050221-1/%d.png": 68,
    "skill-101050221/%d.png": 15,
    "skill-101050223/%d.png": 12,
    "skill-101050230/%d.png": 16,
    "skill-101050231-1/%d.png": 29,
    "skill-101050231/%d.png": 20,
    "skill-101050233/%d.png": 23,
    "skill-102010011/%d.png": 4,
    "skill-102020021/%d.png": 14,
    "skill-102030031/%d.png": 8,
    "skill-102040040/%d.png": 14,
    "skill-102040041/%d.png": 8,
    "skill-102040041/arrow-%d.png": 5,
    "skill-102040050/%d.png": 11,
    "skill-102040051/%d.png": 10,
    "skill-102040130/%d.png": 9,
    "skill-102040131/%d.png": 28,
    "skill-102050060/%d.png": 8,
    "skill-102050061/%d.png": 11,
    "skill-102050071/%d.png": 17,
    "skill-102050080/%d.png": 7,
    "skill-102050081-1/%d.png": 44,
    "skill-102050081/%d.png": 17,
    "skill-102050090/%d.png": 11,
    "skill-102050091-1/%d.png": 33,
    "skill-102050091/%d.png": 15,
    "skill-102050093/%d.png": 11,
    "skill-102050100/%d.png": 18,
    "skill-102050101-1/%d.png": 16,
    "skill-102050101/%d.png": 14,
    "skill-102050110/%d.png": 18,
    "skill-102050111-1/%d.png": 41,
    "skill-102050111/%d.png": 20,
    "skill-102050113/%d.png": 20,
    "skill-102050140/%d.png": 15,
    "skill-102050141-1/%d.png": 53,
    "skill-102050141/%d.png": 22,
    "skill-102050143/%d.png": 20,
    "skill-102050150/%d.png": 14,
    "skill-102050151-1/%d.png": 20,
    "skill-102050151/%d.png": 15,
    "skill-102050181/%d.png": 12,
    "skill-102050191/%d.png": 7,
    "skill-102050200/%d.png": 7,
    "skill-102050201-1/%d.png": 5,
    "skill-102050201-2/%d.png": 10,
    "skill-102050201-3/%d.png": 39,
    "skill-102050203/%d.png": 9,
    "skill-102050210/%d.png": 11,
    "skill-102050211-1/%d.png": 22,
    "skill-102050211/%d.png": 13,
    "skill-102050213/%d.png": 20,
    "skill-102050220/%d.png": 11,
    "skill-102050221-1/%d.png": 19,
    "skill-102050221/%d.png": 23,
    "skill-102050223/%d.png": 15,
    "skill-102050230/%d.png": 8,
    "skill-102050231/%d.png": 17,
    "skill-102050233/%d.png": 22,
    "skill-102050233_1/%d.png": 22,
    "skill-103010011/%d.png": 7,
    "skill-103020021/%d.png": 15,
    "skill-103030030/%d.png": 12,
    "skill-103030031/%d.png": 9,
    "skill-103040041/%d.png": 11,
    "skill-103040050/%d.png": 8,
    "skill-103040051/%d.png": 10,
    "skill-103040120/%d.png": 11,
    "skill-103040121/%d.png": 21,
    "skill-103050060/%d.png": 18,
    "skill-103050061/%d.png": 10,
    "skill-103050070/%d.png": 16,
    "skill-103050071-1/%d.png": 20,
    "skill-103050071/%d.png": 14,
    "skill-103050073/%d.png": 17,
    "skill-103050080/%d.png": 10,
    "skill-103050081-1/%d.png": 9,
    "skill-103050081/%d.png": 14,
    "skill-103050083/%d.png": 8,
    "skill-103050090/%d.png": 12,
    "skill-103050091-1/%d.png": 20,
    "skill-103050091/%d.png": 9,
    "skill-103050100/%d.png": 10,
    "skill-103050101/%d.png": 13,
    "skill-103050103/%d.png": 14,
    "skill-103050110/%d.png": 14,
    "skill-103050111/%d.png": 11,
    "skill-103050130/%d.png": 14,
    "skill-103050131/%d.png": 12,
    "skill-103050140/%d.png": 10,
    "skill-103050141-1/%d.png": 23,
    "skill-103050141/%d.png": 17,
    "skill-103050150/%d.png": 7,
    "skill-103050151-1/%d.png": 36,
    "skill-103050151/%d.png": 23,
    "skill-103050181/%d.png": 11,
    "skill-103050191-1/%d.png": 7,
    "skill-103050191-2/%d.png": 10,
    "skill-103050200-1/%d.png": 7,
    "skill-103050200-2/%d.png": 9,
    "skill-103050201-1/%d.png": 18,
    "skill-103050201/%d.png": 21,
    "skill-103050203/%d.png": 10,
    "skill-103050210-1/%d.png": 7,
    "skill-103050210-2/%d.png": 5,
    "skill-103050211-1/%d.png": 52,
    "skill-103050211/%d.png": 17,
    "skill-103050220/%d.png": 9,
    "skill-103050221-1/%d.png": 55,
    "skill-103050221/%d.png": 18,
    "skill-103050230/%d.png": 11,
    "skill-103050231-1/%d.png": 9,
    "skill-103050231-2/%d.png": 9,
    "skill-103050231-3/%d.png": 13,
    "skill-104030011/%d.png": 6,
    "skill-104040020/%d.png": 9,
    "skill-104040021/%d.png": 9,
    "skill-104040031/%d.png": 9,
    "skill-104050040/%d.png": 6,
    "skill-104050041-1/%d.png": 13,
    "skill-104050041/%d.png": 11,
    "skill-104050050/%d.png": 7,
    "skill-104050051-1/%d.png": 45,
    "skill-104050051/%d.png": 11,
    "skill-104050053/%d.png": 10,
    "skill-104050060/%d.png": 14,
    "skill-104050061-1/%d.png": 42,
    "skill-104050061/%d.png": 18,
    "skill-104050063/%d.png": 11,
    "skill-104050070/%d.png": 11,
    "skill-104050071-1/%d.png": 20,
    "skill-104050071/%d.png": 6,
    "skill-104050073/%d.png": 12,
    "skill-104050080/%d.png": 8,
    "skill-104050081/%d.png": 10,
    "skill-104050090/%d.png": 6,
    "skill-104050091-1/%d.png": 16,
    "skill-104050091/%d.png": 25,
    "skill-104050100/%d.png": 15,
    "skill-104050101-1/%d.png": 26,
    "skill-104050101/%d.png": 26,
    "skill-104050103/%d.png": 18,
    "skill-104050140/%d.png": 11,
    "skill-104050141-1/%d.png": 45,
    "skill-104050141/%d.png": 23,
    "skill-104050143/%d.png": 10,
    "skill-104050150-1/%d.png": 8,
    "skill-104050151-1/%d.png": 24,
    "skill-104050151-2/%d.png": 9,
    "skill-104050153/%d.png": 21,
    "skill-104050160/%d.png": 11,
    "skill-104050161-1/%d.png": 10,
    "skill-104050161/%d.png": 19,
    "skill-104050163/%d.png": 20,
    "skill-104050170/%d.png": 15,
    "skill-104050171-1/%d.png": 19,
    "skill-104050171/%d.png": 20,
    "skill-104050173/%d.png": 24,
    "skill-104050180/%d.png": 17,
    "skill-104050181/%d.png": 15,
    "skill-104050183-1/%d.png": 20,
    "skill-104050183/%d.png": 18,
    "skill-104050184/%d.png": 23,
    "skill-104050190/%d.png": 12,
    "skill-104050191/%d.png": 25,
    "skill-104050193/%d.png": 26,
    "skill-104050200/%d.png": 20,
    "skill-104050201/%d.png": 25,
    "skill-104050203-1/%d.png": 38,
    "skill-104050203/%d.png": 31,
    "skill-105030011/%d.png": 6,
    "skill-105040021/%d.png": 18,
    "skill-105040030/%d.png": 9,
    "skill-105040031/%d.png": 8,
    "skill-105050040/%d.png": 10,
    "skill-105050041-1/%d.png": 57,
    "skill-105050041/%d.png": 18,
    "skill-105050050/%d.png": 12,
    "skill-105050051-1/%d.png": 8,
    "skill-105050051/%d.png": 19,
    "skill-105050053/%d.png": 20,
    "skill-105050060/%d.png": 8,
    "skill-105050061-1/%d.png": 24,
    "skill-105050061/%d.png": 9,
    "skill-105050063/%d.png": 11,
    "skill-105050070/%d.png": 7,
    "skill-105050071/%d.png": 11,
    "skill-105050080/%d.png": 10,
    "skill-105050081/%d.png": 17,
    "skill-105050090-1/%d.png": 3,
    "skill-105050090-2/%d.png": 4,
    "skill-105050091-1/%d.png": 34,
    "skill-105050091-2/%d.png": 3,
    "skill-105050093/%d.png": 10,
    "skill-105050100/%d.png": 10,
    "skill-105050101-1/%d.png": 63,
    "skill-105050101/%d.png": 26,
    "skill-105050103/%d.png": 17,
    "skill-105050110/%d.png": 9,
    "skill-105050111-1/%d.png": 47,
    "skill-105050111/%d.png": 27,
    "skill-105050113-1/%d.png": 12,
    "skill-105050113-2/%d.png": 11,
    "skill-105050140/%d.png": 9,
    "skill-105050141/%d.png": 18,
    "skill-105050143/%d.png": 13,
    "skill-105050150-1/%d.png": 14,
    "skill-105050151-1/%d.png": 14,
    "skill-105050151-2/%d.png": 14,
    "skill-105050160/%d.png": 13,
    "skill-105050161-1/%d.png": 14,
    "skill-105050161/%d.png": 20,
    "skill-105050163/%d.png": 19,
    "skill-105050171/%d.png": 27,
    "skill-105050173-1/%d.png": 29,
    "skill-105050173/%d.png": 24,
    "skill-105050180/%d.png": 9,
    "skill-105050181-1/%d.png": 12,
    "skill-105050181/%d.png": 26,
    "skill-105050183/%d.png": 24,
    "skill-105050190/%d.png": 13,
    "skill-105050191/%d.png": 19,
    "skill-105050191_1/%d.png": 15,
    "skill-105050193/%d.png": 15,
    "skill-105050193_1/%d.png": 14,
    "skill-105050200/%d.png": 11,
    "skill-105050201/%d.png": 26,
    "skill-105050203/%d.png": 22,
    "skill-105050210/%d.png": 12,
    "skill-105050211/%d.png": 16,
    "skill-105050213-1/%d.png": 15,
    "skill-105050213/%d.png": 19,
    "skill-105050215/%d.png": 21,
    "skill-105050216/%d.png": 10,
    "skill-105050217/%d.png": 16,
    "skill-105100141-1/%d.png": 26,
};

export const BATTLE_LEGACY_ACTIONS: Readonly<Record<number, readonly BattleLegacyAction[]>> = {
    1010100: [ // actions.lua:3
        {"idx":10101000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.0,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":10101001,"type":6,"delay":25,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[\"skill-101030030\"]"},
    ],
    1011101: [ // actions.lua:27
        {"idx":10111010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-101010011\"]"},
        {"idx":10111011,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101010011/%d.png\",\"anchor_x\":0.5,\"duration\":0.025,\"scale_x\":1.7,\"scale_y\":1.7}","file":"[\"skill-101010011\"]","sound":"[]"},
    ],
    1011102: [ // actions.lua:51
        {"idx":10111020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-101010011\"]"},
        {"idx":10111021,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101010011/%d.png\",\"anchor_x\":0.5,\"duration\":0.025,\"scale_x\":1.7,\"scale_y\":1.7}","file":"[\"skill-101010011\"]","sound":"[]"},
    ],
    1011103: [ // actions.lua:75
        {"idx":10111030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-101010011\"]"},
        {"idx":10111031,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101010011/%d.png\",\"anchor_x\":0.5,\"duration\":0.025,\"scale_x\":1.7,\"scale_y\":1.7}","file":"[\"skill-101010011\"]","sound":"[]"},
    ],
    1020100: [ // actions.lua:99
        {"idx":10201000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.0}","file":"[]","sound":"[]"},
        {"idx":10201001,"type":6,"delay":25,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101030030/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.5,\"duration\":0.06,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-101030030\"]","sound":"[\"skill-101030030\"]"},
    ],
    1021101: [ // actions.lua:123
        {"idx":10211010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.4}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1021102: [ // actions.lua:137
        {"idx":10211020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.4}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1021103: [ // actions.lua:151
        {"idx":10211030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.4}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1030100: [ // actions.lua:168
        {"idx":10301000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.0}","file":"[]","sound":"[]"},
        {"idx":10301001,"type":6,"delay":25,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101030030/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.5,\"duration\":0.06,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-101030030\"]","sound":"[\"skill-101030030\"]"},
    ],
    1031101: [ // actions.lua:192
        {"idx":10311010,"type":2,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":10311011,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101020021/%d.png\",\"anchor_y\":0.25,\"duration\":0.04,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1031102: [ // actions.lua:216
        {"idx":10311020,"type":2,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":10311021,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101020021/%d.png\",\"anchor_y\":0.25,\"duration\":0.04,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1031103: [ // actions.lua:240
        {"idx":10311030,"type":2,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":10311031,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101020021/%d.png\",\"anchor_y\":0.25,\"duration\":0.04,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1040100: [ // actions.lua:264
        {"idx":10401000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101040050/%d.png\",\"scale_x\":2.6,\"scale_y\":2.6}","file":"[\"skill-101040050\"]","sound":"[\"skill-101040050\"]"},
    ],
    1041101: [ // actions.lua:278
        {"idx":10411010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.35}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1041102: [ // actions.lua:292
        {"idx":10411020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.35}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1041103: [ // actions.lua:306
        {"idx":10411030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.35}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1050100: [ // actions.lua:320
        {"idx":10501000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101040050/%d.png\",\"scale_x\":2.6,\"scale_y\":2.6}","file":"[\"skill-101040050\"]","sound":"[\"skill-101040050\"]"},
    ],
    1051101: [ // actions.lua:334
        {"idx":10511010,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":10511011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1051102: [ // actions.lua:358
        {"idx":10511020,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":10511021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1051103: [ // actions.lua:382
        {"idx":10511030,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":10511031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1060100: [ // actions.lua:578
        {"idx":10601000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050060/%d.png\",\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-101050060\"]","sound":"[\"skill-101050060\"]"},
    ],
    1061101: [ // actions.lua:592
        {"idx":10611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101050061/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.325,\"anchor_x\":0.625}","file":"[\"skill-101050061\"]","sound":"[\"skill-101050061\"]"},
        {"idx":10611011,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1061102: [ // actions.lua:616
        {"idx":10611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101050061/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.325,\"anchor_x\":0.625}","file":"[\"skill-101050061\"]","sound":"[\"skill-101050061\"]"},
        {"idx":10611021,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1061103: [ // actions.lua:640
        {"idx":10611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101050061/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.325,\"anchor_x\":0.625}","file":"[\"skill-101050061\"]","sound":"[\"skill-101050061\"]"},
        {"idx":10611031,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1070100: [ // actions.lua:664
        {"idx":10701000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2}","file":"[]","sound":"[\"skill-102050060\"]"},
    ],
    1071101: [ // actions.lua:678
        {"idx":10711010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711011,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1071102: [ // actions.lua:702
        {"idx":10711020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711021,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1071103: [ // actions.lua:726
        {"idx":10711030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711031,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1071104: [ // actions.lua:750
        {"idx":10711040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711041,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1071105: [ // actions.lua:774
        {"idx":10711050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711051,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1071106: [ // actions.lua:798
        {"idx":10711060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10711061,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073101: [ // actions.lua:822
        {"idx":10731010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731011,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073102: [ // actions.lua:846
        {"idx":10731020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731021,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073103: [ // actions.lua:870
        {"idx":10731030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731031,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073104: [ // actions.lua:894
        {"idx":10731040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731041,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073105: [ // actions.lua:918
        {"idx":10731050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731051,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1073106: [ // actions.lua:942
        {"idx":10731060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10731061,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050073/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050073\"]","sound":"[]"},
    ],
    1075101: [ // actions.lua:966
        {"idx":10751010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.6,\"attack_delay\":0.1,\"action_time\":2.0}","file":"[]","sound":"[\"skill-101050111\"]"},
        {"idx":10751011,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050071/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-101050071\"]","sound":"[]"},
    ],
    1075102: [ // actions.lua:990
        {"idx":10751020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.6,\"attack_delay\":0.1,\"action_time\":2.0}","file":"[]","sound":"[\"skill-101050111\"]"},
        {"idx":10751021,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050071/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-101050071\"]","sound":"[]"},
    ],
    1075103: [ // actions.lua:1014
        {"idx":10751030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.6,\"attack_delay\":0.1,\"action_time\":2.0}","file":"[]","sound":"[\"skill-101050111\"]"},
        {"idx":10751031,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050071/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-101050071\"]","sound":"[]"},
    ],
    1080100: [ // actions.lua:1038
        {"idx":10801000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050080-1/%d.png\",\"duration\":0.02}","file":"[\"skill-101050080-1\"]","sound":"[\"skill-101050080\"]"},
        {"idx":10801001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050080-2/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-101050080-2\"]","sound":"[]"},
    ],
    1081101: [ // actions.lua:1062
        {"idx":10811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811011,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811012,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1081102: [ // actions.lua:1096
        {"idx":10811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811021,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811022,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1081103: [ // actions.lua:1130
        {"idx":10811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811031,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811032,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1081104: [ // actions.lua:1164
        {"idx":10811040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811041,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811042,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1081105: [ // actions.lua:1198
        {"idx":10811050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811051,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811052,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1081106: [ // actions.lua:1232
        {"idx":10811060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":10811061,"type":9,"delay":75,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050081/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.45,\"duration\":0.04,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-101050081\"]","sound":"[\"skill-101050081\"]"},
        {"idx":10811062,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050081-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":-0.1,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050081-1\"]","sound":"[]"},
    ],
    1083101: [ // actions.lua:1266
        {"idx":10831010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831011,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1083102: [ // actions.lua:1290
        {"idx":10831020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831021,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1083103: [ // actions.lua:1314
        {"idx":10831030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831031,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1083104: [ // actions.lua:1338
        {"idx":10831040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831041,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1083105: [ // actions.lua:1362
        {"idx":10831050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831051,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1083106: [ // actions.lua:1386
        {"idx":10831060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":10831061,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050083/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-101050083\"]","sound":"[\"skill-101050083\"]"},
    ],
    1085101: [ // actions.lua:1410
        {"idx":10851010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-101050080-1/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.5}","file":"[\"skill-101050080-1\"]","sound":"[\"skill-1010500805\"]"},
        {"idx":10851011,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050080-2/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-101050080-2\"]","sound":"[]"},
    ],
    1085102: [ // actions.lua:1434
        {"idx":10851020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-101050080-1/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.5}","file":"[\"skill-101050080-1\"]","sound":"[\"skill-1010500805\"]"},
        {"idx":10851021,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050080-2/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-101050080-2\"]","sound":"[]"},
    ],
    1085103: [ // actions.lua:1458
        {"idx":10851030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-101050080-1/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.5}","file":"[\"skill-101050080-1\"]","sound":"[\"skill-1010500805\"]"},
        {"idx":10851031,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050080-2/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-101050080-2\"]","sound":"[]"},
    ],
    1090100: [ // actions.lua:1584
        {"idx":10901000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-101050090/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.5,\"anchor_x\":0.5}","file":"[\"skill-101050090\"]","sound":"[\"skill-101050090\"]"},
    ],
    1091101: [ // actions.lua:1598
        {"idx":10911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":10911011,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050091/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-101050091\"]","sound":"[\"skill-101050091\"]"},
        {"idx":10911012,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050091-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.3,\"duration\":0.028,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050091-1\"]","sound":"[]"},
    ],
    1091102: [ // actions.lua:1632
        {"idx":10911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":10911021,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050091/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-101050091\"]","sound":"[\"skill-101050091\"]"},
        {"idx":10911022,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050091-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.3,\"duration\":0.028,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050091-1\"]","sound":"[]"},
    ],
    1091103: [ // actions.lua:1666
        {"idx":10911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":10911031,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050091/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-101050091\"]","sound":"[\"skill-101050091\"]"},
        {"idx":10911032,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050091-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.3,\"duration\":0.028,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050091-1\"]","sound":"[]"},
    ],
    1100100: [ // actions.lua:1700
        {"idx":11001000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-101050100/%d.png\",\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-101050100\"]","sound":"[\"skill-101050100\"]"},
    ],
    1101101: [ // actions.lua:1714
        {"idx":11011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11011011,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050101\"]","sound":"[\"skill-101040041\"]"},
    ],
    1101102: [ // actions.lua:1738
        {"idx":11011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11011021,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050101\"]","sound":"[\"skill-101040041\"]"},
    ],
    1101103: [ // actions.lua:1762
        {"idx":11011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11011031,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050101\"]","sound":"[\"skill-101040041\"]"},
    ],
    1103101: [ // actions.lua:1786
        {"idx":11031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11031011,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-101040041\"]"},
    ],
    1103102: [ // actions.lua:1810
        {"idx":11031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11031021,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-101040041\"]"},
    ],
    1103103: [ // actions.lua:1834
        {"idx":11031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11031031,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-101040041\"]"},
    ],
    1110200: [ // actions.lua:1858
        {"idx":11102000,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050110/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-101050110\"]","sound":"[\"skill-101050110\"]"},
        {"idx":11102001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.5,\"attack_delay\":0.8,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    1111201: [ // actions.lua:1882
        {"idx":11112010,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050111/%d.png\",\"anchor_y\":0.32,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050111\"]","sound":"[\"skill-101050111\"]"},
        {"idx":11112011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11112012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1111202: [ // actions.lua:1916
        {"idx":11112020,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050111/%d.png\",\"anchor_y\":0.32,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050111\"]","sound":"[\"skill-101050111\"]"},
        {"idx":11112021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11112022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1111203: [ // actions.lua:1950
        {"idx":11112030,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050111/%d.png\",\"anchor_y\":0.32,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050111\"]","sound":"[\"skill-101050111\"]"},
        {"idx":11112031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11112032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1120100: [ // actions.lua:1984
        {"idx":11201000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":1.2,\"format\":\"skill-101040120-1/%d.png\"}","file":"[\"skill-101040120-1\"]","sound":"[]"},
        {"idx":11201001,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101040120-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.55,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-101040120-2\"]","sound":"[]"},
    ],
    1121101: [ // actions.lua:2008
        {"idx":11211010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11211011,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040121/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"offset_x\":0.7,\"offset_y\":0.45,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101040121\"]","sound":"[\"skill-101040121\"]"},
    ],
    1121102: [ // actions.lua:2032
        {"idx":11211020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11211021,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040121/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"offset_x\":0.7,\"offset_y\":0.45,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101040121\"]","sound":"[\"skill-101040121\"]"},
    ],
    1121103: [ // actions.lua:2056
        {"idx":11211030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11211031,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040121/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"offset_x\":0.7,\"offset_y\":0.45,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101040121\"]","sound":"[\"skill-101040121\"]"},
    ],
    1130100: [ // actions.lua:2080
        {"idx":11301000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050130/%d.png\",\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050130\"]","sound":"[\"skill-101050130\"]"},
        {"idx":11301001,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1131201: [ // actions.lua:2104
        {"idx":11312010,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312012,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1131202: [ // actions.lua:2138
        {"idx":11312020,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312022,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1131203: [ // actions.lua:2172
        {"idx":11312030,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312032,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1131204: [ // actions.lua:2206
        {"idx":11312040,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312041,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312042,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1131205: [ // actions.lua:2240
        {"idx":11312050,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312051,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312052,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1131206: [ // actions.lua:2274
        {"idx":11312060,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050131\"]","sound":"[\"skill-101050131\"]"},
        {"idx":11312061,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":11312062,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050131-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.05,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050131-1\"]","sound":"[]"},
    ],
    1135101: [ // actions.lua:2308
        {"idx":11351010,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050130/%d.png\",\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050130\"]","sound":"[\"skill-101050130\"]"},
        {"idx":11351011,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1135102: [ // actions.lua:2332
        {"idx":11351020,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050130/%d.png\",\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050130\"]","sound":"[\"skill-101050130\"]"},
        {"idx":11351021,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1135103: [ // actions.lua:2356
        {"idx":11351030,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101050130/%d.png\",\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050130\"]","sound":"[\"skill-101050130\"]"},
        {"idx":11351031,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1140200: [ // actions.lua:2380
        {"idx":11402000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050140/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":0.9,\"scale_y\":0.9}","file":"[\"skill-101050140\"]","sound":"[\"skill-101050140\"]"},
        {"idx":11402001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.5,\"attack_delay\":0.8,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    1141101: [ // actions.lua:2404
        {"idx":11411010,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2.5,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[]"},
        {"idx":11411011,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050141/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050141\"]","sound":"[\"skill-101050141\"]"},
        {"idx":11411012,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.32,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050141-1\"]","sound":"[]"},
    ],
    1141102: [ // actions.lua:2438
        {"idx":11411020,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2.5,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[]"},
        {"idx":11411021,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050141/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050141\"]","sound":"[\"skill-101050141\"]"},
        {"idx":11411022,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.32,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050141-1\"]","sound":"[]"},
    ],
    1141103: [ // actions.lua:2472
        {"idx":11411030,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2.5,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[]"},
        {"idx":11411031,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050141/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050141\"]","sound":"[\"skill-101050141\"]"},
        {"idx":11411032,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.32,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050141-1\"]","sound":"[]"},
    ],
    1150100: [ // actions.lua:2506
        {"idx":11501000,"type":1,"delay":9,"dimly":1,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":11501001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-101050150/%d.png\",\"duration\":0.04,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.4}","file":"[\"skill-101050150\"]","sound":"[\"skill-101050150\"]"},
    ],
    1151201: [ // actions.lua:2530
        {"idx":11512010,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512012,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1151202: [ // actions.lua:2564
        {"idx":11512020,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512022,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1151203: [ // actions.lua:2598
        {"idx":11512030,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512032,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1151204: [ // actions.lua:2632
        {"idx":11512040,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512041,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512042,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1151205: [ // actions.lua:2666
        {"idx":11512050,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512051,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512052,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1151206: [ // actions.lua:2700
        {"idx":11512060,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050151/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151\"]","sound":"[\"skill-101050151\"]"},
        {"idx":11512061,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":11512062,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050151-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.18,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050151-1\"]","sound":"[]"},
    ],
    1153101: [ // actions.lua:2734
        {"idx":11531010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":11531011,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050153/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.45,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050153\"]","sound":"[\"skill-101050153\"]"},
    ],
    1153102: [ // actions.lua:2758
        {"idx":11531020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":11531021,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050153/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.45,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050153\"]","sound":"[\"skill-101050153\"]"},
    ],
    1153103: [ // actions.lua:2782
        {"idx":11531030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":11531031,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050153/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.45,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050153\"]","sound":"[\"skill-101050153\"]"},
    ],
    1160100: [ // actions.lua:406
        {"idx":11601000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101040050/%d.png\",\"scale_x\":2.6,\"scale_y\":2.6}","file":"[\"skill-101040050\"]","sound":"[\"skill-101040050\"]"},
    ],
    1161101: [ // actions.lua:420
        {"idx":11611010,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11611011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1161102: [ // actions.lua:444
        {"idx":11611020,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11611021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1161103: [ // actions.lua:468
        {"idx":11611030,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11611031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1170100: [ // actions.lua:492
        {"idx":11701000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.4,\"action_time\":0.4,\"format\":\"skill-101040050/%d.png\",\"scale_x\":2.6,\"scale_y\":2.6}","file":"[\"skill-101040050\"]","sound":"[\"skill-101040050\"]"},
    ],
    1171101: [ // actions.lua:506
        {"idx":11711010,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11711011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1171102: [ // actions.lua:530
        {"idx":11711020,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11711021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1171103: [ // actions.lua:554
        {"idx":11711030,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.55,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-101040051\"]"},
        {"idx":11711031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101040051/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101040051\"]","sound":"[]"},
    ],
    1180100: [ // actions.lua:2806
        {"idx":11801000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101020021/%d.png\",\"duration\":0.1,\"scale_x\":2.0,\"scale_y\":2.0,\"anchor_y\":0.2}","file":"[\"skill-101020021\"]","sound":"[\"skill-101020021\"]"},
    ],
    1181101: [ // actions.lua:2820
        {"idx":11811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11811011,"type":9,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050181/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050181\"]","sound":"[\"skill-101050181\"]"},
        {"idx":11811012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1181102: [ // actions.lua:2854
        {"idx":11811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11811021,"type":9,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050181/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050181\"]","sound":"[\"skill-101050181\"]"},
        {"idx":11811022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1181103: [ // actions.lua:2888
        {"idx":11811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11811031,"type":9,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050181/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050181\"]","sound":"[\"skill-101050181\"]"},
        {"idx":11811032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1190100: [ // actions.lua:2922
        {"idx":11901000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.5,\"attack_delay\":0.4}","file":"[]","sound":"[]"},
        {"idx":11901001,"type":6,"delay":24,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-101050190/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"anchor_x\":0.3,\"anchor_y\":0.35}","file":"[\"skill-101050190\"]","sound":"[\"skill-101050190\"]"},
    ],
    1191101: [ // actions.lua:2946
        {"idx":11911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11911011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050191/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050191\"]","sound":"[\"skill-101050191\"]"},
        {"idx":11911012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1191102: [ // actions.lua:2980
        {"idx":11911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11911021,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050191/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050191\"]","sound":"[\"skill-101050191\"]"},
        {"idx":11911022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1191103: [ // actions.lua:3014
        {"idx":11911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":11911031,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050191/%d.png\",\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-101050191\"]","sound":"[\"skill-101050191\"]"},
        {"idx":11911032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    1200100: [ // actions.lua:3048
        {"idx":12001000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-101050200-1/%d.png\",\"duration\":0.02}","file":"[\"skill-101050200-1\"]","sound":"[]"},
        {"idx":12001001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050200-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050200-2\"]","sound":"[]"},
    ],
    1201101: [ // actions.lua:3072
        {"idx":12011010,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.7,\"action_time\":1,\"format\":\"skill-101050201-1/%d.png\",\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.02}","file":"[\"skill-101050201-1\"]","sound":"[\"skill-101050201-1\"]"},
        {"idx":12011011,"type":7,"delay":130,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-2/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.07,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050201-2\"]","sound":"[]"},
        {"idx":12011012,"type":6,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-3/%d.png\",\"anchor_x\":0.25,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050201-3\"]","sound":"[]"},
    ],
    1201102: [ // actions.lua:3106
        {"idx":12011020,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.7,\"action_time\":1,\"format\":\"skill-101050201-1/%d.png\",\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.02}","file":"[\"skill-101050201-1\"]","sound":"[\"skill-101050201-1\"]"},
        {"idx":12011021,"type":7,"delay":130,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-2/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.07,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050201-2\"]","sound":"[]"},
        {"idx":12011022,"type":6,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-3/%d.png\",\"anchor_x\":0.25,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050201-3\"]","sound":"[]"},
    ],
    1201103: [ // actions.lua:3140
        {"idx":12011030,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.7,\"action_time\":1,\"format\":\"skill-101050201-1/%d.png\",\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.02}","file":"[\"skill-101050201-1\"]","sound":"[\"skill-101050201-1\"]"},
        {"idx":12011031,"type":7,"delay":130,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-2/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.07,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050201-2\"]","sound":"[]"},
        {"idx":12011032,"type":6,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050201-3/%d.png\",\"anchor_x\":0.25,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1.3,\"scale_y\":1.3}","file":"[\"skill-101050201-3\"]","sound":"[]"},
    ],
    1203101: [ // actions.lua:3174
        {"idx":12031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031011,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1203102: [ // actions.lua:3198
        {"idx":12031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031021,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1203103: [ // actions.lua:3222
        {"idx":12031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031031,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1203104: [ // actions.lua:3246
        {"idx":12031040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031041,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1203105: [ // actions.lua:3270
        {"idx":12031050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031051,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1203106: [ // actions.lua:3294
        {"idx":12031060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.2}","file":"[]","sound":"[]"},
        {"idx":12031061,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050203/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050203\"]","sound":"[\"skill-101050203\"]"},
    ],
    1210100: [ // actions.lua:3390
        {"idx":12101000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-101050210-1/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.3,\"anchor_x\":0.5,\"flipped\":1}","file":"[\"skill-101050210-1\"]","sound":"[\"skill-101020021\"]"},
    ],
    1211101: [ // actions.lua:3404
        {"idx":12111010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111011,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111012,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1211102: [ // actions.lua:3438
        {"idx":12111020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111021,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111022,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1211103: [ // actions.lua:3472
        {"idx":12111030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111031,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111032,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1211104: [ // actions.lua:3506
        {"idx":12111040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111041,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111042,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1211105: [ // actions.lua:3540
        {"idx":12111050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111051,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111052,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1211106: [ // actions.lua:3574
        {"idx":12111060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":12111061,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-101050211-1/%d.png\",\"anchor_y\":0.6,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-101050211-1\"]","sound":"[\"skill-101040041\"]"},
        {"idx":12111062,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050211-2/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050211-2\"]","sound":"[]"},
    ],
    1213101: [ // actions.lua:3608
        {"idx":12131010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":12131011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050213/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"duration\":0.1}","file":"[\"skill-101050213\"]","sound":"[\"skill-101050213\"]"},
    ],
    1213102: [ // actions.lua:3632
        {"idx":12131020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":12131021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050213/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"duration\":0.1}","file":"[\"skill-101050213\"]","sound":"[\"skill-101050213\"]"},
    ],
    1213103: [ // actions.lua:3656,3680,3704,3728
        {"idx":12131030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":12131031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050213/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"duration\":0.1}","file":"[\"skill-101050213\"]","sound":"[\"skill-101050213\"]"},
    ],
    1220100: [ // actions.lua:3752
        {"idx":12201000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.4,\"format\":\"skill-101050220-1/%d.png\",\"duration\":0.02}","file":"[\"skill-101050220-1\"]","sound":"[\"skill-101050220-1\"]"},
        {"idx":12201001,"type":7,"delay":28,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050220-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-101050220-2\"]","sound":"[\"skill-101050220-2\"]"},
    ],
    1221101: [ // actions.lua:3776
        {"idx":12211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211011,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211012,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1221102: [ // actions.lua:3810
        {"idx":12211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211021,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211022,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1221103: [ // actions.lua:3844
        {"idx":12211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211031,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211032,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1221104: [ // actions.lua:3878
        {"idx":12211040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211041,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211042,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1221105: [ // actions.lua:3912
        {"idx":12211050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211051,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211052,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1221106: [ // actions.lua:3946
        {"idx":12211060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12211061,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221\"]","sound":"[\"skill-101050221\"]"},
        {"idx":12211062,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050221-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-101050221-1\"]","sound":"[]"},
    ],
    1223101: [ // actions.lua:3980
        {"idx":12231010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12231011,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050223/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-101050223\"]","sound":"[\"skill-101050223\"]"},
    ],
    1223102: [ // actions.lua:4004
        {"idx":12231020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12231021,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050223/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-101050223\"]","sound":"[\"skill-101050223\"]"},
    ],
    1223103: [ // actions.lua:4028
        {"idx":12231030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12231031,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050223/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-101050223\"]","sound":"[\"skill-101050223\"]"},
    ],
    1230100: [ // actions.lua:4124
        {"idx":12301000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.4,\"format\":\"skill-101050230/%d.png\",\"duration\":0.02,\"scale_x\":4.5,\"scale_y\":4.5,\"anchor_y\":0.5,\"anchor_x\":0.5,\"flipped\":1}","file":"[\"skill-101050230\"]","sound":"[\"skill-101050230\"]"},
    ],
    1231101: [ // actions.lua:4138
        {"idx":12311010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12311011,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050231\"]","sound":"[\"skill-101050231\"]"},
        {"idx":12311012,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050231-1\"]","sound":"[]"},
    ],
    1231102: [ // actions.lua:4172
        {"idx":12311020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12311021,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050231\"]","sound":"[\"skill-101050231\"]"},
        {"idx":12311022,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050231-1\"]","sound":"[]"},
    ],
    1231103: [ // actions.lua:4206
        {"idx":12311030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12311031,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050231\"]","sound":"[\"skill-101050231\"]"},
        {"idx":12311032,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050231-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.1,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-101050231-1\"]","sound":"[]"},
    ],
    1233101: [ // actions.lua:4240
        {"idx":12331010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12331011,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050233\"]","sound":"[\"skill-101050233\"]"},
    ],
    1233102: [ // actions.lua:4264
        {"idx":12331020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12331021,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050233\"]","sound":"[\"skill-101050233\"]"},
    ],
    1233103: [ // actions.lua:4288
        {"idx":12331030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":12331031,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-101050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-101050233\"]","sound":"[\"skill-101050233\"]"},
    ],
    2010100: [ // actions.lua:4312
        {"idx":2010100,"type":3,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2011101: [ // actions.lua:4326
        {"idx":20111010,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102010011/%d.png\"}","file":"[\"skill-102010011\"]","sound":"[\"skill-102010011\"]"},
    ],
    2011102: [ // actions.lua:4340
        {"idx":20111020,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102010011/%d.png\"}","file":"[\"skill-102010011\"]","sound":"[\"skill-102010011\"]"},
    ],
    2011103: [ // actions.lua:4354
        {"idx":20111030,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102010011/%d.png\"}","file":"[\"skill-102010011\"]","sound":"[\"skill-102010011\"]"},
    ],
    2020100: [ // actions.lua:4368
        {"idx":2020100,"type":3,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2021101: [ // actions.lua:4382
        {"idx":20211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102020021/%d.png\",\"duration\":0.04,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_x\":0.3,\"anchor_y\":0.23,\"flipped\":1}","file":"[\"skill-102020021\"]","sound":"[\"skill-102020021\"]"},
    ],
    2021102: [ // actions.lua:4396
        {"idx":20211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102020021/%d.png\",\"duration\":0.04,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_x\":0.3,\"anchor_y\":0.23,\"flipped\":1}","file":"[\"skill-102020021\"]","sound":"[\"skill-102020021\"]"},
    ],
    2021103: [ // actions.lua:4410
        {"idx":20211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102020021/%d.png\",\"duration\":0.04,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_x\":0.3,\"anchor_y\":0.23,\"flipped\":1}","file":"[\"skill-102020021\"]","sound":"[\"skill-102020021\"]"},
    ],
    2030100: [ // actions.lua:4424
        {"idx":2030100,"type":3,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2031101: [ // actions.lua:4438
        {"idx":20311010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-102030031\"]"},
        {"idx":20311011,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102030031/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.4}","file":"[\"skill-102030031\"]","sound":"[]"},
    ],
    2031102: [ // actions.lua:4462
        {"idx":20311020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-102030031\"]"},
        {"idx":20311021,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102030031/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.4}","file":"[\"skill-102030031\"]","sound":"[]"},
    ],
    2031103: [ // actions.lua:4486
        {"idx":20311030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-102030031\"]"},
        {"idx":20311031,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102030031/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.4}","file":"[\"skill-102030031\"]","sound":"[]"},
    ],
    2040100: [ // actions.lua:4510
        {"idx":2040100,"type":3,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2041401: [ // actions.lua:4524
        {"idx":20414010,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":2.3,\"scale_y\":2.3,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":20414011,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2041402: [ // actions.lua:4548
        {"idx":20414020,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":2.3,\"scale_y\":2.3,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":20414021,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2041403: [ // actions.lua:4572
        {"idx":20414030,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":2.3,\"scale_y\":2.3,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":20414031,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2050100: [ // actions.lua:4596
        {"idx":20501000,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":20501001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-102040050/%d.png\",\"duration\":0.04,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.2}","file":"[\"skill-102040050\"]","sound":"[\"skill-102040050\"]"},
    ],
    2051101: [ // actions.lua:4620
        {"idx":20511010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2051102: [ // actions.lua:4634
        {"idx":20511020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2051103: [ // actions.lua:4648
        {"idx":20511030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2060100: [ // actions.lua:4920
        {"idx":20601000,"type":3,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102050060/%d.png\",\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.25}","file":"[\"skill-102050060\"]","sound":"[\"skill-102050060\"]"},
    ],
    2061101: [ // actions.lua:4934
        {"idx":20611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1,\"format\":\"skill-102050061/%d.png\",\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.365}","file":"[\"skill-102050061\"]","sound":"[\"skill-102050061\"]"},
        {"idx":20611011,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2061102: [ // actions.lua:4958
        {"idx":20611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1,\"format\":\"skill-102050061/%d.png\",\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.365}","file":"[\"skill-102050061\"]","sound":"[\"skill-102050061\"]"},
        {"idx":20611021,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2061103: [ // actions.lua:4982
        {"idx":20611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1,\"format\":\"skill-102050061/%d.png\",\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.365}","file":"[\"skill-102050061\"]","sound":"[\"skill-102050061\"]"},
        {"idx":20611031,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2070100: [ // actions.lua:5006
        {"idx":20701000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
    ],
    2071101: [ // actions.lua:5020
        {"idx":20711010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
        {"idx":20711011,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2071102: [ // actions.lua:5044
        {"idx":20711020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
        {"idx":20711021,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2071103: [ // actions.lua:5068
        {"idx":20711030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
        {"idx":20711031,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2075101: [ // actions.lua:5092
        {"idx":20751010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
    ],
    2075102: [ // actions.lua:5106
        {"idx":20751020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
    ],
    2075103: [ // actions.lua:5120
        {"idx":20751030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102050071/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.17}","file":"[\"skill-102050071\"]","sound":"[\"skill-102050071\"]"},
    ],
    2080100: [ // actions.lua:5134
        {"idx":20801000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102050080/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050080\"]","sound":"[\"skill-102050080\"]"},
    ],
    2081101: [ // actions.lua:5148
        {"idx":20811010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.8,\"action_time\":2,\"format\":\"skill-102050081/%d.png\",\"duration\":0.048,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_y\":0.3}","file":"[\"skill-102050081\"]","sound":"[\"skill-102050081\"]"},
        {"idx":20811011,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050081-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050081-1\"]","sound":"[]"},
    ],
    2081102: [ // actions.lua:5172
        {"idx":20811020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102050081/%d.png\",\"duration\":0.1,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_y\":0.3}","file":"[\"skill-102050081\"]","sound":"[\"skill-102050081\"]"},
        {"idx":20811021,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050081-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050081-1\"]","sound":"[]"},
    ],
    2081103: [ // actions.lua:5196
        {"idx":20811030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102050081/%d.png\",\"duration\":0.1,\"scale_x\":0.8,\"scale_y\":0.8,\"anchor_y\":0.3}","file":"[\"skill-102050081\"]","sound":"[\"skill-102050081\"]"},
        {"idx":20811031,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050081-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050081-1\"]","sound":"[]"},
    ],
    2085101: [ // actions.lua:5220
        {"idx":20851010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102050080/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050080\"]","sound":"[\"skill-102050080\"]"},
    ],
    2085102: [ // actions.lua:5234
        {"idx":20851020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102050080/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050080\"]","sound":"[\"skill-102050080\"]"},
    ],
    2085103: [ // actions.lua:5248
        {"idx":20851030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102050080/%d.png\",\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050080\"]","sound":"[\"skill-102050080\"]"},
    ],
    2090200: [ // actions.lua:5262
        {"idx":20902000,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20902001,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2091201: [ // actions.lua:5286
        {"idx":20912010,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-102050091\"]","sound":"[\"skill-102050091\"]"},
        {"idx":20912011,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
        {"idx":20912012,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050091-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-102050091-1\"]","sound":"[]"},
    ],
    2091202: [ // actions.lua:5320
        {"idx":20912020,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-102050091\"]","sound":"[\"skill-102050091\"]"},
        {"idx":20912021,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
        {"idx":20912022,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050091-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-102050091-1\"]","sound":"[]"},
    ],
    2091203: [ // actions.lua:5354
        {"idx":20912030,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-102050091\"]","sound":"[\"skill-102050091\"]"},
        {"idx":20912031,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
        {"idx":20912032,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050091-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-102050091-1\"]","sound":"[]"},
    ],
    2093101: [ // actions.lua:5388
        {"idx":20931010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2093102: [ // actions.lua:5412
        {"idx":20931020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2093103: [ // actions.lua:5436
        {"idx":20931030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2093104: [ // actions.lua:5460
        {"idx":20931040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931041,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2093105: [ // actions.lua:5484
        {"idx":20931050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931051,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2093106: [ // actions.lua:5508
        {"idx":20931060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":20931061,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050093/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5}","file":"[\"skill-102050093\"]","sound":"[\"skill-102050093\"]"},
    ],
    2095101: [ // actions.lua:5532
        {"idx":20951010,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951011,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2095102: [ // actions.lua:5556
        {"idx":20951020,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951021,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2095103: [ // actions.lua:5580
        {"idx":20951030,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951031,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2095104: [ // actions.lua:5604
        {"idx":20951040,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951041,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2095105: [ // actions.lua:5628
        {"idx":20951050,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951051,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2095106: [ // actions.lua:5652
        {"idx":20951060,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050090/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050090\"]","sound":"[\"skill-102050090\"]"},
        {"idx":20951061,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    2100100: [ // actions.lua:5676
        {"idx":21001000,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":21001001,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050100/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.35,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5,\"flipped\":1}","file":"[\"skill-102050100\"]","sound":"[\"skill-102050100\"]"},
    ],
    2101101: [ // actions.lua:5700
        {"idx":21011010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-102050101/%d.png\",\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050101\"]","sound":"[\"skill-102050101\"]"},
        {"idx":21011011,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050101-1/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.28,\"duration\":0.02,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050101-1\"]","sound":"[]"},
    ],
    2101102: [ // actions.lua:5724
        {"idx":21011020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-102050101/%d.png\",\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050101\"]","sound":"[\"skill-102050101\"]"},
        {"idx":21011021,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050101-1/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.28,\"duration\":0.02,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050101-1\"]","sound":"[]"},
    ],
    2101103: [ // actions.lua:5748
        {"idx":21011030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-102050101/%d.png\",\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.15,\"anchor_x\":0.5}","file":"[\"skill-102050101\"]","sound":"[\"skill-102050101\"]"},
        {"idx":21011031,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050101-1/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.28,\"duration\":0.02,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050101-1\"]","sound":"[]"},
    ],
    2105101: [ // actions.lua:5772
        {"idx":21051010,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":21051011,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050100/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.35,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5,\"flipped\":1}","file":"[\"skill-102050100\"]","sound":"[\"skill-102050100\"]"},
    ],
    2105102: [ // actions.lua:5796
        {"idx":21051020,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":21051021,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050100/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.35,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5,\"flipped\":1}","file":"[\"skill-102050100\"]","sound":"[\"skill-102050100\"]"},
    ],
    2105103: [ // actions.lua:5820
        {"idx":21051030,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":21051031,"type":7,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050100/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.35,\"duration\":0.03,\"scale_x\":2.5,\"scale_y\":2.5,\"flipped\":1}","file":"[\"skill-102050100\"]","sound":"[\"skill-102050100\"]"},
    ],
    2110100: [ // actions.lua:5844
        {"idx":21101000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-102050110/%d.png\",\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.2,\"anchor_x\":0.5}","file":"[\"skill-102050110\"]","sound":"[\"skill-102050110\"]"},
    ],
    2111101: [ // actions.lua:5858
        {"idx":21111010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111011,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111012,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2111102: [ // actions.lua:5892
        {"idx":21111020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111021,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111022,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2111103: [ // actions.lua:5926
        {"idx":21111030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111031,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111032,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2111104: [ // actions.lua:5960
        {"idx":21111040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111041,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111042,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2111105: [ // actions.lua:5994
        {"idx":21111050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111051,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111052,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2111106: [ // actions.lua:6028
        {"idx":21111060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-102050111\"]"},
        {"idx":21111061,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050111/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050111\"]","sound":"[\"skill-102050111\"]"},
        {"idx":21111062,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050111-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":-0.1,\"duration\":0.035,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-102050111-1\"]","sound":"[]"},
    ],
    2113101: [ // actions.lua:6062
        {"idx":21131010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2113102: [ // actions.lua:6086
        {"idx":21131020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2113103: [ // actions.lua:6110
        {"idx":21131030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2113104: [ // actions.lua:6134
        {"idx":21131040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131041,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2113105: [ // actions.lua:6158
        {"idx":21131050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131051,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2113106: [ // actions.lua:6182
        {"idx":21131060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":21131061,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050113/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050113\"]","sound":"[\"skill-102050113\"]"},
    ],
    2120100: [ // actions.lua:6206
        {"idx":21201000,"type":3,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2121101: [ // actions.lua:6220
        {"idx":21211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21211011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":21211012,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.3,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2121102: [ // actions.lua:6254
        {"idx":21211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21211021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":21211022,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.3,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2121103: [ // actions.lua:6288
        {"idx":21211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21211031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040041/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":30,\"offset_y\":0}","file":"[\"skill-102040041\"]","sound":"[\"skill-102040041\"]"},
        {"idx":21211032,"type":10,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.3,\"format\":\"skill-102040041/arrow-%d.png\",\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.4,\"duration\":0.1}","file":"[]","sound":"[]"},
    ],
    2130100: [ // actions.lua:4794
        {"idx":21301000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8}","file":"[]","sound":"[\"skill-102040130\"]"},
        {"idx":21301001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-102040130/%d.png\",\"duration\":0.04,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_y\":0.5}","file":"[\"skill-102040130\"]","sound":"[]"},
    ],
    2131201: [ // actions.lua:4818
        {"idx":21312010,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040131/%d.png\",\"anchor_y\":0.63,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-102040131\"]","sound":"[\"skill-102040131\"]"},
        {"idx":21312011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21312012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2131202: [ // actions.lua:4852
        {"idx":21312020,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040131/%d.png\",\"anchor_y\":0.63,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-102040131\"]","sound":"[\"skill-102040131\"]"},
        {"idx":21312021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21312022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2131203: [ // actions.lua:4886
        {"idx":21312030,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102040131/%d.png\",\"anchor_y\":0.63,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-102040131\"]","sound":"[\"skill-102040131\"]"},
        {"idx":21312031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21312032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2140100: [ // actions.lua:6322
        {"idx":21401000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.2,\"format\":\"skill-102050140/%d.png\",\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.25,\"anchor_x\":0.5}","file":"[\"skill-102050140\"]","sound":"[\"skill-102050140\"]"},
    ],
    2141101: [ // actions.lua:6336
        {"idx":21411010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21411011,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050141/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050141\"]","sound":"[\"skill-102050110\"]"},
        {"idx":21411012,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.035,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050141-1\"]","sound":"[]"},
    ],
    2141102: [ // actions.lua:6370
        {"idx":21411020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21411021,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050141/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050141\"]","sound":"[\"skill-102050110\"]"},
        {"idx":21411022,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.035,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050141-1\"]","sound":"[]"},
    ],
    2141103: [ // actions.lua:6404
        {"idx":21411030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21411031,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050141/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050141\"]","sound":"[\"skill-102050110\"]"},
        {"idx":21411032,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050141-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.035,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050141-1\"]","sound":"[]"},
    ],
    2143101: [ // actions.lua:6438
        {"idx":21431010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21431011,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050143\"]","sound":"[\"skill-102050143\"]"},
    ],
    2143102: [ // actions.lua:6462
        {"idx":21431020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21431021,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050143\"]","sound":"[\"skill-102050143\"]"},
    ],
    2143103: [ // actions.lua:6486
        {"idx":21431030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21431031,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050143\"]","sound":"[\"skill-102050143\"]"},
    ],
    2150200: [ // actions.lua:6510
        {"idx":21502000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050150/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050150\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21502001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    2151201: [ // actions.lua:6534
        {"idx":21512010,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050151/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.27,\"duration\":0.08,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-102050151\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21512011,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21512012,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050151-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050151-1\"]","sound":"[]"},
    ],
    2151202: [ // actions.lua:6568
        {"idx":21512020,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050151/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.27,\"duration\":0.08,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-102050151\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21512021,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21512022,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050151-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050151-1\"]","sound":"[]"},
    ],
    2151203: [ // actions.lua:6602
        {"idx":21512030,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050151/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.27,\"duration\":0.08,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-102050151\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21512031,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":21512032,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050151-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050151-1\"]","sound":"[]"},
    ],
    2155201: [ // actions.lua:6636
        {"idx":21552010,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050150/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050150\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21552011,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    2155202: [ // actions.lua:6660
        {"idx":21552020,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050150/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050150\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21552021,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    2155203: [ // actions.lua:6684
        {"idx":21552030,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050150/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050150\"]","sound":"[\"skill-102050150\"]"},
        {"idx":21552031,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    2160100: [ // actions.lua:4662
        {"idx":21601000,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":21601001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-102040050/%d.png\",\"duration\":0.04,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.2}","file":"[\"skill-102040050\"]","sound":"[\"skill-102040050\"]"},
    ],
    2161101: [ // actions.lua:4686
        {"idx":21611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2161102: [ // actions.lua:4700
        {"idx":21611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2161103: [ // actions.lua:4714
        {"idx":21611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2170100: [ // actions.lua:4728
        {"idx":21701000,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":21701001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.8,\"format\":\"skill-102040050/%d.png\",\"duration\":0.04,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.2}","file":"[\"skill-102040050\"]","sound":"[\"skill-102040050\"]"},
    ],
    2171101: [ // actions.lua:4752
        {"idx":21711010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2171102: [ // actions.lua:4766
        {"idx":21711020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2171103: [ // actions.lua:4780
        {"idx":21711030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-102040051/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.5}","file":"[\"skill-102040051\"]","sound":"[\"skill-102040051\"]"},
    ],
    2180100: [ // actions.lua:6708
        {"idx":21801000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":21801001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":0.5,\"format\":\"skill-102040040/%d.png\",\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.4}","file":"[\"skill-102040040\"]","sound":"[\"skill-102040040\"]"},
    ],
    2181101: [ // actions.lua:6732
        {"idx":21811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21811011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050181/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.45}","file":"[\"skill-102050181\"]","sound":"[\"skill-102050181\"]"},
        {"idx":21811012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2181102: [ // actions.lua:6766
        {"idx":21811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21811021,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050181/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.45}","file":"[\"skill-102050181\"]","sound":"[\"skill-102050181\"]"},
        {"idx":21811022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2181103: [ // actions.lua:6800
        {"idx":21811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21811031,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050181/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.45}","file":"[\"skill-102050181\"]","sound":"[\"skill-102050181\"]"},
        {"idx":21811032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2190100: [ // actions.lua:6834
        {"idx":21901000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21901001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102040050/%d.png\",\"anchor_x\":0.53,\"anchor_y\":0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102040050\"]","sound":"[\"skill-102040050\"]"},
    ],
    2191101: [ // actions.lua:6858
        {"idx":21911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21911011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050191/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-102050191\"]","sound":"[\"skill-102050191\"]"},
        {"idx":21911012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2191102: [ // actions.lua:6892
        {"idx":21911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21911021,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050191/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-102050191\"]","sound":"[\"skill-102050191\"]"},
        {"idx":21911022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2191103: [ // actions.lua:6926
        {"idx":21911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":21911031,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050191/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-102050191\"]","sound":"[\"skill-102050191\"]"},
        {"idx":21911032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    2200100: [ // actions.lua:6960
        {"idx":22001000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.8,\"attack_delay\":0.2}","file":"[]","sound":"[]"},
        {"idx":22001001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050200/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050200\"]","sound":"[\"skill-102050200\"]"},
    ],
    2201101: [ // actions.lua:6984
        {"idx":22011010,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011011,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011012,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2201102: [ // actions.lua:7018
        {"idx":22011020,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011021,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011022,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2201103: [ // actions.lua:7052
        {"idx":22011030,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011031,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011032,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2201104: [ // actions.lua:7086
        {"idx":22011040,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011041,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011042,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2201105: [ // actions.lua:7120
        {"idx":22011050,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011051,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011052,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2201106: [ // actions.lua:7154
        {"idx":22011060,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.8,\"action_time\":2,\"format\":\"skill-102050201-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-102050201-1\"]","sound":"[\"skill-102050201-1\"]"},
        {"idx":22011061,"type":9,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-102050201-2\"]","sound":"[]"},
        {"idx":22011062,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050201-3/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050201-3\"]","sound":"[]"},
    ],
    2203101: [ // actions.lua:7188
        {"idx":22031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22031011,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050203\"]","sound":"[\"skill-102050203\"]"},
    ],
    2203102: [ // actions.lua:7212
        {"idx":22031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22031021,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050203\"]","sound":"[\"skill-102050203\"]"},
    ],
    2203103: [ // actions.lua:7236
        {"idx":22031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22031031,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.35,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050203\"]","sound":"[\"skill-102050203\"]"},
    ],
    2210100: [ // actions.lua:7332
        {"idx":22101000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":22101001,"type":7,"delay":25,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050210/%d.png\",\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050210\"]","sound":"[\"skill-102050210\"]"},
    ],
    2211101: [ // actions.lua:7356
        {"idx":22111010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111012,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2211102: [ // actions.lua:7390
        {"idx":22111020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111021,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111022,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2211103: [ // actions.lua:7424
        {"idx":22111030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111031,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111032,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2211104: [ // actions.lua:7458
        {"idx":22111040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111041,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111042,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2211105: [ // actions.lua:7492
        {"idx":22111050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111051,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111052,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2211106: [ // actions.lua:7526
        {"idx":22111060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.4,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":22111061,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.45}","file":"[\"skill-102050211\"]","sound":"[\"skill-102050211\"]"},
        {"idx":22111062,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050211-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050211-1\"]","sound":"[]"},
    ],
    2213101: [ // actions.lua:7560
        {"idx":22131010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131011,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2213102: [ // actions.lua:7584
        {"idx":22131020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131021,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2213103: [ // actions.lua:7608
        {"idx":22131030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131031,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2213104: [ // actions.lua:7632
        {"idx":22131040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131041,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2213105: [ // actions.lua:7656
        {"idx":22131050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131051,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2213106: [ // actions.lua:7680
        {"idx":22131060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":22131061,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050213/%d.png\",\"duration\":0.05,\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-102050213\"]","sound":"[\"skill-102050213\"]"},
    ],
    2220100: [ // actions.lua:7704
        {"idx":22201000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":22201001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050220/%d.png\",\"duration\":0.02,\"anchor_x\":0.45,\"anchor_y\":0.3,\"scale_x\":1.5,\"scale_y\":1.5,\"flipped\":1}","file":"[\"skill-102050220\"]","sound":"[\"skill-102050220\"]"},
        {"idx":22201002,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":22201003,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
    ],
    2221101: [ // actions.lua:7748
        {"idx":22211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211011,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211012,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2221102: [ // actions.lua:7782
        {"idx":22211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211021,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211022,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2221103: [ // actions.lua:7816
        {"idx":22211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211031,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211032,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2221104: [ // actions.lua:7850
        {"idx":22211040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211041,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211042,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2221105: [ // actions.lua:7884
        {"idx":22211050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211051,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211052,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2221106: [ // actions.lua:7918
        {"idx":22211060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.3}","file":"[]","sound":"[]"},
        {"idx":22211061,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.8,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.9,\"offset_y\":0.45}","file":"[\"skill-102050221\"]","sound":"[\"skill-102050221\"]"},
        {"idx":22211062,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050221-1/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050221-1\"]","sound":"[]"},
    ],
    2223101: [ // actions.lua:7952
        {"idx":22231010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231011,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2223102: [ // actions.lua:7976
        {"idx":22231020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231021,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2223103: [ // actions.lua:8000
        {"idx":22231030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231031,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2223104: [ // actions.lua:8024
        {"idx":22231040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231041,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2223105: [ // actions.lua:8048
        {"idx":22231050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231051,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2223106: [ // actions.lua:8072
        {"idx":22231060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":22231061,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050223/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.45,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-102050223\"]","sound":"[\"skill-102050223\"]"},
    ],
    2230100: [ // actions.lua:21272
        {"idx":22301000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":22301001,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-102050230/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-102050230\"]","sound":"[\"skill-102050230\"]"},
    ],
    2231101: [ // actions.lua:21296
        {"idx":22311010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22311011,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050231/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050231\"]","sound":"[\"skill-102050231\"]"},
    ],
    2231102: [ // actions.lua:21319
        {"idx":22311020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22311021,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050231/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050231\"]","sound":"[\"skill-102050231\"]"},
    ],
    2231103: [ // actions.lua:21342
        {"idx":22311030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22311031,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050231/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050231\"]","sound":"[\"skill-102050231\"]"},
    ],
    2233101: [ // actions.lua:21366
        {"idx":22331010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22331011,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050233\"]","sound":"[]"},
        {"idx":22331012,"type":7,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233_1/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":-1,\"scale_y\":1}","file":"[\"skill-102050233_1\"]","sound":"[\"skill-102050233\"]"},
    ],
    2233102: [ // actions.lua:21399
        {"idx":22331020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22331021,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050233\"]","sound":"[]"},
        {"idx":22331022,"type":7,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233_1/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":-1,\"scale_y\":1}","file":"[\"skill-102050233_1\"]","sound":"[\"skill-102050233\"]"},
    ],
    2233103: [ // actions.lua:21432
        {"idx":22331030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":22331031,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-102050233\"]","sound":"[]"},
        {"idx":22331032,"type":7,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-102050233_1/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":-1,\"scale_y\":1}","file":"[\"skill-102050233_1\"]","sound":"[\"skill-102050233\"]"},
    ],
    3010100: [ // actions.lua:8096
        {"idx":30101000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.5,\"attack_delay\":0.4}","file":"[]","sound":"[\"skill-103030030\"]"},
        {"idx":30101001,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103030030/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.6,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103030030\"]","sound":"[]"},
    ],
    3011101: [ // actions.lua:8120
        {"idx":30111010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103010011\"]"},
        {"idx":30111011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103010011/%d.png\",\"anchor_x\":1,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103010011\"]","sound":"[]"},
    ],
    3011102: [ // actions.lua:8144
        {"idx":30111020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103010011\"]"},
        {"idx":30111021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103010011/%d.png\",\"anchor_x\":1,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103010011\"]","sound":"[]"},
    ],
    3011103: [ // actions.lua:8168
        {"idx":30111030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103010011\"]"},
        {"idx":30111031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103010011/%d.png\",\"anchor_x\":1,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103010011\"]","sound":"[]"},
    ],
    3020100: [ // actions.lua:8192
        {"idx":30201000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1.5,\"attack_delay\":0.4}","file":"[]","sound":"[\"skill-103030030\"]"},
        {"idx":30201001,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103030030/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.6,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103030030\"]","sound":"[]"},
    ],
    3021101: [ // actions.lua:8216
        {"idx":30211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-103020021/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.45}","file":"[\"skill-103020021\"]","sound":"[\"skill-103020021\"]"},
    ],
    3021102: [ // actions.lua:8230
        {"idx":30211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-103020021/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.45}","file":"[\"skill-103020021\"]","sound":"[\"skill-103020021\"]"},
    ],
    3021103: [ // actions.lua:8244
        {"idx":30211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.5,\"format\":\"skill-103020021/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.14,\"anchor_x\":0.45}","file":"[\"skill-103020021\"]","sound":"[\"skill-103020021\"]"},
    ],
    3030300: [ // actions.lua:8258
        {"idx":30303000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103030030/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.25,\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"flipped\":1}","file":"[\"skill-103030030\"]","sound":"[\"skill-103030030\"]"},
        {"idx":30303001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3031101: [ // actions.lua:8282
        {"idx":30311010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-103030031/%d.png\",\"duration\":0.06,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.2,\"anchor_x\":0.5}","file":"[\"skill-103030031\"]","sound":"[\"skill-103030031\"]"},
    ],
    3031102: [ // actions.lua:8296
        {"idx":30311020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-103030031/%d.png\",\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-103030031\"]","sound":"[\"skill-103030031\"]"},
    ],
    3031103: [ // actions.lua:8310
        {"idx":30311030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-103030031/%d.png\",\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-103030031\"]","sound":"[\"skill-103030031\"]"},
    ],
    3040300: [ // actions.lua:8324
        {"idx":30403000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040050/%d.png\",\"anchor_y\":0.21,\"anchor_x\":0.25,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103040050\"]","sound":"[\"skill-103040050\"]"},
        {"idx":30403001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3041101: [ // actions.lua:8348
        {"idx":30411010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103040041\"]"},
        {"idx":30411011,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040041/%d.png\",\"anchor_y\":0.45,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103040041\"]","sound":"[]"},
    ],
    3041102: [ // actions.lua:8372
        {"idx":30411020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103040041\"]"},
        {"idx":30411021,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040041/%d.png\",\"anchor_y\":0.45,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103040041\"]","sound":"[]"},
    ],
    3041103: [ // actions.lua:8396
        {"idx":30411030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-103040041\"]"},
        {"idx":30411031,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040041/%d.png\",\"anchor_y\":0.45,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103040041\"]","sound":"[]"},
    ],
    3050300: [ // actions.lua:8420
        {"idx":30503000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040050/%d.png\",\"anchor_y\":0.21,\"anchor_x\":0.25,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103040050\"]","sound":"[\"skill-103040050\"]"},
        {"idx":30503001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3051101: [ // actions.lua:8444
        {"idx":30511010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3051102: [ // actions.lua:8458
        {"idx":30511020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3051103: [ // actions.lua:8472
        {"idx":30511030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3060100: [ // actions.lua:8618
        {"idx":30601000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103050060/%d.png\",\"duration\":0.03,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.25}","file":"[\"skill-103050060\"]","sound":"[\"skill-103050060\"]"},
    ],
    3061101: [ // actions.lua:8632
        {"idx":30611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30611011,"type":9,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050061/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.32,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.5,\"offset_y\":0.5}","file":"[\"skill-103050061\"]","sound":"[\"skill-103050061\"]"},
        {"idx":30611012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3061102: [ // actions.lua:8666
        {"idx":30611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30611021,"type":9,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050061/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.32,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.5,\"offset_y\":0.5}","file":"[\"skill-103050061\"]","sound":"[\"skill-103050061\"]"},
        {"idx":30611022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3061103: [ // actions.lua:8700
        {"idx":30611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30611031,"type":9,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050061/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.32,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.5,\"offset_y\":0.5}","file":"[\"skill-103050061\"]","sound":"[\"skill-103050061\"]"},
        {"idx":30611032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3070100: [ // actions.lua:8734
        {"idx":30701000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050070/%d.png\",\"duration\":0.04,\"scale_x\":1,\"scale_y\":1,\"anchor_y\":0.22,\"anchor_x\":0.5}","file":"[\"skill-103050070\"]","sound":"[\"skill-103050070\"]"},
    ],
    3071101: [ // actions.lua:8748
        {"idx":30711010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-103050071\"]"},
        {"idx":30711011,"type":9,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.51,\"duration\":0.05,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050071\"]","sound":"[]"},
        {"idx":30711012,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071-1/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050071-1\"]","sound":"[]"},
    ],
    3071102: [ // actions.lua:8782
        {"idx":30711020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-103050071\"]"},
        {"idx":30711021,"type":9,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.51,\"duration\":0.05,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050071\"]","sound":"[]"},
        {"idx":30711022,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071-1/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050071-1\"]","sound":"[]"},
    ],
    3071103: [ // actions.lua:8816
        {"idx":30711030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30711031,"type":9,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.51,\"duration\":0.05,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050071\"]","sound":"[]"},
        {"idx":30711032,"type":6,"delay":55,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050071-1/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050071-1\"]","sound":"[]"},
    ],
    3073101: [ // actions.lua:8850
        {"idx":30731010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30731011,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050073/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.6,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050073\"]","sound":"[\"skill-103050073\"]"},
    ],
    3073102: [ // actions.lua:8874
        {"idx":30731020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30731021,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050073/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.6,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050073\"]","sound":"[]"},
    ],
    3073103: [ // actions.lua:8898
        {"idx":30731030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30731031,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050073/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.6,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050073\"]","sound":"[]"},
    ],
    3080100: [ // actions.lua:8964
        {"idx":30801000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":0.6,\"attack_delay\":0.4}","file":"[]","sound":"[]"},
        {"idx":30801001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050080/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050080\"]","sound":"[\"skill-103050080\"]"},
    ],
    3081101: [ // actions.lua:8988
        {"idx":30811010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811011,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811012,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3081102: [ // actions.lua:9022
        {"idx":30811020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811021,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811022,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3081103: [ // actions.lua:9056
        {"idx":30811030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811031,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811032,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3081104: [ // actions.lua:9090
        {"idx":30811040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811041,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811042,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3081105: [ // actions.lua:9124
        {"idx":30811050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811051,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811052,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3081106: [ // actions.lua:9158
        {"idx":30811060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":30811061,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.51,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050081\"]","sound":"[\"skill-103050081\"]"},
        {"idx":30811062,"type":6,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050081-1/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050081-1\"]","sound":"[]"},
    ],
    3083101: [ // actions.lua:9192
        {"idx":30831010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831011,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3083102: [ // actions.lua:9216
        {"idx":30831020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831021,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3083103: [ // actions.lua:9240
        {"idx":30831030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831031,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3083104: [ // actions.lua:9264
        {"idx":30831040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831041,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3083105: [ // actions.lua:9288
        {"idx":30831050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831051,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3083106: [ // actions.lua:9312
        {"idx":30831060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":30831061,"type":7,"delay":75,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050083/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050083\"]","sound":"[\"skill-103050083\"]"},
    ],
    3090100: [ // actions.lua:9336
        {"idx":30901000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050090/%d.png\",\"duration\":0.1,\"scale_x\":4,\"scale_y\":4,\"anchor_y\":0.5,\"anchor_x\":0.5}","file":"[\"skill-103050090\"]","sound":"[\"skill-103050090\"]"},
    ],
    3091101: [ // actions.lua:9350
        {"idx":30911010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050091/%d.png\",\"duration\":0.1,\"scale_x\":2.0,\"scale_y\":2.0,\"anchor_y\":0.4,\"anchor_x\":0.5}","file":"[\"skill-103050091\"]","sound":"[\"skill-103050091\"]"},
        {"idx":30911011,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.25,\"duration\":0.02,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3091102: [ // actions.lua:9374
        {"idx":30911020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050091/%d.png\",\"duration\":0.1,\"scale_x\":2.0,\"scale_y\":2.0,\"anchor_y\":0.4,\"anchor_x\":0.5}","file":"[\"skill-103050091\"]","sound":"[\"skill-103050091\"]"},
        {"idx":30911021,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.25,\"duration\":0.02,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3091103: [ // actions.lua:9398
        {"idx":30911030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050091/%d.png\",\"duration\":0.1,\"scale_x\":2.0,\"scale_y\":2.0,\"anchor_y\":0.4,\"anchor_x\":0.5}","file":"[\"skill-103050091\"]","sound":"[\"skill-103050091\"]"},
        {"idx":30911031,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.25,\"duration\":0.02,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3100100: [ // actions.lua:9422
        {"idx":31001000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-103050100/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.4,\"anchor_x\":0.5}","file":"[\"skill-103050100\"]","sound":"[\"skill-103050100\"]"},
    ],
    3101101: [ // actions.lua:9436
        {"idx":31011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011011,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011012,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3101102: [ // actions.lua:9470
        {"idx":31011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011021,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011022,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3101103: [ // actions.lua:9504
        {"idx":31011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011031,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011032,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3101104: [ // actions.lua:9538
        {"idx":31011040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011041,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011042,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3101105: [ // actions.lua:9572
        {"idx":31011050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011051,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011052,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3101106: [ // actions.lua:9606
        {"idx":31011060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-103050101\"]"},
        {"idx":31011061,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050101/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.2,\"scale_y\":1.0,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-103050101\"]","sound":"[]"},
        {"idx":31011062,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050091-1/%d.png\",\"anchor_y\":-0.15,\"anchor_x\":-0.15,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050091-1\"]","sound":"[]"},
    ],
    3103101: [ // actions.lua:9640
        {"idx":31031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031011,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3103102: [ // actions.lua:9664
        {"idx":31031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031021,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3103103: [ // actions.lua:9688
        {"idx":31031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031031,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3103104: [ // actions.lua:9712
        {"idx":31031040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031041,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3103105: [ // actions.lua:9736
        {"idx":31031050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031051,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3103106: [ // actions.lua:9760
        {"idx":31031060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":31031061,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050103/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050103\"]","sound":"[\"skill-103050103\"]"},
    ],
    3110200: [ // actions.lua:9784
        {"idx":31102000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050110/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050110\"]","sound":"[\"skill-103050110\"]"},
        {"idx":31102001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3111201: [ // actions.lua:9808
        {"idx":31112010,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050111\"]","sound":"[\"skill-103050111\"]"},
        {"idx":31112011,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31112012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3111202: [ // actions.lua:9842
        {"idx":31112020,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050111\"]","sound":"[\"skill-103050111\"]"},
        {"idx":31112021,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31112022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3111203: [ // actions.lua:9876
        {"idx":31112030,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050111\"]","sound":"[\"skill-103050111\"]"},
        {"idx":31112031,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31112032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3115201: [ // actions.lua:9910
        {"idx":31152010,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050110/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050110\"]","sound":"[\"skill-103050110\"]"},
        {"idx":31152011,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3115202: [ // actions.lua:9934
        {"idx":31152020,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050110/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050110\"]","sound":"[\"skill-103050110\"]"},
        {"idx":31152021,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3115203: [ // actions.lua:9958
        {"idx":31152030,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050110/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.35,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050110\"]","sound":"[\"skill-103050110\"]"},
        {"idx":31152031,"type":11,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3120100: [ // actions.lua:9982
        {"idx":31201000,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":31201001,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040120/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.25,\"duration\":0.04,\"scale_x\":2.4,\"scale_y\":2.4}","file":"[\"skill-103040120\"]","sound":"[]"},
        {"idx":31201002,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3121101: [ // actions.lua:10016
        {"idx":31211010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":31211011,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040121/%d.png\",\"anchor_y\":0.25,\"duration\":0.04,\"scale_x\":-2.6,\"scale_y\":2.6}","file":"[\"skill-103040121\"]","sound":"[]"},
    ],
    3121102: [ // actions.lua:10040
        {"idx":31211020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":31211021,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040121/%d.png\",\"anchor_y\":0.25,\"duration\":0.04,\"scale_x\":-2.6,\"scale_y\":2.6}","file":"[\"skill-103040121\"]","sound":"[]"},
    ],
    3121103: [ // actions.lua:10064
        {"idx":31211030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":31211031,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103040121/%d.png\",\"anchor_y\":0.25,\"duration\":0.05,\"scale_x\":-2.6,\"scale_y\":2.6}","file":"[\"skill-103040121\"]","sound":"[]"},
    ],
    3130200: [ // actions.lua:10088
        {"idx":31302000,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050130/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050130\"]","sound":"[\"skill-103050130\"]"},
        {"idx":31302001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3131201: [ // actions.lua:10112
        {"idx":31312010,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050131/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103050131\"]","sound":"[\"skill-103050131\"]"},
        {"idx":31312011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31312012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3131202: [ // actions.lua:10146
        {"idx":31312020,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050131/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103050131\"]","sound":"[\"skill-103050131\"]"},
        {"idx":31312021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31312022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3131203: [ // actions.lua:10180
        {"idx":31312030,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050131/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103050131\"]","sound":"[\"skill-103050131\"]"},
        {"idx":31312031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31312032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3135201: [ // actions.lua:10214
        {"idx":31352010,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050130/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050130\"]","sound":"[\"skill-103050130\"]"},
        {"idx":31352011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3135202: [ // actions.lua:10238
        {"idx":31352020,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050130/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050130\"]","sound":"[\"skill-103050130\"]"},
        {"idx":31352021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3135203: [ // actions.lua:10262
        {"idx":31352030,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050130/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050130\"]","sound":"[\"skill-103050130\"]"},
        {"idx":31352031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3140200: [ // actions.lua:10286
        {"idx":31402000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050140/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.4,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-103050140\"]","sound":"[\"skill-103050140\"]"},
        {"idx":31402001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3141101: [ // actions.lua:10310
        {"idx":31411010,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-103050141\"]"},
        {"idx":31411011,"type":6,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050141/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.4,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141\"]","sound":"[]"},
        {"idx":31411012,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050141-1/%d.png\",\"anchor_y\":-0.6,\"anchor_x\":-0.4,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141-1\"]","sound":"[]"},
    ],
    3141102: [ // actions.lua:10344
        {"idx":31411020,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-103050141\"]"},
        {"idx":31411021,"type":6,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050141/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.4,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141\"]","sound":"[]"},
        {"idx":31411022,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050141-1/%d.png\",\"anchor_y\":-0.6,\"anchor_x\":-0.4,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141-1\"]","sound":"[]"},
    ],
    3141103: [ // actions.lua:10378
        {"idx":31411030,"type":8,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":1.7,\"attack_delay\":0.3,\"offset_x\":0.45,\"offset_y\":0.4}","file":"[]","sound":"[\"skill-103050141\"]"},
        {"idx":31411031,"type":6,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050141/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.4,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141\"]","sound":"[]"},
        {"idx":31411032,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050141-1/%d.png\",\"anchor_y\":-0.6,\"anchor_x\":-0.4,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050141-1\"]","sound":"[]"},
    ],
    3143101: [ // actions.lua:10412
        {"idx":31431010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
    ],
    3143102: [ // actions.lua:10426
        {"idx":31431020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
    ],
    3143103: [ // actions.lua:10440
        {"idx":31431030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
    ],
    3150200: [ // actions.lua:10454
        {"idx":31502000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31502001,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.0}","file":"[]","sound":"[]"},
    ],
    3151201: [ // actions.lua:10478
        {"idx":31512010,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050151/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.05,\"scale_x\":3.4,\"scale_y\":3.4,\"flipped\":1}","file":"[\"skill-103050151\"]","sound":"[\"skill-103050151\"]"},
        {"idx":31512011,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31512012,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050151-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050151-1\"]","sound":"[]"},
    ],
    3151202: [ // actions.lua:10512
        {"idx":31512020,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050151/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.05,\"scale_x\":3.4,\"scale_y\":3.4,\"flipped\":1}","file":"[\"skill-103050151\"]","sound":"[\"skill-103050151\"]"},
        {"idx":31512021,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31512022,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050151-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050151-1\"]","sound":"[]"},
    ],
    3151203: [ // actions.lua:10546
        {"idx":31512030,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050151/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.05,\"scale_x\":3.4,\"scale_y\":3.4,\"flipped\":1}","file":"[\"skill-103050151\"]","sound":"[\"skill-103050151\"]"},
        {"idx":31512031,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":31512032,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050151-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050151-1\"]","sound":"[]"},
    ],
    3155201: [ // actions.lua:10580
        {"idx":31552010,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552011,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3155202: [ // actions.lua:10604
        {"idx":31552020,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552021,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3155203: [ // actions.lua:10628
        {"idx":31552030,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552031,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3155204: [ // actions.lua:10652
        {"idx":31552040,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552041,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3155205: [ // actions.lua:10676
        {"idx":31552050,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552051,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3155206: [ // actions.lua:10700
        {"idx":31552060,"type":7,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-103050150/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-103050150\"]","sound":"[\"skill-103050150\"]"},
        {"idx":31552061,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
    ],
    3160300: [ // actions.lua:8486
        {"idx":31603000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040050/%d.png\",\"anchor_y\":0.21,\"anchor_x\":0.25,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103040050\"]","sound":"[\"skill-103040050\"]"},
        {"idx":31603001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3161101: [ // actions.lua:8510
        {"idx":31611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3161102: [ // actions.lua:8524
        {"idx":31611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3161103: [ // actions.lua:8538
        {"idx":31611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3170300: [ // actions.lua:8552
        {"idx":31703000,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040050/%d.png\",\"anchor_y\":0.21,\"anchor_x\":0.25,\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4}","file":"[\"skill-103040050\"]","sound":"[\"skill-103040050\"]"},
        {"idx":31703001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    3171101: [ // actions.lua:8576
        {"idx":31711010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3171102: [ // actions.lua:8590
        {"idx":31711020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3171103: [ // actions.lua:8604
        {"idx":31711030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.8,\"format\":\"skill-103040051/%d.png\",\"duration\":0.06,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.15}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3180100: [ // actions.lua:10724
        {"idx":31801000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":31801001,"type":7,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103020021/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.45,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103020021\"]","sound":"[\"skill-103020021\"]"},
    ],
    3181101: [ // actions.lua:10748
        {"idx":31811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":31811011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.5,\"offset_x\":0.75,\"offset_y\":0.4,\"flipped\":1}","file":"[\"skill-103050181\"]","sound":"[\"skill-103050181\"]"},
        {"idx":31811012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3181102: [ // actions.lua:10782
        {"idx":31811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":31811021,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.5,\"offset_x\":0.75,\"offset_y\":0.4,\"flipped\":1}","file":"[\"skill-103050181\"]","sound":"[\"skill-103050181\"]"},
        {"idx":31811022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3181103: [ // actions.lua:10816
        {"idx":31811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":31811031,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.45,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.5,\"offset_x\":0.75,\"offset_y\":0.4,\"flipped\":1}","file":"[\"skill-103050181\"]","sound":"[\"skill-103050181\"]"},
        {"idx":31811032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3190100: [ // actions.lua:10850
        {"idx":31901000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":31901001,"type":7,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103040051/%d.png\",\"anchor_y\":0.13,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103040051\"]","sound":"[\"skill-103040051\"]"},
    ],
    3191101: [ // actions.lua:10874
        {"idx":31911010,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1,\"format\":\"skill-103050191-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050191-1\"]","sound":"[\"skill-103050191-1\"]"},
        {"idx":31911011,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050191-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050191-2\"]","sound":"[]"},
        {"idx":31911012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3191102: [ // actions.lua:10908
        {"idx":31911020,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1,\"format\":\"skill-103050191-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050191-1\"]","sound":"[\"skill-103050191-1\"]"},
        {"idx":31911021,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050191-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050191-2\"]","sound":"[]"},
        {"idx":31911022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3191103: [ // actions.lua:10942
        {"idx":31911030,"type":10,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1,\"format\":\"skill-103050191-1/%d.png\",\"duration\":0.05,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050191-1\"]","sound":"[\"skill-103050191-1\"]"},
        {"idx":31911031,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050191-2/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-103050191-2\"]","sound":"[]"},
        {"idx":31911032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    3200100: [ // actions.lua:10976
        {"idx":32001000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-103050200-1/%d.png\",\"scale_x\":2,\"scale_y\":2,\"duration\":0.05}","file":"[\"skill-103050200-1\"]","sound":"[\"skill-103050200-1\"]"},
        {"idx":32001001,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050200-2/%d.png\",\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050200-2\"]","sound":"[]"},
    ],
    3201101: [ // actions.lua:11000
        {"idx":32011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32011011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050201\"]","sound":"[\"skill-103050201\"]"},
        {"idx":32011012,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050201-1\"]","sound":"[]"},
    ],
    3201102: [ // actions.lua:11034
        {"idx":32011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32011021,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050201\"]","sound":"[\"skill-103050201\"]"},
        {"idx":32011022,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050201-1\"]","sound":"[]"},
    ],
    3201103: [ // actions.lua:11068
        {"idx":32011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32011031,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050201\"]","sound":"[\"skill-103050201\"]"},
        {"idx":32011032,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050201-1/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050201-1\"]","sound":"[]"},
    ],
    3203101: [ // actions.lua:11102
        {"idx":32031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":32031011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050203\"]","sound":"[\"skill-103050203\"]"},
    ],
    3203102: [ // actions.lua:11126
        {"idx":32031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":32031021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050203\"]","sound":"[\"skill-103050203\"]"},
    ],
    3203103: [ // actions.lua:11150
        {"idx":32031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":32031031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050203/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050203\"]","sound":"[\"skill-103050203\"]"},
    ],
    3210100: [ // actions.lua:11246
        {"idx":32101000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-103050210-1/%d.png\",\"anchor_x\":0.7,\"scale_x\":2,\"scale_y\":2,\"duration\":0.05}","file":"[\"skill-103050210-1\"]","sound":"[\"skill-103050210-1\"]"},
        {"idx":32101001,"type":7,"delay":38,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050210-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-103050210-2\"]","sound":"[]"},
    ],
    3211101: [ // actions.lua:11270
        {"idx":32111010,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32111011,"type":9,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050211\"]","sound":"[\"skill-103050211\"]"},
        {"idx":32111012,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211-1/%d.png\",\"anchor_y\":0.1,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050211-1\"]","sound":"[]"},
    ],
    3211102: [ // actions.lua:11304
        {"idx":32111020,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32111021,"type":9,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050211\"]","sound":"[\"skill-103050211\"]"},
        {"idx":32111022,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211-1/%d.png\",\"anchor_y\":0.1,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050211-1\"]","sound":"[]"},
    ],
    3211103: [ // actions.lua:11338
        {"idx":32111030,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32111031,"type":9,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-103050211\"]","sound":"[\"skill-103050211\"]"},
        {"idx":32111032,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050211-1/%d.png\",\"anchor_y\":0.1,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050211-1\"]","sound":"[]"},
    ],
    3220100: [ // actions.lua:11372
        {"idx":32201000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32201001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050220/%d.png\",\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050220\"]","sound":"[\"skill-103050220\"]"},
    ],
    3221101: [ // actions.lua:11396
        {"idx":32211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32211011,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211012,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211013,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":-0.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211014,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.85,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211015,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":1.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211016,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221-1/%d.png\",\"anchor_x\":0.23,\"anchor_y\":0.13,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050221-1\"]","sound":"[]"},
    ],
    3221102: [ // actions.lua:11470
        {"idx":32211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32211021,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211022,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211023,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":-0.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211024,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.85,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211025,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":1.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211026,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221-1/%d.png\",\"anchor_x\":0.23,\"anchor_y\":0.13,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050221-1\"]","sound":"[]"},
    ],
    3221103: [ // actions.lua:11544
        {"idx":32211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":32211031,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-103050221\"]","sound":"[\"skill-103050221\"]"},
        {"idx":32211032,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.0,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211033,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":-0.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211034,"type":7,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":0.85,\"anchor_y\":0.23,\"duration\":0.08,\"scale_x\":1.2,\"scale_y\":1.2,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211035,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221/%d.png\",\"anchor_x\":1.4,\"anchor_y\":0.27,\"duration\":0.06,\"scale_x\":0.9,\"scale_y\":0.9,\"flipped\":1}","file":"[\"skill-103050221\"]","sound":"[]"},
        {"idx":32211036,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050221-1/%d.png\",\"anchor_x\":0.23,\"anchor_y\":0.13,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050221-1\"]","sound":"[]"},
    ],
    3230100: [ // actions.lua:11618
        {"idx":32301000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":32301001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050230/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.06,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-103050230\"]","sound":"[]"},
    ],
    3231201: [ // actions.lua:11642
        {"idx":32312010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32312011,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32312012,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-2\"]","sound":"[\"skill-103050231-2\"]"},
    ],
    3231202: [ // actions.lua:11676
        {"idx":32312020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32312021,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32312022,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-2\"]","sound":"[\"skill-103050231-2\"]"},
    ],
    3231203: [ // actions.lua:11710
        {"idx":32312030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32312031,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32312032,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-2\"]","sound":"[\"skill-103050231-2\"]"},
    ],
    3231501: [ // actions.lua:11744
        {"idx":32315010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32315011,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32315012,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-1\"]","sound":"[\"skill-103050231-1\"]"},
    ],
    3231502: [ // actions.lua:11778
        {"idx":32315020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32315021,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32315022,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-1\"]","sound":"[\"skill-103050231-1\"]"},
    ],
    3231503: [ // actions.lua:11812
        {"idx":32315030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"move_time\":0.1,\"move_back\":0.3,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":32315031,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-3/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-103050231-3\"]","sound":"[]"},
        {"idx":32315032,"type":6,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-103050231-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-103050231-1\"]","sound":"[\"skill-103050231-1\"]"},
    ],
    4010100: [ // actions.lua:11846
        {"idx":40101000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"delay_time\":0.3,\"action_time\":0.3,\"format\":\"skill-104040020/%d.png\",\"scale_x\":2,\"scale_y\":2,\"duration\":0.03}","file":"[\"skill-104040020\"]","sound":"[\"skill-104040020\"]"},
    ],
    4011101: [ // actions.lua:11860
        {"idx":40111010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":40111011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104030011/%d.png\",\"anchor_x\":0.6,\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.1,\"scale_y\":1.1}","file":"[\"skill-104030011\"]","sound":"[\"skill-104030011\"]"},
    ],
    4011102: [ // actions.lua:11884
        {"idx":40111020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":40111021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104030011/%d.png\",\"anchor_x\":0.6,\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.1,\"scale_y\":1.1}","file":"[\"skill-104030011\"]","sound":"[\"skill-104030011\"]"},
    ],
    4011103: [ // actions.lua:11908
        {"idx":40111030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":40111031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104030011/%d.png\",\"anchor_x\":0.6,\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.1,\"scale_y\":1.1}","file":"[\"skill-104030011\"]","sound":"[\"skill-104030011\"]"},
    ],
    4020100: [ // actions.lua:11932
        {"idx":40201000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"delay_time\":0.3,\"action_time\":0.3,\"format\":\"skill-104040020/%d.png\",\"scale_x\":2,\"scale_y\":2,\"duration\":0.05}","file":"[\"skill-104040020\"]","sound":"[\"skill-104040020\"]"},
    ],
    4021101: [ // actions.lua:11946
        {"idx":40211010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-104040021/%d.png\",\"duration\":0.06,\"scale_x\":1.8,\"scale_y\":1.8,\"anchor_y\":0.16,\"anchor_x\":0.51}","file":"[\"skill-104040021\"]","sound":"[\"skill-104040021\"]"},
    ],
    4021102: [ // actions.lua:11960
        {"idx":40211020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-104040021/%d.png\",\"duration\":0.06,\"scale_x\":1.8,\"scale_y\":1.8,\"anchor_y\":0.16,\"anchor_x\":0.51}","file":"[\"skill-104040021\"]","sound":"[\"skill-104040021\"]"},
    ],
    4021103: [ // actions.lua:11974
        {"idx":40211030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-104040021/%d.png\",\"duration\":0.06,\"scale_x\":1.8,\"scale_y\":1.8,\"anchor_y\":0.16,\"anchor_x\":0.51}","file":"[\"skill-104040021\"]","sound":"[\"skill-104040021\"]"},
    ],
    4030100: [ // actions.lua:11988
        {"idx":40301000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40301001,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050040/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-104050040\"]","sound":"[]"},
    ],
    4031101: [ // actions.lua:12012
        {"idx":40311010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":40311011,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4031102: [ // actions.lua:12036
        {"idx":40311020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":40311021,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4031103: [ // actions.lua:12060
        {"idx":40311030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":40311031,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4040100: [ // actions.lua:12372
        {"idx":40401000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[\"skill-104050040\"]"},
        {"idx":40401001,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050040/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-104050040\"]","sound":"[]"},
    ],
    4041101: [ // actions.lua:12396
        {"idx":40411010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411011,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411012,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4041102: [ // actions.lua:12430
        {"idx":40411020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411021,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411022,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4041103: [ // actions.lua:12464
        {"idx":40411030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411031,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411032,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4041104: [ // actions.lua:12498
        {"idx":40411040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411041,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411042,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4041105: [ // actions.lua:12532
        {"idx":40411050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411051,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411052,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4041106: [ // actions.lua:12566
        {"idx":40411060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40411061,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041/%d.png\",\"anchor_y\":0.35,\"duration\":0.1,\"scale_x\":1.3,\"scale_y\":1.3,\"anchor_x\":0.2,\"flipped\":1}","file":"[\"skill-104050041\"]","sound":"[\"skill-104050041\"]"},
        {"idx":40411062,"type":6,"delay":90,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050041-1/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.35,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050041-1\"]","sound":"[]"},
    ],
    4050100: [ // actions.lua:12600
        {"idx":40501000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-104050050/%d.png\",\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.2}","file":"[\"skill-104050050\"]","sound":"[\"skill-104050050\"]"},
    ],
    4051101: [ // actions.lua:12614
        {"idx":40511010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511011,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511012,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4051102: [ // actions.lua:12648
        {"idx":40511020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511021,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511022,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4051103: [ // actions.lua:12682
        {"idx":40511030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511031,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511032,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4051104: [ // actions.lua:12716
        {"idx":40511040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511041,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511042,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4051105: [ // actions.lua:12750
        {"idx":40511050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511051,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511052,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4051106: [ // actions.lua:12784
        {"idx":40511060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40511061,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050051-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051-1\"]","sound":"[]"},
        {"idx":40511062,"type":7,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050051/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050051\"]","sound":"[\"skill-104050051\"]"},
    ],
    4053101: [ // actions.lua:12818
        {"idx":40531010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4053102: [ // actions.lua:12842
        {"idx":40531020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4053103: [ // actions.lua:12866
        {"idx":40531030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4053104: [ // actions.lua:12890
        {"idx":40531040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531041,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4053105: [ // actions.lua:12914
        {"idx":40531050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531051,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4053106: [ // actions.lua:12938
        {"idx":40531060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40531061,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050053\"]","sound":"[\"skill-104050053\"]"},
    ],
    4060100: [ // actions.lua:12962
        {"idx":40601000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40601001,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050060/%d.png\",\"anchor_x\":0.1,\"anchor_y\":0.4,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050060\"]","sound":"[\"skill-104050060\"]"},
    ],
    4061101: [ // actions.lua:12986
        {"idx":40611010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611011,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4061102: [ // actions.lua:13010
        {"idx":40611020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611021,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4061103: [ // actions.lua:13034
        {"idx":40611030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611031,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4061104: [ // actions.lua:13058
        {"idx":40611040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611041,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4061105: [ // actions.lua:13082
        {"idx":40611050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611051,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4061106: [ // actions.lua:13106
        {"idx":40611060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1,\"action_time\":1.5,\"format\":\"skill-104050061/%d.png\",\"duration\":0.06,\"scale_x\":2.6,\"scale_y\":2.6,\"anchor_y\":0.2}","file":"[\"skill-104050061\"]","sound":"[]"},
        {"idx":40611061,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050061-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":1.6,\"scale_y\":1.6}","file":"[\"skill-104050061-1\"]","sound":"[]"},
    ],
    4063101: [ // actions.lua:13130
        {"idx":40631010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631011,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4063102: [ // actions.lua:13154
        {"idx":40631020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631021,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4063103: [ // actions.lua:13178
        {"idx":40631030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631031,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4063104: [ // actions.lua:13202
        {"idx":40631040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631041,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4063105: [ // actions.lua:13226
        {"idx":40631050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631051,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4063106: [ // actions.lua:13250
        {"idx":40631060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40631061,"type":7,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050063/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.25,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050063\"]","sound":"[\"skill-104050063\"]"},
    ],
    4070200: [ // actions.lua:13346
        {"idx":40702000,"type":7,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050070/%d.png\",\"anchor_y\":0.45,\"anchor_x\":0.35,\"duration\":0.07,\"scale_x\":1.2,\"scale_y\":1.2}","file":"[\"skill-104050070\"]","sound":"[\"skill-104050070\"]"},
        {"idx":40702001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    4071201: [ // actions.lua:13370
        {"idx":40712010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712011,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4071202: [ // actions.lua:13394
        {"idx":40712020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712021,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4071203: [ // actions.lua:13418
        {"idx":40712030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712031,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4071204: [ // actions.lua:13442
        {"idx":40712040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712041,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4071205: [ // actions.lua:13466
        {"idx":40712050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712051,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4071206: [ // actions.lua:13490
        {"idx":40712060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.5,\"action_time\":1.6,\"format\":\"skill-104050071/%d.png\",\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"anchor_x\":0.5,\"anchor_y\":0.3}","file":"[\"skill-104050071\"]","sound":"[\"skill-104050071\"]"},
        {"idx":40712061,"type":6,"delay":85,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050071-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050071-1\"]","sound":"[]"},
    ],
    4073101: [ // actions.lua:13514
        {"idx":40731010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731011,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4073102: [ // actions.lua:13538
        {"idx":40731020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731021,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4073103: [ // actions.lua:13562
        {"idx":40731030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731031,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4073104: [ // actions.lua:13586
        {"idx":40731040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731041,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4073105: [ // actions.lua:13610
        {"idx":40731050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731051,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4073106: [ // actions.lua:13634
        {"idx":40731060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":40731061,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050073/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050073\"]","sound":"[\"skill-104050073\"]"},
    ],
    4080200: [ // actions.lua:13658
        {"idx":40802000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050080/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.55,\"duration\":0.08,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-104050080\"]","sound":"[\"skill-104050080\"]"},
        {"idx":40802001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    4081201: [ // actions.lua:13682
        {"idx":40812010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40812011,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050081/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050081\"]","sound":"[\"skill-104050081\"]"},
    ],
    4081202: [ // actions.lua:13706
        {"idx":40812020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40812021,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050081/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050081\"]","sound":"[\"skill-104050081\"]"},
    ],
    4081203: [ // actions.lua:13730
        {"idx":40812030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40812031,"type":7,"delay":90,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050081/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-104050081\"]","sound":"[\"skill-104050081\"]"},
    ],
    4090100: [ // actions.lua:13754
        {"idx":40901000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40901001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[\"skill-104050090\"]"},
    ],
    4091101: [ // actions.lua:13778
        {"idx":40911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911011,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911012,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4091102: [ // actions.lua:13812
        {"idx":40911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911021,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911022,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4091103: [ // actions.lua:13846
        {"idx":40911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911031,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911032,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4091104: [ // actions.lua:13880
        {"idx":40911040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911041,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911042,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4091105: [ // actions.lua:13914
        {"idx":40911050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911051,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911052,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4091106: [ // actions.lua:13948
        {"idx":40911060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":40911061,"type":9,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":4,\"scale_y\":4,\"offset_x\":0.8,\"offset_y\":0.4}","file":"[\"skill-104050091\"]","sound":"[\"skill-104050091\"]"},
        {"idx":40911062,"type":6,"delay":73,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050091-1\"]","sound":"[]"},
    ],
    4095101: [ // actions.lua:13982
        {"idx":40951010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951011,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4095102: [ // actions.lua:14006
        {"idx":40951020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951021,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4095103: [ // actions.lua:14030
        {"idx":40951030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951031,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4095104: [ // actions.lua:14054
        {"idx":40951040,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951041,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4095105: [ // actions.lua:14078
        {"idx":40951050,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951051,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4095106: [ // actions.lua:14102
        {"idx":40951060,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":40951061,"type":7,"delay":6,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050090/%d.png\",\"duration\":0.03,\"anchor_y\":0.4,\"anchor_x\":0.4,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-104050090\"]","sound":"[]"},
    ],
    4100100: [ // actions.lua:14126
        {"idx":41001000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":41001001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050100/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050100\"]","sound":"[\"skill-104050100\"]"},
    ],
    4101101: [ // actions.lua:14150
        {"idx":41011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41011011,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.05,\"scale_x\":1.0,\"scale_y\":1.0,\"flipped\":1}","file":"[\"skill-104050101\"]","sound":"[\"skill-104050101\"]"},
        {"idx":41011012,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050101-1\"]","sound":"[]"},
    ],
    4101102: [ // actions.lua:14184
        {"idx":41011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41011021,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.05,\"scale_x\":1.0,\"scale_y\":1.0,\"flipped\":1}","file":"[\"skill-104050101\"]","sound":"[\"skill-104050101\"]"},
        {"idx":41011022,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050101-1\"]","sound":"[]"},
    ],
    4101103: [ // actions.lua:14218
        {"idx":41011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41011031,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.35,\"duration\":0.05,\"scale_x\":1.0,\"scale_y\":1.0,\"flipped\":1}","file":"[\"skill-104050101\"]","sound":"[\"skill-104050101\"]"},
        {"idx":41011032,"type":6,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050101-1/%d.png\",\"anchor_x\":0.3,\"anchor_y\":0.3,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050101-1\"]","sound":"[]"},
    ],
    4103101: [ // actions.lua:14252
        {"idx":41031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41031011,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050103/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050103\"]","sound":"[\"skill-104050103\"]"},
    ],
    4103102: [ // actions.lua:14276
        {"idx":41031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41031021,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050103/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050103\"]","sound":"[\"skill-104050103\"]"},
    ],
    4103103: [ // actions.lua:14300
        {"idx":41031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41031031,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050103/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050103\"]","sound":"[\"skill-104050103\"]"},
    ],
    4105101: [ // actions.lua:14324
        {"idx":41051010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":41051011,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050100/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050100\"]","sound":"[\"skill-104050100\"]"},
    ],
    4105102: [ // actions.lua:14348
        {"idx":41051020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":41051021,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050100/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050100\"]","sound":"[\"skill-104050100\"]"},
    ],
    4105103: [ // actions.lua:14372
        {"idx":41051030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":41051031,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050100/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.08,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050100\"]","sound":"[\"skill-104050100\"]"},
    ],
    4120100: [ // actions.lua:12180
        {"idx":41201000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[\"skill-104050040\"]"},
        {"idx":41201001,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050040/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-104050040\"]","sound":"[]"},
    ],
    4121101: [ // actions.lua:12204
        {"idx":41211010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":41211011,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4121102: [ // actions.lua:12228
        {"idx":41211020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":41211021,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4121103: [ // actions.lua:12252
        {"idx":41211030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1}","file":"[]","sound":"[\"skill-104040031\"]"},
        {"idx":41211031,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104040031/%d.png\",\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":1,\"scale_y\":1,\"flipped\":1}","file":"[\"skill-104040031\"]","sound":"[]"},
    ],
    4130100: [ // actions.lua:12276
        {"idx":41301000,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
        {"idx":41301001,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"delay_time\":0.3,\"action_time\":0.3,\"format\":\"skill-104040020/%d.png\",\"scale_x\":2,\"scale_y\":2,\"duration\":0.03}","file":"[\"skill-104040020\"]","sound":"[\"skill-104040020\"]"},
    ],
    4140100: [ // actions.lua:14396
        {"idx":41401000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41401001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050140/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050140\"]","sound":"[\"skill-104050140\"]"},
    ],
    4141101: [ // actions.lua:14420
        {"idx":41411010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411012,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4141102: [ // actions.lua:14454
        {"idx":41411020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411022,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4141103: [ // actions.lua:14488
        {"idx":41411030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411032,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4141104: [ // actions.lua:14522
        {"idx":41411040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411041,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411042,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4141105: [ // actions.lua:14556
        {"idx":41411050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411051,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411052,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4141106: [ // actions.lua:14590
        {"idx":41411060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41411061,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"scale_x\":1.0,\"scale_y\":1.0}","file":"[\"skill-104050141\"]","sound":"[\"skill-104050141\"]"},
        {"idx":41411062,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050141-1/%d.png\",\"anchor_x\":0.45,\"anchor_y\":0.4,\"duration\":0.03,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-104050141-1\"]","sound":"[]"},
    ],
    4143101: [ // actions.lua:14624
        {"idx":41431010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431011,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4143102: [ // actions.lua:14648
        {"idx":41431020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431021,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4143103: [ // actions.lua:14672
        {"idx":41431030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431031,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4143104: [ // actions.lua:14696
        {"idx":41431040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431041,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4143105: [ // actions.lua:14720
        {"idx":41431050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431051,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4143106: [ // actions.lua:14744
        {"idx":41431060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":41431061,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050143/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050143\"]","sound":"[\"skill-104050143\"]"},
    ],
    4150100: [ // actions.lua:14768
        {"idx":41501000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41501001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050150-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050150-1\"]","sound":"[]"},
    ],
    4151101: [ // actions.lua:14792
        {"idx":41511010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.6,\"action_time\":1.7,\"format\":\"skill-104050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-104050151-1\"]","sound":"[]"},
        {"idx":41511011,"type":6,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050151-2/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050151-2\"]","sound":"[]"},
    ],
    4151102: [ // actions.lua:14816
        {"idx":41511020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.6,\"action_time\":1.7,\"format\":\"skill-104050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-104050151-1\"]","sound":"[]"},
        {"idx":41511021,"type":6,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050151-2/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050151-2\"]","sound":"[]"},
    ],
    4151103: [ // actions.lua:14840
        {"idx":41511030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.6,\"action_time\":1.7,\"format\":\"skill-104050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.5}","file":"[\"skill-104050151-1\"]","sound":"[]"},
        {"idx":41511031,"type":6,"delay":95,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050151-2/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.2,\"duration\":0.03,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050151-2\"]","sound":"[]"},
    ],
    4153101: [ // actions.lua:14864
        {"idx":41531010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":41531011,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050153/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050153\"]","sound":"[\"skill-104050153\"]"},
    ],
    4153102: [ // actions.lua:14888
        {"idx":41531020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":41531021,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050153/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050153\"]","sound":"[\"skill-104050153\"]"},
    ],
    4153103: [ // actions.lua:14912
        {"idx":41531030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":41531031,"type":7,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050153/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050153\"]","sound":"[\"skill-104050153\"]"},
    ],
    4155101: [ // actions.lua:14936
        {"idx":41551010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41551011,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050150-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050150-1\"]","sound":"[]"},
    ],
    4155102: [ // actions.lua:14960
        {"idx":41551020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41551021,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050150-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050150-1\"]","sound":"[]"},
    ],
    4155103: [ // actions.lua:14984
        {"idx":41551030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":41551031,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050150-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-104050150-1\"]","sound":"[]"},
    ],
    4160100: [ // actions.lua:18516
        {"idx":41601000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":41601001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050160/%d.png\",\"anchor_x\":0.65,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":-3,\"scale_y\":3}","file":"[\"skill-104050160\"]","sound":"[\"skill-104050160\"]"},
    ],
    4161101: [ // actions.lua:18540
        {"idx":41611010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41611011,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050161/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.6,\"scale_y\":3.6}","file":"[\"skill-104050161\"]","sound":"[\"skill-104050161\"]"},
        {"idx":41611012,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050161-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0,\"duration\":0.05,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-104050161-1\"]","sound":"[]"},
    ],
    4161102: [ // actions.lua:18574
        {"idx":41611020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41611021,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050161/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.6,\"scale_y\":3.6}","file":"[\"skill-104050161\"]","sound":"[\"skill-104050161\"]"},
        {"idx":41611022,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050161-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0,\"duration\":0.05,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-104050161-1\"]","sound":"[]"},
    ],
    4161103: [ // actions.lua:18608
        {"idx":41611030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41611031,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050161/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.6,\"scale_y\":3.6}","file":"[\"skill-104050161\"]","sound":"[\"skill-104050161\"]"},
        {"idx":41611032,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050161-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0,\"duration\":0.05,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-104050161-1\"]","sound":"[]"},
    ],
    4163101: [ // actions.lua:18642
        {"idx":41631010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41631011,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050163/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050163\"]","sound":"[\"skill-104050163\"]"},
    ],
    4163102: [ // actions.lua:18666
        {"idx":41631020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41631021,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050163/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050163\"]","sound":"[\"skill-104050163\"]"},
    ],
    4163103: [ // actions.lua:18690
        {"idx":41631030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41631031,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050163/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050163\"]","sound":"[\"skill-104050163\"]"},
    ],
    4170100: [ // actions.lua:19086
        {"idx":41701000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":41701001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050170/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":4,\"scale_y\":4,\"flipped\":1}","file":"[\"skill-104050170\"]","sound":"[\"skill-104050170\"]"},
    ],
    4171101: [ // actions.lua:19110
        {"idx":41711010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41711011,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050171/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-104050171\"]","sound":"[\"skill-104050171\"]"},
        {"idx":41711012,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050171-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":2.7,\"scale_y\":2.7}","file":"[\"skill-104050171-1\"]","sound":"[]"},
    ],
    4171102: [ // actions.lua:19144
        {"idx":41711020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41711021,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050171/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-104050171\"]","sound":"[\"skill-104050171\"]"},
        {"idx":41711022,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050171-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":2.7,\"scale_y\":2.7}","file":"[\"skill-104050171-1\"]","sound":"[]"},
    ],
    4171103: [ // actions.lua:19178
        {"idx":41711030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41711031,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050171/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3,\"flipped\":1}","file":"[\"skill-104050171\"]","sound":"[\"skill-104050171\"]"},
        {"idx":41711032,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050171-1/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":2.7,\"scale_y\":2.7}","file":"[\"skill-104050171-1\"]","sound":"[]"},
    ],
    4173101: [ // actions.lua:19212
        {"idx":41731010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41731011,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050173\"]","sound":"[\"skill-104050173\"]"},
    ],
    4173102: [ // actions.lua:19236
        {"idx":41731020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41731021,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050173\"]","sound":"[\"skill-104050173\"]"},
    ],
    4173103: [ // actions.lua:19260
        {"idx":41731030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41731031,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050173\"]","sound":"[\"skill-104050173\"]"},
    ],
    4180100: [ // actions.lua:19482
        {"idx":41801000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":41801001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050180/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-104050180\"]","sound":"[\"skill-104050180\"]"},
    ],
    4181101: [ // actions.lua:19506
        {"idx":41811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41811011,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.7,\"offset_y\":0.3}","file":"[\"skill-104050181\"]","sound":"[\"skill-104050181\"]"},
    ],
    4181102: [ // actions.lua:19530
        {"idx":41811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41811021,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.7,\"offset_y\":0.3}","file":"[\"skill-104050181\"]","sound":"[\"skill-104050181\"]"},
    ],
    4181103: [ // actions.lua:19554
        {"idx":41811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41811031,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.7,\"offset_y\":0.3}","file":"[\"skill-104050181\"]","sound":"[\"skill-104050181\"]"},
    ],
    4185101: [ // actions.lua:19578
        {"idx":41851010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41851011,"type":5,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183/%d.png\",\"anchor_x\":0.8,\"anchor_y\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050183\"]","sound":"[\"skill-104050185\"]"},
        {"idx":41851012,"type":7,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050183-1\"]","sound":"[]"},
    ],
    4185102: [ // actions.lua:19612
        {"idx":41851020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41851021,"type":5,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183/%d.png\",\"anchor_x\":0.8,\"anchor_y\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050183\"]","sound":"[\"skill-104050185\"]"},
        {"idx":41851022,"type":7,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050183-1\"]","sound":"[]"},
    ],
    4185103: [ // actions.lua:19646
        {"idx":41851030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41851031,"type":5,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183/%d.png\",\"anchor_x\":0.8,\"anchor_y\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-104050183\"]","sound":"[\"skill-104050185\"]"},
        {"idx":41851032,"type":7,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050183-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050183-1\"]","sound":"[]"},
    ],
    4186101: [ // actions.lua:19680
        {"idx":41861010,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41861011,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050184/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050184\"]","sound":"[\"skill-104050186\"]"},
    ],
    4186102: [ // actions.lua:19704
        {"idx":41861020,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41861021,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050184/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050184\"]","sound":"[\"skill-104050186\"]"},
    ],
    4186103: [ // actions.lua:19728
        {"idx":41861030,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41861031,"type":6,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050184/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-104050184\"]","sound":"[\"skill-104050186\"]"},
    ],
    4190100: [ // actions.lua:20573
        {"idx":41901000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":41901001,"type":7,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-104050190/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-104050190\"]","sound":"[\"skill-104050190\"]"},
    ],
    4191101: [ // actions.lua:20597
        {"idx":41911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41911011,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050191/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.6,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-104050191\"]","sound":"[\"skill-104050191\"]"},
    ],
    4191102: [ // actions.lua:20620
        {"idx":41911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41911021,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050191/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.6,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-104050191\"]","sound":"[\"skill-104050191\"]"},
    ],
    4191103: [ // actions.lua:20643
        {"idx":41911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41911031,"type":7,"delay":100,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050191/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.6,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-104050191\"]","sound":"[\"skill-104050191\"]"},
    ],
    4193101: [ // actions.lua:20667
        {"idx":41931010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41931011,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050193/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-104050193\"]","sound":"[\"skill-104050193\"]"},
    ],
    4193102: [ // actions.lua:20690
        {"idx":41931020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41931021,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050193/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-104050193\"]","sound":"[\"skill-104050193\"]"},
    ],
    4193103: [ // actions.lua:20713
        {"idx":41931030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":41931031,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050193/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.75,\"offset_y\":0.4}","file":"[\"skill-104050193\"]","sound":"[\"skill-104050193\"]"},
    ],
    4200100: [ // actions.lua:21466
        {"idx":42001000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":42001001,"type":7,"delay":10,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050200/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.7,\"duration\":0.06,\"scale_x\":-1,\"scale_y\":1}","file":"[\"skill-104050200\"]","sound":"[\"skill-104050200\"]"},
    ],
    4201101: [ // actions.lua:21490
        {"idx":42011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42011011,"type":9,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050201/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050201\"]","sound":"[\"skill-104050201\"]"},
    ],
    4201102: [ // actions.lua:21513
        {"idx":42011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42011021,"type":9,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050201/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050201\"]","sound":"[\"skill-104050201\"]"},
    ],
    4201103: [ // actions.lua:21536
        {"idx":42011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42011031,"type":9,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050201/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050201\"]","sound":"[\"skill-104050201\"]"},
    ],
    4203101: [ // actions.lua:21560
        {"idx":42031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42031011,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050203\"]","sound":"[]"},
        {"idx":42031012,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":0.5,\"scale_y\":0.5}","file":"[\"skill-104050203-1\"]","sound":"[\"skill-104050203\"]"},
    ],
    4203102: [ // actions.lua:21593
        {"idx":42031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42031021,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050203\"]","sound":"[]"},
        {"idx":42031022,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":0.5,\"scale_y\":0.5}","file":"[\"skill-104050203-1\"]","sound":"[\"skill-104050203\"]"},
    ],
    4203103: [ // actions.lua:21626
        {"idx":42031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":42031031,"type":9,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203/%d.png\",\"anchor_y\":0.275,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1,\"scale_y\":1,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-104050203\"]","sound":"[]"},
        {"idx":42031032,"type":6,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-104050203-1/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":0.5,\"scale_y\":0.5}","file":"[\"skill-104050203-1\"]","sound":"[\"skill-104050203\"]"},
    ],
    5010300: [ // actions.lua:15008
        {"idx":50103000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105040030/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.45,\"duration\":0.08,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105040030\"]","sound":"[\"skill-105040030\"]"},
        {"idx":50103001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    5011101: [ // actions.lua:15032
        {"idx":50111010,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-105030011\"]"},
        {"idx":50111011,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105030011/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105030011\"]","sound":"[]"},
    ],
    5011102: [ // actions.lua:15056
        {"idx":50111020,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-105030011\"]"},
        {"idx":50111021,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105030011/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105030011\"]","sound":"[]"},
    ],
    5011103: [ // actions.lua:15080
        {"idx":50111030,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[\"skill-105030011\"]"},
        {"idx":50111031,"type":6,"delay":15,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105030011/%d.png\",\"anchor_x\":0.7,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105030011\"]","sound":"[]"},
    ],
    5020300: [ // actions.lua:15104
        {"idx":50203000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105040030/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.45,\"duration\":0.08,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105040030\"]","sound":"[\"skill-105040030\"]"},
        {"idx":50203001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    5021101: [ // actions.lua:15128
        {"idx":50211010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-105040021/%d.png\",\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"anchor_y\":0.2,\"anchor_x\":0.48}","file":"[\"skill-105040021\"]","sound":"[\"skill-105040021\"]"},
    ],
    5021102: [ // actions.lua:15142
        {"idx":50211020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-105040021/%d.png\",\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"anchor_y\":0.2,\"anchor_x\":0.48}","file":"[\"skill-105040021\"]","sound":"[\"skill-105040021\"]"},
    ],
    5021103: [ // actions.lua:15156
        {"idx":50211030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":2,\"format\":\"skill-105040021/%d.png\",\"duration\":0.06,\"scale_x\":2.8,\"scale_y\":2.8,\"anchor_y\":0.2,\"anchor_x\":0.48}","file":"[\"skill-105040021\"]","sound":"[\"skill-105040021\"]"},
    ],
    5030300: [ // actions.lua:15170
        {"idx":50303000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105040030/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.45,\"duration\":0.08,\"scale_x\":2.0,\"scale_y\":2.0,\"flipped\":1}","file":"[\"skill-105040030\"]","sound":"[\"skill-105040030\"]"},
        {"idx":50303001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    5031101: [ // actions.lua:15194
        {"idx":50311010,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.2,\"action_time\":0.3,\"format\":\"skill-105040031/%d.png\",\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-105040031\"]","sound":"[\"skill-105040031\"]"},
        {"idx":50311011,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5031102: [ // actions.lua:15218
        {"idx":50311020,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.2,\"action_time\":0.3,\"format\":\"skill-105040031/%d.png\",\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-105040031\"]","sound":"[\"skill-105040031\"]"},
        {"idx":50311021,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5031103: [ // actions.lua:15242
        {"idx":50311030,"type":5,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.2,\"action_time\":0.3,\"format\":\"skill-105040031/%d.png\",\"scale_x\":2.0,\"scale_y\":2.0}","file":"[\"skill-105040031\"]","sound":"[\"skill-105040031\"]"},
        {"idx":50311031,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5040100: [ // actions.lua:15266
        {"idx":50401000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5041101: [ // actions.lua:15280
        {"idx":50411010,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411011,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411012,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5041102: [ // actions.lua:15314
        {"idx":50411020,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411021,"type":9,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411022,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5041103: [ // actions.lua:15348
        {"idx":50411030,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411031,"type":9,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411032,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5041104: [ // actions.lua:15382
        {"idx":50411040,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411041,"type":9,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411042,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5041105: [ // actions.lua:15416
        {"idx":50411050,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411051,"type":9,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411052,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5041106: [ // actions.lua:15450
        {"idx":50411060,"type":3,"delay":0,"dimly":1,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":2}","file":"[]","sound":"[\"skill-105050041\"]"},
        {"idx":50411061,"type":9,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050041/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050041\"]","sound":"[]"},
        {"idx":50411062,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050041-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.035,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050041-1\"]","sound":"[]"},
    ],
    5042201: [ // actions.lua:15484
        {"idx":50422010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5042202: [ // actions.lua:15498
        {"idx":50422020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5042203: [ // actions.lua:15512
        {"idx":50422030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5042204: [ // actions.lua:15526
        {"idx":50422040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5042205: [ // actions.lua:15540
        {"idx":50422050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5042206: [ // actions.lua:15554
        {"idx":50422060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050040/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.35,\"anchor_x\":0.55}","file":"[\"skill-105050040\"]","sound":"[\"skill-105050040\"]"},
    ],
    5050100: [ // actions.lua:15568
        {"idx":50501000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.1}","file":"[]","sound":"[]"},
        {"idx":50501001,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050050/%d.png\",\"anchor_x\":0.4,\"anchor_y\":0.4,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050050\"]","sound":"[\"skill-105050050\"]"},
    ],
    5051101: [ // actions.lua:15592
        {"idx":50511010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511011,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.6,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511012,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5051102: [ // actions.lua:15626
        {"idx":50511020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511021,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.6,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511022,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5051103: [ // actions.lua:15660
        {"idx":50511030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511031,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.7,\"anchor_x\":0.6,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511032,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5051104: [ // actions.lua:15694
        {"idx":50511040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511041,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511042,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5051105: [ // actions.lua:15728
        {"idx":50511050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511051,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.7,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511052,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5051106: [ // actions.lua:15762
        {"idx":50511060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50511061,"type":9,"delay":145,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050051/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.7,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050051\"]","sound":"[]"},
        {"idx":50511062,"type":6,"delay":145,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050051-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.2,\"duration\":0.12,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050051-1\"]","sound":"[]"},
    ],
    5053201: [ // actions.lua:15796
        {"idx":50532010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":3.5}","file":"[]","sound":"[]"},
        {"idx":50532011,"type":7,"delay":140,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050053\"]","sound":"[\"skill-105050053\"]"},
    ],
    5053202: [ // actions.lua:15820
        {"idx":50532020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":3.5}","file":"[]","sound":"[]"},
        {"idx":50532021,"type":7,"delay":140,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050053\"]","sound":"[\"skill-105050053\"]"},
    ],
    5053203: [ // actions.lua:15844
        {"idx":50532030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":3.5}","file":"[]","sound":"[]"},
        {"idx":50532031,"type":7,"delay":140,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050053/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050053\"]","sound":"[\"skill-105050053\"]"},
    ],
    5060100: [ // actions.lua:16012
        {"idx":50601000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[\"skill-105050060\"]"},
        {"idx":50601001,"type":6,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050060/%d.png\",\"anchor_x\":0.77,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050060\"]","sound":"[\"skill-105050060\"]"},
    ],
    5061201: [ // actions.lua:16036
        {"idx":50612010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":50612011,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050063/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050063\"]","sound":"[\"skill-105050063\"]"},
    ],
    5061202: [ // actions.lua:16060
        {"idx":50612020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":50612021,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050063/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050063\"]","sound":"[\"skill-105050063\"]"},
    ],
    5061203: [ // actions.lua:16084
        {"idx":50612030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\"}","file":"[]","sound":"[]"},
        {"idx":50612031,"type":7,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050063/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050063\"]","sound":"[\"skill-105050063\"]"},
    ],
    5063101: [ // actions.lua:16108
        {"idx":50631010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50631011,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050061/%d.png\",\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050061\"]","sound":"[]"},
        {"idx":50631012,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050061-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050061-1\"]","sound":"[]"},
    ],
    5063102: [ // actions.lua:16142
        {"idx":50631020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50631021,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050061/%d.png\",\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050061\"]","sound":"[]"},
        {"idx":50631022,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050061-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050061-1\"]","sound":"[]"},
    ],
    5063103: [ // actions.lua:16176
        {"idx":50631030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50631031,"type":9,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050061/%d.png\",\"anchor_y\":0.5,\"duration\":0.1,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050061\"]","sound":"[]"},
        {"idx":50631032,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050061-1/%d.png\",\"anchor_x\":0.35,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050061-1\"]","sound":"[]"},
    ],
    5070200: [ // actions.lua:16210
        {"idx":50702000,"type":6,"delay":15,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050070/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105050070\"]","sound":"[\"skill-105050070\"]"},
        {"idx":50702001,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1}","file":"[]","sound":"[]"},
    ],
    5071801: [ // actions.lua:16234
        {"idx":50718010,"type":9,"delay":110,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050071/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.7,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050071\"]","sound":"[\"skill-105050071\"]"},
        {"idx":50718011,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50718012,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5071802: [ // actions.lua:16268
        {"idx":50718020,"type":9,"delay":110,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050071/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.7,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050071\"]","sound":"[\"skill-105050071\"]"},
        {"idx":50718021,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50718022,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5071803: [ // actions.lua:16302
        {"idx":50718030,"type":9,"delay":110,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050071/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.7,\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050071\"]","sound":"[\"skill-105050071\"]"},
        {"idx":50718031,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":50718032,"type":1,"delay":0,"dimly":0,"shake":0,"ani_base":"{}","file":"[]","sound":"[]"},
    ],
    5080100: [ // actions.lua:16408
        {"idx":50801000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050080/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.5,\"anchor_x\":0.5}","file":"[\"skill-105050080\"]","sound":"[\"skill-105050080\"]"},
    ],
    5081101: [ // actions.lua:16422
        {"idx":50811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":50811011,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5081102: [ // actions.lua:16446
        {"idx":50811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":50811021,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5081103: [ // actions.lua:16470
        {"idx":50811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":50811031,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5090100: [ // actions.lua:16494
        {"idx":50901000,"type":5,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1,\"format\":\"skill-105050090-1/%d.png\",\"anchor_x\":0.8,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050090-1\"]","sound":"[]"},
        {"idx":50901001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050090-2/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.45,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050090-2\"]","sound":"[]"},
    ],
    5091101: [ // actions.lua:16518
        {"idx":50911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5091102: [ // actions.lua:16542
        {"idx":50911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5091103: [ // actions.lua:16566
        {"idx":50911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5091104: [ // actions.lua:16590
        {"idx":50911040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911041,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5091105: [ // actions.lua:16614
        {"idx":50911050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911051,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5091106: [ // actions.lua:16638
        {"idx":50911060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.0}","file":"[]","sound":"[]"},
        {"idx":50911061,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050093/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"scale_x\":4,\"scale_y\":4}","file":"[\"skill-105050093\"]","sound":"[\"skill-105050093\"]"},
    ],
    5093101: [ // actions.lua:16662
        {"idx":50931010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931011,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931012,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5093102: [ // actions.lua:16696
        {"idx":50931020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931021,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931022,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5093103: [ // actions.lua:16730
        {"idx":50931030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931031,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931032,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5093104: [ // actions.lua:16764
        {"idx":50931040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931041,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931042,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5093105: [ // actions.lua:16798
        {"idx":50931050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931051,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931052,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5093106: [ // actions.lua:16832
        {"idx":50931060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1}","file":"[]","sound":"[]"},
        {"idx":50931061,"type":7,"delay":70,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050091-2\"]","sound":"[]"},
        {"idx":50931062,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050091-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.03,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050091-1\"]","sound":"[]"},
    ],
    5100100: [ // actions.lua:17480
        {"idx":51001000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050100/%d.png\",\"duration\":0.1,\"scale_x\":3,\"scale_y\":3,\"anchor_y\":0.4,\"anchor_x\":0.5,\"flipped\":1}","file":"[\"skill-105050100\"]","sound":"[\"skill-105050100\"]"},
    ],
    5101101: [ // actions.lua:17494
        {"idx":51011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51011011,"type":9,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050101/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-105050101\"]","sound":"[\"skill-105050101\"]"},
        {"idx":51011012,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050101-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.15,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050101-1\"]","sound":"[]"},
    ],
    5101102: [ // actions.lua:17528
        {"idx":51011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51011021,"type":9,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050101/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-105050101\"]","sound":"[\"skill-105050101\"]"},
        {"idx":51011022,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050101-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.15,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050101-1\"]","sound":"[]"},
    ],
    5101103: [ // actions.lua:17562
        {"idx":51011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51011031,"type":9,"delay":120,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050101/%d.png\",\"anchor_y\":0.55,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2,\"offset_x\":0.75,\"offset_y\":0.5}","file":"[\"skill-105050101\"]","sound":"[\"skill-105050101\"]"},
        {"idx":51011032,"type":6,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050101-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.15,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050101-1\"]","sound":"[]"},
    ],
    5103101: [ // actions.lua:17596
        {"idx":51031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031011,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5103102: [ // actions.lua:17620
        {"idx":51031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031021,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5103103: [ // actions.lua:17644
        {"idx":51031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031031,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5103104: [ // actions.lua:17668
        {"idx":51031040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031041,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5103105: [ // actions.lua:17692
        {"idx":51031050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031051,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5103106: [ // actions.lua:17716
        {"idx":51031060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":2.5}","file":"[]","sound":"[]"},
        {"idx":51031061,"type":7,"delay":120,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050103/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050103\"]","sound":"[\"skill-105050103\"]"},
    ],
    5110100: [ // actions.lua:16866
        {"idx":51101000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":51101001,"type":7,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050110/%d.png\",\"anchor_x\":0.55,\"anchor_y\":0.5,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050110\"]","sound":"[\"skill-105050110\"]"},
    ],
    5111101: [ // actions.lua:16890
        {"idx":51111010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51111011,"type":9,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111012,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111013,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.9,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111014,"type":9,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111015,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050111-1\"]","sound":"[]"},
    ],
    5111102: [ // actions.lua:16954
        {"idx":51111020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51111021,"type":9,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111022,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111023,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.9,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111024,"type":9,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111025,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050111-1\"]","sound":"[]"},
    ],
    5111103: [ // actions.lua:17018
        {"idx":51111030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51111031,"type":9,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.5}","file":"[\"skill-105050111\"]","sound":"[\"skill-105050111\"]"},
        {"idx":51111032,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.7,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111033,"type":9,"delay":80,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.9,\"offset_y\":0.4}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111034,"type":9,"delay":100,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.0,\"scale_y\":2.0,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050111\"]","sound":"[]"},
        {"idx":51111035,"type":6,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050111-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.0,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050111-1\"]","sound":"[]"},
    ],
    5113101: [ // actions.lua:17082
        {"idx":51131010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51131011,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-1\"]","sound":"[]"},
    ],
    5113102: [ // actions.lua:17106
        {"idx":51131020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51131021,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-1\"]","sound":"[]"},
    ],
    5113103: [ // actions.lua:17130
        {"idx":51131030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51131031,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-1\"]","sound":"[]"},
    ],
    5113701: [ // actions.lua:17154
        {"idx":51137010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51137011,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-2\"]","sound":"[]"},
    ],
    5113702: [ // actions.lua:17178
        {"idx":51137020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51137021,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-2\"]","sound":"[]"},
    ],
    5113703: [ // actions.lua:17202
        {"idx":51137030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51137031,"type":7,"delay":45,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050113-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050113-2\"]","sound":"[]"},
    ],
    5120100: [ // actions.lua:17298
        {"idx":51201000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.3,\"action_time\":1.7,\"format\":\"skill-105050080/%d.png\",\"duration\":0.1,\"scale_x\":1.4,\"scale_y\":1.4,\"anchor_y\":0.5,\"anchor_x\":0.5}","file":"[\"skill-105050080\"]","sound":"[\"skill-105050080\"]"},
    ],
    5121101: [ // actions.lua:17312
        {"idx":51211010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":51211011,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5121102: [ // actions.lua:17336
        {"idx":51211020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":51211021,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5121103: [ // actions.lua:17360
        {"idx":51211030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050081\"]"},
        {"idx":51211031,"type":9,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050081/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5,\"offset_x\":0.6,\"offset_y\":0.5}","file":"[\"skill-105050081\"]","sound":"[]"},
    ],
    5130200: [ // actions.lua:17384
        {"idx":51302000,"type":7,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105040030/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.45,\"duration\":0.08,\"scale_x\":1.8,\"scale_y\":1.8}","file":"[\"skill-105040030\"]","sound":"[\"skill-105040030\"]"},
        {"idx":51302001,"type":11,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":2,\"attack_delay\":0.2,\"offset_x\":0.6,\"offset_y\":0.3}","file":"[]","sound":"[]"},
    ],
    5140100: [ // actions.lua:17782
        {"idx":51401000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":51401001,"type":6,"delay":20,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050140/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.1,\"scale_x\":2.2,\"scale_y\":2.2}","file":"[\"skill-105050140\"]","sound":"[\"skill-105050140\"]"},
    ],
    5141101: [ // actions.lua:17806
        {"idx":51411010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411011,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411012,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5141102: [ // actions.lua:17840
        {"idx":51411020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411021,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411022,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5141103: [ // actions.lua:17874
        {"idx":51411030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411031,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411032,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5141104: [ // actions.lua:17908
        {"idx":51411040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411041,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411042,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5141105: [ // actions.lua:17942
        {"idx":51411050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411051,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411052,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5141106: [ // actions.lua:17976
        {"idx":51411060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.2,\"action_time\":1.2}","file":"[]","sound":"[]"},
        {"idx":51411061,"type":9,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050141/%d.png\",\"anchor_y\":0.5,\"anchor_x\":0.5,\"scale_x\":2.2,\"scale_y\":2.2,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050141\"]","sound":"[\"skill-105050141\"]"},
        {"idx":51411062,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105100141-1/%d.png\",\"anchor_x\":0.37,\"anchor_y\":0.4,\"duration\":0.025,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105100141-1\"]","sound":"[]"},
    ],
    5150100: [ // actions.lua:18010
        {"idx":51501000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"move_back\":1,\"attack_delay\":0.3}","file":"[]","sound":"[]"},
        {"idx":51501001,"type":7,"delay":40,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050150-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.4,\"duration\":0.1,\"scale_x\":2.2,\"scale_y\":2.2}","file":"[\"skill-105050150-1\"]","sound":"[]"},
    ],
    5151101: [ // actions.lua:18034
        {"idx":51511010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511011,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5151102: [ // actions.lua:18058
        {"idx":51511020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511021,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5151103: [ // actions.lua:18082
        {"idx":51511030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511031,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5151104: [ // actions.lua:18106
        {"idx":51511040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511041,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5151105: [ // actions.lua:18130
        {"idx":51511050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511051,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5151106: [ // actions.lua:18154
        {"idx":51511060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.0,\"action_time\":1.7,\"format\":\"skill-105050151-1/%d.png\",\"duration\":0.1,\"scale_x\":2,\"scale_y\":2,\"anchor_y\":0.25,\"anchor_x\":0.6}","file":"[\"skill-105050151-1\"]","sound":"[]"},
        {"idx":51511061,"type":6,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050151-2/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.025,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050151-2\"]","sound":"[\"skill-104050071\"]"},
    ],
    5153101: [ // actions.lua:18178
        {"idx":51531010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":1.0,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51531011,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050143\"]","sound":"[\"skill-105050143\"]"},
    ],
    5153102: [ // actions.lua:18202
        {"idx":51531020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":1.0,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51531021,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050143\"]","sound":"[\"skill-105050143\"]"},
    ],
    5153103: [ // actions.lua:18226
        {"idx":51531030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":1.0,\"action_time\":1.5}","file":"[]","sound":"[]"},
        {"idx":51531031,"type":7,"delay":60,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050143/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050143\"]","sound":"[\"skill-105050143\"]"},
    ],
    5160100: [ // actions.lua:18322
        {"idx":51601000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":51601001,"type":7,"delay":25,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050160/%d.png\",\"anchor_x\":0.57,\"anchor_y\":0.35,\"duration\":0.06,\"scale_x\":3.5,\"scale_y\":3.5}","file":"[\"skill-105050160\"]","sound":"[\"skill-105050160\"]"},
    ],
    5161101: [ // actions.lua:18346
        {"idx":51611010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51611011,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050161/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.5,\"scale_y\":7,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050161\"]","sound":"[\"skill-105050161\"]"},
    ],
    5161102: [ // actions.lua:18369
        {"idx":51611020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51611021,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050161/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.5,\"scale_y\":7,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050161\"]","sound":"[\"skill-105050161\"]"},
    ],
    5161103: [ // actions.lua:18392
        {"idx":51611030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.65,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51611031,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050161/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3.5,\"scale_y\":7,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050161\"]","sound":"[\"skill-105050161\"]"},
    ],
    5163101: [ // actions.lua:18416
        {"idx":51631010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51631011,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050163/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.5,\"scale_y\":5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050163\"]","sound":"[\"skill-105050163\"]"},
        {"idx":51631012,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050161-1/%d.png\",\"anchor_x\":0.15,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050161-1\"]","sound":"[]"},
    ],
    5163102: [ // actions.lua:18449
        {"idx":51631020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51631021,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050163/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.5,\"scale_y\":5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050163\"]","sound":"[\"skill-105050163\"]"},
        {"idx":51631022,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050161-1/%d.png\",\"anchor_x\":0.15,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050161-1\"]","sound":"[]"},
    ],
    5163103: [ // actions.lua:18482
        {"idx":51631030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51631031,"type":9,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050163/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2.5,\"scale_y\":5,\"offset_x\":0.8,\"offset_y\":0.3}","file":"[\"skill-105050163\"]","sound":"[\"skill-105050163\"]"},
        {"idx":51631032,"type":6,"delay":50,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050161-1/%d.png\",\"anchor_x\":0.15,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050161-1\"]","sound":"[]"},
    ],
    5170100: [ // actions.lua:18714
        {"idx":51701000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":51701001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050170/%d.png\",\"anchor_x\":0.65,\"anchor_y\":0.35,\"duration\":0.05,\"scale_x\":-3,\"scale_y\":3}","file":"[\"skill-105050170\"]","sound":"[\"skill-105050170\"]"},
    ],
    5171101: [ // actions.lua:18738
        {"idx":51711010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711011,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5171102: [ // actions.lua:18762
        {"idx":51711020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711021,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5171103: [ // actions.lua:18786
        {"idx":51711030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711031,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5171104: [ // actions.lua:18810
        {"idx":51711040,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711041,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5171105: [ // actions.lua:18834
        {"idx":51711050,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711051,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5171106: [ // actions.lua:18858
        {"idx":51711060,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51711061,"type":7,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050171/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050171\"]","sound":"[\"skill-105050171\"]"},
    ],
    5173101: [ // actions.lua:18882
        {"idx":51731010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51731011,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173\"]","sound":"[\"skill-105050173\"]"},
        {"idx":51731012,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050173-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173-1\"]","sound":"[]"},
    ],
    5173102: [ // actions.lua:18916
        {"idx":51731020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51731021,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173\"]","sound":"[\"skill-105050173\"]"},
        {"idx":51731022,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050173-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173-1\"]","sound":"[]"},
    ],
    5173103: [ // actions.lua:18950
        {"idx":51731030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51731031,"type":7,"delay":50,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050173/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173\"]","sound":"[\"skill-105050173\"]"},
        {"idx":51731032,"type":6,"delay":35,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050173-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.2,\"duration\":0.02,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050173-1\"]","sound":"[]"},
    ],
    5180100: [ // actions.lua:19284
        {"idx":51801000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":51801001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050180/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.5,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050180\"]","sound":"[\"skill-105050180\"]"},
    ],
    5181101: [ // actions.lua:19308
        {"idx":51811010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51811011,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.5,\"offset_y\":0.3}","file":"[\"skill-105050181\"]","sound":"[\"skill-105050181\"]"},
    ],
    5181102: [ // actions.lua:19332
        {"idx":51811020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51811021,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.5,\"offset_y\":0.3}","file":"[\"skill-105050181\"]","sound":"[\"skill-105050181\"]"},
    ],
    5181103: [ // actions.lua:19356
        {"idx":51811030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51811031,"type":9,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050181/%d.png\",\"anchor_y\":0.2,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3,\"offset_x\":0.5,\"offset_y\":0.3}","file":"[\"skill-105050181\"]","sound":"[\"skill-105050181\"]"},
    ],
    5183101: [ // actions.lua:19380
        {"idx":51831010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51831011,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050183/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050183\"]","sound":"[\"skill-105050183\"]"},
        {"idx":51831012,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050181-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050181-1\"]","sound":"[]"},
    ],
    5183102: [ // actions.lua:19414
        {"idx":51831020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51831021,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050183/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050183\"]","sound":"[\"skill-105050183\"]"},
        {"idx":51831022,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050181-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050181-1\"]","sound":"[]"},
    ],
    5183103: [ // actions.lua:19448
        {"idx":51831030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51831031,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050183/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2,\"flipped\":1}","file":"[\"skill-105050183\"]","sound":"[\"skill-105050183\"]"},
        {"idx":51831032,"type":6,"delay":10,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050181-1/%d.png\",\"anchor_x\":0.2,\"anchor_y\":0.3,\"duration\":0.04,\"scale_x\":1,\"scale_y\":1}","file":"[\"skill-105050181-1\"]","sound":"[]"},
    ],
    5190100: [ // actions.lua:20184
        {"idx":51901000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":51901001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050190/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-105050190\"]","sound":"[\"skill-105050190\"]"},
    ],
    5191101: [ // actions.lua:20208
        {"idx":51911010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51911011,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191_1/%d.png\",\"anchor_y\":-1,\"anchor_x\":0,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191_1\"]","sound":"[]"},
        {"idx":51911012,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191\"]","sound":"[\"skill-105050191\"]"},
    ],
    5191102: [ // actions.lua:20241
        {"idx":51911020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51911021,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191_1/%d.png\",\"anchor_y\":-1,\"anchor_x\":0,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191_1\"]","sound":"[]"},
        {"idx":51911022,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191\"]","sound":"[\"skill-105050191\"]"},
    ],
    5191103: [ // actions.lua:20274
        {"idx":51911030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51911031,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191_1/%d.png\",\"anchor_y\":-1,\"anchor_x\":0,\"duration\":0.05,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191_1\"]","sound":"[]"},
        {"idx":51911032,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050191/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.03,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050191\"]","sound":"[\"skill-105050191\"]"},
    ],
    5193101: [ // actions.lua:20308
        {"idx":51931010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51931011,"type":6,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193_1/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193_1\"]","sound":"[]"},
        {"idx":51931012,"type":7,"delay":85,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193\"]","sound":"[\"skill-105050193\"]"},
    ],
    5193102: [ // actions.lua:20342
        {"idx":51931020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51931021,"type":6,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193_1/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193_1\"]","sound":"[]"},
        {"idx":51931022,"type":7,"delay":85,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193\"]","sound":"[\"skill-105050193\"]"},
    ],
    5193103: [ // actions.lua:20376
        {"idx":51931030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":51931031,"type":6,"delay":70,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193_1/%d.png\",\"anchor_y\":0.25,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193_1\"]","sound":"[]"},
        {"idx":51931032,"type":7,"delay":85,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050193/%d.png\",\"anchor_y\":0.15,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050193\"]","sound":"[\"skill-105050193\"]"},
    ],
    5200100: [ // actions.lua:20410
        {"idx":52001000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":52001001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050200/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-105050200\"]","sound":"[\"skill-105050200\"]"},
    ],
    5201101: [ // actions.lua:20434
        {"idx":52011010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52011011,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050201/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-105050201\"]","sound":"[\"skill-105050201\"]"},
    ],
    5201102: [ // actions.lua:20457
        {"idx":52011020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52011021,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050201/%d.png\",\"anchor_y\":0.35,\"anchor_x\":0.4,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-105050201\"]","sound":"[\"skill-105050201\"]"},
    ],
    5201103: [ // actions.lua:20480
        {"idx":52011030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":1.22,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52011031,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050201/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.6,\"duration\":0.03,\"scale_x\":-2,\"scale_y\":2}","file":"[\"skill-105050201\"]","sound":"[\"skill-105050201\"]"},
    ],
    5203101: [ // actions.lua:20504
        {"idx":52031010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52031011,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050203/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050203\"]","sound":"[\"skill-105050203\"]"},
    ],
    5203102: [ // actions.lua:20527
        {"idx":52031020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52031021,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050203/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050203\"]","sound":"[\"skill-105050203\"]"},
    ],
    5203103: [ // actions.lua:20550
        {"idx":52031030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52031031,"type":7,"delay":60,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050203/%d.png\",\"anchor_y\":0.4,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":1.5,\"scale_y\":1.5}","file":"[\"skill-105050203\"]","sound":"[\"skill-105050203\"]"},
    ],
    5210100: [ // actions.lua:20737
        {"idx":52101000,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":52101001,"type":6,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050210/%d.png\",\"anchor_x\":0,\"anchor_y\":0.3,\"duration\":0.05,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050210\"]","sound":"[\"skill-105050210\"]"},
    ],
    5211101: [ // actions.lua:20761
        {"idx":52111010,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52111011,"type":6,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050211/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050211\"]","sound":"[\"skill-105050211\"]"},
    ],
    5211102: [ // actions.lua:20785
        {"idx":52111020,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52111021,"type":6,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050211/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050211\"]","sound":"[\"skill-105050211\"]"},
    ],
    5211103: [ // actions.lua:20809
        {"idx":52111030,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52111031,"type":7,"delay":40,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050211/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050211\"]","sound":"[\"skill-105050211\"]"},
    ],
    5213301: [ // actions.lua:20833
        {"idx":52133010,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5213302: [ // actions.lua:20846
        {"idx":52133020,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5213303: [ // actions.lua:20859
        {"idx":52133030,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5213401: [ // actions.lua:20872
        {"idx":52134010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52134011,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52134012,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
    5213402: [ // actions.lua:20905
        {"idx":52134020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52134021,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52134022,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
    5213403: [ // actions.lua:20938
        {"idx":52134030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52134031,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52134032,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
    5215101: [ // actions.lua:20972
        {"idx":52151010,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52151011,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050215/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050215\"]","sound":"[]"},
    ],
    5215102: [ // actions.lua:20995
        {"idx":52151020,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52151021,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050215/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050215\"]","sound":"[]"},
    ],
    5215103: [ // actions.lua:21018
        {"idx":52151030,"type":13,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"transform\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52151031,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050215/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050215\"]","sound":"[]"},
    ],
    5216100: [ // actions.lua:21041
        {"idx":52161000,"type":2,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"move_time\":0.1,\"attack_delay\":0.3,\"move_back\":1}","file":"[]","sound":"[]"},
        {"idx":52161001,"type":7,"delay":30,"dimly":0,"shake":0,"ani_base":"{\"format\":\"skill-105050216/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.3,\"duration\":0.03,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050216\"]","sound":"[\"skill-105050210\"]"},
    ],
    5217101: [ // actions.lua:21064
        {"idx":52171010,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52171011,"type":6,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050217/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050217\"]","sound":"[\"skill-105050211\"]"},
    ],
    5217102: [ // actions.lua:21087
        {"idx":52171020,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52171021,"type":6,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050217/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050217\"]","sound":"[\"skill-105050211\"]"},
    ],
    5217103: [ // actions.lua:21110
        {"idx":52171030,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52171031,"type":6,"delay":80,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050217/%d.png\",\"anchor_y\":0.3,\"anchor_x\":0.5,\"duration\":0.06,\"scale_x\":3,\"scale_y\":3}","file":"[\"skill-105050217\"]","sound":"[\"skill-105050211\"]"},
    ],
    5218301: [ // actions.lua:21133
        {"idx":52183010,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5218302: [ // actions.lua:21146
        {"idx":52183020,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5218303: [ // actions.lua:21159
        {"idx":52183030,"type":4,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[\"skill-105050213-2\"]"},
    ],
    5218401: [ // actions.lua:21172
        {"idx":52184010,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52184011,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52184012,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
    5218402: [ // actions.lua:21205
        {"idx":52184020,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52184021,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52184022,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
    5218403: [ // actions.lua:21238
        {"idx":52184030,"type":3,"delay":0,"dimly":0,"shake":0,"ani_base":"{\"action\":\"skill2\",\"attack_time\":0.6,\"action_time\":1.8}","file":"[]","sound":"[]"},
        {"idx":52184031,"type":6,"delay":20,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213/%d.png\",\"anchor_x\":0.1,\"anchor_y\":-0.2,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213\"]","sound":"[\"skill-105050213-1\"]"},
        {"idx":52184032,"type":7,"delay":30,"dimly":1,"shake":0,"ani_base":"{\"format\":\"skill-105050213-1/%d.png\",\"anchor_x\":0.5,\"anchor_y\":0.25,\"duration\":0.06,\"scale_x\":2,\"scale_y\":2}","file":"[\"skill-105050213-1\"]","sound":"[]"},
    ],
};

/** 键为监听 Buff，值为指定技能、等级与变身实例配置。第三项为零代表反击。 */
export const REPLAY_LINKS: Readonly<Record<number, readonly [number, number, number]>> = {
    1074501: [101050075, 1, 0],
    1074502: [101050075, 2, 0],
    1074503: [101050075, 3, 0],
    2094101: [102050095, 1, 0],
    2094102: [102050095, 2, 0],
    2094103: [102050095, 3, 0],
    2094104: [102050095, 4, 0],
    2094105: [102050095, 5, 0],
    2094106: [102050095, 6, 0],
    4094101: [104050095, 1, 0],
    4094102: [104050095, 2, 0],
    4094103: [104050095, 3, 0],
    4094104: [104050095, 4, 0],
    4094105: [104050095, 5, 0],
    4094106: [104050095, 6, 0],
    4183101: [104050186, 1, 4183201],
    4183102: [104050186, 2, 4183202],
    4183103: [104050186, 3, 4183203],
    5214101: [105050215, 1, 5214201],
    5214102: [105050215, 2, 5214202],
    5214103: [105050215, 3, 5214203],
};

export const REPLAY_BETRAYAL: readonly number[] = [1221701, 1221702, 1221703, 1221704, 1221705, 1221706, 5214701, 5214702, 5214703, 7061301];
export const REPLAY_COUNTERS: readonly number[] = [1093101, 1093102, 1093103, 2183101, 2183102, 2183103, 7044101];
export const REPLAY_REVIVAL: readonly number[] = [1103201, 1103202, 1103203, 2113201, 2113202, 2113203, 2113204, 2113205, 2113206, 4143201, 4143202, 4143203, 4143204, 4143205, 4143206, 5183501, 5183502, 5183503];
export const REPLAY_PERIODIC: readonly number[] = [1043201, 1043202, 1043203, 1053201, 1053202, 1053203, 1123201, 1123202, 1123203, 1143301, 1143302, 1143303, 1144301, 1144302, 1144303, 1163201, 1163202, 1163203, 1173201, 1173202, 1173203, 1182201, 1182202, 1182203, 1183201, 1183202, 1183203, 1184201, 1184202, 1184203, 2193301, 2193302, 2193303, 3071701, 3071702, 3071703, 3073301, 3073302, 3073303, 3081301, 3081302, 3081303, 3081304, 3081305, 3081306, 3082501, 3082502, 3082503, 3092201, 3092202, 3092203, 3101401, 3101402, 3101403, 3101404, 3101405, 3101406, 3143301, 3143302, 3143303, 3181603, 3224201, 3224202, 3224203, 3231401, 3231402, 3231403, 3234201, 3234202, 3234203, 5051301, 5051302, 5051303, 5051304, 5051305, 5051306, 5061501, 5061502, 5061503, 5061601, 5061602, 5061603, 5064301, 5064302, 5064303, 5091401, 5091402, 5091403, 5091404, 5091405, 5091406, 5093301, 5093302, 5093303, 5093304, 5093305, 5093306, 5094201, 5094202, 5094203, 5141401, 5141402, 5141403, 5141404, 5141405, 5141406, 5144301, 5144302, 5144303, 5144304, 5144305, 5144306, 5161301, 5161302, 5161303, 5163401, 5163402, 5163403, 5163501, 5163502, 5163503, 5182503, 5201401, 5201402, 5201403, 7011301, 7031301, 11009501, 11009502, 11009503, 11009504, 11009505, 11011401, 11011402, 11011403, 11011404, 11011405];
export const REPLAY_ROUND_HITS: Readonly<Record<number, readonly [number, number]>> = {1011301: [1011401, 201], 1011302: [1011402, 201], 1011303: [1011403, 201], 1021301: [1021401, 201], 1021302: [1021402, 201], 1021303: [1021403, 201], 1031301: [1031401, 201], 1031302: [1031402, 201], 1031303: [1031403, 201], 1141401: [1141501, 201], 1141402: [1141502, 201], 1141403: [1141503, 201], 1181401: [1181501, 201], 1181402: [1181502, 201], 1181403: [1181503, 201], 2071301: [2071401, 201], 2071302: [2071402, 201], 2071303: [2071403, 201], 2072201: [2072301, 201], 2072202: [2072302, 201], 2072203: [2072303, 201], 2131401: [2131501, 201], 2131402: [2131502, 201], 2131403: [2131503, 201], 3021301: [3021401, 201], 3021302: [3021402, 201], 3021303: [3021403, 201], 3031301: [3031401, 201], 3031302: [3031402, 201], 3031303: [3031403, 201], 3033201: [3033301, 201], 3033202: [3033302, 201], 3033203: [3033303, 201], 3051301: [3051401, 201], 3091301: [3091401, 201], 3091302: [3091402, 201], 3091303: [3091403, 201], 3131501: [3131601, 201], 3131502: [3131602, 201], 3131503: [3131603, 201], 3161301: [3161401, 201], 3171301: [3171401, 201], 5071301: [5071401, 203], 5071302: [5071402, 203], 5071303: [5071403, 203], 5072501: [5072601, 203], 5072502: [5072602, 203], 5072503: [5072603, 203], 5073201: [5073301, 203], 5073202: [5073302, 203], 5073203: [5073303, 203], 9011301: [9011401, 201], 9011302: [9011402, 201], 9011303: [9011403, 201], 9011304: [9011404, 201], 9011305: [9011405, 201], 9011306: [9011406, 201], 9011307: [9011407, 201], 9011308: [9011408, 201], 9011309: [9011409, 201], 9011310: [9011410, 201], 9011311: [9011411, 201], 9011312: [9011412, 201], 9011313: [9011413, 201], 9011314: [9011414, 201], 9011315: [9011415, 201], 9017301: [9011401, 201], 9017302: [9011402, 201], 9017303: [9011403, 201], 9017304: [9011404, 201], 9017305: [9011405, 201], 9017306: [9011406, 201], 9017307: [9011407, 201], 9017308: [9011408, 201], 9017309: [9011409, 201], 9017310: [9011410, 201], 9017311: [9011411, 201], 9017312: [9011412, 201], 9017313: [9011413, 201], 9017314: [9011414, 201], 9017315: [9011415, 201], 11001201: [11001401, 203], 11001202: [11001402, 203], 11001203: [11001403, 203], 11001204: [11001404, 203], 11001205: [11001405, 203]};
export const REPLAY_DEATH_STATUS: Readonly<Record<number, number>> = {1135604: 328, 1135605: 328, 1135606: 328, 4061301: 1204, 4061302: 1204, 4061303: 1204, 4061304: 1204, 4061305: 1204, 4061306: 1204, 4063604: 1204, 4063605: 1204, 4063606: 1204, 4095304: 1204, 4095305: 1204, 4095306: 1204, 4164501: 328, 4164502: 328, 4164503: 328, 4173301: 328, 4173302: 328, 4173303: 328, 5171604: 328, 5171605: 328, 5171606: 328, 5181301: 199, 5181302: 199, 5181303: 199, 8261101: 312, 8261102: 312, 8261103: 312, 8371201: 328, 8371202: 328, 8371203: 328, 8431101: 308, 8431102: 308, 8431103: 308};
export const REPLAY_REFLECTION: Readonly<Record<number, number>> = {3203201: 232, 3203202: 232, 3203203: 232, 4151401: 236, 4151402: 236, 4151403: 236};
export const REPLAY_NORMAL_ATTACKS: readonly number[] = [101010010, 101020020, 101030030, 101040040, 101040050, 101040120, 101040160, 101040170, 101050060, 101050070, 101050080, 101050090, 101050100, 101050110, 101050130, 101050140, 101050150, 101050180, 101050190, 101050200, 101050210, 101050220, 101050230, 102010010, 102020020, 102030030, 102040040, 102040050, 102040120, 102040130, 102040160, 102040170, 102050060, 102050070, 102050080, 102050090, 102050100, 102050110, 102050140, 102050150, 102050180, 102050190, 102050200, 102050210, 102050220, 102050230, 103010010, 103020020, 103030030, 103040040, 103040050, 103040120, 103040160, 103040170, 103050060, 103050070, 103050080, 103050090, 103050100, 103050110, 103050130, 103050140, 103050150, 103050180, 103050190, 103050200, 103050210, 103050220, 103050230, 104030010, 104040020, 104040030, 104040110, 104040120, 104040130, 104050040, 104050050, 104050060, 104050070, 104050080, 104050090, 104050100, 104050140, 104050150, 104050160, 104050170, 104050180, 104050190, 104050200, 105030010, 105040020, 105040030, 105040120, 105040130, 105050040, 105050050, 105050060, 105050070, 105050080, 105050090, 105050100, 105050110, 105050140, 105050150, 105050160, 105050170, 105050180, 105050190, 105050200, 105050210, 105050216, 107010010, 107010030, 107010040, 107010060];
