/** 双月卡发行区规则与到期邮件文案。启动时校验，周期与领取状态由月卡服务持久化。 */
package com.funsgamex.mxzg.commerce.monthcard;

import com.funsgamex.mxzg.reward.RewardGrantService;
import com.funsgamex.mxzg.reward.RewardGrantService.Reward;
import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.ObjectMapper;

@Component
class MonthCardRules {
    static final int DIAMOND_ID = 900002;
    static final long MAX_WIRE_INTEGER = 9_007_199_254_740_991L;
    private static final int CARD_COUNT = 2;

    private record Configuration(List<Card> cards) {}

    record Card(int cardType, long thresholdCredit, int durationDays, long dailyDiamonds,
                int titleLangId, int contentLangId) {}

    private final List<Card> cards;
    private final Map<Integer, String> mailTexts;

    /** 校验两种卡、钻石发放上限及实际可用的 V99 语言键，按卡种固定更新次序。 */
    MonthCardRules(ObjectMapper mapper, RewardGrantService grants,
                   @Value("${mxzg.commerce.month-card.rules-location:classpath:gameplay/month-card-rules.json}")
                   Resource resource) {
        var configured = read(mapper, resource);
        if (configured == null || configured.cards() == null || configured.cards().size() != CARD_COUNT) {
            throw new IllegalStateException("月卡规则必须配置两种卡");
        }
        var byType = new HashMap<Integer, Card>();
        var texts = readMailTexts(mapper);
        for (var card : configured.cards()) {
            if (card == null || card.cardType() < 1 || card.cardType() > CARD_COUNT
                    || byType.putIfAbsent(card.cardType(), card) != null
                    || card.thresholdCredit() <= 0 || card.thresholdCredit() > MAX_WIRE_INTEGER
                    || card.durationDays() <= 0 || card.dailyDiamonds() <= 0
                    || card.dailyDiamonds() > MAX_WIRE_INTEGER / card.durationDays()
                    || !texts.containsKey(card.titleLangId()) || !texts.containsKey(card.contentLangId())
                    || card.titleLangId() == card.contentLangId()
                    || texts.get(card.titleLangId()).length() > 96
                    || texts.get(card.contentLangId()).length() > 8192) {
                throw new IllegalStateException("月卡规则无效：" + card);
            }
            grants.requireSupportedPlan(List.of(new Reward(DIAMOND_ID, card.dailyDiamonds() * card.durationDays())));
        }
        cards = List.of(byType.get(1), byType.get(2));
        var fallback = new HashMap<Integer, String>();
        for (var card : cards) {
            fallback.put(card.titleLangId(), texts.get(card.titleLangId()));
            fallback.put(card.contentLangId(), texts.get(card.contentLangId()));
        }
        mailTexts = Map.copyOf(fallback);
    }

    List<Card> cards() {
        return cards;
    }

    Card card(int cardType) {
        return cardType >= 1 && cardType <= cards.size() ? cards.get(cardType - 1) : null;
    }

    String mailText(int key) {
        return mailTexts.get(key);
    }

    private static Configuration read(ObjectMapper mapper, Resource resource) {
        try (var input = resource.getInputStream()) {
            return mapper.rebuild().disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build()
                    .readerFor(Configuration.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .readValue(input);
        } catch (IOException error) {
            throw new IllegalStateException("月卡规则读取失败", error);
        }
    }

    /** 与客户端共用语言表，按 V99 系统邮件键读取无参数的原文。 */
    private static Map<Integer, String> readMailTexts(ObjectMapper mapper) {
        var result = new HashMap<Integer, String>();
        try (var input = MonthCardRules.class.getResourceAsStream("/gameplay/language.json")) {
            if (input == null) {
                throw new IllegalStateException("找不到月卡邮件语言表");
            }
            for (var row : mapper.readTree(input).path("rows")) {
                int key = row.path("key").asInt(0);
                String text = row.path("value").asString("");
                if (key >= 990_000_000 && key <= 990_999_999 && !text.isBlank()) {
                    result.put(key, text);
                }
            }
        } catch (IOException error) {
            throw new IllegalStateException("月卡邮件语言表读取失败", error);
        }
        return result;
    }
}
