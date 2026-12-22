/** 庇护所配置与地图回归。使用本机隔离库的正式装配校验守军、权重、保底和配对。 */
package com.funsgamex.mxzg.shelter;

import static org.junit.jupiter.api.Assertions.*;

import com.funsgamex.mxzg.hero.HeroGrantService;
import com.funsgamex.mxzg.hero.HeroGrowthRules;
import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:shelter;MODE=MySQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.username=sa", "spring.datasource.password="
})
@ActiveProfiles("local")
class ShelterGridTest {
    @Autowired private ShelterGrid grid;
    @Autowired private ShelterRules rules;
    @Autowired private HeroGrowthRules growth;
    @Autowired private HeroGrantService heroes;
    @Autowired private RewardGrantService grants;
    @Autowired private ObjectMapper mapper;

    @Test
    void thousandGuardsMatchGrowthAndDifficulty() {
        var templates = new HashSet<Integer>();
        for (int floor = 1; floor <= 200; floor++) {
            for (int index = 1; index <= 5; index++) {
                var row = rules.guard(floor, index);
                templates.add(row.templateId());
                assertEquals((floor - 1) * 5 + index, row.idx());
                assertEquals(15000 + Math.max(0, floor - 100) * 1000, row.multiplier());
                assertEquals(30000 + (row.idx() - 1) * 500, row.power());
                assertTrue(heroes.initialStar(row.templateId()) > 0);
                assertTrue(growth.stats(row.templateId(), row.star(), row.level(), growth.npcStage(row.level())).hp() > 0);
            }
        }
        assertEquals(86, templates.size());
        assertThrows(IllegalArgumentException.class, () -> rules.guard(1, 6));
        assertThrows(IllegalArgumentException.class, () -> rules.guard(2, 0));
        assertNull(rules.killReward(6));
        assertEquals(200000, rules.killReward(30).rewards().getLast().quantity());
    }

    @Test
    void malformedConfigurationStopsStartup() throws IOException {
        String text = new ClassPathResource("gameplay/shelter-rules.json").getContentAsString(StandardCharsets.UTF_8);
        for (var change : List.of("\"roundDays\": 2", "\"multiplier\": 15000", "\"templateId\": 10304017",
                "\"weight\": 2300", "\"cost\": 60", "\"winTimes\": 30", "\"attr\": 102")) {
            String bad = text.replaceFirst(change, change.split(":")[0] + ": 0");
            assertNotEquals(text, bad);
            var source = new ByteArrayResource(bad.getBytes(StandardCharsets.UTF_8));
            assertThrows(RuntimeException.class, () -> new ShelterRules(mapper, heroes, growth, grants, source), change);
        }
    }

    @Test
    void freeBoxesCannotSwapIntoAnotherLegalCurrency() throws IOException {
        String text = new ClassPathResource("gameplay/shelter-rules.json").getContentAsString(StandardCharsets.UTF_8);
        String changed = text.replaceFirst("\"itemId\": 901401", "\"itemId\": 900002");
        assertNotEquals(text, changed);
        var source = new ByteArrayResource(changed.getBytes(StandardCharsets.UTF_8));
        assertThrows(IllegalStateException.class, () -> new ShelterRules(mapper, heroes, growth, grants, source));
    }

    @Test
    void overlappingLocksAndCenterRequireAllRelevantGuards() {
        assertEquals(List.of(22, 24, 42, 44, 33), List.of(1, 2, 3, 4, 5).stream()
                .map(ShelterGrid::bossPosition).toList());
        for (int i = 1; i <= 4; i++) {
            final int living = i;
            assertTrue(ShelterGrid.locked(3, 3, boss -> boss == living));
            assertEquals(i <= 2, ShelterGrid.locked(2, 3, boss -> boss == living));
            assertEquals(i == 1, ShelterGrid.locked(1, 1, boss -> boss == living));
        }
        assertFalse(ShelterGrid.locked(3, 3, boss -> boss == 5));
        assertFalse(ShelterGrid.locked(2, 3, boss -> false));
    }

