/**
 * 从策划投影读取世界首领的自然日排期、原战斗阵容和排名奖励。
 * 公会世界首领服务使用本类计算阶段、开服资格与分数。此处不读写玩法进度和资产。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class GuildWorldBossRules {
    /** 旧服轮换以 Unix 秒除以此值选取每日首领。 */
    private static final int SECONDS_PER_DAY = 86_400;
    /** 掠夺系数按万分比配置。 */
    private static final int RATIO_SCALE = 10_000;

    /** 当前自然日从预告依次进入挑战、掠夺和休战。 */
    enum Stage { FORECAST, CHALLENGE, PLUNDER, IDLE }

    /** 某日的实际活动时间，所有绝对时间使用 Unix 秒，冷却使用秒。 */
    record Window(long roundStartSeconds, long roundEndSeconds, long nextStageSeconds, long settlementAtSeconds,
                  Stage stage, int bossId, int challengeCooldownSeconds, int maxChallenges,
                  int plunderCooldownSeconds, int maxPlunders) {}

    /** 一组连续名次及对应邮件附件。 */
    record Rank(int first, int last, List<Reward> rewards) {
        /** 冻结策划中的邮件附件。 */
        Rank {
            rewards = List.copyOf(rewards);
        }
    }

    /** 单轮首领的展示身份、原战斗守军以及公会榜和个人榜奖品。 */
    record Boss(int id, int templateId, int level, int star, String map, List<ConfiguredEnemy> enemies,
                List<Rank> guildRewards, List<Rank> roleRewards) {
        /** 冻结原守军列表及两类奖励档位。 */
        Boss {
            enemies = List.copyOf(enemies);
            guildRewards = List.copyOf(guildRewards);
            roleRewards = List.copyOf(roleRewards);
        }

        /** 读取某个公会榜名次的附件，未上榜及超出奖励档位时为空。 */
        List<Reward> guildRewards(int place) {
            return rewardsAt(guildRewards, place);
        }

        /** 读取某个个人榜名次的附件，未上榜及超出奖励档位时为空。 */
        List<Reward> roleRewards(int place) {
            return rewardsAt(roleRewards, place);
        }

        /** 从经校验的连续档位中取命中名次的不可变附件。 */
        private static List<Reward> rewardsAt(List<Rank> ranks, int place) {
            for (var rank : ranks) {
                if (rank.first() <= place && place <= rank.last()) {
                    return rank.rewards();
                }
            }
            return List.of();
        }
    }

    /** 每日策划行，三个时间均为距当日零点的秒数。 */
    record Schedule(int challengeStart, int plunderStart, int settlementStart, int challengeCooldownSeconds,
                    int maxChallenges, int plunderCooldownSeconds, int maxPlunders) {}

    /** 策划投影根，排期按周日到周六保存，首领按原轮换编号保存。 */
    record Settings(int openDays, int minimumHeroLevel, int damagePerPoint, int plunderRatio, int searchRange, int maxRecord,
                    List<Schedule> schedule, List<Boss> bosses) {
        /** 冻结排期和首领轮换表，保持项目进程内的发布数据一致。 */
        Settings {
            schedule = List.copyOf(schedule);
            bosses = List.copyOf(bosses);
        }
    }

    /** 启动时加载并验证的完整策划投影，供各玩法请求与后台结算共享。 */
    private final Settings settings;

    /** 加载策划数据并检查排期、战斗配置与实际发奖能力，不访问玩家资产。 */
    GuildWorldBossRules(ObjectMapper mapper, RewardGrantService grants) {
        try (var input = getClass().getResourceAsStream("/gameplay/guild-world-boss-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少公会世界首领策划数据");
            }
            settings = mapper.readValue(input, Settings.class);
        } catch (IOException failure) {
            throw new IllegalStateException("公会世界首领策划数据读取失败", failure);
        }
        validate();
        var itemIds = settings.bosses().stream()
                .flatMap(boss -> Stream.concat(boss.guildRewards().stream(), boss.roleRewards().stream()))
                .flatMap(rank -> rank.rewards().stream()).map(Reward::itemId).distinct().toList();
        grants.requireSupported(itemIds);
    }

    /** 返回区服首个可参加的当地零点，缺少可信开服时间时返回零。 */
    long eligibleAtSeconds(Long serverStartedAtSeconds, ZoneId zone) {
        if (serverStartedAtSeconds == null || serverStartedAtSeconds <= 0) {
            return 0;
        }
        return midnight(toGameDate(serverStartedAtSeconds, zone).plusDays(settings.openDays()), zone);
    }

    /** 原世界首领阵容类型的单英雄出战等级，低于该等级不能进本玩法阵容。 */
    int minimumHeroLevel() {
        return settings.minimumHeroLevel();
    }

    /** 依照当前自然日和周内排期选取阶段，区服资格由玩法服务单独判断。 */
    Window window(long nowSeconds, ZoneId zone) {
        var date = toGameDate(nowSeconds, zone);
        long start = midnight(date, zone);
        long end = midnight(date.plusDays(1), zone);
        var schedule = settings.schedule().get(date.getDayOfWeek().getValue() % 7);
        var localStart = date.atStartOfDay();
        long challenge = localStart.plusSeconds(schedule.challengeStart()).atZone(zone).toEpochSecond();
        long plunder = localStart.plusSeconds(schedule.plunderStart()).atZone(zone).toEpochSecond();
        long settlement = localStart.plusSeconds(schedule.settlementStart()).atZone(zone).toEpochSecond();
        Stage stage;
        long next;
        if (nowSeconds < challenge) {
            stage = Stage.FORECAST;
            next = challenge;
        } else if (nowSeconds < plunder) {
            stage = Stage.CHALLENGE;
            next = plunder;
        } else if (nowSeconds < settlement) {
            stage = Stage.PLUNDER;
            next = settlement;
        } else {
            stage = Stage.IDLE;
            next = end;
        }
        // 原服在活动日零点换首领，用当时的 Unix 日作轮换索引。固定该时刻也便于重启后恢复同轮配置。
        int bossId = Math.floorMod(Math.floorDiv(start, SECONDS_PER_DAY), settings.bosses().size()) + 1;
        return new Window(start, end, next, settlement, stage, bossId, schedule.challengeCooldownSeconds(),
                schedule.maxChallenges(), schedule.plunderCooldownSeconds(), schedule.maxPlunders());
    }

    /** 查找轮换编号对应的首领，持久进度引用未知配置时中止。 */
    Boss boss(int id) {
        if (id < 1 || id > settings.bosses().size()) {
            throw new IllegalArgumentException("未知的公会世界首领轮换编号：" + id);
        }
        return settings.bosses().get(id - 1);
    }

    /** 伤害向上折算为整数积分，零伤害不增加积分。 */
    long pointsForDamage(long damage) {
        if (damage < 0) {
            throw new IllegalArgumentException("公会世界首领伤害不能为负数");
        }
        return damage == 0 ? 0 : (damage - 1) / settings.damagePerPoint() + 1;
    }

    /** 用目标的结算前积分向上折算被掠夺量，拆分整数和余数以避免长整数乘法溢出。 */
    long pointsForPlunder(long points) {
        if (points < 0) {
            throw new IllegalArgumentException("公会世界首领积分不能为负数");
        }
        int ratio = settings.plunderRatio();
        return points / RATIO_SCALE * ratio + (points % RATIO_SCALE * ratio + RATIO_SCALE - 1) / RATIO_SCALE;
    }

    /** 返回按个人榜名次向上、向下查找可掠夺对手时的原范围。 */
    int searchRange() {
        return settings.searchRange();
    }

    /** 返回每名角色每轮保留的掠夺战报数量上限。 */
    int maxRecord() {
        return settings.maxRecord();
    }

    /** 预检读取后的配置，避免损坏数据进入定时结算和跨区服排行榜。 */
    private void validate() {
        if (settings.openDays() < 1 || settings.minimumHeroLevel() < 1 || settings.damagePerPoint() < 1 || settings.plunderRatio() < 1
                || settings.plunderRatio() > RATIO_SCALE || settings.searchRange() < 1 || settings.maxRecord() < 1
                || settings.schedule().size() != 7 || settings.bosses().isEmpty()) {
            throw new IllegalStateException("公会世界首领排期或积分配置无效");
        }
        for (var schedule : settings.schedule()) {
            if (schedule.challengeStart() < 1 || schedule.challengeStart() >= schedule.plunderStart()
                    || schedule.plunderStart() >= schedule.settlementStart() || schedule.settlementStart() >= SECONDS_PER_DAY
                    || schedule.challengeCooldownSeconds() < 1 || schedule.plunderCooldownSeconds() < 1
                    || schedule.maxChallenges() < 1 || schedule.maxPlunders() < 1) {
                throw new IllegalStateException("公会世界首领某日的阶段边界、冷却或次数无效");
            }
        }
        for (int index = 0; index < settings.bosses().size(); index++) {
            validateBoss(index + 1, settings.bosses().get(index));
        }
    }

    /** 确定展示首领、战斗守军阵位和两套排名奖可同时投影。 */
    private static void validateBoss(int expectedId, Boss boss) {
        if (boss.id() != expectedId || boss.templateId() <= 0 || boss.level() <= 0 || boss.star() <= 0
                || boss.map() == null || boss.map().isBlank() || boss.enemies().isEmpty()) {
            throw new IllegalStateException("公会世界首领配置无效：" + boss.id());
        }
        Set<Integer> positions = new HashSet<>();
        for (var enemy : boss.enemies()) {
            if (enemy.configId() <= 0 || enemy.position() < 1 || enemy.position() > 8
                    || !positions.add(enemy.position()) || enemy.template() <= 0 || enemy.level() <= 0
                    || enemy.star() <= 0 || enemy.modifiers() == null || enemy.equipment() == null || enemy.runes() == null) {
                throw new IllegalStateException("公会世界首领阵容配置无效：" + boss.id());
            }
        }
        validateRanks(boss.guildRewards(), boss.id());
        validateRanks(boss.roleRewards(), boss.id());
    }

    /** 校验一类奖励的名次从一连续排列，物品和数量均有效且同档不重复。 */
    private static void validateRanks(List<Rank> ranks, int bossId) {
        if (ranks.isEmpty()) {
            throw new IllegalStateException("公会世界首领排名奖缺失：" + bossId);
        }
        int next = 1;
        for (var rank : ranks) {
            if (rank.first() != next || rank.last() < next || rank.rewards().isEmpty()) {
                throw new IllegalStateException("公会世界首领排名奖励不连续：" + bossId);
            }
            Set<Integer> items = new HashSet<>();
            for (var reward : rank.rewards()) {
                if (reward.itemId() <= 0 || reward.quantity() < 1 || !items.add(reward.itemId())) {
                    throw new IllegalStateException("公会世界首领排名奖物品无效：" + bossId);
                }
            }
            next = Math.incrementExact(rank.last());
        }
    }

    /** 将可信 Unix 秒换算为区服自然日。 */
    private static LocalDate toGameDate(long seconds, ZoneId zone) {
        return Instant.ofEpochSecond(seconds).atZone(zone).toLocalDate();
    }

    /** 返回指定区服自然日的开始时刻，单位为 Unix 秒。 */
    private static long midnight(LocalDate date, ZoneId zone) {
        return date.atStartOfDay(zone).toEpochSecond();
    }
}
