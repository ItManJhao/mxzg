/**
 * 英雄推荐的七项评分。主阵查询与提交后采样共用纯计算，不读取玩家状态或战斗加成。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.guild.GuildTechnologyRules.Progress;
import java.util.Map;
import java.util.stream.LongStream;

public final class HeroAdviceScoreRules {
    private HeroAdviceScoreRules() {}

    /** 一次评分的完整明细，保存峰值时整行使用。 */
    public record Score(long totalScore, long levelScore, long equipScore, long starScore, long gradeScore,
                        long goddessScore, long guildTechScore, long spiritScore) {
        static Score of(long level, long equip, long star, long grade, long goddess, long tech, long spirit) {
            long total = LongStream.of(level, equip, star, grade, goddess, tech, spirit).reduce(0L, Math::addExact);
            return new Score(total, level, equip, star, grade, goddess, tech, spirit);
        }
    }

    /** 等级从实际等级加一开始计分，星数与进阶表评分独立。 */
    static Score score(int level, int star, long equipment, int grade, int goddessLevel, Progress technology, long spirits) {
        return Score.of(50L * (level + 1L), equipment, 100L * star, grade, goddessLevel, guild(technology), spirits);
    }

    /** 旧服 computeScore 仅算裸攻、血、防，三项相加后每件向上取整一次。 */
    static long equipment(Map<Integer, Long> raw, HeroPowerRules powers) {
        return (long) Math.ceil(raw.getOrDefault(220, 0L) * (double) powers.equipmentRatio(220) / 10000D
                + raw.getOrDefault(223, 0L) * (double) powers.equipmentRatio(223) / 10000D
                + raw.getOrDefault(224, 0L) * (double) powers.equipmentRatio(224) / 10000D);
    }

    /** 当前职业每阶点亮六格，旧服只采第 1、2、5 格的已点亮等级。 */
    static long guild(Progress progress) {
        if (progress == null) {
            return 0;
        }
        long completed = progress.stage() - 1L;
        int step = progress.step();
        return 26L * completed + (step >= 1 ? 1 : 0) + (step >= 2 ? 6 : 0) + (step >= 5 ? 19 : 0);
    }
}
