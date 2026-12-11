/** 由 tools/generate_config.py 生成；字段规范在 config/client-schema.json，业务注释来自本项目表头。 */
export interface AttributeShowRow {
  /** 唯一ID */
  readonly attr: number;
  /** 注释 */
  readonly description: string;
  /** 图标（101速度220攻击223生命224防御） */
  readonly icon: number;
}
export interface ChapterExtraRewardRow {
  /** 到达关卡数 */
  readonly chapter: number;
  /** 唯一编号 */
  readonly idx: number;
  /** 提示语言表 */
  readonly other_tip_language: number;
  /** 奖励 */
  readonly reward: string;
  /** 展示模型 */
  readonly show_model: number;
  /** 提示图片 */
  readonly tip_img: number;
  /** 提示语言表 */
  readonly tips_lang: number;
}
export interface CityButtonRow {
  /** 未知 */
  readonly atom: string;
  /** 未知 */
  readonly checkreddot?: string;
  /** 列 */
  readonly col?: number;
  /** 未知 */
  readonly effId?: number | string;
  /** 未知 */
  readonly idx: number;
  /** 未知 */
  readonly path?: string;
  /** 未知 */
  readonly reddot?: number | string;
  /** 行 */
  readonly row?: number;
  /** 类型 */
  readonly type?: number;
}
export interface CityEffectRow {
  /** idx */
  readonly idx: number;
  /** 动画参数anim：对应effect2表的内容。spine：文件名字 */
  readonly para?: string;
  /** 所处场景层级 */
  readonly parent?: string;
  /** 动画类型 */
  readonly type?: string;
  /** 对应层级x坐标 */
  readonly x: number;
  /** 对应层级y坐标 */
  readonly y: number;
  /** 对应层级z坐标 */
  readonly z?: number;
}
export interface CityPositionRow {
  /** 图标名称 */
  readonly atom: string;
  /** 未知 */
  readonly checkreddot?: string;
  /** 图标类型 */
  readonly idx: number;
  /** 未知 */
  readonly reddot?: number | string;
  /** 对应层级x坐标 */
  readonly x: number;
  /** 对应层级y坐标 */
  readonly y: number;
  /** 所处场景层级 */
  readonly zorder: number;
}
export interface EquipmentSetTypeRow {
  /** 属性 */
  readonly attr: string;
  /** 唯一序号 */
  readonly idx: number;
  /** 套装件数 */
  readonly num: number;
  /** 套装类型 */
  readonly type: string;
}
export interface EquipmentTypeRow {
  /** 基础属性 */
  readonly ability: string;
  /** 合成目标 */
  readonly combine_target?: number;
  /** 装备id */
  readonly equipment_type: number;
  /** 锻造所需素材 */
  readonly need_equipment: string;
  /** 锻造所需金币 */
  readonly need_gold: number;
  /** 装备位置 */
  readonly place: number;
  /** 颜色稀有度 */
  readonly rare: number;
  /** 套装属性 */
  readonly set_type?: number;
  /** 星级 */
  readonly star: number;
}
export interface HeadUnlockRow {
  /** 头像id */
  readonly icon: number;
  /** 未激活时点击弹出的飘字提示 */
  readonly tips_lang: number;
  /** 在哪功能解锁 */
  readonly unlock_task: string;
  /** 解锁类型 */
  readonly unlock_type: number;
}
export interface HeroFashionRow {
  /** 皮肤描述 */
  readonly fashion_desc: number;
  /** 英雄皮肤idx */
  readonly fashion_id: number;
  /** 皮肤名 */
  readonly fashion_name: number;
  /** 备注 */
  readonly hero_name?: string;
  /** 英雄类型 */
  readonly hero_type: number;
  /** 皮肤技能（技能id） */
  readonly skill?: number;
  /** 技能等级 */
  readonly skill_level?: number;
}
export interface HeroLevelRow {
  /** 升级所需英雄经验 */
  readonly exp_need: number;
  /** 升级所需金币 */
  readonly gold_need: number;
  /** 英雄登记 */
  readonly level: number;
}
export interface HeroSkillRow {
  /** 是否主动（0：被动，1：主动技能，2：普攻，3：光环） */
  readonly active_type?: number;
  /** 触发的art类型 */
  readonly art_list?: string;
  /** 是否有特殊词条层级（0没有，1有） */
  readonly buff_lan_on?: number;
  /** 冷却回合 */
  readonly cool_round?: number;
  /** 是否计算到面板上显示 */
  readonly count_stats?: number;
  /** 唯一编号 */
  readonly idx: number;
  /** 初始回合 */
  readonly initial_round?: number;
  /** 技能描述语言包 */
  readonly lan_describe: number;
  /** 技能名称语言包 */
  readonly lan_name: number;
  /** 技能等级 */
  readonly level: number;
  /** 下级描述语言包 */
  readonly levelup_describe?: number;
  /** 注释·英雄名称 */
  readonly note3?: string;
  /** 强力标志 */
  readonly power_mark?: number;
  /** 需要英雄n星才拥有此技能 */
  readonly star?: number;
  /** 515 */
  readonly type: number;
}
export interface HeroStarRow {
  /** 攻击提升（显示） */
  readonly attack_show?: number;
  /** 血量提升（显示） */
  readonly hp_show?: number;
  /** 英雄等级上限 */
  readonly level_limit: number;
  /** 升星所需额外道具 */
  readonly need_item?: string;
  /** 个人等级要求 */
  readonly role_level_require?: number;
  /** 献祭基础收益 */
  readonly sacrifice_item_refund?: string;
  /** 技能1等级 */
  readonly skill1: number;
  /** 技能2等级 */
  readonly skill2: number;
  /** 技能3等级 */
  readonly skill3: number;
  /** 技能4等级 */
  readonly skill4: number;
  /** 英雄星级 */
  readonly star: number;
  /** 升星消耗（升阶石） */
  readonly upstar_cost?: string;
  /** 世界等级要求 */
  readonly world_level_require?: number;
}
export interface HeroTalkRow {
  /** 编号 */
  readonly idx: number;
  /** 内容语言包 */
  readonly lan: number;
  /** 出现最大等级 */
  readonly level_max: number;
  /** 出现最低的能级 */
  readonly level_min: number;
  /** 备注 */
  readonly note?: string;
}
export interface HeroTypeRow {
  /** 伤害类型（0物理，1魔法） */
  readonly damage_type?: number;
  /** 抽奖描述 */
  readonly describe?: number;
  /** 元素类型 */
  readonly elem?: number;
  /** 对应英雄碎片itemID */
  readonly item_id?: number;
  /** 角色类型（1英雄，2boss） */
  readonly kind?: number;
  /** 名称注释 */
  readonly note?: string;
  /** 职业类型 */
  readonly occupation?: number;
  /** 技能1编号 */
  readonly skill_1?: number;
  /** 技能2编号 */
  readonly skill_2?: number;
  /** 技能3编号 */
  readonly skill_3?: number;
  /** 技能4编号 */
  readonly skill_4?: number;
  /** 普攻编号 */
  readonly skill_5?: number;
  /** 初始星级 */
  readonly star?: number;
  /** 天赋推荐 */
  readonly talent_recommend?: string;
  /** 升10所需素材 */
  readonly to_10_star?: string;
  /** 升11所需素材 */
  readonly to_11_star?: string;
  /** 升12所需素材 */
  readonly to_12_star?: string;
  /** 升13所需素材 */
  readonly to_13_star?: string;
  /** 升14所需素材 */
  readonly to_14_star?: string;
  /** 升5所需素材 */
  readonly to_5_star?: string;
  /** 升6所需素材 */
  readonly to_6_star?: string;
  /** 升7所需素材 */
  readonly to_7_star?: string;
  /** 升8所需素材 */
  readonly to_8_star?: string;
  /** 升9所需素材 */
  readonly to_9_star?: string;
  /** 英雄类型 */
  readonly type: number;
}
export interface HeroUpgradeRow {
  /** 阶级初始等级 */
  readonly begin_level?: number;
  /** 升阶所需金币 */
  readonly gold?: number;
  /** 英雄阶级 */
  readonly grade: number;
  /** 等级上限 */
  readonly level: number;
  /** 英雄变强评分 */
  readonly score?: number;
  /** 技能1是否解锁 */
  readonly skill1: number;
  /** 技能2是否解锁 */
  readonly skill2: number;
  /** 技能3是否解锁 */
  readonly skill3: number;
  /** 技能4是否解锁 */
  readonly skill4: number;
  /** 升阶所需升阶石 */
  readonly soul?: number;
}
export interface ItemRow {
  /** 道具简介（填语言包id） */
  readonly content?: number | string;
  /** 是否能分解 */
  readonly decomposition?: number;
  /** 特效id */
  readonly effect_mark?: number;
  /** 获得途径（填语言包id） */
  readonly gain?: number;
  /** 图标 */
  readonly icon?: string;
  /** 类名 */
  readonly idx: number;
  /** 使用角色等级需求 */
  readonly level_require?: number;
  /** 模块 */
  readonly mode?: number;
  /** 名称（填语言包id） */
  readonly name?: number | string;
  /** 背包标签位置（0：不显示在背包，1：装备，2：道具，3：碎片，4：特殊） */
  readonly place?: number;
  /** 颜色标记 */
  readonly rare_mark?: number;
  /** 排序(数字越大越靠前，先按照排序权重排序。其次按照物品类型排序，数值<=100000) */
  readonly sort?: number;
  /** source */
  readonly source?: string;
  /** 星级 */
  readonly star?: number;
  /** 类型 */
  readonly type?: number;
  /** 使用跳转（openwindow.xlsx） */
  readonly use_jump?: number;
  /** 效用类型 */
  readonly use_type?: number;
  /** 效用值（期限道具时间。单位：天） */
  readonly use_value?: number;
}
export interface LanguageRow {
  /** key值 */
  readonly key: number | string;
  /** 文本 */
  readonly value?: string;
}
export interface LoadingTipsRow {
  /** 提示码 */
  readonly idx: number;
  /** 提示信息 */
  readonly tips?: number;
}
export interface OpenConditionRow {
  /** 客户端导航别名对应的原功能标识 */
  readonly alias_of?: string;
  /** 功能id */
  readonly atom?: string;
  /** 条件 */
  readonly condition_type: number;
  /** 主线等级条件 */
  readonly condition_value?: number;
  /** 系统描述 */
  readonly desc?: number;
  /** 导航门槛查询标识 */
  readonly id: string;
  /** 入口所需主线等级 */
  readonly level: number;
  /** 系统名称 */
  readonly name: string;
  /** 注释2 */
  readonly note?: string;
  /** 是否开启 */
  readonly open?: number;
  /** 开放所需开服自然日，0 表示不限制 */
  readonly open_server_day: number;
  /** 父类 */
  readonly parent?: string;
  /** 世界等级条件 */
  readonly world_level?: number;
}
export interface RoleBorderRow {
  /** 激活类型 */
  readonly active_type: number;
  /** 激活条件 */
  readonly condition: string;
  /** 头像框ID */
  readonly icon: number;
  /** 限时时间 */
  readonly limit_time: number;
  /** 名字 */
  readonly name_lang: number;
  /** 激活提示语言编号 */
  readonly tips_lang: number;
}
export interface RolePeerageRow {
  /** 属性加成 */
  readonly ability: string;
  /** 贵族等级 */
  readonly level: number;
  /** 贵族昵称 */
  readonly nick: string;
  /** 充值档位 */
  readonly recharge: number;
}
export interface RoleTitleRow {
  /** 属性 */
  readonly ability: string;
  /** 条件 */
  readonly condition: string;
  /** ID */
  readonly idx: number;
  /** 前端跳转 */
  readonly jump: string;
  /** 称号名字 */
  readonly name: string;
  /** 称号描述 */
  readonly remark: number;
  /** 称号资源 */
  readonly resources_id: number;
  /** 有效时间 */
  readonly time: number;
  /** 称号类型 */
  readonly type: number;
}
export interface RoleUpgradeFeatureRow {
  /** 旧功能标识，用于升级页下一功能图片 */
  readonly atom: string;
  /** 旧Lua升级预告等级，严格大于本次升级后的等级才显示 */
  readonly condition_value: number;
  /** 旧功能描述语言键，原空文案不伪造语言ID */
  readonly desc?: number;
  /** 升级预告查询标识，等于旧功能atom，不改变导航门槛 */
  readonly id: string;
  /** 旧功能名称语言键，原空文案不伪造语言ID */
  readonly name_lang?: number;
  /** 原策划说明，仅供人工阅读候选归属 */
  readonly note?: string;
}
export interface ScoreCountRow {
  /** 战力计算类型 */
  readonly idx: number;
  /** 未知 */
  readonly mapping: number;
  /** 策划备注 */
  readonly note1: string;
  /** 系数 */
  readonly ratio: number;
  /** 属性类型 */
  readonly type: string;
}
export interface SpiritDisplayRow {
  /** 同源导出的精灵特性文案，不参与客户端抽样或属性计算 */
  readonly abilities: ReadonlyArray<{ readonly "attributeId": number; readonly "description": string; readonly "id": number; readonly "name": string; readonly "value": number }>;
  /** 合成所需的金币数量，最高阶为 0 */
  readonly combineGoldCost: number;
  /** 合成所需的素材点数，最高阶为 0 */
  readonly combineNeedPoints: number;
  /** 升阶目标精灵配置ID，0 表示已达最高阶 */
  readonly combineTarget: number;
  /** 本批已恢复精灵的物品配置ID */
  readonly idx: number;
  /** 该阶精灵作为合成素材时提供的点数 */
  readonly materialPoints: number;
  /** 该阶精灵可以获得的技能槽上限 */
  readonly skillMaximum: number;
  /** 已恢复精灵可能生成的技能显示投影，由服务端实例决定选中项 */
  readonly skills: ReadonlyArray<{ readonly "description": string; readonly "icon": string; readonly "level": number; readonly "name": string; readonly "skillId": number }>;
}
export interface SystemGateRow {
  /** 配置查询键 */
  readonly key: string;
  /** 策划业务说明 */
  readonly note?: string;
  /** 开放所需开服自然日，0 表示不限制 */
  readonly open_server_day: number;
}
export interface TimeLimitItemRow {
  /**   道具id */
  readonly item_id: number;
  /** 注释 */
  readonly note?: string;
  /** 奖励（每天奖励） */
  readonly reward: string;
  /** 类型 */
  readonly type: number;
  /** 有效时长（单位：天） */
  readonly valid_time: number;
}
export interface VipBenefitTextRow {
  /** 未知 */
  readonly index: number;
  /** 未知 */
  readonly key: string;
  /** 未知 */
  readonly text: number;
  /** 未知 */
  readonly type: number;
}
export interface VipLevelRow {
  /** 开启预告 */
  readonly announce_lang?: number;
  /** 战斗跳过 */
  readonly battle_skip: number;
  /** 解锁战斗2x速度 */
  readonly battle_speed_2x: number;
  /** 解锁战斗3x速度 */
  readonly battle_speed_3x: number;
  /** 点金额外加成 */
  readonly buy_gold_bonus: number;
  /** 挂机角色经验额外百分比 */
  readonly charater_exp_bonus: number;
  /** 英雄数量背包上限 */
  readonly extra_bag_space: number;
  /** 离线挂机收益时长 */
  readonly extra_idle_time: number;
  /** 市场刷新次数上限 */
  readonly extra_market_times: number;
  /** 副本购买次数 */
  readonly extra_resource_times: number;
  /** 挂机金币额外百分比 */
  readonly gold_bonus: number;
  /** 挂机英雄经验额外百分比 */
  readonly heroes_exp_bonus: number;
  /** 献祭获得资源额外百分比 */
  readonly sacrifice_bonus: number;
  /** 酒馆任务数量 */
  readonly tavern: number;
  /** 解锁女神10101 */
  readonly unlock_goddess_10101: number;
  /** 解锁女神10201 */
  readonly unlock_goddess_10201: number;
  /** 解锁女神10301 */
  readonly unlock_goddess_10301: number;
  /** 解锁女神10401 */
  readonly unlock_goddess_10401: number;
  /** 解锁女神10501 */
  readonly unlock_goddess_10501: number;
  /** 解锁普通许愿池10连 */
  readonly unlock_normal_wishpool_10: number;
  /** 解锁专属头像 */
  readonly unlock_special_headpic: number;
  /** vip等级 */
  readonly vip_level: number;
}
export interface VipMissionRow {
  /** 唯一编号 */
  readonly idx: number;
  /** 转跳信息 */
  readonly jump_info: string;
  /** 任务描述语言表 */
  readonly lang: number;
  /** 任务奖励 */
  readonly reward: string;
  /** 任务类型 */
  readonly task: string;
  /** vip等级 */
  readonly vip_level: number;
}
export interface VipUnlockRow {
  /** 技能 */
  readonly skill: number;
  /** 羁绊类型 */
  readonly type: number;
  /** 需求vip等级 */
  readonly vip_level: number;
  /** 定位用 */
  readonly x: number;
  /** 定位用 */
  readonly y: number;
}
export const GlobalConfig = {
  AttributeShow: "AttributeShow",
  ChapterExtraReward: "ChapterExtraReward",
  CityButton: "CityButton",
  CityEffect: "CityEffect",
  CityPosition: "CityPosition",
  EquipmentSetType: "EquipmentSetType",
  EquipmentType: "EquipmentType",
  HeadUnlock: "HeadUnlock",
  HeroFashion: "HeroFashion",
  HeroLevel: "HeroLevel",
  HeroSkill: "HeroSkill",
  HeroStar: "HeroStar",
  HeroTalk: "HeroTalk",
  HeroType: "HeroType",
  HeroUpgrade: "HeroUpgrade",
  Item: "Item",
  Language: "Language",
  LoadingTips: "LoadingTips",
  OpenCondition: "OpenCondition",
  RoleBorder: "RoleBorder",
  RolePeerage: "RolePeerage",
  RoleTitle: "RoleTitle",
  RoleUpgradeFeature: "RoleUpgradeFeature",
  ScoreCount: "ScoreCount",
  SpiritDisplay: "SpiritDisplay",
  SystemGate: "SystemGate",
  TimeLimitItem: "TimeLimitItem",
  VipBenefitText: "VipBenefitText",
  VipLevel: "VipLevel",
  VipMission: "VipMission",
  VipUnlock: "VipUnlock",
} as const;
export interface ConfigRowMap {
  AttributeShow: AttributeShowRow;
  ChapterExtraReward: ChapterExtraRewardRow;
  CityButton: CityButtonRow;
  CityEffect: CityEffectRow;
  CityPosition: CityPositionRow;
  EquipmentSetType: EquipmentSetTypeRow;
  EquipmentType: EquipmentTypeRow;
  HeadUnlock: HeadUnlockRow;
  HeroFashion: HeroFashionRow;
  HeroLevel: HeroLevelRow;
  HeroSkill: HeroSkillRow;
  HeroStar: HeroStarRow;
  HeroTalk: HeroTalkRow;
  HeroType: HeroTypeRow;
  HeroUpgrade: HeroUpgradeRow;
  Item: ItemRow;
  Language: LanguageRow;
  LoadingTips: LoadingTipsRow;
  OpenCondition: OpenConditionRow;
  RoleBorder: RoleBorderRow;
  RolePeerage: RolePeerageRow;
  RoleTitle: RoleTitleRow;
  RoleUpgradeFeature: RoleUpgradeFeatureRow;
  ScoreCount: ScoreCountRow;
  SpiritDisplay: SpiritDisplayRow;
  SystemGate: SystemGateRow;
  TimeLimitItem: TimeLimitItemRow;
  VipBenefitText: VipBenefitTextRow;
  VipLevel: VipLevelRow;
  VipMission: VipMissionRow;
  VipUnlock: VipUnlockRow;
}
export interface ConfigKeyMap {
  AttributeShow: number;
  ChapterExtraReward: number;
  CityButton: string;
  CityEffect: number;
  CityPosition: number;
  EquipmentSetType: number;
  EquipmentType: number;
  HeadUnlock: number;
  HeroFashion: number;
  HeroLevel: number;
  HeroSkill: number;
  HeroStar: number;
  HeroTalk: number;
  HeroType: number;
  HeroUpgrade: number;
  Item: number;
  Language: number | string;
  LoadingTips: number;
  OpenCondition: string;
  RoleBorder: number;
  RolePeerage: number;
  RoleTitle: number;
  RoleUpgradeFeature: string;
  ScoreCount: number;
  SpiritDisplay: number;
  SystemGate: string;
  TimeLimitItem: number;
  VipBenefitText: number;
  VipLevel: number;
  VipMission: number;
  VipUnlock: number;
}
export interface ConfigFileMap {
  AttributeShow: { readonly rows: readonly AttributeShowRow[] };
  ChapterExtraReward: { readonly rows: readonly ChapterExtraRewardRow[] };
  CityButton: { readonly act: Readonly<Record<string, CityButtonRow>> };
  CityEffect: { readonly maincityeffect: readonly CityEffectRow[] };
  CityPosition: { readonly main: readonly CityPositionRow[] };
  EquipmentSetType: { readonly rows: readonly EquipmentSetTypeRow[] };
  EquipmentType: { readonly rows: readonly EquipmentTypeRow[] };
  HeadUnlock: { readonly rows: readonly HeadUnlockRow[] };
  HeroFashion: { readonly rows: readonly HeroFashionRow[] };
  HeroLevel: { readonly rows: readonly HeroLevelRow[] };
  HeroSkill: { readonly rows: readonly HeroSkillRow[] };
  HeroStar: { readonly rows: readonly HeroStarRow[] };
  HeroTalk: { readonly rows: readonly HeroTalkRow[] };
  HeroType: { readonly rows: readonly HeroTypeRow[] };
  HeroUpgrade: { readonly rows: readonly HeroUpgradeRow[] };
  Item: { readonly rows: readonly ItemRow[] };
  Language: { readonly rows: readonly LanguageRow[] };
  LoadingTips: { readonly rows: readonly LoadingTipsRow[] };
  OpenCondition: { readonly rows: readonly OpenConditionRow[] };
  RoleBorder: { readonly rows: readonly RoleBorderRow[] };
  RolePeerage: { readonly rows: readonly RolePeerageRow[] };
  RoleTitle: { readonly rows: readonly RoleTitleRow[] };
  RoleUpgradeFeature: { readonly rows: readonly RoleUpgradeFeatureRow[] };
  ScoreCount: { readonly rows: readonly ScoreCountRow[] };
  SpiritDisplay: { readonly rows: readonly SpiritDisplayRow[]; readonly refundItemId: number };
  SystemGate: { readonly rows: readonly SystemGateRow[] };
  TimeLimitItem: { readonly rows: readonly TimeLimitItemRow[] };
  VipBenefitText: { readonly rows: readonly VipBenefitTextRow[] };
  VipLevel: { readonly rows: readonly VipLevelRow[] };
  VipMission: { readonly rows: readonly VipMissionRow[] };
  VipUnlock: { readonly rows: readonly VipUnlockRow[] };
}
export type ConfigName = keyof ConfigRowMap;
export const CONFIG_SCHEMA = {
  "AttributeShow": {
    "container": "rows",
    "fields": {
      "attr": {
        "note": "属性编号",
        "required": true,
        "type": "number"
      },
      "description": {
        "note": "属性策划说明；展示名称仍读语言表",
        "required": true,
        "type": "string"
      },
      "icon": {
        "note": "旧属性图标编号，不等同属性编号",
        "required": true,
        "type": "number"
      }
    },
    "key": "attr",
    "path": "config/attrshow"
  },
  "ChapterExtraReward": {
    "container": "rows",
    "fields": {
      "chapter": {
        "note": "达成目标的绝对chapterreward关卡idx",
        "required": true,
        "type": "number"
      },
      "idx": {
        "note": "里程碑配置主键，不是目标关卡或物品实例ID",
        "required": true,
        "type": "number"
      },
      "other_tip_language": {
        "note": "已达成但尚未领取时的富文本文案语言键",
        "required": true,
        "type": "number"
      },
      "reward": {
        "note": "原奖励JSON文本，仅只读展示，不据此在客户端发奖",
        "required": true,
        "type": "string"
      },
      "show_model": {
        "note": "原里程碑展示物品配置ID",
        "required": true,
        "type": "number"
      },
      "tip_img": {
        "note": "原里程碑展示图片索引，保留同源数据，不表示已恢复该入口",
        "required": true,
        "type": "number"
      },
      "tips_lang": {
        "note": "尚未达成时的富文本文案语言键，胜利页填剩余关数",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/chapterextrareward"
  },
  "CityButton": {
    "container": "act",
    "fields": {
      "atom": {
        "note": "功能入口原子标识",
        "required": true,
        "type": "string"
      },
      "checkreddot": {
        "note": "原配置红点检查标识，仅保留数据",
        "required": false,
        "type": "string"
      },
      "col": {
        "note": "入口列号",
        "required": false,
        "type": "number"
      },
      "effId": {
        "note": "特效标识，空字符串表示未配置",
        "required": false,
        "type": "number|string"
      },
      "idx": {
        "note": "配置条目编号",
        "required": true,
        "type": "number"
      },
      "path": {
        "note": "主城图标源路径",
        "required": false,
        "type": "string"
      },
      "reddot": {
        "note": "红点条件编号，空字符串表示未配置",
        "required": false,
        "type": "number|string"
      },
      "row": {
        "note": "入口行号",
        "required": false,
        "type": "number"
      },
      "type": {
        "note": "入口或特效类型",
        "required": false,
        "type": "number"
      }
    },
    "key": "atom",
    "path": "config/maincity/createmaincitybtn"
  },
  "CityEffect": {
    "container": "maincityeffect",
    "fields": {
      "idx": {
        "note": "配置条目编号",
        "required": true,
        "type": "number"
      },
      "para": {
        "note": "动画或骨骼资源标识",
        "required": false,
        "type": "string"
      },
      "parent": {
        "note": "特效挂载父节点名称",
        "required": false,
        "type": "string"
      },
      "type": {
        "note": "入口或特效类型",
        "required": false,
        "type": "string"
      },
      "x": {
        "note": "父节点左下空间的横坐标",
        "required": true,
        "type": "number"
      },
      "y": {
        "note": "父节点左下空间的纵坐标",
        "required": true,
        "type": "number"
      },
      "z": {
        "note": "特效显示层级",
        "required": false,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/maincity/maincityeffect"
  },
  "CityPosition": {
    "container": "main",
    "fields": {
      "atom": {
        "note": "功能入口原子标识",
        "required": true,
        "type": "string"
      },
      "checkreddot": {
        "note": "原配置红点检查标识，仅保留数据",
        "required": false,
        "type": "string"
      },
      "idx": {
        "note": "配置条目编号",
        "required": true,
        "type": "number"
      },
      "reddot": {
        "note": "红点条件编号，空字符串表示未配置",
        "required": false,
        "type": "number|string"
      },
      "x": {
        "note": "父节点左下空间的横坐标",
        "required": true,
        "type": "number"
      },
      "y": {
        "note": "父节点左下空间的纵坐标",
        "required": true,
        "type": "number"
      },
      "zorder": {
        "note": "地图绘制层级",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/maincity/maincitypos"
  },
  "EquipmentSetType": {
    "container": "rows",
    "fields": {
      "attr": {
        "note": "套装属性原始JSON文本；只读详情不激活玩家效果",
        "required": true,
        "type": "string"
      },
      "idx": {
        "note": "套装阈值配置编号",
        "required": true,
        "type": "number"
      },
      "num": {
        "note": "激活所需同套装件数",
        "required": true,
        "type": "number"
      },
      "type": {
        "note": "套装类型编号，源表保留数字文本",
        "required": true,
        "type": "string"
      }
    },
    "key": "idx",
    "path": "config/equipmentsettype"
  },
  "EquipmentType": {
    "container": "rows",
    "fields": {
      "ability": {
        "note": "装备属性原始 JSON 文本；最终属性以后端为准",
        "required": true,
        "type": "string"
      },
      "combine_target": {
        "note": "combine_target",
        "required": false,
        "type": "number"
      },
      "equipment_type": {
        "note": "equipment_type",
        "required": true,
        "type": "number"
      },
      "need_equipment": {
        "note": "合成消耗原始 JSON 文本；只读阶段不执行合成",
        "required": true,
        "type": "string"
      },
      "need_gold": {
        "note": "合成金币；当前不开放操作",
        "required": true,
        "type": "number"
      },
      "place": {
        "note": "place",
        "required": true,
        "type": "number"
      },
      "rare": {
        "note": "rare",
        "required": true,
        "type": "number"
      },
      "set_type": {
        "note": "set_type",
        "required": false,
        "type": "number"
      },
      "star": {
        "note": "star",
        "required": true,
        "type": "number"
      }
    },
    "key": "equipment_type",
    "path": "config/equipmenttype"
  },
  "HeadUnlock": {
    "container": "rows",
    "fields": {
      "icon": {
        "note": "头像 ID",
        "required": true,
        "type": "number"
      },
      "tips_lang": {
        "note": "解锁提示语言 ID",
        "required": true,
        "type": "number"
      },
      "unlock_task": {
        "note": "原解锁条件 JSON",
        "required": true,
        "type": "string"
      },
      "unlock_type": {
        "note": "解锁来源类型",
        "required": true,
        "type": "number"
      }
    },
    "key": "icon",
    "path": "config/headunlock"
  },
  "HeroFashion": {
    "container": "rows",
    "fields": {
      "fashion_desc": {
        "note": "时装描述语言 ID",
        "required": true,
        "type": "number"
      },
      "fashion_id": {
        "note": "时装及形象 ID",
        "required": true,
        "type": "number"
      },
      "fashion_name": {
        "note": "时装名称语言 ID",
        "required": true,
        "type": "number"
      },
      "hero_name": {
        "note": "原配置英雄及皮肤名称",
        "required": false,
        "type": "string"
      },
      "hero_type": {
        "note": "对应英雄模板",
        "required": true,
        "type": "number"
      },
      "skill": {
        "note": "配置技能 ID",
        "required": false,
        "type": "number"
      },
      "skill_level": {
        "note": "配置技能等级",
        "required": false,
        "type": "number"
      }
    },
    "key": "fashion_id",
    "path": "config/herofashion"
  },
  "HeroLevel": {
    "container": "rows",
    "fields": {
      "exp_need": {
        "note": "升一级所需英雄经验（900101）",
        "required": true,
        "type": "number"
      },
      "gold_need": {
        "note": "升一级所需金币（900001）",
        "required": true,
        "type": "number"
      },
      "level": {
        "note": "英雄当前等级",
        "required": true,
        "type": "number"
      }
    },
    "key": "level",
    "path": "config/herolevel"
  },
  "HeroSkill": {
    "container": "rows",
    "fields": {
      "active_type": {
        "note": "active_type",
        "required": false,
        "type": "number"
      },
      "art_list": {
        "note": "art_list",
        "required": false,
        "type": "string"
      },
      "buff_lan_on": {
        "note": "buff_lan_on",
        "required": false,
        "type": "number"
      },
      "cool_round": {
        "note": "cool_round",
        "required": false,
        "type": "number"
      },
      "count_stats": {
        "note": "count_stats",
        "required": false,
        "type": "number"
      },
      "idx": {
        "note": "idx",
        "required": true,
        "type": "number"
      },
      "initial_round": {
        "note": "initial_round",
        "required": false,
        "type": "number"
      },
      "lan_describe": {
        "note": "lan_describe",
        "required": true,
        "type": "number"
      },
      "lan_name": {
        "note": "lan_name",
        "required": true,
        "type": "number"
      },
      "level": {
        "note": "level",
        "required": true,
        "type": "number"
      },
      "levelup_describe": {
        "note": "levelup_describe",
        "required": false,
        "type": "number"
      },
      "note3": {
        "note": "note3",
        "required": false,
        "type": "string"
      },
      "power_mark": {
        "note": "power_mark",
        "required": false,
        "type": "number"
      },
      "star": {
        "note": "star",
        "required": false,
        "type": "number"
      },
      "type": {
        "note": "type",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/heroskill"
  },
  "HeroStar": {
    "container": "rows",
    "fields": {
      "attack_show": {
        "note": "attack_show",
        "required": false,
        "type": "number"
      },
      "hp_show": {
        "note": "hp_show",
        "required": false,
        "type": "number"
      },
      "level_limit": {
        "note": "level_limit",
        "required": true,
        "type": "number"
      },
      "need_item": {
        "note": "need_item",
        "required": false,
        "type": "string"
      },
      "role_level_require": {
        "note": "role_level_require",
        "required": false,
        "type": "number"
      },
      "sacrifice_item_refund": {
        "note": "sacrifice_item_refund",
        "required": false,
        "type": "string"
      },
      "skill1": {
        "note": "skill1",
        "required": true,
        "type": "number"
      },
      "skill2": {
        "note": "skill2",
        "required": true,
        "type": "number"
      },
      "skill3": {
        "note": "skill3",
        "required": true,
        "type": "number"
      },
      "skill4": {
        "note": "skill4",
        "required": true,
        "type": "number"
      },
      "star": {
        "note": "star",
        "required": true,
        "type": "number"
      },
      "upstar_cost": {
        "note": "upstar_cost",
        "required": false,
        "type": "string"
      },
      "world_level_require": {
        "note": "world_level_require",
        "required": false,
        "type": "number"
      }
    },
    "key": "star",
    "path": "config/herostar"
  },
  "HeroTalk": {
    "container": "rows",
    "fields": {
      "idx": {
        "note": "台词编号",
        "required": true,
        "type": "number"
      },
      "lan": {
        "note": "语言编号",
        "required": true,
        "type": "number"
      },
      "level_max": {
        "note": "最高等级",
        "required": true,
        "type": "number"
      },
      "level_min": {
        "note": "最低等级",
        "required": true,
        "type": "number"
      },
      "note": {
        "note": "策划台词",
        "required": false,
        "type": "string"
      }
    },
    "key": "idx",
    "path": "config/herotalk"
  },
  "HeroType": {
    "container": "rows",
    "fields": {
      "damage_type": {
        "note": "damage_type",
        "required": false,
        "type": "number"
      },
      "describe": {
        "note": "describe",
        "required": false,
        "type": "number"
      },
      "elem": {
        "note": "elem",
        "required": false,
        "type": "number"
      },
      "item_id": {
        "note": "item_id",
        "required": false,
        "type": "number"
      },
      "kind": {
        "note": "kind",
        "required": false,
        "type": "number"
      },
      "note": {
        "note": "note",
        "required": false,
        "type": "string"
      },
      "occupation": {
        "note": "occupation",
        "required": false,
        "type": "number"
      },
      "skill_1": {
        "note": "skill_1",
        "required": false,
        "type": "number"
      },
      "skill_2": {
        "note": "skill_2",
        "required": false,
        "type": "number"
      },
      "skill_3": {
        "note": "skill_3",
        "required": false,
        "type": "number"
      },
      "skill_4": {
        "note": "skill_4",
        "required": false,
        "type": "number"
      },
      "skill_5": {
        "note": "skill_5",
        "required": false,
        "type": "number"
      },
      "star": {
        "note": "star",
        "required": false,
        "type": "number"
      },
      "talent_recommend": {
        "note": "talent_recommend",
        "required": false,
        "type": "string"
      },
      "to_10_star": {
        "note": "to_10_star",
        "required": false,
        "type": "string"
      },
      "to_11_star": {
        "note": "to_11_star",
        "required": false,
        "type": "string"
      },
      "to_12_star": {
        "note": "to_12_star",
        "required": false,
        "type": "string"
      },
      "to_13_star": {
        "note": "to_13_star",
        "required": false,
        "type": "string"
      },
      "to_14_star": {
        "note": "to_14_star",
        "required": false,
        "type": "string"
      },
      "to_5_star": {
        "note": "to_5_star",
        "required": false,
        "type": "string"
      },
      "to_6_star": {
        "note": "to_6_star",
        "required": false,
        "type": "string"
      },
      "to_7_star": {
        "note": "to_7_star",
        "required": false,
        "type": "string"
      },
      "to_8_star": {
        "note": "to_8_star",
        "required": false,
        "type": "string"
      },
      "to_9_star": {
        "note": "to_9_star",
        "required": false,
        "type": "string"
      },
      "type": {
        "note": "配置查询主键",
        "required": true,
        "type": "number"
      }
    },
    "key": "type",
    "path": "config/herotype"
  },
  "HeroUpgrade": {
    "container": "rows",
    "fields": {
      "begin_level": {
        "note": "begin_level",
        "required": false,
        "type": "number"
      },
      "gold": {
        "note": "gold",
        "required": false,
        "type": "number"
      },
      "grade": {
        "note": "grade",
        "required": true,
        "type": "number"
      },
      "level": {
        "note": "level",
        "required": true,
        "type": "number"
      },
      "score": {
        "note": "score",
        "required": false,
        "type": "number"
      },
      "skill1": {
        "note": "skill1",
        "required": true,
        "type": "number"
      },
      "skill2": {
        "note": "skill2",
        "required": true,
        "type": "number"
      },
      "skill3": {
        "note": "skill3",
        "required": true,
        "type": "number"
      },
      "skill4": {
        "note": "skill4",
        "required": true,
        "type": "number"
      },
      "soul": {
        "note": "soul",
        "required": false,
        "type": "number"
      }
    },
    "key": "grade",
    "path": "config/heroupgrade"
  },
  "Item": {
    "container": "rows",
    "fields": {
      "content": {
        "note": "content",
        "required": false,
        "type": "number|string"
      },
      "decomposition": {
        "note": "decomposition",
        "required": false,
        "type": "number"
      },
      "effect_mark": {
        "note": "effect_mark",
        "required": false,
        "type": "number"
      },
      "gain": {
        "note": "gain",
        "required": false,
        "type": "number"
      },
      "icon": {
        "note": "icon",
        "required": false,
        "type": "string"
      },
      "idx": {
        "note": "配置查询主键",
        "required": true,
        "type": "number"
      },
      "level_require": {
        "note": "level_require",
        "required": false,
        "type": "number"
      },
      "mode": {
        "note": "mode",
        "required": false,
        "type": "number"
      },
      "name": {
        "note": "name",
        "required": false,
        "type": "number|string"
      },
      "place": {
        "note": "place",
        "required": false,
        "type": "number"
      },
      "rare_mark": {
        "note": "rare_mark",
        "required": false,
        "type": "number"
      },
      "sort": {
        "note": "sort",
        "required": false,
        "type": "number"
      },
      "source": {
        "note": "source",
        "required": false,
        "type": "string"
      },
      "star": {
        "note": "star",
        "required": false,
        "type": "number"
      },
      "type": {
        "note": "type",
        "required": false,
        "type": "number"
      },
      "use_jump": {
        "note": "use_jump",
        "required": false,
        "type": "number"
      },
      "use_type": {
        "note": "use_type",
        "required": false,
        "type": "number"
      },
      "use_value": {
        "note": "use_value",
        "required": false,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/item"
  },
  "Language": {
    "container": "rows",
    "fields": {
      "key": {
        "note": "配置查询主键",
        "required": true,
        "type": "number|string"
      },
      "value": {
        "note": "value",
        "required": false,
        "type": "string"
      }
    },
    "ignoreKeys": [
      "#"
    ],
    "key": "key",
    "path": "config/language"
  },
  "LoadingTips": {
    "container": "rows",
    "fields": {
      "idx": {
        "note": "配置查询主键",
        "required": true,
        "type": "number"
      },
      "tips": {
        "note": "tips",
        "required": false,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/loadingtips"
  },
  "OpenCondition": {
    "container": "rows",
    "fields": {
      "alias_of": {
        "note": "客户端导航别名对应的原功能标识",
        "required": false,
        "type": "string"
      },
      "atom": {
        "note": "功能入口原子标识",
        "required": false,
        "type": "string"
      },
      "condition_type": {
        "note": "condition_type",
        "required": true,
        "type": "number"
      },
      "condition_value": {
        "note": "condition_value",
        "required": false,
        "type": "number"
      },
      "desc": {
        "note": "desc",
        "required": false,
        "type": "number"
      },
      "id": {
        "note": "导航门槛查询标识",
        "required": true,
        "type": "string"
      },
      "level": {
        "note": "入口所需主线等级",
        "required": true,
        "type": "number"
      },
      "name": {
        "note": "功能显示名称",
        "required": true,
        "type": "string"
      },
      "note": {
        "note": "策划业务说明",
        "required": false,
        "type": "string"
      },
      "open": {
        "note": "open",
        "required": false,
        "type": "number"
      },
      "open_server_day": {
        "note": "开放所需开服自然日，0 表示不限制",
        "required": true,
        "type": "number"
      },
      "parent": {
        "note": "特效挂载父节点名称",
        "required": false,
        "type": "string"
      },
      "world_level": {
        "note": "world_level",
        "required": false,
        "type": "number"
      }
    },
    "key": "id",
    "path": "config/opencondition"
  },
  "RoleBorder": {
    "container": "rows",
    "fields": {
      "active_type": {
        "note": "原激活方式",
        "required": true,
        "type": "number"
      },
      "condition": {
        "note": "原激活条件 JSON",
        "required": true,
        "type": "string"
      },
      "icon": {
        "note": "头像框 ID，0 为默认框",
        "required": true,
        "type": "number"
      },
      "limit_time": {
        "note": "原有效天数，-1 永久",
        "required": true,
        "type": "number"
      },
      "name_lang": {
        "note": "头像框名称语言 ID",
        "required": true,
        "type": "number"
      },
      "tips_lang": {
        "note": "激活条件语言 ID",
        "required": true,
        "type": "number"
      }
    },
    "key": "icon",
    "path": "config/border"
  },
  "RolePeerage": {
    "container": "rows",
    "fields": {
      "ability": {
        "note": "标记属性配置 JSON",
        "required": true,
        "type": "string"
      },
      "level": {
        "note": "贵重标记等级",
        "required": true,
        "type": "number"
      },
      "nick": {
        "note": "原标记名称",
        "required": true,
        "type": "string"
      },
      "recharge": {
        "note": "累计充值门槛，100 单位为 1 pt",
        "required": true,
        "type": "number"
      }
    },
    "key": "level",
    "path": "config/peerageemblem"
  },
  "RoleTitle": {
    "container": "rows",
    "fields": {
      "ability": {
        "note": "原属性明细 JSON",
        "required": true,
        "type": "string"
      },
      "condition": {
        "note": "获得条件原参数",
        "required": true,
        "type": "string"
      },
      "idx": {
        "note": "称号配置 ID",
        "required": true,
        "type": "number"
      },
      "jump": {
        "note": "取得来源及关闭提示的原 JSON",
        "required": true,
        "type": "string"
      },
      "name": {
        "note": "称号显示名称",
        "required": true,
        "type": "string"
      },
      "remark": {
        "note": "取得说明语言 ID",
        "required": true,
        "type": "number"
      },
      "resources_id": {
        "note": "称号预览图资源 ID",
        "required": true,
        "type": "number"
      },
      "time": {
        "note": "获得后的有效期秒数",
        "required": true,
        "type": "number"
      },
      "type": {
        "note": "原称号类别",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/title"
  },
  "RoleUpgradeFeature": {
    "container": "rows",
    "fields": {
      "atom": {
        "note": "旧功能标识，用于升级页下一功能图片",
        "required": true,
        "type": "string"
      },
      "condition_value": {
        "note": "旧Lua升级预告等级，严格大于本次升级后的等级才显示",
        "required": true,
        "type": "number"
      },
      "desc": {
        "note": "旧功能描述语言键，原空文案不伪造语言ID",
        "required": false,
        "type": "number"
      },
      "id": {
        "note": "升级预告查询标识，等于旧功能atom，不改变导航门槛",
        "required": true,
        "type": "string"
      },
      "name_lang": {
        "note": "旧功能名称语言键，原空文案不伪造语言ID",
        "required": false,
        "type": "number"
      },
      "note": {
        "note": "原策划说明，仅供人工阅读候选归属",
        "required": false,
        "type": "string"
      }
    },
    "key": "id",
    "path": "config/roleupgradefeature"
  },
  "ScoreCount": {
    "container": "rows",
    "fields": {
      "idx": {
        "note": "装备评分与显示排序编号",
        "required": true,
        "type": "number"
      },
      "mapping": {
        "note": "对应属性编号",
        "required": true,
        "type": "number"
      },
      "note1": {
        "note": "属性中文业务说明",
        "required": true,
        "type": "string"
      },
      "ratio": {
        "note": "装备评分万分比系数",
        "required": true,
        "type": "number"
      },
      "type": {
        "note": "评分属性英文名",
        "required": true,
        "type": "string"
      }
    },
    "key": "idx",
    "path": "config/scorecount"
  },
  "SpiritDisplay": {
    "container": "rows",
    "fields": {
      "abilities": {
        "items": {
          "fields": {
            "attributeId": {
              "note": "旧属性配置ID，仅便于定位来源",
              "required": true,
              "type": "number"
            },
            "description": {
              "note": "已按源规则格式化的只读特性说明",
              "required": true,
              "type": "string"
            },
            "id": {
              "note": "特性配置ID",
              "required": true,
              "type": "number"
            },
            "name": {
              "note": "旧语言表特性名",
              "required": true,
              "type": "string"
            },
            "value": {
              "note": "源特性值，不代表当前角色已生效属性",
              "required": true,
              "type": "number"
            }
          },
          "type": "object"
        },
        "note": "同源导出的精灵特性文案，不参与客户端抽样或属性计算",
        "required": true,
        "type": "array"
      },
      "combineGoldCost": {
        "note": "合成所需的金币数量，最高阶为 0",
        "required": true,
        "type": "number"
      },
      "combineNeedPoints": {
        "note": "合成所需的素材点数，最高阶为 0",
        "required": true,
        "type": "number"
      },
      "combineTarget": {
        "note": "升阶目标精灵配置ID，0 表示已达最高阶",
        "required": true,
        "type": "number"
      },
      "idx": {
        "note": "本批已恢复精灵的物品配置ID",
        "required": true,
        "type": "number"
      },
      "materialPoints": {
        "note": "该阶精灵作为合成素材时提供的点数",
        "required": true,
        "type": "number"
      },
      "skillMaximum": {
        "note": "该阶精灵可以获得的技能槽上限",
        "required": true,
        "type": "number"
      },
      "skills": {
        "items": {
          "fields": {
            "description": {
              "note": "旧语言表技能说明",
              "required": true,
              "type": "string"
            },
            "icon": {
              "note": "旧技能图标标识，本批详情仅展示文本",
              "required": true,
              "type": "string"
            },
            "level": {
              "note": "该技能显示行的等级",
              "required": true,
              "type": "number"
            },
            "name": {
              "note": "旧语言表技能名",
              "required": true,
              "type": "string"
            },
            "skillId": {
              "note": "精灵技能配置ID",
              "required": true,
              "type": "number"
            }
          },
          "type": "object"
        },
        "note": "已恢复精灵可能生成的技能显示投影，由服务端实例决定选中项",
        "required": true,
        "type": "array"
      }
    },
    "fileFields": {
      "refundItemId": {
        "note": "精灵合成返还的溢出点数对应的道具配置 ID",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/spirit-display"
  },
  "SystemGate": {
    "container": "rows",
    "fields": {
      "key": {
        "note": "配置查询键",
        "required": true,
        "type": "string"
      },
      "note": {
        "note": "策划业务说明",
        "required": false,
        "type": "string"
      },
      "open_server_day": {
        "note": "开放所需开服自然日，0 表示不限制",
        "required": true,
        "type": "number"
      }
    },
    "key": "key",
    "path": "config/system_gate"
  },
  "TimeLimitItem": {
    "container": "rows",
    "fields": {
      "item_id": {
        "note": "期限道具配置 ID",
        "required": true,
        "type": "number"
      },
      "note": {
        "note": "策划备注",
        "required": false,
        "type": "string"
      },
      "reward": {
        "note": "原表每日奖励 JSON，仅保留配置，不开放领取",
        "required": true,
        "type": "string"
      },
      "type": {
        "note": "期限效果类型",
        "required": true,
        "type": "number"
      },
      "valid_time": {
        "note": "北京时间自然日有效天数",
        "required": true,
        "type": "number"
      }
    },
    "key": "item_id",
    "path": "config/timelimititem"
  },
  "VipBenefitText": {
    "container": "rows",
    "fields": {
      "index": {
        "note": "权益展示顺序编号",
        "required": true,
        "type": "number"
      },
      "key": {
        "note": "匹配 VIP 配置列的名称",
        "required": true,
        "type": "string"
      },
      "text": {
        "note": "权益语言编号",
        "required": true,
        "type": "number"
      },
      "type": {
        "note": "布尔或数值展示类型",
        "required": true,
        "type": "number"
      }
    },
    "key": "index",
    "path": "config/goddessviptext"
  },
  "VipLevel": {
    "container": "rows",
    "fields": {
      "announce_lang": {
        "note": "VIP 预告语言编号",
        "required": false,
        "type": "number"
      },
      "battle_skip": {
        "note": "是否开启战斗跳过",
        "required": true,
        "type": "number"
      },
      "battle_speed_2x": {
        "note": "是否开启二倍速",
        "required": true,
        "type": "number"
      },
      "battle_speed_3x": {
        "note": "是否开启三倍速",
        "required": true,
        "type": "number"
      },
      "buy_gold_bonus": {
        "note": "购买金币额外加成百分比",
        "required": true,
        "type": "number"
      },
      "charater_exp_bonus": {
        "note": "挂机角色经验加成百分比",
        "required": true,
        "type": "number"
      },
      "extra_bag_space": {
        "note": "英雄名册增加格数",
        "required": true,
        "type": "number"
      },
      "extra_idle_time": {
        "note": "挂机累计上限增加秒数",
        "required": true,
        "type": "number"
      },
      "extra_market_times": {
        "note": "市场付费刷新增加次数",
        "required": true,
        "type": "number"
      },
      "extra_resource_times": {
        "note": "资源副本额外次数",
        "required": true,
        "type": "number"
      },
      "gold_bonus": {
        "note": "挂机金币加成百分比",
        "required": true,
        "type": "number"
      },
      "heroes_exp_bonus": {
        "note": "挂机英雄经验加成百分比",
        "required": true,
        "type": "number"
      },
      "sacrifice_bonus": {
        "note": "献祭加成百分比",
        "required": true,
        "type": "number"
      },
      "tavern": {
        "note": "旧酒馆权益参数",
        "required": true,
        "type": "number"
      },
      "unlock_goddess_10101": {
        "note": "是否解锁 10101 女神",
        "required": true,
        "type": "number"
      },
      "unlock_goddess_10201": {
        "note": "是否解锁 10201 女神",
        "required": true,
        "type": "number"
      },
      "unlock_goddess_10301": {
        "note": "是否解锁 10301 女神",
        "required": true,
        "type": "number"
      },
      "unlock_goddess_10401": {
        "note": "是否解锁 10401 女神",
        "required": true,
        "type": "number"
      },
      "unlock_goddess_10501": {
        "note": "是否解锁 10501 女神",
        "required": true,
        "type": "number"
      },
      "unlock_normal_wishpool_10": {
        "note": "是否开启祈愿次数权益",
        "required": true,
        "type": "number"
      },
      "unlock_special_headpic": {
        "note": "是否开启头像权益",
        "required": true,
        "type": "number"
      },
      "vip_level": {
        "note": "女神 VIP 等级",
        "required": true,
        "type": "number"
      }
    },
    "key": "vip_level",
    "path": "config/goddessvip"
  },
  "VipMission": {
    "container": "rows",
    "fields": {
      "idx": {
        "note": "契约任务编号",
        "required": true,
        "type": "number"
      },
      "jump_info": {
        "note": "旧版功能跳转配置 JSON",
        "required": true,
        "type": "string"
      },
      "lang": {
        "note": "任务语言编号",
        "required": true,
        "type": "number"
      },
      "reward": {
        "note": "旧版任务奖励 JSON",
        "required": true,
        "type": "string"
      },
      "task": {
        "note": "旧版目标条件 JSON",
        "required": true,
        "type": "string"
      },
      "vip_level": {
        "note": "任务所属 VIP 档位",
        "required": true,
        "type": "number"
      }
    },
    "key": "idx",
    "path": "config/goddessmission"
  },
  "VipUnlock": {
    "container": "rows",
    "fields": {
      "skill": {
        "note": "女神原始技能编号",
        "required": true,
        "type": "number"
      },
      "type": {
        "note": "女神类型编号",
        "required": true,
        "type": "number"
      },
      "vip_level": {
        "note": "解锁要求的 VIP 等级",
        "required": true,
        "type": "number"
      },
      "x": {
        "note": "女神可视站位横坐标",
        "required": true,
        "type": "number"
      },
      "y": {
        "note": "女神可视站位纵坐标",
        "required": true,
        "type": "number"
      }
    },
    "key": "type",
    "path": "config/goddessunlock"
  }
} as const;
