/**
 * 英雄 WebSocket 请求入口，处理召唤、升级、进阶及其他养成，事务服务核对角色和材料归属。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.network.GameMessageHandler;
import com.funsgamex.mxzg.network.GameSocketContext;
import com.funsgamex.mxzg.network.SocketRejectedException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

import static com.funsgamex.mxzg.network.SocketFieldUtils.UUID_PATTERN;
import static com.funsgamex.mxzg.network.SocketFieldUtils.fields;
import static com.funsgamex.mxzg.network.SocketFieldUtils.operationAmount;
import static com.funsgamex.mxzg.network.SocketFieldUtils.rejected;
import static com.funsgamex.mxzg.network.SocketFieldUtils.text;

@Component
public final class HeroSocketHandler implements GameMessageHandler {
    private static final Set<String> PROTOCOLS = Set.of(
            "hero.summon", "hero.summon.normal", "hero.summon.first", "hero.summon.first.status",
            "heroAdvice.status", "hero.level.upgrade", "hero.level.upgrade.status", "hero.stage.advance", "hero.stage.advance.status",
            "hero.lock.set", "hero.equipment.change", "hero.star.upgrade", "hero.jewel.change",
            "hero.god-equipment.change", "hero.god-equipment.draw", "hero.artifact.change", "hero.god-equipment.shop.buy");

    private final HeroAdviceService advice;
    private final HeroSummonService heroSummons;
    private final HeroLevelService heroLevels;
    private final HeroLockService heroLocks;
    private final HeroEquipmentService heroEquipment;
    private final HeroStarService heroStars;
    private final HeroJewelService heroJewels;
    private final HeroGodEquipmentService heroGodEquipment;
    private final HeroArtifactService heroArtifacts;
    private final HeroGodEquipmentShopService godEquipmentShop;

    /** 注入本模块的事务及查询入口。 */
    public HeroSocketHandler(HeroAdviceService advice, HeroSummonService heroSummons, HeroLevelService heroLevels,
            HeroLockService heroLocks, HeroEquipmentService heroEquipment,
            HeroStarService heroStars, HeroJewelService heroJewels,
            HeroGodEquipmentService heroGodEquipment, HeroArtifactService heroArtifacts,
            HeroGodEquipmentShopService godEquipmentShop) {
        this.advice = advice;
        this.heroSummons = heroSummons;
        this.heroLevels = heroLevels;
        this.heroLocks = heroLocks;
        this.heroEquipment = heroEquipment;
        this.heroStars = heroStars;
        this.heroJewels = heroJewels;
        this.heroGodEquipment = heroGodEquipment;
        this.heroArtifacts = heroArtifacts;
        this.godEquipmentShop = godEquipmentShop;
    }

    @Override
    public Set<String> protocols() {
        return PROTOCOLS;
    }

    /** 按已登记协议处理当前鉴权角色的请求。 */
    @Override
    public Object handle(GameSocketContext context, String protocol, JsonNode body) {
        return switch (protocol) {
            case "heroAdvice.status" -> {
                fields(body, Set.of());
                yield advice.status(context.token(), context.roleId(), context.serverId());
            }
            case "hero.summon", "hero.summon.normal", "hero.summon.first", "hero.summon.first.status" ->
                    summon(context, body, protocol);
            case "hero.level.upgrade", "hero.level.upgrade.status" ->
                    heroLevel(context, body, protocol.equals("hero.level.upgrade"));
            case "hero.stage.advance", "hero.stage.advance.status" ->
                    heroStage(context, body, protocol.equals("hero.stage.advance"));
            case "hero.lock.set" -> setHeroLock(context, body);
            case "hero.equipment.change" -> changeEquipment(context, body);
            case "hero.star.upgrade", "hero.jewel.change", "hero.god-equipment.change",
                    "hero.god-equipment.draw", "hero.artifact.change", "hero.god-equipment.shop.buy" ->
                    heroGrowth(context, body, protocol);
            default -> throw rejected("UNKNOWN_MESSAGE");
        };
    }

    /** 读取统一召唤请求的池、次数和已确认钻石上限；旧单抽继续回放原回执。 */
    private Object summon(GameSocketContext context, JsonNode body, String name) {
        boolean general = name.equals("hero.summon");
        fields(body, general ? Set.of("requestId", "pool", "count", "maxDiamonds") : Set.of("requestId"));
        String requestId = body.path("requestId").asString();
        try {
            Object result = switch (name) {
                case "hero.summon" -> heroSummons.draw(context.token(), requestId,
                    HeroSummonRules.Pool.valueOf(body.path("pool").asString()),
                    body.path("count").asInt(), body.path("maxDiamonds").asLong(0L));
                case "hero.summon.normal" -> heroSummons.summon(context.token(), requestId);
                case "hero.summon.first" -> heroSummons.first(context.token(), requestId);
                default -> heroSummons.status(context.token(), requestId);
            };
            return result;
        } catch (HeroSummonService.Rejected error) {
            throw new SocketRejectedException(error.code(), error.getMessage(), false);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("SUMMON_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 只接收原 UUID、实例、前置等级及升级级数；库存和等级仍由统一快照提供。 */
    private Object heroLevel(GameSocketContext context, JsonNode body, boolean upgrade) {
        fields(body, upgrade ? Set.of("requestId", "heroId", "expectedLevel", "levels") : Set.of("requestId"));
        try {
            String requestId = body.path("requestId").asString();
            if (!upgrade) {
                return heroLevels.status(context.token(), requestId);
            }
            var expected = body.path("expectedLevel");
            var levels = body.path("levels");
            if (!expected.isIntegralNumber() || !expected.canConvertToInt()
                    || !levels.isIntegralNumber() || !levels.canConvertToInt()) {
                throw rejected("INVALID_UPGRADE_REQUEST");
            }
            var parameters = new HeroLevelService.Request(requestId, expected.asInt(), levels.asInt());
            return heroLevels.upgrade(context.token(), body.path("heroId").asString(), parameters);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("HERO_UPGRADE_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 进阶接收实例与预期阶级，恢复只按原 UUID 查询已提交收据。 */
    private Object heroStage(GameSocketContext context, JsonNode body, boolean advance) {
        fields(body, advance ? Set.of("requestId", "heroId", "expectedStage") : Set.of("requestId"));
        try {
            String requestId = body.path("requestId").asString();
            if (!advance) {
                return heroLevels.stageStatus(context.token(), requestId);
            }
            var expected = body.path("expectedStage");
            if (!expected.isIntegralNumber() || !expected.canConvertToInt()) {
                throw rejected("INVALID_HERO_STAGE_REQUEST");
            }
            var parameters = new HeroLevelService.StageRequest(requestId, body.path("heroId").asString(),
                    expected.asInt());
            return heroLevels.advanceStage(context.token(), parameters);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("HERO_UPGRADE_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 校验本次设值，成功回包确认原请求；当前英雄锁定状态随统一快照更新。 */
    private Object setHeroLock(GameSocketContext context, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "locked"));
        String requestId = text(body, "requestId", UUID_PATTERN);
        String heroId = text(body, "heroId", UUID_PATTERN);
        if (!body.path("locked").isBoolean()) {
            throw rejected("INVALID_HERO_LOCK_REQUEST");
        }
        try {
            return heroLocks.set(context.token(), requestId, heroId, body.path("locked").asBoolean());
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("HERO_LOCK_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 装备命令只接收当前选择，回包返回原因或成功回执；最新槽位仍使用统一快照。 */
    private Object changeEquipment(GameSocketContext context, JsonNode body) {
        HeroEquipmentService.Action action;
        try {
            action = HeroEquipmentService.Action.valueOf(body.path("action").asString());
        } catch (IllegalArgumentException error) {
            throw rejected("INVALID_EQUIPMENT_REQUEST");
        }
        fields(body, switch (action) {
            case EQUIP -> Set.of("requestId", "heroId", "action", "equipmentId");
            case UNEQUIP -> Set.of("requestId", "heroId", "action", "equipmentId", "slot", "expectedTemplateId");
            case EQUIP_ALL, UNEQUIP_ALL -> Set.of("requestId", "heroId", "action");
        });
        var parameters = new HeroEquipmentService.Request(body.path("requestId").asString(),
                body.path("heroId").asString(), action, body.path("equipmentId").asString(null),
                body.path("slot").asInt(), body.path("expectedTemplateId").asInt());
        try {
            return heroEquipment.change(context.token(), parameters);
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("HERO_EQUIPMENT_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 按养成协议交给对应事务；持久数据只通过原统一快照发布。 */
    private Object heroGrowth(GameSocketContext context, JsonNode body, String name) {
        try {
            Object receipt = switch (name) {
                case "hero.star.upgrade" -> upgradeHeroStar(context.token(), body);
                case "hero.jewel.change" -> changeHeroJewel(context.token(), body);
                case "hero.god-equipment.change" -> changeHeroGodEquipment(context.token(), body);
                case "hero.artifact.change" -> changeHeroArtifact(context.token(), body);
                case "hero.god-equipment.shop.buy" -> buyGodEquipment(context.token(), body);
                case "hero.god-equipment.draw" -> {
                    fields(body, Set.of("requestId", "count", "maxDiamonds"));
                    yield heroGodEquipment.draw(context.token(), new HeroGodEquipmentService.DrawRequest(
                            body.path("requestId").asString(), body.path("count").asInt(),
                            body.path("maxDiamonds").asLong()));
                }
                default -> throw rejected("INVALID_MESSAGE");
            };
            return receipt;
        } catch (PessimisticLockingFailureException
                | QueryTimeoutException error) {
            throw new SocketRejectedException("HERO_GROWTH_BUSY", "角色数据正忙，请稍后重试", true);
        }
    }

    /** 按配置行读取玩家选择的素材；资产归属、资格和替代价格统一由领域服务核查。 */
    private HeroStarService.Receipt upgradeHeroStar(String token, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "expectedStar", "materials"));
        var rows = body.path("materials");
        if (!rows.isArray() || rows.size() > 12) {
            throw rejected("INVALID_HERO_STAR_REQUEST");
        }
        var materials = new ArrayList<HeroStarService.Materials>();
        for (var row : rows) {
            fields(row, Set.of("row", "heroIds", "useReplacement"));
            var ids = row.path("heroIds");
            if (!ids.isArray() || ids.size() > 30) {
                throw rejected("INVALID_HERO_STAR_REQUEST");
            }
            var heroes = new ArrayList<String>();
            for (var id : ids) {
                heroes.add(id.asString());
            }
            materials.add(new HeroStarService.Materials(row.path("row").asInt(), heroes,
                    row.path("useReplacement").asBoolean()));
        }
        return heroStars.upgrade(token, new HeroStarService.Request(body.path("requestId").asString(),
                body.path("heroId").asString(), body.path("expectedStar").asInt(), materials));
    }

    /** 解析宝石操作，一键合成可绑定玩家已确认的持久资产版本。 */
    private HeroJewelService.Receipt changeHeroJewel(String token, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "action", "itemId", "slot", "expectedItemId", "count",
                "expectedRevision"));
        HeroJewelService.Action action;
        try {
            action = HeroJewelService.Action.valueOf(body.path("action").asString());
        } catch (IllegalArgumentException error) {
            throw rejected("INVALID_HERO_JEWEL_REQUEST");
        }
        Long expectedRevision = body.has("expectedRevision")
                ? operationAmount(body, "expectedRevision", "INVALID_HERO_JEWEL_REQUEST") : null;
        return heroJewels.change(token, new HeroJewelService.Request(body.path("requestId").asString(),
                body.path("heroId").asString(null), action, body.path("itemId").asInt(), body.path("slot").asInt(),
                body.path("expectedItemId").asInt(), body.path("count").asInt(), expectedRevision));
    }

    /** 神装穿脱使用实例字符串和期望槽内实例，禁止以配置号替代实例。 */
    private HeroGodEquipmentService.Receipt changeHeroGodEquipment(String token, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "slot", "action", "instanceId", "expectedInstanceId"));
        HeroGodEquipmentService.Action action;
        try {
            action = HeroGodEquipmentService.Action.valueOf(body.path("action").asString());
        } catch (IllegalArgumentException error) {
            throw rejected("INVALID_GOD_EQUIPMENT_REQUEST");
        }
        return heroGodEquipment.change(token, new HeroGodEquipmentService.Request(body.path("requestId").asString(),
                body.path("heroId").asString(), body.path("slot").asInt(), action,
                body.path("instanceId").asString(null), body.path("expectedInstanceId").asString(null)));
    }

    /** 圣器操作只读取玩家选择的实例，槽位归属和所有消耗由服务端复核。 */
    private HeroArtifactService.Receipt changeHeroArtifact(String token, JsonNode body) {
        fields(body, Set.of("requestId", "heroId", "slot", "action", "instanceId", "expectedInstanceId",
                "targetTemplateId", "materialInstanceIds", "materialHeroIds", "replacementItemIds"));
        HeroArtifactService.Action action;
        try {
            action = HeroArtifactService.Action.valueOf(body.path("action").asString());
        } catch (IllegalArgumentException error) {
            throw rejected("INVALID_HERO_ARTIFACT_REQUEST");
        }
        var artifactIds = artifactMaterialIds(body.path("materialInstanceIds"));
        var heroIds = artifactMaterialIds(body.path("materialHeroIds"));
        var replacement = body.path("replacementItemIds");
        if (!replacement.isArray() || replacement.size() > 12) {
            throw rejected("INVALID_HERO_ARTIFACT_REQUEST");
        }
        var replacementIds = new ArrayList<Integer>();
        for (var id : replacement) {
            if (id.asInt() <= 0) {
                throw rejected("INVALID_HERO_ARTIFACT_REQUEST");
            }
            replacementIds.add(id.asInt());
        }
        return heroArtifacts.change(token, new HeroArtifactService.Request(text(body, "requestId", UUID_PATTERN),
                text(body, "heroId", UUID_PATTERN), body.path("slot").asInt(), action,
                body.path("instanceId").asString(null), body.path("expectedInstanceId").asString(null),
                body.path("targetTemplateId").asInt(), artifactIds, heroIds, replacementIds));
    }

    /** 拒绝形状不正确或过大的圣器素材选择，不接受配置号替代实例 ID。 */
    private List<String> artifactMaterialIds(JsonNode values) {
        if (!values.isArray() || values.size() > 12) {
            throw rejected("INVALID_HERO_ARTIFACT_REQUEST");
        }
        var ids = new ArrayList<String>();
        for (var value : values) {
            var id = value.asString();
            if (!id.matches(UUID_PATTERN)) {
                throw rejected("INVALID_HERO_ARTIFACT_REQUEST");
            }
            ids.add(id);
        }
        return ids;
    }

    /** 购买只传商品、数量和已见日周期，价格和开服条件在交易内读取。 */
    private HeroGodEquipmentShopService.Receipt buyGodEquipment(String token, JsonNode body) {
        fields(body, Set.of("requestId", "productId", "count", "resetAt"));
        return godEquipmentShop.buy(token, new HeroGodEquipmentShopService.BuyRequest(
                text(body, "requestId", UUID_PATTERN), body.path("productId").asInt(),
                body.path("count").asInt(), body.path("resetAt").asLong()));
    }
}
