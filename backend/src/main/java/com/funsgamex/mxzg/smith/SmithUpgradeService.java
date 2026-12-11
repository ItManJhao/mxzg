/** 精灵合成与神装升星的角色事务入口，负责身份、幂等、任务事实与统一资产交付。 */
package com.funsgamex.mxzg.smith;

import static com.funsgamex.mxzg.smith.SmithUpgradeReceipts.Operation.GOD_EQUIP_UPGRADE;
import static com.funsgamex.mxzg.smith.SmithUpgradeReceipts.Operation.SPIRIT_COMBINE;

import com.funsgamex.mxzg.auth.SessionService;
import com.funsgamex.mxzg.hero.GodEquipmentRepository;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService;
import com.funsgamex.mxzg.hero.HeroGodEquipmentService.AffixRef;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.network.SocketRejectedException;
import com.funsgamex.mxzg.quest.QuestMetric;
import com.funsgamex.mxzg.quest.QuestProgressEvent;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import com.funsgamex.mxzg.role.RoleRepository;
import com.funsgamex.mxzg.spirit.SpiritInventoryService;
import java.util.HashSet;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SmithUpgradeService {
    static final int GOD_MATERIALS = 3;
    static final int MAX_GOD_INHERITANCES = 2;
    private static final int GOLD = 900001;

    interface Receipt {
        String requestId();
        String roleId();
        long assetRevision();
    }

    public record ItemAmount(int itemId, long quantity) {}

    public record SpiritReceipt(String requestId, String roleId, long assetRevision,
                                SpiritInventoryService.Item result, List<ItemAmount> spent,
                                List<ItemAmount> refunded) implements Receipt {
        public SpiritReceipt {
            spent = List.copyOf(spent);
            refunded = List.copyOf(refunded);
        }
    }

    public record GodEquipmentReceipt(String requestId, String roleId, long assetRevision,
                                      GodEquipmentRepository.Item result, List<ItemAmount> spent) implements Receipt {
        public GodEquipmentReceipt {
            spent = List.copyOf(spent);
        }
    }

    private final SessionService sessions;
    private final RoleRepository roles;
    private final SpiritInventoryService spirits;
    private final HeroGodEquipmentService godEquipment;
    private final SmithUpgradeReceipts receipts;
    private final AssetSyncService assets;
    private final ApplicationEventPublisher events;

    SmithUpgradeService(SessionService sessions, RoleRepository roles, SpiritInventoryService spirits,
                        HeroGodEquipmentService godEquipment, SmithUpgradeReceipts receipts,
                        AssetSyncService assets, ApplicationEventPublisher events) {
        this.sessions = sessions;
        this.roles = roles;
        this.spirits = spirits;
        this.godEquipment = godEquipment;
        this.receipts = receipts;
        this.assets = assets;
        this.events = events;
    }

    /** 合成锁定当前角色，首次成功时只计一次精灵合成成就。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public SpiritReceipt combineSpirit(String token, String requestId, String baseId, List<String> materialIds,
                                       int expectedBaseItemId) {
        String roleId = lockRole(token);
        var materials = normalize(materialIds, 1, SpiritInventoryService.MAX_COMBINE_MATERIALS);
        if (!validId(requestId) || !validId(baseId) || materials.contains(baseId) || expectedBaseItemId < 1) {
            throw invalidRequest();
        }
        String fingerprint = receipts.fingerprint(List.of(baseId, expectedBaseItemId, materials));
        var previous = receipts.replay(roleId, requestId, SPIRIT_COMBINE, fingerprint, SpiritReceipt.class);
        if (previous != null) {
            return previous;
        }
        if (roles.findById(roleId).orElseThrow().level() < SmithRules.REQUIRED_LEVEL) {
            throw new SocketRejectedException("SMITH_LOCKED", "铁匠铺尚未开放", false);
        }
        var result = spirits.combine(roleId, baseId, materials, expectedBaseItemId);
        events.publishEvent(new QuestProgressEvent(roleId, QuestMetric.COMBINE_RUNE, 0, 1));
        assets.changed(roleId);
        List<ItemAmount> refunded = result.refundQuantity() > 0
                ? List.of(new ItemAmount(result.refundItemId(), result.refundQuantity())) : List.of();
        var receipt = new SpiritReceipt(requestId, roleId, roles.revision(roleId), result.result(),
                List.of(new ItemAmount(GOLD, result.goldCost())), refunded);
        receipts.save(SPIRIT_COMBINE, fingerprint, receipt);
        return receipt;
    }

    /** 升星按所选顺序保存词条，同时让无序材料 ID 的重排可回放同一命令。 */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public GodEquipmentReceipt upgradeGodEquipment(String token, String requestId, List<String> materialIds,
                                                    List<AffixRef> inheritances) {
        String roleId = lockRole(token);
        var materials = normalize(materialIds, GOD_MATERIALS, GOD_MATERIALS);
        if (!validId(requestId) || inheritances == null || inheritances.size() > MAX_GOD_INHERITANCES) {
            throw invalidRequest();
        }
        for (var inheritance : inheritances) {
            if (inheritance == null || !validId(inheritance.sourceInstanceId()) || inheritance.position() < 1) {
                throw invalidRequest();
            }
        }
        var selections = List.copyOf(inheritances);
        String fingerprint = receipts.fingerprint(List.of(materials, selections));
        var previous = receipts.replay(roleId, requestId, GOD_EQUIP_UPGRADE, fingerprint, GodEquipmentReceipt.class);
        if (previous != null) {
            return previous;
        }
        var result = godEquipment.upgrade(roleId, materials, selections);
        assets.changed(roleId);
        var spent = result.spent().stream().map(cost -> new ItemAmount(cost.itemId(), cost.quantity())).toList();
        var receipt = new GodEquipmentReceipt(requestId, roleId, roles.revision(roleId), result.result(), spent);
        receipts.save(GOD_EQUIP_UPGRADE, fingerprint, receipt);
        return receipt;
    }

    /** 与既有资产服务共用角色行锁，等待后重新核对会话。 */
    private String lockRole(String token) {
        String roleId = sessions.requireRole(token);
        roles.lock(roleId);
        if (!roleId.equals(sessions.requireRole(token))) {
            throw new SocketRejectedException("UNAUTHENTICATED", "登录状态已变化", false);
        }
        return roleId;
    }

    /** 校验唯一的持久实例并给查询和指纹使用稳定顺序。 */
    private static List<String> normalize(List<String> ids, int minimum, int maximum) {
        if (ids == null || ids.size() < minimum || ids.size() > maximum) {
            throw invalidRequest();
        }
        var seen = new HashSet<String>();
        for (var id : ids) {
            if (!validId(id) || !seen.add(id)) {
                throw invalidRequest();
            }
        }
        return seen.stream().sorted().toList();
    }

    private static boolean validId(String id) {
        return RewardReceiptPayloads.validId(id);
    }

    private static SocketRejectedException invalidRequest() {
        return new SocketRejectedException("INVALID_SMITH_UPGRADE_REQUEST", "无效的铁匠铺升阶请求", false);
    }
}
