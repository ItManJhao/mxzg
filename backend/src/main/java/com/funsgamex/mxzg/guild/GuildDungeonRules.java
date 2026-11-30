/**
 * 载入策划表投影的公会副本首领、次数和奖励。
 * 首领满血来自真实战斗入场面板，已接入的关卡才能开战。
 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.ConfiguredEnemy;
import com.funsgamex.mxzg.hero.HeroLineupBattleService;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
final class GuildDungeonRules {
    /** 击杀时应发放的连续排名区间及对应邮件附件。 */
    record Rank(int first, int last, List<Reward> rewards) {
        /** 冻结原奖励列表供击杀时校验。 */
        Rank {
            rewards = List.copyOf(rewards);
        }
    }

    /** 单首领出生属性、参与发奖和击杀邮件的策划配置。 */
    record Boss(int id, int position, int templateId, int level, int star, String modifiers,
                List<Reward> participation, List<Reward> killer, int killExperience, List<Rank> rank) {
        /** 冻结同一首领的参与、击杀和排名规则。 */
        Boss {
            participation = List.copyOf(participation);
            killer = List.copyOf(killer);
            rank = List.copyOf(rank);
        }

        /** 目录守军的装备和符文数组经投影校验为空。 */
        ConfiguredEnemy enemy() {
            return new ConfiguredEnemy(id, position, templateId, level, star, modifiers, "[]", "[]");
        }

        /** 按当前击杀记录的名次查策划区间，超出奖励范围返回空。 */
        List<Reward> rankRewards(int place) {
            return rank.stream()
                    .filter(range -> range.first() <= place && place <= range.last())
                    .findFirst().map(Rank::rewards).orElse(List.of());
        }
    }

    /** 完整策划目录和当前验证开放的连续首领区间。 */
    record Settings(int dailyAttempts, int participationExperience, int lastChallenge, List<Long> purchaseDiamonds,
                    List<Boss> bosses) {
        /** 冻结按序号读取的购买价和首领目录。 */
        Settings {
            purchaseDiamonds = List.copyOf(purchaseDiamonds);
            bosses = List.copyOf(bosses);
        }
    }

    /** 读取后校验的免费次数、经验及关卡模板。 */
    private final Settings settings;
    /** 从各只守军的真实属性计算满血，列表索引为首领 ID 减一。 */
    private final List<Long> maximumHealth;

    /** 检查配置覆盖、奖品资格和守军入场，装配阶段拒绝缺失的数据。 */
    GuildDungeonRules(ObjectMapper mapper, HeroLineupBattleService battles, RewardGrantService grants) {
        try (var input = getClass().getResourceAsStream("/gameplay/guild-dungeon-rules.json")) {
            if (input == null) {
                throw new IllegalStateException("缺少公会副本策划数据");
            }
            settings = mapper.readValue(input, Settings.class);
        } catch (IOException failure) {
            throw new IllegalStateException("公会副本策划数据读取失败", failure);
        }
        if (settings.dailyAttempts() < 1 || settings.participationExperience() < 1 || settings.bosses().size() < 6
                || settings.lastChallenge() > settings.bosses().size() || settings.lastChallenge() < 1
                || settings.purchaseDiamonds().isEmpty()
                || settings.purchaseDiamonds().stream().anyMatch(price -> price <= 0 || price > Integer.MAX_VALUE)) {
            throw new IllegalStateException("公会副本挑战次数或首领区间无效");
        }
        for (int index = 0; index < settings.bosses().size(); index++) {
            var boss = settings.bosses().get(index);
            if (boss.id() != index + 1 || boss.position() < 1 || boss.position() > 8
                    || boss.templateId() <= 0 || boss.level() <= 0 || boss.star() <= 0 || boss.killExperience() <= 0
                    || boss.participation().isEmpty() || boss.killer().isEmpty() || boss.rank().isEmpty()) {
                throw new IllegalStateException("公会副本首领配置无效：" + boss.id());
            }
            int next = 1;
            for (var rank : boss.rank()) {
                if (rank.first() != next || rank.last() < next || rank.rewards().isEmpty()) {
                    throw new IllegalStateException("公会副本排名奖励不连续：" + boss.id());
                }
                next = Math.incrementExact(rank.last());
            }
            grants.requireSupported(Stream.concat(Stream.concat(boss.participation().stream(), boss.killer().stream()),
                    boss.rank().stream().flatMap(range -> range.rewards().stream())).map(Reward::itemId).toList());
        }
        maximumHealth = settings.bosses().stream().limit(settings.lastChallenge() + 1L)
                .map(boss -> battles.guildBossMaximumHealth(boss.enemy(), challengeOpen(boss.id()))).toList();
    }

    /** 返回指定首领配置，持久进度指向未知关卡时终止处理。 */
    Boss boss(int id) {
        if (id < 1 || id > settings.bosses().size()) {
            throw new IllegalStateException("公会副本进度指向未知首领：" + id);
        }
        return settings.bosses().get(id - 1);
    }

    /** 返回同一战斗入口计算的该首领满血。 */
    long maximumHealth(int id) {
        return maximumHealth.get(id - 1);
    }

    /** 是否开放该关挑战，边界首领仍能显示策划面板。 */
    boolean challengeOpen(int id) {
        return id <= settings.lastChallenge();
    }

    /** 返回每个上海自然日每名玩家拥有的免费次数。 */
    int dailyAttempts() {
        return settings.dailyAttempts();
    }

    /** 返回每场实际参与可让公会获得的经验。 */
    int participationExperience() {
        return settings.participationExperience();
    }

    /** 返回同一目录的最后一个首领编号，用于定位六格显示范围。 */
    int bossCount() {
        return settings.bosses().size();
    }

    /** 返回每日可购买次数，与策划表的费用行数一致。 */
    int purchaseLimit() {
        return settings.purchaseDiamonds().size();
    }

    /** 按已经成交的次数报价下一次购买，计数为零时报首购价。 */
    long nextPurchaseDiamonds(int purchased) {
        if (purchased < 0 || purchased > purchaseLimit()) {
            throw new IllegalStateException("公会副本持久购买次数超出范围");
        }
        return purchased == purchaseLimit() ? 0 : settings.purchaseDiamonds().get(purchased);
    }
}
