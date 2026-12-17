/**
 * 可信奖励的英雄实例入库领域，依据旧HeroProcessor和HeroService的奖励创建链。
 * 由共享发奖事务调用，按原始星级或英雄卡配置生成一级零阶实例，并刷新阵容和统一资产版本。
 * 固定星级卡检查名册容量，普通英雄奖励保留各业务在入口决定容量限制的规则。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.commerce.heropass.HeroPassFact;
import com.funsgamex.mxzg.commerce.heropass.HeroPassRules.Kind;
import com.funsgamex.mxzg.lineup.MainFormationStateService;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.role.GameplayTriggerFact;
import com.funsgamex.mxzg.role.RoleRepository;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

@Service
public class HeroGrantService {
    /** 单笔可信奖励的技术实例上限，不是名册容量，不静默截断或拆发。 */
    public static final int MAX_GRANT_QUANTITY = 1_000;
    /** 本事务写入英雄的唯一连接。 */
    private final JdbcTemplate jdbc;
    /** 原角色锁，实例创建与其他资产使用同一串行化边界。 */
    private final RoleRepository roles;
    /** 同源初始成长校验，不从客户端接收星级或属性。 */
    private final HeroGrowthRules growth;
    /** 新英雄在发放事务内登记图鉴和五星获得进度。 */
    private final HeroRepository heroes;
    /** 固定星级卡在原角色锁内校验真实名册容量。 */
    private final HeroCapacityService capacity;
    /** 新实例提交前刷新原永久阵容资格，不建立另一份名册。 */
    private final MainFormationStateService formations;
    /** 原事务统一版本和提交后状态通知。 */
    private final AssetSyncService sync;
    /** 真实新建英雄时登记原星级获得数量，由外层奖励事务一同提交。 */
    private final ApplicationEventPublisher events;
    /** 真实模板到原始星级，只读配置不保存角色实例。 */
    private final Map<Integer, Integer> initialStars;

    /** 本次真实新建实例的冻结展示身份，不是当前英雄完整快照。 */
    public record Granted(String instanceId, int templateId, int level, int star, int stage) {
        /** 拒绝损坏身份或成长，避免成功回执保存无法对应的英雄。 */
        public Granted {
            if (instanceId == null || !instanceId.matches("[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}")
                    || templateId <= 0 || level <= 0 || star <= 0 || stage < 0) {
                throw new IllegalArgumentException("英雄发奖实例身份或成长无效");
            }
        }
    }

    /** 注入原发放与图鉴依赖，读取同源英雄模板初始星级；坏配置在装配时拒绝。 */
    public HeroGrantService(JdbcTemplate jdbc, RoleRepository roles, HeroGrowthRules growth,
            HeroRepository heroes, HeroCapacityService capacity, MainFormationStateService formations,
            AssetSyncService sync, ObjectMapper mapper, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.roles = roles;
        this.growth = growth;
        this.heroes = heroes;
        this.capacity = capacity;
        this.formations = formations;
        this.sync = sync;
        this.events = events;
        var stars = new HashMap<Integer, Integer>();
        try (var input = getClass().getResourceAsStream("/gameplay/herotype.json")) {
            if (input == null) {
                throw new IllegalStateException("奖励英雄模板表缺失");
            }
            var rows = mapper.readTree(input).path("rows");
            if (!rows.isArray() || rows.isEmpty()) {
                throw new IllegalStateException("奖励英雄模板表为空");
            }
            for (var row : rows) {
                var type = row.path("type");
                var star = row.path("star");
                if (!type.isIntegralNumber() || !type.canConvertToInt() || type.asInt() <= 0
                        || !star.isIntegralNumber() || !star.canConvertToInt() || star.asInt() <= 0
                        || stars.put(type.asInt(), star.asInt()) != null) {
                    throw new IllegalStateException("奖励英雄模板或原星级无效");
                }
            }
        } catch (java.io.IOException error) {
            throw new IllegalStateException("奖励英雄模板读取失败", error);
        }
        initialStars = Map.copyOf(stars);
    }

    /** 验证真实模板及一级零阶成长，不查角色、不抽样或写实例。 */
    public void requireSupported(int templateId) {
        growth.stats(templateId, initialStar(templateId), 1, 0);
    }

    /** 校验固定星级卡的目标模板和指定星级成长，保留配置指定的星级。 */
    public void requireSupportedAtStar(int templateId, int star) {
        initialStar(templateId);
        growth.stats(templateId, star, 1, 0);
    }

    /** 碎片合成预检与实际授予共用模板原星，不能从模板编号猜星级。 */
    public int initialStar(int templateId) {
        var star = initialStars.get(templateId);
        if (star == null) {
            throw new IllegalArgumentException("奖励英雄模板不存在：" + templateId);
        }
        return star;
    }

    /**
     * 在原角色锁事务创建独立英雄，登记图鉴与原星级获得进度并返回实例身份供同事务冻结回执。
     * 奖励不做旧召唤入口的容量拦截；后续任一发奖失败由外层整体回滚。
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Granted> grant(String roleId, int templateId, int quantity) {
        return grantAtStar(roleId, templateId, initialStar(templateId), quantity, true);
    }

    /** 开发准备角色阵容沿用同一英雄创建事务，开发来源不累计英雄战令。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Granted> grantForDevelopment(String roleId, int templateId, int quantity) {
        return grantAtStar(roleId, templateId, initialStar(templateId), quantity, false);
    }

    /** 共享发奖持有角色锁时，为含固定星级卡的整笔计划检查全部英雄席位。 */
    public void requireFixedStarRoom(String roleId, int quantity) {
        if (!capacity.hasRoom(roleId, quantity)) {
            throw new IllegalArgumentException("英雄名册剩余容量不足");
        }
    }

    /** 共享发奖已检查整笔席位，再按可信卡片配置生成指定星级的实例。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Granted> grantFixedStar(String roleId, int templateId, int star, int quantity) {
        return grantAtStar(roleId, templateId, star, quantity, true);
    }

    /** 共用实例创建、图鉴和事实发布，任何错误随外层发奖事务回滚。 */
    private List<Granted> grantAtStar(String roleId, int templateId, int star, int quantity, boolean gameplay) {
        sync.requireTransaction();
        requireSupportedAtStar(templateId, star);
        if (quantity < 1 || quantity > MAX_GRANT_QUANTITY) {
            throw new IllegalArgumentException("英雄奖励单次技术批量超限");
        }
        roles.lock(roleId);
        if (gameplay) {
            events.publishEvent(new HeroRosterChange.Acquired(roleId, star, quantity));
        }
        var created = new ArrayList<Granted>(quantity);
        for (int index = 0; index < quantity; index++) {
            var hero = new Granted(UUID.randomUUID().toString(), templateId, 1, star, 0);
            jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star,stage) VALUES (?,?,?,?,?,?)",
                    hero.instanceId(), roleId, hero.templateId(), hero.level(), hero.star(), hero.stage());
            if (star == 5) {
                heroes.recordFiveStarGrant(roleId, hero.instanceId());
            }
            created.add(hero);
        }
        heroes.recordIllustration(roleId, templateId, star);
        formations.refresh(roleId);
        sync.changed(roleId);
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.GET_HERO, star, star == 5 ? 0 : quantity));
        if (gameplay) {
            events.publishEvent(new HeroPassFact(roleId, Kind.GET_HERO, star, quantity));
        }
        if (star == 5) {
            for (var hero : created) {
                events.publishEvent(new GameplayTriggerFact(roleId, GameplayTriggerFact.Source.HERO_ACQUIRED,
                        hero.instanceId(), 0, star));
            }
        }
        return List.copyOf(created);
    }
}
