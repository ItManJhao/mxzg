/**
 * 祈福盘面、四叶草货架和冻结回执的持久化。增删改由业务入口持角色行锁执行。
 */
package com.funsgamex.mxzg.blessingpool;

import com.funsgamex.mxzg.blessingpool.BlessingPoolData.IReceipt;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ProductState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.ShopReceipt;
import com.funsgamex.mxzg.blessingpool.BlessingPoolData.SlotState;
import com.funsgamex.mxzg.blessingpool.BlessingPoolRules.PoolType;
import com.funsgamex.mxzg.reward.RewardReceiptPayloads;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
class BlessingPoolRepository {
    private static final TypeReference<List<SlotState>> SLOTS = new TypeReference<>() {};
    private static final TypeReference<List<Integer>> CLAIMED_IDS = new TypeReference<>() {};

    enum Operation { REFRESH, DRAW, LUCKY_CLAIM, SHOP_BUY, SHOP_REFRESH }
    record Command(String requestId, Operation operation, String arguments) {}
    record Actor(int level, int vipLevel) {}
    record Board(List<SlotState> slots, LocalDate resetDay, long nextFreeAt, long luckyValue,
                 List<Integer> claimedLuckyIds, long version) {}
    record Shelf(long version, LocalDate resetDay) {}

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final RewardReceiptPayloads payloads;

    BlessingPoolRepository(JdbcTemplate jdbc, ObjectMapper mapper, RewardReceiptPayloads payloads) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.payloads = payloads;
    }

    /** 准入等级与女神契约等级取当前已上锁角色的权威值。 */
    Actor actor(String roleId) {
        return jdbc.queryForObject("SELECT role_level,goddess_vip FROM game_role WHERE id=?",
                (row, index) -> new Actor(row.getInt(1), row.getInt(2)), roleId);
    }

    /** 读取已确定的奖品和领取记录，未初始化的池返回空。 */
    Board board(String roleId, PoolType type) {
        return jdbc.query("""
                SELECT board_json,reset_day,free_used,next_free_at,lucky_value,claimed_lucky_json,pool_version
                FROM game_blessing_pool WHERE role_id=? AND pool_type=?
                """, row -> row.next() ? new Board(mapper.readValue(row.getString(1), SLOTS),
                row.getObject(2, LocalDate.class), row.getBoolean(3) ? row.getLong(4) : 0, row.getLong(5),
                mapper.readValue(row.getString(6), CLAIMED_IDS), row.getLong(7)) : null, roleId, type.id);
    }

    /** 初始化、跨日或显式变更都在当前事务保存盘面和独立幸运账。 */
    void saveBoard(String roleId, PoolType type, Board board) {
        jdbc.update("""
                INSERT INTO game_blessing_pool(role_id,pool_type,board_json,reset_day,free_used,next_free_at,
                   lucky_value,claimed_lucky_json,pool_version) VALUES (?,?,?,?,?,?,?,?,?)
                ON DUPLICATE KEY UPDATE board_json=VALUES(board_json),reset_day=VALUES(reset_day),
                    free_used=VALUES(free_used),next_free_at=VALUES(next_free_at),lucky_value=VALUES(lucky_value),
                    claimed_lucky_json=VALUES(claimed_lucky_json),pool_version=VALUES(pool_version)
                """, roleId, type.id, mapper.writeValueAsString(board.slots()), board.resetDay(),
                board.nextFreeAt() > 0, board.nextFreeAt(), board.luckyValue(),
                mapper.writeValueAsString(board.claimedLuckyIds()), board.version());
    }

    Shelf shelf(String roleId) {
        return jdbc.query("SELECT shelf_version,reset_day FROM game_blessing_shop WHERE role_id=?",
                row -> row.next() ? new Shelf(row.getLong(1), row.getObject(2, LocalDate.class)) : null, roleId);
    }

    /** 保留格位顺序及当期报价，配置重载不改变当前货架价。 */
    List<ProductState> stock(String roleId) {
        return jdbc.query("""
                SELECT product_id,item_id,quantity,price,bought FROM game_blessing_shop_stock
                WHERE role_id=? ORDER BY slot_index
                """, (row, index) -> new ProductState(row.getInt(1), row.getInt(2), row.getLong(3),
                    row.getLong(4), row.getInt(5), 1), roleId);
    }

    /** 原子替换八格及限购状态，旧版本永远无法成交。 */
    void saveShelf(String roleId, Shelf shelf, List<ProductState> stock) {
        jdbc.update("""
                INSERT INTO game_blessing_shop(role_id,shelf_version,reset_day) VALUES (?,?,?)
                ON DUPLICATE KEY UPDATE shelf_version=VALUES(shelf_version),reset_day=VALUES(reset_day)
                """, roleId, shelf.version(), shelf.resetDay());
        jdbc.update("DELETE FROM game_blessing_shop_stock WHERE role_id=?", roleId);
        for (int slot = 0; slot < stock.size(); slot++) {
            var product = stock.get(slot);
            jdbc.update("""
                    INSERT INTO game_blessing_shop_stock(role_id,slot_index,product_id,item_id,quantity,price,bought)
                    VALUES (?,?,?,?,?,?,0)
                    """, roleId, slot + 1, product.productId(), product.itemId(), product.quantity(), product.price());
        }
    }

    /** 标记当期唯一成交，异常时触发整笔资产回滚。 */
    void buy(String roleId, int productId) {
        if (jdbc.update("UPDATE game_blessing_shop_stock SET bought=1 WHERE role_id=? AND product_id=? AND bought=0",
                roleId, productId) != 1) {
            throw new IllegalStateException("四叶草商品成交状态异常");
        }
    }

    /** 原请求参数和回执归属一致时直接恢复，无需读取当前盘面或货架。 */
    <T extends IReceipt> T replay(String roleId, Command command, Class<T> type) {
        return jdbc.query("""
                SELECT operation,arguments,asset_revision,result_json,result_hash
                FROM game_blessing_receipt WHERE role_id=? AND request_id=?
                """, row -> {
                    if (!row.next()) {
                        return null;
                    }
                    if (!command.operation().name().equals(row.getString(1))
                            || !command.arguments().equals(row.getString(2))) {
                        throw new ResponseStatusException(HttpStatus.CONFLICT, "BLESSING_REQUEST_CONFLICT");
                    }
                    var result = payloads.read(row.getString(4), row.getString(5), type);
                    if (result == null || !roleId.equals(result.roleId()) || !command.requestId().equals(result.requestId())
                            || row.getLong(3) != result.assetRevision()
                            || (result instanceof ShopReceipt receipt && !roleId.equals(receipt.state().roleId()))) {
                        throw new IllegalStateException("祈福历史回执归属或版本错误");
                    }
                    var notice = result.rewardNotice();
                    if (notice != null && (!roleId.equals(notice.roleId())
                            || !command.requestId().equals(notice.requestId())
                            || notice.assetRevision() != result.assetRevision())) {
                        throw new IllegalStateException("祈福历史奖励通知归属或版本错误");
                    }
                    return result;
                }, roleId, command.requestId());
    }

    /** 以原始凭据和快照版本冻结结果；摘要与角色事务一同提交。 */
    void saveReceipt(Command command, IReceipt result) {
        var frozen = payloads.freeze(result);
        jdbc.update("""
                INSERT INTO game_blessing_receipt(role_id,request_id,operation,arguments,asset_revision,result_json,result_hash)
                VALUES (?,?,?,?,?,?,?)
                """, result.roleId(), command.requestId(), command.operation().name(), command.arguments(),
                result.assetRevision(), frozen.json(), frozen.hash());
    }
}
