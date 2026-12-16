/** 以独立 H2 库验证英雄推荐查询、主阵提交后刷峰、失败隔离和同模板竞争。 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.hero.HeroAdviceBenchmark.Candidates;
import com.funsgamex.mxzg.hero.HeroAdviceScoreRules.Score;
import com.funsgamex.mxzg.lineup.Lineup;
import com.funsgamex.mxzg.lineup.LineupService;
import com.funsgamex.mxzg.lineup.MainFormationCommandService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:advice_service;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class HeroAdviceServiceTest {
    @Autowired private DevelopmentLoginService login;
    @Autowired private HeroAdviceService advice;
    @Autowired private HeroAdviceBenchmark benchmark;
    @Autowired private MainFormationCommandService formations;
    @Autowired private LineupService lineups;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private TransactionTemplate transaction;
    @Autowired private ApplicationEventPublisher events;

    private record Owner(String token, String role) {}

    private Owner player() {
        var result = login.login("ha_" + UUID.randomUUID().toString().substring(0, 12));
        return new Owner("Bearer " + result.session().accessToken(), result.role().id());
    }

    private String addHero(Owner owner, int template) {
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO game_hero(id,role_id,template_id,hero_level,star) VALUES (?,?,?,1,5)",
                id, owner.role(), template);
        return id;
    }

    @Test
    void statusNeverSeedsPeaksAndRejectsOtherIdentity() {
        var owner = player();
        assertTrue(advice.status(owner.token(), owner.role(), "local-1").heroes().isEmpty());
        String hero = addHero(owner, 10105006);
        jdbc.update("INSERT INTO game_lineup_slot(role_id,position,hero_id) VALUES (?,2,?)", owner.role(), hero);
        for (int i = 0; i < 2; i++) {
            var state = advice.status(owner.token(), owner.role(), "local-1");
            var entry = state.heroes().getFirst();
            assertEquals(owner.role(), state.roleId());
            assertEquals(hero, entry.heroId());
            assertEquals(100, entry.currentScore().levelScore());
            assertFalse(entry.hasServerPeak());
            assertNull(entry.serverPeakScore());
        }
        assertTrue(benchmark.find("local-1", List.of(10105006)).isEmpty());
        var other = player();
        assertThrows(ResponseStatusException.class, () -> advice.status(other.token(), owner.role(), "local-1"));
        assertThrows(ResponseStatusException.class, () -> advice.status(owner.token(), owner.role(), "local-2"));
    }

    @Test
    void onlyCommittedMainHeroesSetPeaksAndClearingKeepsHistory() {
        var owner = player();
        String hero = addHero(owner, 10105008);
        addHero(owner, 10105007);
        String assist = addHero(owner, 10105009);
        var save = new MainFormationCommandService.Save(UUID.randomUUID().toString(), 0L, 1,
                List.of(new Lineup.Slot(2, hero)));
        transaction.executeWithoutResult(tx -> {
            formations.save(owner.token(), save);
            assertTrue(benchmark.find("local-1", List.of(10105008)).isEmpty());
            tx.setRollbackOnly();
        });
        assertTrue(benchmark.find("local-1", List.of(10105008)).isEmpty());
        formations.save(owner.token(), save);
        var entry = advice.status(owner.token(), owner.role(), "local-1").heroes().getFirst();
        assertTrue(entry.hasServerPeak());
        assertEquals(entry.currentScore(), entry.serverPeakScore());
        lineups.save(owner.token(), new Lineup.Save(1L, List.of(new Lineup.Slot(9, assist))));
        assertTrue(advice.status(owner.token(), owner.role(), "local-1").heroes().isEmpty());
        lineups.save(owner.token(), new Lineup.Save(2L, List.of()));
        assertEquals(Map.of(10105008, entry.currentScore()), benchmark.find("local-1",
                List.of(10105008, 10105007, 10105009)));
    }

    @Test
    void replacesWholeRowOnlyOnGreaterTotalAndKeepsWorldsSeparate() {
        var first = Score.of(100, 200, 1, 2, 3, 4, 5);
        var higher = Score.of(200, 101, 5, 4, 3, 2, 1);
        benchmark.record(new Candidates("local-1", Map.of(100, first)));
        jdbc.update("UPDATE game_hero_advice_benchmark SET updated_at=1 WHERE template_id=100");
        benchmark.record(new Candidates("local-1", Map.of(100, Score.of(200, 100, 1, 2, 3, 4, 5))));
        benchmark.record(new Candidates("local-1", Map.of(100, Score.of(0, 0, 0, 0, 0, 0, 0))));
        assertEquals(1L, jdbc.queryForObject(
                "SELECT updated_at FROM game_hero_advice_benchmark WHERE template_id=100", Long.class));
        assertEquals(first, benchmark.find("local-1", List.of(100)).get(100));
        benchmark.record(new Candidates("local-2", Map.of(100, first)));
        benchmark.record(new Candidates("local-1", Map.of(100, higher)));
        assertEquals(higher, benchmark.find("local-1", List.of(100)).get(100));
        assertEquals(first, benchmark.find("local-2", List.of(100)).get(100));
    }

    @Test
    void concurrentFirstInsertAndUpdatesKeepOneConsistentRow() throws Exception {
        var barrier = new CyclicBarrier(6);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var jobs = IntStream.rangeClosed(1, 6).mapToObj(i -> pool.submit(() -> {
                barrier.await(5, TimeUnit.SECONDS);
                benchmark.record(new Candidates("local-1", Map.of(101, Score.of(10 * i, 6 - i, i, 0, 0, 0, 0))));
                return i;
            })).toList();
            for (var job : jobs) {
                job.get(10, TimeUnit.SECONDS);
            }
        }
        assertEquals(Map.of(101, Score.of(60, 0, 6, 0, 0, 0, 0)), benchmark.find("local-1", List.of(101)));
    }

    @Test
    void invalidBenchmarkCannotRollBackCommittedRoleChange() {
        var owner = player();
        transaction.executeWithoutResult(tx -> {
            jdbc.update("UPDATE game_role SET gold=1111 WHERE id=?", owner.role());
            events.publishEvent(new Candidates("local-1", Map.of(102, new Score(1, 0, 0, 0, 0, 0, 0, 0))));
        });
        assertEquals(1111L, jdbc.queryForObject("SELECT gold FROM game_role WHERE id=?", Long.class, owner.role()));
        assertTrue(benchmark.find("local-1", List.of(102)).isEmpty());
    }
}
