/** 长连接请求字段解析：保留严格类型、格式、整数范围与稳定拒绝码。 */
package com.funsgamex.mxzg.network;

import java.util.Set;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

public final class SocketFieldUtils {
    public static final String UUID_PATTERN = "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}";

    private SocketFieldUtils() {}

    /** 只允许对象包含规定字段；具体必填字段由对应读取函数验证。 */
    public static void fields(JsonNode value, Set<String> allowed) {
        if (value == null || !value.isObject()) throw rejected("INVALID_MESSAGE");
        for (String name : value.propertyNames()) if (!allowed.contains(name)) throw rejected("INVALID_MESSAGE");
    }

    /** 严格读取有格式限制的字符串，不把数值或布尔值隐式转成凭证。 */
    public static String text(JsonNode value, String key, String pattern) {
        JsonNode field = value.path(key);
        if (!field.isString() || field.asString().length() > 128 || !field.asString().matches(pattern)) throw rejected("INVALID_MESSAGE");
        return field.asString();
    }

    /** 返回稳定协议拒绝原因，HTTP 状态只用于适配现有异常类型。 */
    public static ResponseStatusException rejected(String code) {
        return new ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, code);
    }

    /** 校验请求中的正整数关卡、目标、格位或数量，拒绝超过领域整型的值。 */
    public static int operationIndex(JsonNode body, String key, String code) {
        var value = body.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 1) {
            throw rejected(code);
        }
        return value.asInt();
    }

    /** 校验版本或报价是两端均能精确表示的非负整数。 */
    public static long operationAmount(JsonNode body, String key, String code) {
        var value = body.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToLong()
                || value.asLong() < 0 || value.asLong() > 9_007_199_254_740_991L) {
            throw rejected(code);
        }
        return value.asLong();
    }
}
