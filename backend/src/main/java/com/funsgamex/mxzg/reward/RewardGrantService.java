/**
 * 服务端可信奖励的共享事务分发：校验支持能力、合并最终理论量，并返回真实到账与实例明细。
 * 首通结算等业务在角色锁外层事务中调用；资格、请求幂等和成功回执不归本服务，不注册玩家协议。
 * 加成必须先逐条完成取整再传入；本层不重算挂机规则、不读取玩家可控奖励或创建独立事务。
 */
package com.funsgamex.mxzg.reward;

import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.GodEquipmentRules;
import com.funsgamex.mxzg.hero.HeroFashionRules;
import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.inventory.InventoryService;
import com.funsgamex.mxzg.inventory.TimedInventoryService;
import com.funsgamex.mxzg.inventory.TimedItemRules;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.RoleExperienceService;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.role.RoleRules;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import com.funsgamex.mxzg.tavern.TavernPointService;
import com.funsgamex.mxzg.tavern.TavernPointRules;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.random.RandomGenerator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class RewardGrantService {
    /** 单次期限实例写入最多1000件的技术保护；超限整单拒绝，不是持有容量且不静默截奖。 */
    private static final int MAX_TIMED_GRANT_QUANTITY = 1_000;
    /** 大于信箱全部补领 256×7 的单次兑换保护，超限时整单回滚。 */
    private static final int MAX_GOD_EQUIPMENT_DROP_QUANTITY = 2_048;
    /** 原item表的类型索引，仅支持明确接入的领域分路，未知类型没有普通库存兜底。 */
    private final Map<Integer, Integer> types;
    /** type 9 道具编号按 use_value 关联的权威模板和星级。 */
    private final Map<Integer, FixedHeroCards.Card> fixedHeroCards;
    /** 仅记录原物品配置 place=1 的装备品质，穿脱返还不经过奖励入口。 */
    private final Map<Integer, Integer> equipmentQualities;
    /** 角色锁、钱包和真实前后资料，由Spring注入。 */
    private final RoleRepository roles;
    /** 角色经验及升级赠钻的唯一写入口。 */
    private final RoleExperienceService experience;
    /** 普通配置堆叠及英雄经验入口，不持有酒馆冒险点。 */
    private final InventoryService inventory;
    /** 冒险点唯一领域入口；初始化和截顶由它在本次外层事务中处理。 */
    private final TavernPointService tavernPoints;
    /** 区服自然日期限规则，用于随机前预检。 */
    private final TimedItemRules timedRules;
    /** 期限实例的唯一写入口，不调用会清理过期物品的current方法。 */
    private final TimedInventoryService timed;
    /** 已开放精灵的真实生成及持久化入口。 */
    private final SpiritInventoryService spirits;
    /** 要求外层事务，并复用所有领域共同的版本/提交后推送。 */
    private final AssetSyncService sync;
    /** 奖励英雄真实入库领域；旧无英雄专项可不装配，但不得据此创建假堆叠。 */
    private final HeroGrantService heroes;
    /** 固定与随机神装直接生成独立实例，使用既有神装库存和真实词条。 */
    private final GodEquipmentRepository godEquipment;
    /** 可信新获得装备按品质计入成就，和本次奖励一并提交。 */
    private final ApplicationEventPublisher events;

    /**
     * 加成逐条取整后的可信最终理论量；同配置在本层精确合并。
     * @param itemId 可信规则产生的真实配置ID，不是实例ID
     * @param quantity 最终正理论量，不从客户端接收
     */
    public record Reward(int itemId, long quantity) {}

    /** 含固定星级卡时，席位包括同一份计划中的全部英雄。 */
    private record Prepared(List<Reward> rewards, int requiredHeroSlots) {}

    /**
     * 同一次业务开始时冻结的服务器秒和最高通关关卡酒馆上限，不从客户端接受。
     * @param nowSeconds 本次业务统一使用的服务器Unix秒
     * @param tavernLimit 按最高已通关关卡冻结的酒馆900401上限，不是下一关上限
     * @param countDiamondGain 是否将到账钻石计入当前活动；历史订单补发可关闭
     */
    public record Context(long nowSeconds, long tavernLimit, boolean countDiamondGain) {
        public Context(long nowSeconds, long tavernLimit) { this(nowSeconds, tavernLimit, true); }
        /** 时间不能为负，冒险点上限须为可安全传输整数；时间只对期限分路生效。 */
        public Context {
            if (nowSeconds < 0 || tavernLimit < 0 || tavernLimit > TavernPointRules.MAX_SAFE_INTEGER) {
                throw new IllegalArgumentException("可信发奖时间或酒馆上限无效");
            }
        }
    }

    /** 注入已有领域服务，从同源item表建立唯一类型分路，不另造模块奖励清单。 */
    public RewardGrantService(RoleRepository roles, RoleExperienceService experience,
            InventoryService inventory, TimedItemRules timedRules, TimedInventoryService timed,
            SpiritInventoryService spirits, TavernPointService tavernPoints, AssetSyncService sync,
            ObjectMapper json) {
        this(roles, experience, inventory, timedRules, timed, spirits, tavernPoints, sync, json, null, null, ignored -> {});
    }

    /** 保留原英雄发奖独立装配入口。 */
    public RewardGrantService(RoleRepository roles, RoleExperienceService experience,
            InventoryService inventory, TimedItemRules timedRules, TimedInventoryService timed,
            SpiritInventoryService spirits, TavernPointService tavernPoints, AssetSyncService sync,
            ObjectMapper json, HeroGrantService heroes, ApplicationEventPublisher events) {
        this(roles, experience, inventory, timedRules, timed, spirits, tavernPoints, sync, json, heroes, null, events);
    }

    /** 应用装配真实英雄和神装领域，资格及幂等由调用业务持有。 */
    @Autowired
    public RewardGrantService(RoleRepository roles, RoleExperienceService experience,
            InventoryService inventory, TimedItemRules timedRules, TimedInventoryService timed,
            SpiritInventoryService spirits, TavernPointService tavernPoints, AssetSyncService sync,
            ObjectMapper json, HeroGrantService heroes, GodEquipmentRepository godEquipment,
            ApplicationEventPublisher events) {
        this.roles = roles;
        this.experience = experience;
        this.inventory = inventory;
        this.tavernPoints = tavernPoints;
        this.timedRules = timedRules;
        this.timed = timed;
        this.spirits = spirits;
        this.sync = sync;
        this.heroes = heroes;
        this.godEquipment = godEquipment;
        this.events = events;
        var cards = FixedHeroCards.load(json);
        var fixed = new HashMap<Integer, FixedHeroCards.Card>();
        var index = new HashMap<Integer, Integer>();
        var qualities = new HashMap<Integer, Integer>();
        try (var input = getClass().getResourceAsStream("/gameplay/item.json")) {
            if (input == null) {
                throw new IllegalStateException("奖励物品表缺失");
            }
            var rows = json.readTree(input).path("rows");
            if (!rows.isArray() || rows.isEmpty()) {
                throw new IllegalStateException("奖励物品表结构无效");
            }
            for (var row : rows) {
                var id = row.path("idx");
                var type = row.path("type");
                if (!id.isIntegralNumber() || !id.canConvertToInt() || id.asInt() <= 0
                        || !type.isIntegralNumber() || !type.canConvertToInt() || type.asInt() <= 0
                        || index.put(id.asInt(), type.asInt()) != null) {
                    throw new IllegalStateException("奖励物品类型配置无效");
                }
                if (row.path("place").asInt() == 1) {
                    qualities.put(id.asInt(), row.path("rare_mark").asInt());
                }
                if (type.asInt() == 9) {
                    var key = row.path("use_value");
                    var card = key.isIntegralNumber() && key.canConvertToInt() ? cards.get(key.asInt()) : null;
                    if (card == null) {
                        throw new IllegalStateException("固定星级英雄卡 use_value 无效：" + id.asInt());
                    }
                    fixed.put(id.asInt(), card);
                }
            }
        } catch (java.io.IOException failure) {
            throw new IllegalStateException("奖励物品表读取失败", failure);
        }
        types = Map.copyOf(index);
        fixedHeroCards = Map.copyOf(fixed);
        equipmentQualities = Map.copyOf(qualities);
    }

    /**
     * 在业务抽奖前校验全部可能奖励ID，而非仅校验这次抽中的结果。
     * 只验证能力，不访问玩家、不抽样、不发奖；未来挂机装配应在任何随机消费前调用。
     */
    public void requireSupported(Collection<Integer> itemIds) {
        if (itemIds == null) {
            throw new IllegalArgumentException("奖励候选清单缺失");
        }
        for (Integer itemId : itemIds) {
            requireType(itemId);
        }
    }

    /** 启动时校验组合奖励的类型和批量上限，不读取角色或依赖本次发放时间。 */
    public void requireSupportedPlan(List<Reward> rewards) {
        prepare(rewards, null);
    }

    /** 成长礼包的固定神装和高阶精灵仅开放直发，不扩大存量随机箱和自选箱的可兑换范围。 */
    public void requireBoxPlan(List<Reward> rewards) {
        requireSupportedPlan(rewards);
        for (var reward : rewards) {
            int id = reward.itemId();
            if (types.get(id) == 12 || id == 2_000_005 || id == 2_000_006) {
                throw new IllegalArgumentException("未开放的开箱奖励：" + id);
            }
        }
    }

    /**
     * 发放可信最终计划并返回事务内真实结果；重复调用会再次发放，外层必须先查业务回执。
     * 计划在发放前完成类型、数量及期限预检，装备获得进度和奖励由外层整体提交。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public RewardGrantResult grant(String roleId, List<Reward> rewards, Context context, RandomGenerator random) {
        sync.requireTransaction();
        if (roleId == null || roleId.isBlank() || context == null || random == null) {
            throw new IllegalArgumentException("可信发奖缺少角色、上下文或随机源");
        }
        var plan = prepare(rewards, context);
        roles.lock(roleId);
        if (plan.requiredHeroSlots() > 0) {
            heroes.requireFixedStarRoom(roleId, plan.requiredHeroSlots());
        }
        var before = roles.findById(roleId).orElseThrow();
        if (before.gold() < 0 || before.diamonds() < 0) {
            throw new IllegalStateException("角色持久钱包余额非法");
        }
        var outcomes = new ArrayList<RewardGrantResult.Outcome>();
        var stacks = new ArrayList<InventoryService.Credit>();
        var gains = new ArrayList<RoleRules.ExperienceGain>();
        var tavern = new ArrayList<RewardGrantResult.TavernChange>();
        var bonuses = new ArrayList<RewardGrantResult.Bonus>();
        var timedItems = new ArrayList<TimedInventoryService.Item>();
        var spiritItems = new ArrayList<SpiritInventoryService.Item>();
        var heroItems = new ArrayList<HeroGrantService.Granted>();
        var acquiredEquipment = new LinkedHashMap<Integer, Long>();
        for (var reward : plan.rewards()) {
            int id = reward.itemId();
            long requested = reward.quantity();
            int type = requireType(id);
            if (type == 12 || type == 14) {
                grantGodEquipment(roleId, id, requested, random, outcomes);
                continue;
            }
            long credited = requested;
            var reason = RewardGrantResult.Reduction.NONE;
            switch (type) {
                case 1 -> roles.creditCurrency(roleId, requested, 0);
                case 2 -> roles.creditCurrency(roleId, 0, requested, context.countDiamondGain());
                case 3 -> {
                    var gain = experience.credit(roleId, requested);
                    gains.add(gain);
                    credited = gain.accepted();
                    if (gain.ignored() > 0) {
                        reason = RewardGrantResult.Reduction.ROLE_MAX_LEVEL;
                    }
                    if (gain.diamonds() > 0) {
                        bonuses.add(new RewardGrantResult.Bonus(
                                RewardGrantResult.BonusSource.ROLE_LEVEL_UP, 900002, gain.diamonds()));
                    }
                }
                // 皮肤券在激活前属于普通堆叠库存，7 天有效期从激活时开始。
                case 5, 6, 13 -> {
                    var added = inventory.credit(roleId, id, requested);
                    stacks.add(added);
                    Integer quality = equipmentQualities.get(id);
                    if (quality != null) {
                        acquiredEquipment.merge(quality, added.quantity(), Math::addExact);
                    }
                }
                case 7 -> heroItems.addAll(heroes.grant(roleId, id, Math.toIntExact(requested)));
                case 8 -> spiritItems.addAll(spirits.grant(roleId, id, Math.toIntExact(requested), random));
                case 9 -> {
                    var card = fixedHeroCards.get(id);
                    heroItems.addAll(heroes.grantFixedStar(roleId, card.templateId(), card.star(),
                            Math.toIntExact(requested)));
                    // 真实到账及展示使用生成的英雄模板，卡片本身不进入普通库存。
                    id = card.templateId();
                }
                case 11 -> {
                    var change = tavernPoints.credit(roleId, requested, context.tavernLimit());
                    credited = change.quantity();
                    if (credited < requested) {
                        reason = RewardGrantResult.Reduction.TAVERN_CAP;
                    }
                    // 冒险点不是普通库存；领域初值不冒充本次奖励，也不填入stacks或历史堆叠身份。
                    tavern.add(new RewardGrantResult.TavernChange(change.beforeQuantity(),
                            context.tavernLimit(), change.afterQuantity()));
                }
                case 16 -> {
                    for (long index = 0; index < requested; index++) {
                        timedItems.add(timed.grantOne(roleId, id, context.nowSeconds()));
                    }
                }
                default -> throw new IllegalStateException("奖励分路未实现：" + id);
            }
            outcomes.add(new RewardGrantResult.Outcome(id, requested, credited, requested - credited, reason));
        }
        acquiredEquipment.forEach((quality, quantity) -> events.publishEvent(
                new QuestProgressEvent(roleId, QuestMetric.GET_EQUIP_QUALITY, quality, quantity)));
        var after = roles.findById(roleId).orElseThrow();
        return new RewardGrantResult(roleId, outcomes,
                new RoleRepository.CurrencyCredit(before.gold(), before.diamonds(), after.gold(), after.diamonds()),
                stacks, gains, tavern, bonuses, timedItems,
                new SpiritInventoryService.State(SpiritInventoryService.SCHEMA_VERSION, spiritItems), heroItems);
    }

    /** 每件单独生成未穿戴实例，按真实模板汇总反馈，不进入堆叠库存。 */
    private void grantGodEquipment(String roleId, int itemId, long quantity, RandomGenerator random,
            List<RewardGrantResult.Outcome> outcomes) {
        var templates = new LinkedHashMap<Integer, Long>();
        for (long unit = 0; unit < quantity; unit++) {
            templates.merge(godEquipment.grantDrop(roleId, itemId, random), 1L, Math::addExact);
        }
        sync.changed(roleId);
        templates.forEach((id, amount) -> outcomes.add(
                new RewardGrantResult.Outcome(id, amount, amount, 0, RewardGrantResult.Reduction.NONE)));
    }

    /** 全量预检并精确合并同ID，保留首次出现顺序；不得拆行绕过精灵批量保护。 */
    private Prepared prepare(List<Reward> rewards, Context context) {
        if (rewards == null) {
            throw new IllegalArgumentException("奖励计划缺失");
        }
        var merged = new LinkedHashMap<Integer, Long>();
        for (var reward : rewards) {
            if (reward == null || reward.quantity() <= 0) {
                throw new IllegalArgumentException("奖励数量必须为正");
            }
            requireType(reward.itemId());
            merged.merge(reward.itemId(), reward.quantity(), Math::addExact);
        }
        var result = new ArrayList<Reward>();
        long timedQuantity = 0;
        long godEquipmentQuantity = 0;
        long heroQuantity = 0;
        boolean hasFixedHeroCard = false;
        for (var entry : merged.entrySet()) {
            int type = requireType(entry.getKey());
            if (type == 8) {
                SpiritInventoryService.requireSupportedGrant(entry.getKey(), entry.getValue());
            } else if (type == 7 || type == 9) {
                heroQuantity = Math.addExact(heroQuantity, entry.getValue());
                hasFixedHeroCard |= type == 9;
                if (heroQuantity > HeroGrantService.MAX_GRANT_QUANTITY) {
                    throw new IllegalArgumentException("英雄奖励合计技术批量超限");
                }
            } else if (type == 12 || type == 14) {
                godEquipmentQuantity = Math.addExact(godEquipmentQuantity, entry.getValue());
                if (godEquipmentQuantity > MAX_GOD_EQUIPMENT_DROP_QUANTITY) {
                    throw new IllegalArgumentException("神装合计技术批量超限：" + entry.getKey());
                }
            } else if (type == 16) {
                timedQuantity = Math.addExact(timedQuantity, entry.getValue());
                if (timedQuantity > MAX_TIMED_GRANT_QUANTITY) {
                    throw new IllegalArgumentException("期限实例单次技术批量超限：" + entry.getKey());
                }
                if (context != null) {
                    timed.expiration(context.nowSeconds(), timedRules.require(entry.getKey()).validDays());
                }
            }
            result.add(new Reward(entry.getKey(), entry.getValue()));
        }
        return new Prepared(List.copyOf(result), hasFixedHeroCard ? Math.toIntExact(heroQuantity) : 0);
    }

    /** 按真实item.type及已恢复的特殊ID拒绝未支持能力，未知配置不能落入堆叠兜底。 */
    private int requireType(Integer itemId) {
        int type = itemId == null ? 0 : types.getOrDefault(itemId, 0);
        boolean supported = switch (type) {
            case 1 -> itemId == 900001;
            case 2 -> itemId == 900002;
            case 3 -> itemId == 900003;
            case 5 -> itemId == 900101;
            case 6 -> true;
            case 7, 9 -> {
                if (heroes == null) {
                    throw new IllegalArgumentException("奖励英雄领域尚未装配：" + itemId);
                }
                if (type == 7) {
                    heroes.requireSupported(itemId);
                } else {
                    var card = fixedHeroCards.get(itemId);
                    heroes.requireSupportedAtStar(card.templateId(), card.star());
                }
                yield true;
            }
            case 11 -> itemId == 900401;
            case 12 -> godEquipment != null && godEquipment.supportsTemplate(itemId);
            case 13 -> HeroFashionRules.supportsTicket(itemId);
            case 14 -> itemId == GodEquipmentRules.RANDOM_EQUIPMENT_ITEM_ID && godEquipment != null;
            case 8 -> {
                SpiritInventoryService.requireSupportedGrant(itemId, 1);
                yield true;
            }
            case 16 -> {
                timedRules.require(itemId);
                yield true;
            }
            default -> false;
        };
        if (!supported) {
            throw new IllegalArgumentException("奖励类型尚未接入：" + itemId + "，type=" + type);
        }
        return type;
    }
}
