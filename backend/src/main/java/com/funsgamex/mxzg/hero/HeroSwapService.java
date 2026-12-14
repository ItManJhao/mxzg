/**
 * 先知树在角色锁内发起和确认置换时复查原实例，确认时原地换模并刷新图鉴、战力。
 * 付费、待确认记录、版本与活动事实归先知树事务，不经过发卡或消耗英雄流程。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.dreamland.DreamlandService;
import com.funsgamex.mxzg.guild.GuildWarLineupService;
import com.funsgamex.mxzg.trial.TrialService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(propagation = Propagation.MANDATORY)
public class HeroSwapService {
    private final HeroRepository heroes;
    private final HeroOccupancy occupancy;
    private final DreamlandService dreamland;
    private final TrialService trial;
    private final GuildWarLineupService guildWar;
    private final HeroMainPowerService powers;

    /** 各玩法自行解析长期预设和当日派遣，历史战报不参与判定。 */
    public HeroSwapService(HeroRepository heroes, HeroOccupancy occupancy, DreamlandService dreamland,
                           TrialService trial, GuildWarLineupService guildWar, HeroMainPowerService powers) {
        this.heroes = heroes;
        this.occupancy = occupancy;
        this.dreamland = dreamland;
        this.trial = trial;
        this.guildWar = guildWar;
        this.powers = powers;
    }

    /** 发起和确认使用同一份本人名册和占用条件。确认时自己的待确认记录不属于冲突。 */
    public HeroProfile requireSource(String roleId, String heroId, int expectedTemplateId,
                                     int expectedStar, long nowSeconds) {
        var hero = heroes.find(roleId, heroId)
                .filter(row -> row.id().equals(heroId) && row.templateId() == expectedTemplateId
                        && row.star() == expectedStar)
                .orElseThrow(() -> conflict("PROPHET_HERO_CHANGED"));
        if (hero.locked()) {
            throw conflict("PROPHET_HERO_LOCKED");
        }
        if (occupancy.occupiedForSwap(roleId, heroId, nowSeconds)
                || dreamland.usesHero(roleId, heroId, nowSeconds)
                || trial.usesHero(roleId, heroId, nowSeconds)
                || guildWar.usesHero(roleId, heroId, nowSeconds)) {
            throw conflict("PROPHET_HERO_OCCUPIED");
        }
        return hero;
    }

    /** 仅更新源模板。重新读取整份名册计算目标面板与主队战力，任一配置失效即回滚。 */
    public void replace(String roleId, HeroProfile source, int targetTemplateId) {
        if (source.templateId() == targetTemplateId || !heroes.replaceTemplate(roleId, source, targetTemplateId)) {
            throw conflict("PROPHET_HERO_CHANGED");
        }
        heroes.recordIllustration(roleId, targetTemplateId, source.star());
        powers.observe(roleId);
    }

    private static ResponseStatusException conflict(String code) {
        return new ResponseStatusException(HttpStatus.CONFLICT, code);
    }
}
