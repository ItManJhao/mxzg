/** 读取原 itemhero 固定星级配置，供奖励分发按 item.use_value 找到指定英雄和星级。 */
package com.funsgamex.mxzg.reward;

import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

final class FixedHeroCards {
    record Card(int templateId, int star) {}

    private FixedHeroCards() {}

    /** 装配时拒绝空表、无效数值或重复索引，物品表的引用由发奖分路校验。 */
    static Map<Integer, Card> load(ObjectMapper json) {
        try (var input = FixedHeroCards.class.getResourceAsStream("/gameplay/fixed-hero-cards.json")) {
            if (input == null) {
                throw new IllegalStateException("固定星级英雄卡配置缺失");
            }
            var rows = json.readTree(input).path("cards");
            if (!rows.isArray() || rows.isEmpty()) {
                throw new IllegalStateException("固定星级英雄卡配置为空");
            }
            var cards = new HashMap<Integer, Card>();
            for (var row : rows) {
                int key = positiveInt(row, "key");
                var card = new Card(positiveInt(row, "templateId"), positiveInt(row, "star"));
                if (cards.putIfAbsent(key, card) != null) {
                    throw new IllegalStateException("固定星级英雄卡索引重复：" + key);
                }
            }
            return Map.copyOf(cards);
        } catch (IOException error) {
            throw new IllegalStateException("读取固定星级英雄卡配置失败", error);
        }
    }

    private static int positiveInt(JsonNode row, String key) {
        var value = row.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() <= 0) {
            throw new IllegalStateException("固定星级英雄卡配置数值无效：" + key);
        }
        return value.asInt();
    }
}
