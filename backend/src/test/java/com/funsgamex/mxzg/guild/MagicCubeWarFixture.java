/** 在公会战同包内通过真实匹配、报名与验签读取冻结单位，供共鸣与女神幻化差分测试消费。 */
package com.funsgamex.mxzg.guild;

import com.funsgamex.mxzg.auth.DevelopmentLoginService;
import com.funsgamex.mxzg.goddess.GoddessService.BattleGoddess;
import com.funsgamex.mxzg.hero.HeroBattleChapterScenario.Unit;
import com.funsgamex.mxzg.lineup.Lineup.Slot;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

public final class MagicCubeWarFixture {
    private MagicCubeWarFixture() {}

    /** 两服各五名活跃玩家进入本轮。返回延迟读入口，防止测试误用报名时保留的内存对象。 */
    public static Supplier<List<Unit>> register(ApplicationContext app, long round, String role, String hero) {
        var team = register(app, round, role, hero, 0);
        return () -> team.get().units();
    }

    /** 报名读取的验签阵容，英雄和女神须来自同一份存档。 */
    public record Team(List<Unit> units, BattleGoddess goddess) {}

    /** 指定出战女神，供切换外观后验证签名快照。 */
    public static Supplier<Team> register(ApplicationContext app, long round, String role, String hero, int type) {
        var db = app.getBean(JdbcTemplate.class);
        var login = app.getBean(DevelopmentLoginService.class);
        db.update("UPDATE game_server SET opened_at_seconds=? WHERE id IN ('local-1','local-2')", round - 345600);
        String guild = guild(login, db, round, "local-1", role, "共鸣甲");
        guild(login, db, round, "local-2", player(login, "local-2"), "共鸣乙");
        app.getBean(GuildWarService.class).matchCurrentRound();
        var lineups = app.getBean(GuildWarLineupService.class);
        lineups.saveFormation(role, id(), guild, round, 0, 1, 1, List.of(new Slot(2, hero)), type);
        return () -> db.queryForObject("""
                SELECT battle_json,battle_hash FROM game_guild_war_lineup WHERE role_id=? AND start_at=?
                """, (row, index) -> {
            var formation = lineups.battleFormation(row.getString(1), row.getString(2));
            return new Team(formation.units(), formation.goddess());
        }, role, round);
    }

    /** 只备好会籍、时间与活跃度，参赛资格和冻结快照均由服务端生成。 */
    private static String guild(DevelopmentLoginService login, JdbcTemplate db, long round, String server,
                                String leader, String name) {
        String guild = id();
        db.update("""
                INSERT INTO game_guild(id,server_id,name,name_key,description,leader_role_id,created_at_seconds)
                VALUES (?,?,?,?,?,?,?)
                """, guild, server, name, name, "", leader, round - 300);
        for (int i = 0; i < 5; i++) {
            String member = i == 0 ? leader : player(login, server);
            db.update("""
                    UPDATE game_role SET role_level=110, current_main_power=100, last_active_at_seconds=? WHERE id=?
                    """, round - 60, member);
            db.update("""
                    INSERT INTO game_guild_member(role_id,guild_id,joined_at_seconds,deputy) VALUES (?,?,?,FALSE)
                    """, member, guild, round - 90);
        }
        return guild;
    }

    private static String player(DevelopmentLoginService login, String server) {
        return login.login("cube_" + id().substring(0, 10), server).role().id();
    }

    private static String id() {
        return UUID.randomUUID().toString();
    }
}
