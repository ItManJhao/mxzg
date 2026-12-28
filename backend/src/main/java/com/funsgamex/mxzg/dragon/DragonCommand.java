/** 圣龙请求的不可变业务参数。英雄素材无序，圣物槽序有含义，操作名一并进入幂等指纹。 */
package com.funsgamex.mxzg.dragon;

import java.util.List;

public sealed interface DragonCommand {
    String operation();

    record Buy(int count) implements DragonCommand {
        public String operation() { return "dragon.shop.buy"; }
    }

    record Level(int expectedLevelIndex) implements DragonCommand {
        public String operation() { return "dragon.level.up"; }
    }

    record Room(int expectedRoomLevel, List<String> heroIds) implements DragonCommand {
        public Room {
            heroIds = heroIds.stream().sorted().toList();
        }
        public String operation() { return "dragon.room.upgrade"; }
    }

    record Start(int slot, int remainsId) implements DragonCommand {
        public String operation() { return "dragon.identify.start"; }
    }

    record Speed(int slot, int itemId, int count, boolean autoBuy, long expectedCostDiamonds) implements DragonCommand {
        public String operation() { return "dragon.identify.speed"; }
    }

    record Finish() implements DragonCommand {
        public String operation() { return "dragon.identify.finish"; }
    }

    record Equip(int slot, int relicId) implements DragonCommand {
        public String operation() { return "dragon.relic.equip"; }
    }

    record Swap(List<Integer> relicIds) implements DragonCommand {
        public Swap {
            relicIds = List.copyOf(relicIds);
        }
        public String operation() { return "dragon.relic.swap"; }
    }

    record Upgrade(int slot, int relicId) implements DragonCommand {
        public String operation() { return "dragon.relic.upgrade"; }
    }

    record Dismantle(int relicId, long count) implements DragonCommand {
        public String operation() { return "dragon.relic.dismantle"; }
    }
}
