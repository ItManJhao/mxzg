/**
 * 幻境塔同一次首通的两槽快照。TowerService 在原结算事务内冻结参战数据，
 * TowerRepository 按角色与区服楼层分别维护最近通关和最低战力。
 */
package com.funsgamex.mxzg.tower;

import com.funsgamex.mxzg.hero.HeroBattleInputService;
import com.funsgamex.mxzg.network.GameProtocolCodec;
import com.funsgamex.mxzg.protocol.GameProtocol.BattleReplay;
import com.funsgamex.mxzg.protocol.GameProtocol.Frame;
import com.funsgamex.mxzg.protocol.GameProtocol.TowerReportReplayState;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

record TowerReport(String id, int floor, long clearedAtSeconds, int formationId, long combatPower,
                   List<Hero> heroes, BattleReplay replay) {
    static final int MAX_FLOOR = 70;
    enum Slot { LOWEST_POWER, SELF_RECENT }

    /** 只保存已出战的格位和展示字段，避免公开持久英雄实例编号。 */
    record Hero(int position, int templateId, int level, int star) {}

    /** 直接从本场输入取独立面板分，主阵容和战斗中的临时属性均不参与。 */
    static TowerReport freeze(int floor, long clearedAtSeconds, HeroBattleInputService.Input input,
                              BattleReplay replay) {
        var heroes = input.units().stream().map(unit -> new Hero(unit.position(), unit.hero().templateId(),
                unit.hero().level(), unit.hero().star())).sorted(Comparator.comparingInt(Hero::position)).toList();
        long power = input.units().stream().mapToLong(unit -> unit.hero().panelStats().power()).sum();
        return new TowerReport(UUID.randomUUID().toString(), floor, clearedAtSeconds, input.formationId(),
                power, heroes, replay);
    }

    /** 两槽共享同一场战斗的编号和回放，按本次请求附上槽名。 */
    static TowerReportReplayState replayState(int floor, Slot slot, String id, BattleReplay replay) {
        return TowerReportReplayState.newBuilder().setFloor(floor).setSlot(slot.name())
                .setReportId(id).setReplay(replay).build();
    }

    /** 请求编号固定为 UUID。落档时尚无读者，按客户端允许的 128 个 UTF-16 单元预留最长连接标识。 */
    private static final String REQUEST_ID = new UUID(0, 0).toString();
    private static final String MAX_CONNECTION_ID = "\u3000".repeat(128);

    /** 计入外层信封、消息字段号及嵌套长度前缀，落档和读取共用同一字节上限。 */
    static boolean fitsFrame(TowerReportReplayState state) {
        var frame = Frame.newBuilder().setVersion(1).setKind("response").setName("tower.report")
                .setId(REQUEST_ID).setConnectionId(MAX_CONNECTION_ID).setOk(true)
                .setTowerReportReplayState(state).build();
        return frame.getSerializedSize() <= GameProtocolCodec.FRAME_LIMIT;
    }
}
