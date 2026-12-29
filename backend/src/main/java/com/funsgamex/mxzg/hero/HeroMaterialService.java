/**
 * 多种消耗英雄的培养业务共用的卸装和删除步骤。
 * 配方与费用由调用者决定，角色锁、材料校验和事务由外层操作持有。
 */
package com.funsgamex.mxzg.hero;

import com.funsgamex.mxzg.inventory.InventoryService;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class HeroMaterialService {
    /** 按旧物品编号区分金币钱包、英雄经验和进阶石。 */
    private static final int GOLD_ITEM_ID = 900001;
    /** 普通升级投入的英雄经验物品。 */
    private static final int EXPERIENCE_ITEM_ID = 900101;
    /** 强化投入的进阶石物品。 */
    private static final int STONE_ITEM_ID = 900102;
    private final HeroGrowthRules growth;
    /** 普通装备返还到原角色普通库存。 */
    private final InventoryService inventory;
    private final HeroOccupancy occupancy;
    /** 读取素材英雄的独立穿戴关系。 */
    private final HeroEquipmentRepository equipment;
    /** 解销素材英雄的镶嵌宝石。 */
    private final HeroJewelService jewels;
    /** 解销素材英雄已戴神装。 */
    private final GodEquipmentRepository godEquipment;
    /** 解销素材英雄已戴圣器，保留原实例。 */
    private final HeroArtifactRepository artifacts;
    /** 清理普通穿戴关系以及已校验的英雄。 */
    private final JdbcTemplate jdbc;

    /** 使用现有装备、背包及角色数据库，不管理外层事务。 */
    public HeroMaterialService(InventoryService inventory, HeroEquipmentRepository equipment, HeroJewelService jewels,
                               GodEquipmentRepository godEquipment, HeroArtifactRepository artifacts, JdbcTemplate jdbc,
                               HeroOccupancy occupancy, HeroGrowthRules growth) {
        this.growth = growth;
        this.inventory = inventory;
        this.occupancy = occupancy;
        this.equipment = equipment;
        this.jewels = jewels;
        this.godEquipment = godEquipment;
        this.artifacts = artifacts;
        this.jdbc = jdbc;
    }

    /** 调用方已在角色锁内复核占用。穿戴物直接返包，成长资源交由外层统一发放。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<Integer, Long> consumeWithRefund(String roleId, List<HeroProfile> materials) {
        var refunds = growthRefund(materials);
        if (!remove(roleId, materials)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "DRAGON_HERO_UNAVAILABLE");
        }
        return refunds;
    }

    /** 升星和鉴定室保持相同的实际投入返还及物品排序。 */
    Map<Integer, Long> growthRefund(List<HeroProfile> materials) {
        Map<Integer, Long> refunds = new TreeMap<>();
        for (var material : materials) {
            collectRefund(material, refunds);
        }
        return refunds;
    }

    /** 从素材实际等级和进阶进度汇总成长返还，卸装与删除统一按批执行。 */
    private void collectRefund(HeroProfile material, Map<Integer, Long> refunds) {
        var levels = growth.costBetween(1, material.rawLevel());
        addRefund(refunds, GOLD_ITEM_ID, levels.gold());
        addRefund(refunds, EXPERIENCE_ITEM_ID, levels.experience());
        for (int stage = 0; stage < material.rawStage(); stage++) {
            var cost = growth.stageRequirement(stage);
            addRefund(refunds, GOLD_ITEM_ID, cost.gold());
            addRefund(refunds, STONE_ITEM_ID, cost.stone());
        }
    }

    /** 合并正数的实际成长投入，一级零阶素材不会产生零到账项。 */
    private static void addRefund(Map<Integer, Long> refunds, int itemId, long quantity) {
        if (quantity > 0) {
            refunds.merge(itemId, quantity, Math::addExact);
        }
    }

    /**
     * 先卸装并删除同角色未锁定素材，失败返回 false 时调用方回滚整个事务。
     * 英雄等级、强化费用如何返还由调用方的玩法规则处理。
     */
    public boolean remove(String roleId, List<HeroProfile> materials) {
        var ids = materials.stream().map(HeroProfile::id).toList();
        occupancy.requireMutable(roleId, ids);
        occupancy.requireOutsideCube(roleId, ids);
        for (var material : materials) {
            if (!removeOne(roleId, material)) {
                return false;
            }
        }
        return true;
    }

    /** 仅整批通过占用检查后才卸装，保留所有能返包的真实物品。 */
    private boolean removeOne(String roleId, HeroProfile material) {
        for (var slot : equipment.slots(roleId, material.id())) {
            if (slot.equipped()) {
                inventory.credit(roleId, slot.templateId(), 1);
            }
        }
        jdbc.update("DELETE FROM game_equipment WHERE role_id=? AND hero_id=?", roleId, material.id());
        jewels.releaseForConsumedHero(roleId, material.id());
        godEquipment.releaseHero(roleId, material.id());
        artifacts.releaseHero(roleId, material.id());
        return jdbc.update("DELETE FROM game_hero WHERE role_id=? AND id=? AND is_locked=FALSE",
                roleId, material.id()) == 1;
    }
}
