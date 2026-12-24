/** 英雄评论的同源配置与正文治理。仅接受图鉴可收集模板，词库与聊天共用。 */
package com.funsgamex.mxzg.comment;

import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;

import com.funsgamex.mxzg.role.RoleNameRules;
import com.funsgamex.mxzg.role.RoleProfile;
import com.funsgamex.mxzg.world.WorldLevelService;
import java.io.IOException;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
final class HeroCommentRules {
    private final RoleNameRules words;
    private final WorldLevelService worlds;
    private final Set<Integer> templates;
    private final int readWorld;
    private final int writeWorld;
    private final int maxLength;
    final int readLevel;
    final int writeLevel;
    final int capacity;
    final int maxPosts;

    /** 直接读取随服务端打包的三张表，system 274–276 以导出键定位。 */
    HeroCommentRules(ObjectMapper mapper, RoleNameRules words, WorldLevelService worlds) {
        this.words = words;
        this.worlds = worlds;
        var system = rows(mapper, "system");
        capacity = parameter(system, "hero_comment_max_count");
        maxPosts = parameter(system, "hero_comment_count");
        maxLength = parameter(system, "hero_comment_context_length");
        if (maxLength > 100 || capacity > 100) {
            throw new IllegalStateException("英雄评论超出存储或协议预算");
        }
        var opening = rows(mapper, "opencondition");
        var read = gate(opening, "hero_comments");
        var write = gate(opening, "main_chat_cross_share");
        readLevel = positive(read, "condition_value");
        writeLevel = positive(write, "condition_value");
        readWorld = positive(read, "world_level");
        writeWorld = positive(write, "world_level");
        templates = rows(mapper, "herotype").valueStream()
                .filter(row -> row.path("kind").asInt() == 1)
                .map(row -> positive(row, "type")).collect(Collectors.toUnmodifiableSet());
        if (templates.isEmpty() || writeLevel < readLevel || writeWorld < readWorld) {
            throw new IllegalStateException("英雄评论模板或开放条件无效");
        }
    }

    /** 角色与世界均达标后只检查模板，无实例、会籍或分享记录前置条件。 */
    void require(RoleProfile role, int templateId, boolean writing) {
        int world = worlds.current(role.serverId()).level();
        if (role.level() < readLevel || world < readWorld) {
            throw rejected("HERO_COMMENT_READ_LOCKED");
        }
        if (writing && (role.level() < writeLevel || world < writeWorld)) {
            throw rejected("HERO_COMMENT_WRITE_LOCKED");
        }
        if (!templates.contains(templateId)) {
            throw rejected("HERO_COMMENT_TEMPLATE");
        }
    }

    /** 删除换行后拒绝敏感词。显示长度按码点累计，Latin-1 计一，其余计二。 */
    String normalize(String input) {
        String source = input == null ? "" : input.replace("\r", "").replace("\n", "");
        int start = 0;
        int end = source.length();
        while (start < end && whitespace(source.charAt(start))) {
            start++;
        }
        while (end > start && whitespace(source.charAt(end - 1))) {
            end--;
        }
        String value = source.substring(start, end);
        // 空格与零宽格式符不能单独充当正文，保留文字和 emoji 中的连接符。
        if (value.codePoints().allMatch(c -> Character.getType(c) == Character.FORMAT || whitespace(c))) {
            throw rejected("HERO_COMMENT_EMPTY");
        }
        if (words.containsBlocked(value)) {
            throw rejected("HERO_COMMENT_SENSITIVE");
        }
        if (value.codePoints().map(c -> c <= 0xff ? 1 : 2).sum() > maxLength) {
            throw rejected("HERO_COMMENT_TOO_LONG");
        }
        if (value.codePoints().anyMatch(c -> Character.isISOControl(c) || c == 0x2028 || c == 0x2029)) {
            throw rejected("HERO_COMMENT_INVALID");
        }
        return value;
    }

    private static boolean whitespace(int c) {
        return Character.isWhitespace(c) || Character.isSpaceChar(c) || c == '\ufeff';
    }

    private static int parameter(JsonNode rows, String name) {
        return positive(rows.valueStream().filter(row -> name.equals(row.path("key").asString()))
                .findFirst().orElseThrow(() -> new IllegalStateException("缺少评论参数 " + name)), "value");
    }

    private static JsonNode gate(JsonNode rows, String name) {
        return rows.valueStream().filter(row -> name.equals(row.path("atom").asString()))
                .filter(row -> row.path("condition_type").asInt() == 1)
                .findFirst().orElseThrow(() -> new IllegalStateException("缺少英雄评论等级条件 " + name));
    }

    private static int positive(JsonNode row, String key) {
        var field = row.path(key);
        if (!field.isIntegralNumber() || !field.canConvertToInt() || field.asInt() <= 0) {
            throw new IllegalStateException("英雄评论配置无效 " + key);
        }
        return field.asInt();
    }

    private static JsonNode rows(ObjectMapper mapper, String table) {
        try (var stream = HeroCommentRules.class.getResourceAsStream("/gameplay/" + table + ".json")) {
            if (stream == null) {
                throw new IllegalStateException("缺少英雄评论配置 " + table);
            }
            return mapper.readTree(stream).path("rows");
        } catch (IOException failure) {
            throw new IllegalStateException("英雄评论配置读取失败 " + table, failure);
        }
    }
}