    @Test
    void guaranteesPrecedeNormalPoolAndTravelBetweenFloors() {
        var misses = new HashMap<Integer, Integer>();
        misses.put(115, 79);
        var random = new Random(32);
        var first = grid.generate(1, misses, random);
        assertEquals(115, first.getFirst().eventId());
        assertEquals(new Reward(901603, 1), first.getFirst().reward());
        assertEquals(16, misses.size());
        var second = grid.generate(2, misses, random);
        assertEquals(List.of(11, 12, 13, 14, 15, 21, 23, 25, 31, 32, 34, 35, 41, 43, 45, 51, 52, 53, 54, 55),
                second.stream().map(cell -> cell.x() * 10 + cell.y()).toList());
        assertEquals(misses.get(104), misses.get(105), "钥匙与预占钥匙箱同次重置，预占格仍递增保底");
        assertFalse(second.getFirst().flipped());
        assertTrue(second.getFirst().flip(false).collect().collected());
    }

    @Test
    void guaranteedPotionWinsAtTheFirstCellOfTheNextFloor() {
        var misses = new HashMap<Integer, Integer>();
        misses.put(115, 59);
        var firstTicket = new Random(11) {
            @Override
            public int nextInt(int bound) {
                return 0;
            }
        };
        grid.generate(3, misses, firstTicket);
        assertEquals(79, misses.get(115));
        var lastTicket = new Random(21) {
            private boolean first = true;

            @Override
            public int nextInt(int bound) {
                if (first) {
                    assertTrue(bound < 10000, "本格应先抽保底池");
                    first = false;
                }
                return bound - 1;
            }
        };
        var next = grid.generate(4, misses, lastTicket);
        assertEquals(115, next.getFirst().eventId());
    }

    @Test
    void everyEventHasCorrectDropAndKeyBoxPartnerEvenWhenKeyIsLast() {
        var misses = new HashMap<Integer, Integer>();
        var random = new Random(20261221);
        var seen = new HashSet<Integer>();
        var attrs = new HashSet<Integer>();
        var boxDrops = new HashSet<Integer>();
        boolean last = false;
        for (int attempt = 0; attempt < 1000; attempt++) {
            int floor = 1 + attempt % 200;
            var cells = grid.generate(floor, misses, random);
            var counts = new HashMap<Integer, Integer>();
            for (var cell : cells) {
                int id = cell.eventId();
                seen.add(id);
                counts.merge(id, 1, Integer::sum);
                assertTrue(cell.gridType() >= 1 && cell.gridType() <= 3);
                switch (id) {
                    case 100, 108 -> assertNull(cell.reward());
                    case 101 -> assertEquals(new Reward(900001, 30000 + 500L * (floor - 1)), cell.reward());
                    case 102 -> assertEquals(new Reward(901501, 2), cell.reward());
                    case 103 -> assertEquals(901401, cell.reward().itemId());
                    case 104 -> assertEquals(new Reward(901601, 1), cell.reward());
                    case 105 -> {
                        assertEquals(2, cell.reward().quantity());
                        boxDrops.add(cell.reward().itemId());
                    }
                    case 106 -> {
                        attrs.add(cell.buffAttr());
                        assertEquals(50, cell.buffValue());
                    }
                    case 107 -> assertEquals(new Reward(901602, 1), cell.reward());
                    case 109 -> assertEquals(new Reward(901604, 1), cell.reward());
                    case 115 -> assertEquals(new Reward(901603, 1), cell.reward());
                    default -> assertTrue(Set.of(900701, 900001).contains(cell.reward().itemId()));
                }
            }
            assertEquals(counts.get(104), counts.get(105));
            assertEquals(misses.get(104), misses.get(105));
            for (var event : rules.config().events()) {
                assertTrue(counts.getOrDefault(event.eventId(), 0) <= event.limit());
            }
            if (cells.getLast().eventId() == 104) {
                last = true;
                assertTrue(cells.subList(0, 18).stream().anyMatch(cell -> cell.eventId() == 105));
            }
        }
        assertTrue(last);
        assertEquals(16, seen.size());
        assertEquals(Set.of(102, 201, 207, 270, 291, 202), attrs);
        assertEquals(Set.of(20005000, 20105000, 20205000, 20305000), boxDrops);
    }

    @Test
    void merchantTicketsUseFullPoolEachTime() {
        var counts = new HashMap<Integer, Integer>();
        for (int i = 0; i < 834; i++) {
            final int ticket = i;
            var offer = rules.drawOffer(new Random() {
                @Override
                public int nextInt(int bound) {
                    assertEquals(834, bound);
                    return ticket;
                }
            });
            counts.merge(offer.configId(), 1, Integer::sum);
        }
        assertEquals(22, counts.size());
        assertEquals(60, rules.offer(1).cost());
        for (var offer : rules.config().offers()) {
            assertEquals(offer.weight(), counts.get(offer.configId()));
            grants.requireSupportedPlan(List.of(offer.reward()));
        }
    }
}
