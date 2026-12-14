/**
 * 提供公会大厅历史查询。真实公会操作在原事务、公会行锁下提交事件及当时的角色资料。
 */
package com.funsgamex.mxzg.guild;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.funsgamex.mxzg.role.RoleProfile;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class GuildHistoryService {
    private static final int LIMIT = 30;

    enum Kind { APPROVE_JOIN, LEAVE, PROMOTE_DEPUTY, DEMOTE_DEPUTY, DUNGEON_KILL, DONATE }

    /** 事件正文由各语言客户端按事件码和快照参数生成。 */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Entry(long seq, String eventKind, long occurredAtSeconds, String actorName, int actorPosition,
                        String targetName, Integer referenceId) {}

    /** 当前公会按序号倒序排列的历史。 */
    public record State(List<Entry> entries) {}

    private final GuildRepository guilds;
    private final GuildHistoryRepository history;

    GuildHistoryService(GuildRepository guilds, GuildHistoryRepository history) {
        this.guilds = guilds;
        this.history = history;
    }

    /** 按已鉴权角色查本公会历史，查询与会籍检查由同一条语句完成。 */
    public State list(String roleId) {
        var entries = history.latestForMember(roleId, LIMIT);
        if (entries == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "GUILD_NOT_MEMBER");
        }
        return new State(List.copyOf(entries));
    }

    /** 持有角色、公会锁且操作者仍在会时记账，时间单位为 Epoch 秒。 */
    @Transactional(propagation = Propagation.MANDATORY)
    public void append(GuildRepository.Guild guild, Kind kind, long occurredAtSeconds, RoleProfile actor,
                       String targetName, Integer referenceId) {
        int actorPosition = 0;
        if (guild.leaderId().equals(actor.id())) {
            actorPosition = 2;
        } else if (guilds.isDeputy(guild.id(), actor.id())) {
            actorPosition = 1;
        }
        history.append(guild.id(), kind, occurredAtSeconds, actor.nickname(), actorPosition, targetName, referenceId, LIMIT);
    }
}
