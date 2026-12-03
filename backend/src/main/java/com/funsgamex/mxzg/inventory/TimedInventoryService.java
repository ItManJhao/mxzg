/** 期限道具数据基础：逐件保存实例，按旧自然日规则计算期限，读取时回收过期记录。尚不开放发放业务协议。 */
package com.funsgamex.mxzg.inventory;
import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import com.funsgamex.mxzg.network.AssetSyncService;
import com.funsgamex.mxzg.time.GameClock;
@Service
public class TimedInventoryService {
    /** 单件期限物品，ID 全程使用字符串；两个时间均为 Unix 秒。 */
    public record Item(String instanceId, int itemId, long activeAtSeconds, long expiresAtSeconds) {}
    /** 当前有效实例及生成列表时的服务器时刻，客户端不能自行延长期限。 */
    public record State(List<Item> items, long serverTimeSeconds) {}
    /** 唯一持久化入口，不维护内存库存副本。 */
    private final JdbcTemplate jdbc;
    /** 事务内记录版本，提交后同步，回滚不推送。 */
    private final AssetSyncService sync;
    /** 原策划期限规则，拒绝调用方自行指定效果和时长。 */
    private final TimedItemRules rules;
    private final GameClock clock;
    /** 注入共享数据库、资产提交出口和可信期限规则。 */
    public TimedInventoryService(JdbcTemplate jdbc, AssetSyncService sync, TimedItemRules rules, GameClock clock) {
        this.jdbc = jdbc;
        this.sync = sync;
        this.rules = rules;
        this.clock = clock;
    }

    /** 按区服自然日计有效天数，到最后一个有效日的最后一秒。 */
    public long expiration(long activeAtSeconds, int validDays) {
        if(activeAtSeconds<0 || validDays<=0) throw new IllegalArgumentException("期限参数无效");
        var zone = clock.zone();
        return Instant.ofEpochSecond(activeAtSeconds).atZone(zone).toLocalDate().plusDays(validDays)
                .atStartOfDay(zone).toEpochSecond() - 1;
    }
    /** 调用方须持有角色锁与事务，仅提供期限配置 ID；效果类型和天数由服务端查表；每次只写一件，不合并同配置实例。 */
    public Item grantOne(String roleId, int itemId, long nowSeconds) {
        sync.requireTransaction();
        var rule=rules.require(itemId);
        Item item=new Item(UUID.randomUUID().toString(),itemId,nowSeconds,expiration(nowSeconds,rule.validDays()));
        jdbc.update("INSERT INTO game_timed_inventory(instance_id,role_id,item_id,effect_type,active_at_seconds,expires_at_seconds) VALUES (?,?,?,?,?,?)",
            item.instanceId(),roleId,itemId,rule.effectType(),nowSeconds,item.expiresAtSeconds());
        sync.changed(roleId); return item;
    }
    /** 角色锁事务内按服务器秒回收 expires<=now 的记录，再读取有效列表；过期删除同样递增版本。 */
    public State current(String roleId, long nowSeconds) {
        sync.requireTransaction();
        if(nowSeconds<0) throw new IllegalArgumentException("服务器时刻无效");
        if(jdbc.update("DELETE FROM game_timed_inventory WHERE role_id=? AND expires_at_seconds<=?",roleId,nowSeconds)>0) sync.changed(roleId);
        List<Item> items=jdbc.query("SELECT instance_id,item_id,active_at_seconds,expires_at_seconds FROM game_timed_inventory WHERE role_id=? ORDER BY instance_id",
            (row,index)->new Item(row.getString(1),row.getInt(2),row.getLong(3),row.getLong(4)),roleId);
        return new State(List.copyOf(items),nowSeconds);
    }
}
