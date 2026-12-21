/**
 * 英雄殿堂只读规则。启动时校验同源导出、发奖能力与永久头像框激活消耗。
 * 升星和领取服务按榜号、名次取值，玩家名次与领取状态由数据库保存。
 */
package com.funsgamex.mxzg.heropalace;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import com.funsgamex.mxzg.role.RoleDecorationRules;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class HeroPalaceRules {
    public static final int PALACE_COUNT = 6;
    public static final int RANK_COUNT = 3;
    public static final int REQUIRED_STAR = 10;
    public static final int ALL_HERO_COUNT = 6;

    private record Palace(int noticeId, List<Reward> rewards) {}

    private final int requiredLevel;
    private final Reward worshipReward;
    private final List<Palace> palaces;

    /** 启动时预检全部六榜，配置不完整或奖励无法兑换时拒绝装配。 */
    @Autowired
    public HeroPalaceRules(ObjectMapper mapper, RewardGrantService grants, RoleDecorationRules decorations) {
        this(mapper, grants, decorations, new ClassPathResource("gameplay/hero-palace-rules.json"));
    }

    HeroPalaceRules(ObjectMapper mapper, RewardGrantService grants, RoleDecorationRules decorations, Resource source) {
        JsonNode root;
        try (var input = source.getInputStream()) {
            root = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY).readTree(input);
        } catch (IOException failure) {
            throw new IllegalStateException("无法读取英雄殿堂规则", failure);
        }
        requiredLevel = require(root, "requiredLevel", 20);
        worshipReward = reward(root.path("worshipReward"), 900001, 30_000);
        var rows = root.path("palaces");
        if (!rows.isArray() || rows.size() != PALACE_COUNT) {
            throw new IllegalStateException("英雄殿堂必须包含六榜");
        }
        var boards = new ArrayList<Palace>();
        var items = new ArrayList<Integer>();
        items.add(worshipReward.itemId());
        for (int type = 1; type <= PALACE_COUNT; type++) {
            Palace board = palace(rows.get(type - 1), type, decorations);
            boards.add(board);
            for (var ticket : board.rewards()) {
                items.add(ticket.itemId());
            }
        }
        grants.requireSupported(items);
        palaces = List.copyOf(boards);
    }

    public int requiredLevel() {
        return requiredLevel;
    }

    public Reward worshipReward() {
        return worshipReward;
    }

    /** 每榜三档共用一个上榜公告。 */
    public int noticeId(int palaceType) {
        return board(palaceType).noticeId();
    }

    /** 只接受原服榜单中从 1 开始的名次，返回框券，不直接激活头像框。 */
    public Reward reward(int palaceType, int rankNo) {
        if (rankNo < 1 || rankNo > RANK_COUNT) {
            throw new IllegalArgumentException("英雄殿堂名次无效：" + rankNo);
        }
        return board(palaceType).rewards().get(rankNo - 1);
    }

    private Palace board(int palaceType) {
        if (palaceType < 1 || palaceType > PALACE_COUNT) {
            throw new IllegalArgumentException("英雄殿堂榜号无效：" + palaceType);
        }
        return palaces.get(palaceType - 1);
    }

    /** 按源表顺序核对连续榜号、公告和框券，重复、错位和缺档都不能通过。 */
    private static Palace palace(JsonNode row, int type, RoleDecorationRules decorations) {
        require(row, "palaceType", type);
        require(row, "element", type == PALACE_COUNT ? 0 : type);
        require(row, "requiredStar", REQUIRED_STAR);
        require(row, "heroCount", type == PALACE_COUNT ? ALL_HERO_COUNT : 1);
        int notice = require(row, "noticeId", 180 + type);
        var ranks = row.path("rewards");
        if (!ranks.isArray() || ranks.size() != RANK_COUNT) {
            throw new IllegalStateException("英雄殿堂名次配置不完整：" + type);
        }
        var rewards = new ArrayList<Reward>();
        for (int rank = 1; rank <= RANK_COUNT; rank++) {
            var tier = ranks.get(rank - 1);
            require(tier, "rankNo", rank);
            int borderId = 14 + (type - 1) * RANK_COUNT + rank - 1;
            Reward ticket = reward(tier, 1_005_000 + borderId, 1);
            decorations.requirePermanentBorderTicket(borderId, ticket.itemId());
            rewards.add(ticket);
        }
        return new Palace(notice, List.copyOf(rewards));
    }

    private static Reward reward(JsonNode row, int itemId, int quantity) {
        return new Reward(require(row, "itemId", itemId), require(row, "quantity", quantity));
    }

    /** 要求源值就是整数，禁止空值、数字字符串或小数隐式转型。 */
    private static int require(JsonNode row, String key, int expected) {
        var value = row.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() != expected) {
            throw new IllegalStateException("英雄殿堂规则 " + key + " 应为 " + expected + "，实际为 " + value);
        }
        return value.asInt();
    }
}
