/** 酒馆派遣 SQL 与回执序列化。所有调用由酒馆服务在当前角色锁事务内发起。 */
package com.funsgamex.mxzg.tavern;

import com.funsgamex.mxzg.tavern.TavernDispatchRules.TaskRule;
import com.funsgamex.mxzg.tavern.TavernDispatchService.Board;
import com.funsgamex.mxzg.tavern.TavernDispatchService.Command;
import com.funsgamex.mxzg.tavern.TavernDispatchService.Dispatch;
import com.funsgamex.mxzg.tavern.TavernDispatchService.Receipt;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
class TavernDispatchRepository {
    /** 保留策划 ID 与整型计数类型，不会退化成字符串键。 */
    private static final TypeReference<Map<Integer, Integer>> COUNTERS = new TypeReference<>() {};
    /** 本次派遣角色的已选英雄实例集合。 */
    private static final TypeReference<List<String>> HERO_IDS = new TypeReference<>() {};

    /** 透过调用方同一事务连接读取和写入酒馆表。 */
    private final JdbcTemplate jdbc;
    /** 数据库持久化 JSON，用于回执与内部列表，网络交付统一由 Protobuf 处理。 */
    private final ObjectMapper mapper;

    /** 由 Spring 装配唯一 JDBC 与应用序列化器。 */
    TavernDispatchRepository(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    /** 返回当前货架的重置点和刷新历史。尚未打开过酒馆时返回 null。 */
    Board board(String role) {
        return jdbc.query("""
            SELECT reset_at,refresh_count,refresh_history,daily_special_history,
                   advanced_privilege_guaranteed,luxury_privilege_guaranteed
              FROM game_tavern_board WHERE role_id=?
            """, (row, index) -> new Board(row.getLong(1), row.getInt(2),
                Map.copyOf(mapper.readValue(row.getString(3), COUNTERS)),
                Map.copyOf(mapper.readValue(row.getString(4), COUNTERS)), row.getBoolean(5), row.getBoolean(6)), role)
                .stream().findFirst().orElse(null);
    }

    /** 角色首次打开酒馆时创建根记录，再由同一事务插入种子任务。 */
    void createBoard(String role, Board board) {
        requireWrite(jdbc.update("""
            INSERT INTO game_tavern_board(role_id,reset_at,refresh_count,refresh_history,daily_special_history,
                                          advanced_privilege_guaranteed,luxury_privilege_guaranteed)
            VALUES (?,?,?,?,?,?,?)
            """, role, board.resetAt(), board.refreshCount(), mapper.writeValueAsString(board.history()),
                mapper.writeValueAsString(board.daily()), board.advancedPrivilegeGuaranteed(),
                board.luxuryPrivilegeGuaranteed()));
    }

    /** 刷新货架与同日计数、抽取历史和触发标记在同一角色事务保存。 */
    void updateBoard(String role, Board board) {
        requireWrite(jdbc.update("""
            UPDATE game_tavern_board SET reset_at=?,refresh_count=?,refresh_history=?,daily_special_history=?,
                                         advanced_privilege_guaranteed=?,luxury_privilege_guaranteed=?
                WHERE role_id=?
            """, board.resetAt(), board.refreshCount(), mapper.writeValueAsString(board.history()),
                mapper.writeValueAsString(board.daily()), board.advancedPrivilegeGuaranteed(),
                board.luxuryPrivilegeGuaranteed(), role));
    }

    /** 按保存的顺序载入角色任务，只有结束秒已设置的任务才有占用中的英雄。 */
    List<Dispatch> tasks(String role) {
        return jdbc.query("""
            SELECT task_id,config_id,task_order,ends_at,hero_ids FROM game_tavern_dispatch
                WHERE role_id=? ORDER BY task_order,task_id
            """, (row, index) -> new Dispatch(row.getString(1), row.getInt(2), row.getInt(3), row.getLong(4),
                List.copyOf(mapper.readValue(row.getString(5), HERO_IDS))), role);
    }

    /** 将一批新任务追加到仍然存在的派遣之后，持久 UUID 由服务端创建。 */
    void addOffers(String role, List<TaskRule> tasks) {
        int order = jdbc.queryForObject("SELECT COALESCE(MAX(task_order),0) FROM game_tavern_dispatch WHERE role_id=?",
                Integer.class, role);
        for (var task : tasks) {
            order = Math.incrementExact(order);
            requireWrite(jdbc.update("""
                INSERT INTO game_tavern_dispatch(role_id,task_id,config_id,task_order,ends_at,hero_ids)
                VALUES (?,?,?,?,0,'[]')
                """, role, UUID.randomUUID().toString(), task.id(), order));
        }
    }

    /** 刷新只移除仍未派遣的旧报价，进行中和已完成待领取的任务一律保留。 */
    void removeOffers(String role) {
        jdbc.update("DELETE FROM game_tavern_dispatch WHERE role_id=? AND ends_at=0", role);
    }

    /** 任务从报价切换为进行中，保存实际的到期秒与已占用英雄。 */
    void assign(String role, String id, long endsAt, List<String> heroIds) {
        requireWrite(jdbc.update("""
            UPDATE game_tavern_dispatch SET ends_at=?,hero_ids=?
              WHERE role_id=? AND task_id=? AND ends_at=0
            """, endsAt, encodeHeroes(heroIds), role, id));
    }

    /** 领取成功后移除任务。实际收据及派遣计数仍保留。 */
    void remove(String role, String id) {
        requireWrite(jdbc.update("DELETE FROM game_tavern_dispatch WHERE role_id=? AND task_id=?", role, id));
    }

    /** 将已规范排序的英雄实例列表转换为确定参数文本。 */
    String encodeHeroes(List<String> heroIds) {
        return mapper.writeValueAsString(heroIds);
    }

    /** 相同原命令返回不可变回执，已用请求号变更目标或成本报价时拒绝。 */
    Receipt replay(String role, Command command) {
        return jdbc.query("""
            SELECT operation,task_id,arguments,settlement
              FROM game_tavern_dispatch_receipt WHERE role_id=? AND request_id=?
            """, (row, index) -> {
                if (!command.operation().equals(row.getString(1))
                        || !command.taskId().equals(row.getString(2))
                        || !command.arguments().equals(row.getString(3))) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "TAVERN_REQUEST_CONFLICT");
                }
                return mapper.readValue(row.getString(4), Receipt.class);
            }, role, command.requestId()).stream().findFirst().orElse(null);
    }

    /** 同次写入实际派遣星级与冻结回执，使契约读事实且重试不重新发奖。 */
    void saveReceipt(String role, Command command, int stars, Receipt receipt) {
        requireWrite(jdbc.update("""
            INSERT INTO game_tavern_dispatch_receipt(role_id,request_id,operation,task_id,task_stars,arguments,settlement)
            VALUES (?,?,?,?,?,?,?)
            """, role, command.requestId(), command.operation(), command.taskId(), stars,
                command.arguments(), mapper.writeValueAsString(receipt)));
    }

    /** 预期唯一行写入失败时回滚整笔业务事务。 */
    private static void requireWrite(int rows) {
        if (rows != 1) {
            throw new IllegalStateException("酒馆派遣写入行数异常");
        }
    }
}
