/** 强类型二进制契约回归：初始化/精灵实例、主线与副本实际奖励、日志脱敏、错误载荷与无Node浏览器环境。
 * 可显式读取本轮Java真实帧互通；旧主线回执缺实际明细仍保留缺失，不借当前资产补数据。
 */
import {strict as assert} from "node:assert";
import {createRequire} from "node:module";
import {runInNewContext} from "node:vm";
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { GameProtocolCodecUtils, GAME_FRAME_LIMIT, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { CHAT_CHANNEL_IDS, Protocol, type RainbowHistory, type RainbowSettlement, type RainbowState,
    type GuildDungeonDamageRanking, type GuildDungeonLast, type GuildDungeonPurchaseReceipt, type GuildDungeonReceipt,
    type GoddessState, type GuildDungeonState, type GuildTechnologyReceipt, type GuildTechnologyState, type GuildWarState,
    type GuildWorldBossLast, type GuildWorldBossReceipt, type GuildWorldBossState,
    type TrialSettlement, type TrialShopReceipt }
    from "../assets/scripts/game/protocol/Protocol";
import { BLACK_MARKET_STALL, type BlackMarketReceipt } from "../assets/scripts/features/blackmarket/data/BlackMarketData";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { BattleAttackUtils } from "../assets/scripts/features/battle/utils/BattleAttackUtils";
import { TOWER_REPLAY_ROSTERS } from "../assets/scripts/game/config/TowerReplayRoster.generated";
import { RewardUtils } from "../assets/scripts/features/reward/utils/RewardUtils";
import {ProtocolRouter} from "../assets/scripts/game/protocol/ProtocolRouter";
import { GameProtocolLogUtils } from "../assets/scripts/game/protocol/GameProtocolLogUtils";
import {mxzg} from "../assets/scripts/game/protocol/GameProtocol.generated";
const state={revision:2,role:{id:"role",nickname:"测试😀",level:1,gold:0,diamonds:0,serverId:"local-1"},heroes:[],heroRoster:{capacity:325,buySpaceTimes:1},inventory:[{itemId:900101,quantity:4}]};

/** 大厅历史的事件参数留给页面本地化，空请求和 Java 回复走同一信封。 */
function checkGuildHistoryWire(): void {
    const request = {version: 1, kind: "request", name: Protocol.GUILD_HISTORY,
        id: "313b953e-8658-4cd3-aa6e-407682fc38be", body: {}} as const;
    const reply = {...request, kind: "response", ok: true, body: {entries: [
        {seq: 4_294_967_298, eventKind: "DONATE", occurredAtSeconds: 1_797_000_000,
            actorName: "紋章の旅人", actorPosition: 0, referenceId: 2},
        {seq: 4_294_967_297, eventKind: "APPROVE_JOIN", occurredAtSeconds: 1_796_999_999,
            actorName: "会长", actorPosition: 2, targetName: "星の騎士"},
    ]}} as const;
    roundTrip(request);
    roundTrip(reply);
    roundTrip({...reply, body: {entries: []}});
    const tsRequest = process.env.MXZG_GUILD_HISTORY_TS_REQUEST;
    if (tsRequest) {
        writeFileSync(tsRequest, new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(request)));
    }
    const javaReply = process.env.MXZG_GUILD_HISTORY_JAVA_REPLY;
    if (javaReply) {
        assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(readFileSync(javaReply)), reply);
        console.log("Guild history Java reply decoded by TypeScript");
    }
}

/** 升阶回执保持独立实例字符串、真实扣返及角色资产版本。 */
function checkSmithUpgradeWire(): void {
    const id = "2703144d-89af-46f3-aa0d-5773a262e641";
    const roleId = "4d760167-c503-47fd-b678-8fc571dd6df6";
    const materials = ["aa0866b7-e8d4-4ac4-9143-a959acd8ae67",
        "c9a635f5-42ab-43e9-a4af-08419a45e051", "2a623849-9358-422d-9fa1-c48ef1942c0d"];
    const spirit = { version: 1, kind: "request", name: Protocol.SMITH_SPIRIT_COMBINE, id,
        body: { requestId: id, baseInstanceId: roleId, materialInstanceIds: materials,
            expectedBaseItemId: 2000003 } } as const;
    roundTrip(spirit);
    const spiritReply = { ...spirit, kind: "response", ok: true, body: {
        requestId: id, roleId, assetRevision: 4_294_967_297,
        result: { instanceId: roleId, itemId: 2000004, abilityId: 3,
            skills: [{ sort: 1, skillId: 150010001, level: 3 }, { sort: 2, skillId: 150470001, level: 2 }] },
        spent: [{ itemId: 900001, quantity: 400_000 }], refunded: [{ itemId: 901401, quantity: 6 }],
    } } as const;
    roundTrip(spiritReply);
    checkResponseIdentity(spiritReply, roleId, [{ ...spiritReply.body, roleId: id }]);

    const god = { ...spirit, name: Protocol.SMITH_GOD_EQUIPMENT_UPGRADE,
        body: { requestId: id, materialInstanceIds: materials,
            inheritances: [{ sourceInstanceId: materials[1], position: 2 },
                { sourceInstanceId: materials[0], position: 1 }] } } as const;
    roundTrip(god);
    const godReply = { ...god, kind: "response", ok: true, body: {
        requestId: id, roleId, assetRevision: 4_294_967_298,
        result: { instanceId: id, templateId: 1052101, slot: 1, star: 2, quality: 4,
            modifiers: [{ type: 220, level: 1 }, { type: 223, level: 2 }], washModifiers: [],
            attributes: [{ type: 220, value: 174 }] },
        spent: [{ itemId: 901813, quantity: 4 }, { itemId: 901816, quantity: 20 }],
    } } as const;
    roundTrip(godReply);
    checkResponseIdentity(godReply, roleId, [{ ...godReply.body, roleId: id }]);
}

/** 验证公会战快照、实时队列、冻结阵容、宝箱和跨语言助阵战报。 */
function checkGuildWarWire(): void {
    const id = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const guildId = "b23878c2-b570-4f69-a068-41a45777fc51";
    const request = { version: 1, kind: "request", id, name: Protocol.GUILD_WAR_INFO, body: {} } as const;
    roundTrip(request);
    const reply = { ...request, kind: "response", ok: true } as const;
    const matched: GuildWarState = {
        guildId, stage: "PREPARE", nextStageTime: 1796122800, roundStartSeconds: 1796054400,
        matchStatus: "MATCHED", activeMembers: 6, minimumActiveMembers: 5, eligibleMember: true,
        opponent: { guildId: id, name: "晨曦", serverId: "local-2", badgeId: 3, power: 985120 },
    };
    roundTrip({ ...reply, body: matched });
    const { opponent: _opponent, ...withoutOpponent } = matched;
    roundTrip({ ...reply, body: { ...withoutOpponent, matchStatus: "BYE" } });
    roundTrip({ ...reply, body: { ...withoutOpponent, stage: "REST", matchStatus: "NONE", eligibleMember: false } });
    const slots = [{ position: 1, heroId: id }, { position: 9, heroId: guildId }];
    const member = { roleId: id, nickname: "远征者", level: 105, avatarId: 0, frameId: 0,
        road: 2, sort: 1, power: 8790, templateId: 10105008, heroLevel: 120, star: 5 };
    const lineup = { revision: 1, canSave: true, canAdjustOthers: false, minHeroLevel: 80,
        ownRoad: 2, formationId: 1, slots, members: [member], openPositions: [1, 2, 3, 4, 5, 6, 9] };
    roundTrip({ ...reply, body: { ...matched, lineup } });
    const command = { requestId: id, guildId, roundStartSeconds: matched.roundStartSeconds, expectedRevision: 1, road: 2 };
    const save = {
        ...request, name: Protocol.GUILD_WAR_FORMATION_SAVE, body: { ...command, formationId: 1, slots, goddessId: 10101 },
    } as const;
    roundTrip(save);
    const order = {
        ...request, name: Protocol.GUILD_WAR_ORDER_ADJUST, body: { ...command, targetRoleId: id, sort: 1 },
    } as const;
    roundTrip(order);
    for (const name of [save.name, order.name]) {
        roundTrip({ ...reply, name, body: {
            requestId: id, roleId: id, guildId, roundStartSeconds: matched.roundStartSeconds, revision: 2,
        } });
    }
    const road = { road: 2, result: "WIN", ownAlive: 1, ownTotal: 1, opponentAlive: 0, opponentTotal: 1, duels: [] };
    const summary = {
        roundStartSeconds: matched.roundStartSeconds, status: "SETTLED", result: "WIN", nextBattleSeconds: 0,
        settledAtSeconds: matched.roundStartSeconds + 20 * 3600 + 60,
        roads: [{ ...road, road: 1 }, road, { ...road, road: 3 }],
    } as const;
    roundTrip({ ...reply, body: {
        ...matched, stage: "FIGHTING", battle: summary, rewardAvailable: true, rewardClaimable: true,
    } });
    const history = { ...request, name: Protocol.GUILD_WAR_HISTORY,
        body: { roundStartSeconds: summary.roundStartSeconds, road: 2 } } as const;
    roundTrip(history);
    const hero = { templateId: 10105008, level: 120, star: 5, position: 2, alive: true, portraitIconId: 0 };
    const attacker = { guildId, roleId: id, nickname: "远征者", power: 8790, heroes: [hero] };
    const defender = { ...attacker, guildId: id, roleId: guildId, nickname: "守城者" };
    const duel = { battleId: id, order: 1, foughtAtSeconds: summary.settledAtSeconds - 60,
        winnerGuildId: guildId, attacker, defender };
    roundTrip({ ...reply, name: history.name, body: {
        ...summary, guildId, opponentGuildId: id, roads: [{ ...road, duels: [duel] }],
    } });
    const active = { ...history, name: Protocol.GUILD_WAR_ROAD_ACTIVE } as const;
    roundTrip(active);
    const { roleId, nickname, sort, power, templateId, heroLevel, star } = member;
    const queueEntry = { roleId, nickname, sort, power, templateId, heroLevel, star, portraitIconId: 0 };
    const activeBoard = { guildId, opponentGuildId: id, ...history.body, currentDuel: duel,
        ownTeams: [queueEntry, { ...queueEntry, roleId: guildId, sort: 3 }], opponentTeams: [] };
    roundTrip({ ...reply, name: active.name, body: activeBoard });
    const detail = { ...request, name: Protocol.GUILD_WAR_MEMBER_DETAIL,
        body: { roundStartSeconds: summary.roundStartSeconds, memberRoleId: id } } as const;
    roundTrip(detail);
    const { level, avatarId, frameId } = member;
    const goddess = { type: 10101, level: 1, skillId: 200010001, skillLevel: 1, breakLevel: 0, skin: 1 };
    const frozen = { guildId, roundStartSeconds: summary.roundStartSeconds, roleId, nickname, level,
        avatarId, frameId, road: 2, sort, formationId: 1, power, serverId: "local-1",
        heroes: [hero, { ...hero, position: 9 }], goddess };
    roundTrip({ ...reply, name: detail.name, body: { member: frozen } });
    roundTrip({ ...request, name: Protocol.GUILD_WAR_REWARDS, body: {} });
    const chest = { position: 1, roleId: id, nickname: "远征者", itemId: 900101, quantity: 10000 };
    const board = { guildId, roundStartSeconds: summary.roundStartSeconds,
        expiresAtSeconds: summary.roundStartSeconds + 86400, outcome: 1, boxCount: 1,
        eligible: true, claimed: true, claims: [chest] };
    roundTrip({ ...reply, name: Protocol.GUILD_WAR_REWARDS, body: board });
    roundTrip({ ...request, name: Protocol.GUILD_WAR_REWARD_CLAIM, body: {
        requestId: id, guildId, roundStartSeconds: board.roundStartSeconds, position: 1,
    } });
    const claimReply = {
        requestId: id, roleId: id, claim: chest, state: board, notice: {
            schemaVersion: 1, requestId: id, receiptId: guildId, roleId: id, assetRevision: 3,
            mode: "SILENT", items: [{ itemId: chest.itemId, credited: chest.quantity }], heroes: [],
        },
    };
    const chestReply = { ...reply, name: Protocol.GUILD_WAR_REWARD_CLAIM, body: claimReply };
    roundTrip(chestReply);
    checkResponseIdentity(chestReply, id, [
        { ...claimReply, claim: { ...chest, roleId: guildId } },
        { ...claimReply, notice: { ...claimReply.notice, roleId: guildId } },
    ]);
    for (const argument of process.argv.filter(value => value.startsWith("--guild-war-java="))) {
        const file = argument.slice("--guild-war-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(file));
        assert.equal(frame.name, Protocol.GUILD_WAR_INFO);
        assert.equal(frame.kind, "response");
        assert.equal(frame.ok, true);
        const state = frame.body as GuildWarState;
        assert.equal(state.stage, "PREPARE");
        assert.equal(state.matchStatus, "MATCHED");
        assert.equal(state.eligibleMember, true);
        assert.ok(state.activeMembers >= state.minimumActiveMembers);
        assert.ok(state.opponent && state.opponent.guildId !== state.guildId);
        console.log(`PASS Java/TS Guild war ${file}`);
    }
    for (const argument of process.argv.filter(value => value.startsWith("--guild-war-battle-java="))) {
        const file = argument.slice("--guild-war-battle-java=".length);
        const original = mxzg.game.BattleReplay.toObject(
            mxzg.game.BattleReplay.decode(readFileSync(file)), { longs: Number, arrays: true },
        );
        const battleId = original.scenario.slice("guild-war:".length);
        roundTrip({ ...request, name: Protocol.GUILD_WAR_REPLAY, body: { battleId } });
        roundTrip({ ...reply, name: Protocol.GUILD_WAR_REPLAY, body: { battleId, replay: original } });
        const played = BattleReplayUtils.parse(readFileSync(file));
        assert.ok(played.steps.length > 0);
        if (file.endsWith("-continued.pb")) {
            assert.ok(played.units.some(unit => unit.initialHp < unit.maxHp));
        }
        if (file.endsWith("-max-hp-first.pb")) {
            const raised = played.steps.find(step => step.kind === "max-hp");
            assert.ok(raised && raised.maxHpAfter! > raised.hpByUnit[raised.targetId]);
            assert.equal(played.units.find(unit => unit.unitId === raised.targetId)?.finalMaxHp, raised.maxHpAfter);
            const tampered = mxzg.game.BattleReplay.toObject(mxzg.game.BattleReplay.decode(readFileSync(file)), {
                longs: Number, arrays: true,
            });
            for (const phase of tampered.phases) {
                phase.events = phase.events.filter((event: { kind: string }) => event.kind !== "max-hp");
            }
            assert.throws(() => BattleReplayUtils.encodeVerified(tampered), /上限不匹配/);
        }
        if (file.endsWith("-goddess.pb")) {
            const cast = played.steps.find(step => step.goddessEnergy === 0);
            assert.ok(cast);
            assert.ok(played.goddesses.some(unit => unit.unitId === cast.sourceId && unit.initialEnergy === 0));
            assert.ok(played.steps.some(step => step.sourceId === cast.sourceId && step.kind === "damage"));
        }
        if (file.endsWith("-helper.pb")) {
            const joined = played.steps.find(step => step.kind === "helper-enter");
            assert.ok(joined);
            assert.equal(played.units.find(unit => unit.unitId === joined.sourceId)?.position, 9);
            assert.equal(joined.hpByUnit[joined.targetId], 0);
            assert.ok(played.steps.some(step => step.kind === "skill.begin" && step.sourceId === joined.sourceId));
            const invalid = { ...original, phases: original.phases.map((phase: { events: { kind: string; targetId: number }[] }) => ({
                ...phase, events: phase.events.map(event => event.kind === "helper-enter"
                    ? { ...event, targetId: joined.sourceId } : event),
            })) };
            assert.throws(() => BattleReplayUtils.encodeVerified(invalid), /助阵替换位置无效/);
        }
        console.log(`PASS Java/TS Guild war battle ${file}`);
    }
}

/** 验证女神六项培养报价、重置返还及回执归属。 */
function checkGoddessWire(): void {
    const id = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const request = { version: 1, kind: "request", id, name: Protocol.GODDESS_INFO, body: {} } as const;
    roundTrip(request);
    const state: GoddessState = {
        version: 0, vipLevel: 13, requiredTrainingVip: 13, maxHp: 1800, attack: 200,
        level: 1, experience: 0, skillLevel: 1, breakLevel: 0, refineLevel: 0,
        soulCount: 3, soulLimit: 30, soulHpPerPoint: 500, soulAttackPerPoint: 50,
        washLevel: 1, washMaxLevel: 200, resetCount: 0, washAttributes: [{ attrId: 201, value: 100 }],
        nextWashAddAttributes: [{ attrId: 102, value: 100 }],
        reset: { blocked: "", costs: [{ itemId: 900002, quantity: 100 }],
            refunds: [{ itemId: 900001, quantity: 11_166_086_860 }, { itemId: 901811, quantity: 3 }] },
        goddesses: [1, 6, 8, 10, 13].map((requiredVip, index) => ({
            type: 10101 + index * 100, requiredVip, unlocked: true, skillId: 200010001 + index * 10000, skin: 1,
        })),
        training: (["LEVEL", "SKILL", "BREAK", "REFINE", "SOUL", "WASH"] as const).map(operation => ({
            operation, costs: [{ itemId: 901501, quantity: 1 }, { itemId: 900001, quantity: 50 }],
            requiredLevel: 1, points: 0, targetPoints: 0, blocked: "",
        })),
    };
    const response = { ...request, kind: "response", ok: true, body: state } as const;
    roundTrip(response);
    roundTrip({ ...request, name: Protocol.GODDESS_TRAIN,
        body: { requestId: id, expectedVersion: 0, type: 10101, operation: "LEVEL" } });
    roundTrip({ ...response, name: Protocol.GODDESS_TRAIN,
        body: { requestId: id, roleId: id, assetRevision: 1, state: { ...state, version: 1, experience: 10 } } });
    for (const operation of ["SOUL", "WASH", "RESET"]) {
        roundTrip({ ...request, name: Protocol.GODDESS_TRAIN, body: { requestId: id, expectedVersion: 0,
            type: 10101, operation, quantity: operation === "SOUL" ? 27 : 1 } });
    }
    const actual = { roleId: id, items: [{ itemId: 901811, requested: 3, credited: 3, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 100, diamondsAfter: 0 },
        stacks: [{ itemId: 901811, instanceId: "9007199254740993", beforeQuantity: 0, quantity: 3, afterQuantity: 3 }],
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const body = { requestId: id, roleId: id, assetRevision: 1, state, actual };
    const frame = { ...response, name: Protocol.GODDESS_TRAIN, body };
    roundTrip(frame);
    MainSocketOptionsUtils.validateResponse(frame, id);
    assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: { ...body, roleId: "other" } }, id));
    assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame,
        body: { ...body, actual: { ...actual, roleId: "other" } } }, id));
}

/** 覆盖独立布阵、购买报价、榜单和跨语言的持久战报读取。 */
function checkGuildDungeonWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const guildId = "b23878c2-b570-4f69-a068-41a45777fc51";
    const request = { version: 1, kind: "request", id: requestId } as const;
    roundTrip({ ...request, name: Protocol.GUILD_DUNGEON_INFO, body: {} });
    roundTrip({ ...request, name: Protocol.GUILD_DUNGEON_LAST, body: {} });
    roundTrip({ ...request, name: Protocol.GUILD_DUNGEON_RANKING, body: {} });
    const purchase = { ...request, name: Protocol.GUILD_DUNGEON_BUY,
        body: { requestId, guildId, resetAtSeconds: 1796054400, expectedPurchasedAttempts: 0, maxDiamonds: 20 } };
    roundTrip(purchase);
    roundTrip({ ...request, name: Protocol.GUILD_DUNGEON_FORMATION_SAVE,
        body: { requestId, expectedVersion: 0, formationId: 1, slots: [] } });
    const challenge = { ...request, name: Protocol.GUILD_DUNGEON_CHALLENGE,
        body: { requestId, guildId, bossId: 1, expectedVersion: 0, formationVersion: 1 } };
    roundTrip(challenge);

    for (const argument of process.argv.filter(value => value.startsWith("--guild-dungeon-java="))) {
        const file = argument.slice("--guild-dungeon-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(file));
        assert.equal(frame.kind, "response");
        assert.equal(frame.ok, true);
        if (frame.name === Protocol.GUILD_DUNGEON_INFO) {
            const state = frame.body as GuildDungeonState;
            assert.equal(state.stages.length, 6);
            assert.equal(state.stages.find(stage => stage.status === "CURRENT")?.id, state.boss.id);
            assert.equal(state.rankRewards.length, 7);
            continue;
        }
        if (frame.name === Protocol.GUILD_DUNGEON_RANKING) {
            const ranking = frame.body as GuildDungeonDamageRanking;
            assert.ok(ranking.personal.roleId);
            assert.ok(ranking.entries.every((row, index) => row.rank === index + 1));
            continue;
        }
        if (frame.name === Protocol.GUILD_DUNGEON_BUY) {
            const receipt = frame.body as GuildDungeonPurchaseReceipt;
            assert.equal(receipt.chargedDiamonds, 20);
            assert.equal(receipt.state.purchasedAttempts, 1);
            assert.equal(receipt.state.remainingAttempts, 1);
            assert.ok(receipt.assetRevision > 0);
            continue;
        }
        assert.ok(frame.name === Protocol.GUILD_DUNGEON_CHALLENGE || frame.name === Protocol.GUILD_DUNGEON_LAST);
        const receipt = frame.name === Protocol.GUILD_DUNGEON_CHALLENGE
            ? frame.body as GuildDungeonReceipt : (frame.body as GuildDungeonLast).receipt;
        assert.ok(receipt);
        assert.equal(receipt.killed, true);
        assert.ok(receipt.damage > 0 && receipt.assetRevision > 0);
        assert.equal(receipt.state.boss.id, receipt.bossId + 1);
        const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(receipt.replay));
        assert.equal(replay.units.filter(unit => unit.faction === 2).length, 1);
        console.log(`PASS Java/TS Guild dungeon ${file}`);
    }
}

/** 验证隔离后端生成的整批公会首领战报，拒绝遗漏或跳过中间编号。 */
function checkGuildDungeonGuardReplays(): void {
    const option = process.argv.find(argument => argument.startsWith("--guild-dungeon-guards="));
    if (!option) {
        return;
    }
    const directory = option.slice("--guild-dungeon-guards=".length);
    const files = readdirSync(directory).filter(file => /^boss-[1-9][0-9]*\.pb$/.test(file));
    const count = Number(process.argv.find(argument => argument.startsWith("--guild-dungeon-guard-count="))
        ?.slice("--guild-dungeon-guard-count=".length) ?? 220);
    assert.ok(Number.isSafeInteger(count) && count >= 1 && count <= 220);
    assert.equal(files.length, count, "公会副本战报覆盖不完整");
    for (let id = 1; id <= count; id++) {
        const replay = BattleReplayUtils.parse(readFileSync(join(directory, `boss-${id}.pb`)));
        assert.equal(replay.scenario, `guild-dungeon:${id}`);
        assert.equal(replay.units.filter(unit => unit.faction === 2).length, 1);
        assert.equal(replay.maxRounds, 15);
    }
    console.log(`PASS Java/TS Guild dungeon guards 1–${count}`);
}

/** 检查世界首领主城日程、请求分流、真实回执和全部轮换守军的原阵容。 */
function checkWorldBossWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const guildId = "b23878c2-b570-4f69-a068-41a45777fc51";
    const targetRoleId = "d9f95110-cdcc-4980-b85e-215f9201a84c";
    const request = { version: 1, kind: "request", id: requestId } as const;
    for (const name of [Protocol.GUILD_WORLD_BOSS_SCHEDULE, Protocol.GUILD_WORLD_BOSS_INFO, Protocol.GUILD_WORLD_BOSS_LAST,
        Protocol.GUILD_WORLD_BOSS_OPPONENTS, Protocol.GUILD_WORLD_BOSS_HISTORY]) {
        roundTrip({ ...request, name, body: {} });
    }
    const scheduleRequest = { ...request, name: Protocol.GUILD_WORLD_BOSS_SCHEDULE };
    const scheduleReply = { ...scheduleRequest, kind: "response", ok: true } as const;
    const dayStart = Date.parse("2026-12-06T16:00:00Z") / 1000;
    const forecast = { stage: "FORECAST", eligible: true, eligibleAtSeconds: dayStart - 86400,
        nextStageTime: dayStart + 8 * 3600 } as const;
    roundTrip({ ...scheduleReply, body: forecast });
    roundTrip({ ...scheduleReply, body: { ...forecast, eligible: false, eligibleAtSeconds: 0 } });
    roundTrip({ ...request, name: Protocol.GUILD_WORLD_BOSS_RANKING, body: { kind: "PERSONAL" } });
    roundTrip({ ...request, name: Protocol.GUILD_WORLD_BOSS_REPLAY, body: { recordId: requestId } });
    roundTrip({ ...request, name: Protocol.GUILD_WORLD_BOSS_FORMATION_SAVE,
        body: { requestId, expectedVersion: 0, formationId: 1, slots: [] } });
    const challenge = { requestId, guildId, roundStartSeconds: 1796054400, formationVersion: 1 };
    roundTrip({ ...request, name: Protocol.GUILD_WORLD_BOSS_CHALLENGE, body: challenge });
    roundTrip({ ...request, name: Protocol.GUILD_WORLD_BOSS_PLUNDER, body: { ...challenge, targetRoleId } });

    for (const argument of process.argv.filter(value => value.startsWith("--world-boss-java="))) {
        const file = argument.slice("--world-boss-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(file));
        assert.equal(frame.kind, "response");
        assert.equal(frame.ok, true);
        assert.ok(frame.name.startsWith("guild.worldboss."));
        if (frame.name === Protocol.GUILD_WORLD_BOSS_SCHEDULE) {
            assert.deepEqual(frame.body, forecast);
        }
        if (frame.name === Protocol.GUILD_WORLD_BOSS_INFO) {
            const state = frame.body as GuildWorldBossState;
            assert.equal(state.maxChallenges, 3);
            assert.equal(state.maxPlunders, 3);
            assert.ok(state.boss.id >= 1 && state.boss.id <= 15);
        }
        const receipt = frame.name === Protocol.GUILD_WORLD_BOSS_LAST ? (frame.body as GuildWorldBossLast).receipt
            : frame.name === Protocol.GUILD_WORLD_BOSS_CHALLENGE || frame.name === Protocol.GUILD_WORLD_BOSS_PLUNDER
                ? frame.body as GuildWorldBossReceipt : undefined;
        if (receipt) {
            const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(receipt.replay));
            assert.equal(replay.maxRounds, 15);
            if (receipt.kind === "CHALLENGE") {
                assert.equal(receipt.addedPoints, Math.ceil(receipt.damage / 100));
            }
        }
        if (frame.name === Protocol.GUILD_WORLD_BOSS_REPLAY) {
            const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(frame.body as object));
            assert.match(replay.scenario, /^world-boss-plunder:/);
        }
        console.log(`PASS Java/TS World Boss ${file}`);
    }

    const guards = process.argv.find(argument => argument.startsWith("--world-boss-guards="));
    if (guards) {
        const directory = guards.slice("--world-boss-guards=".length);
        assert.equal(readdirSync(directory).filter(file => /^boss-[1-9][0-9]*\.pb$/.test(file)).length, 15);
        for (let id = 1; id <= 15; id++) {
            const replay = BattleReplayUtils.parse(readFileSync(join(directory, `boss-${id}.pb`)));
            assert.equal(replay.scenario, `world-boss:${id}`);
            assert.equal(replay.maxRounds, 15);
            assert.deepEqual(replay.units.filter(unit => unit.faction === 2).map(unit => unit.position).sort(), [6, 7]);
        }
        console.log("PASS Java/TS World Boss guards 1–15");
    }
}

/** 核对公会科技双向载荷以及隔离服真正的点亮、重置和补读原回执。 */
function checkGuildTechnologyWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const request = { version: 1, kind: "request", id: requestId } as const;
    roundTrip({ ...request, name: Protocol.GUILD_TECHNOLOGY_INFO, body: {} });
    roundTrip({ ...request, name: Protocol.GUILD_TECHNOLOGY_UPGRADE,
        body: { requestId, profession: 1, expectedVersion: 0 } });
    roundTrip({ ...request, name: Protocol.GUILD_TECHNOLOGY_RESET,
        body: { requestId, profession: 1, expectedVersion: 1 } });

    for (const argument of process.argv.filter(value => value.startsWith("--guild-technology-java="))) {
        const path = argument.slice("--guild-technology-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(path));
        assert.equal(frame.kind, "response");
        assert.equal(frame.ok, true);
        let snapshot: GuildTechnologyState;
        if (frame.name === Protocol.GUILD_TECHNOLOGY_INFO) {
            snapshot = frame.body as GuildTechnologyState;
            const next = snapshot.branches[0]?.next;
            assert.equal(next?.gold, 18_000);
            assert.equal(next?.medals, 30);
        } else {
            assert.ok(frame.name === Protocol.GUILD_TECHNOLOGY_UPGRADE || frame.name === Protocol.GUILD_TECHNOLOGY_RESET);
            const receipt = frame.body as GuildTechnologyReceipt;
            snapshot = receipt.state;
            assert.equal(receipt.action, frame.name === Protocol.GUILD_TECHNOLOGY_UPGRADE ? "upgrade" : "reset");
            assert.ok(receipt.assetRevision > 0);
            assert.ok(receipt.version > 0 && receipt.version <= snapshot.version);
        }
        assert.deepEqual(snapshot.branches.map(branch => branch.profession), [1, 2, 3, 4]);
        assert.deepEqual(snapshot.branches.map(branch => branch.nodes.length), [6, 6, 6, 6]);
        assert.equal(snapshot.maxStage, 60);
        assert.equal(snapshot.stageGap, 15);
        console.log(`PASS Java/TS Guild technology ${path}`);
    }
}

/** 核对彩虹圣殿新协议路由和真实 Java 帧中的阵容、冷却及守军回放。 */
function checkRainbowWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const heroId = "12d69bcd-16c2-418d-986e-f27764156e68";
    const request = { version: 1, kind: "request", id: requestId } as const;
    roundTrip({ ...request, name: Protocol.RAINBOW_STATE, body: {} });
    roundTrip({ ...request, name: Protocol.RAINBOW_LINEUP_SAVE, body: {
        requestId, expectedVersion: 0, formationId: 1, slots: [{ position: 2, heroId }],
    } });
    roundTrip({ ...request, name: Protocol.RAINBOW_CHALLENGE, body: {
        requestId, seatId: 4, evolution: 5, expectedLineupVersion: 1,
    } });
    roundTrip({ ...request, name: Protocol.RAINBOW_HISTORY, body: { seatId: 4 } });
    roundTrip({ ...request, name: Protocol.RAINBOW_REPLAY, body: { seatId: 4, battleId: requestId } });

    for (const argument of process.argv.filter(value => value.startsWith("--rainbow-java="))) {
        const path = argument.slice("--rainbow-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(path));
        assert.equal(frame.kind, "response");
        assert.equal(frame.ok, true);
        switch (frame.name) {
            case Protocol.RAINBOW_STATE: {
                const snapshot = frame.body as RainbowState;
                assert.deepEqual(snapshot.seats.map(seat => seat.requiredRank), [10, 20, 20, 50, 50, 50]);
                assert.equal(snapshot.seats.find(seat => seat.id === 4)?.owner, undefined);
                assert.equal(snapshot.seats.find(seat => seat.id === 4)?.evolution, 6);
                assert.equal(snapshot.lineup.slots.length, 6);
                break;
            }
            case Protocol.RAINBOW_CHALLENGE: {
                const result = frame.body as RainbowSettlement;
                const seat = result.state.seats.find(row => row.id === result.seatId);
                assert(seat);
                const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(result.replay));
                assert.equal(replay.units.filter(unit => unit.faction === 2).length, 6);
                assert.equal(replay.maxRounds, 15);
                if (result.won) {
                    assert(seat.owner);
                    assert.equal(seat.evolution, result.evolution);
                    assert.equal((seat.occupiedUntil ?? 0) - result.state.serverTime, 259_200_000);
                } else {
                    assert.equal(seat.owner, undefined);
                    assert.equal(result.state.cooldownUntil - result.state.serverTime, 1_200_000);
                }
                break;
            }
            case Protocol.RAINBOW_HISTORY: {
                const history = frame.body as RainbowHistory;
                assert.equal(history.seatId, 4);
                assert.deepEqual(history.records.map(record => record.evolution), [5, 1]);
                assert(history.records.every(record => record.heroes.length === 6));
                break;
            }
            case Protocol.RAINBOW_REPLAY: {
                const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(frame.body));
                assert.equal(replay.units.filter(unit => unit.faction === 2).length, 6);
                assert.equal(replay.maxRounds, 15);
                break;
            }
            default:
                assert.fail(`彩虹圣殿真实回包出现未知协议：${frame.name}`);
        }
        console.log(`PASS Java/TS Rainbow ${path}`);
    }
}

/** 验证试炼协议、真实回执和按需导出的全量原守军战报。 */
function checkTrialWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const roleId = "12d69bcd-16c2-418d-986e-f27764156e68";
    const resetAt = 1795708800;
    const rewards = [{ itemId: 901201, quantity: 55 }, { itemId: 900001, quantity: 30000 }];
    const request = { version: 1, kind: "request", id: requestId } as const;
    const response = { ...request, kind: "response", ok: true } as const;
    const act = { ...request, name: Protocol.TRIAL_ACT,
        body: { requestId, expectedVersion: 4, action: "fight", choice: 1, slots: [], heroIds: [] } };
    roundTrip(act);

    const nodes = Array.from({ length: 20 }, (_, index) => {
        const node = index + 1;
        const chest = node % 4 === 0;
        return { node, type: chest ? "chest" : "battle", status: node === 1 ? "available" : "locked",
            displayLevel: chest ? 0 : node - Math.floor(node / 4), rewards };
    });
    const selected = { version: 4, minimumLevel: 30, resetAtSeconds: resetAt, difficulty: 1, maxDifficulty: 1,
        completedDifficulty: 0, currentNode: 1, reviveUsed: 0, reviveLimit: 0, formationId: 1,
        slots: [], nodes, heroHealth: [], todayRewards: [],
        difficulties: [0, 1000000, 1800000].map((minimumPower, index) => ({
            id: index + 1, minimumPower, rewards, combatReady: index === 0,
        })) };
    const selection = { ...response, name: Protocol.TRIAL_ACT,
        body: { requestId, roleId, assetRevision: 0, action: "selectDifficulty", state: selected } };
    roundTrip(selection);
    const buy = { ...request, name: Protocol.TRIAL_SHOP_BUY, body: { requestId, offerId: 1, count: 1, refreshAt: resetAt } };
    roundTrip(buy);

    for (const argument of process.argv.filter(value => value.startsWith("--trial-java="))) {
        const path = argument.slice("--trial-java=".length);
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(path));
        if (frame.name === Protocol.TRIAL_SHOP_BUY) {
            const receipt = frame.body as TrialShopReceipt;
            assert.equal(receipt.state.offers[0].price, 1250);
            const result = receipt.actual as { items: readonly { itemId: number; credited: number }[] };
            assert(result.items.some(item => item.itemId === 901503 && item.credited === 5));
            console.log(`PASS Java/TS Trial purchase ${path}`);
            continue;
        }
        assert.equal(frame.name, Protocol.TRIAL_ACT);
        checkTrialSettlementFixture(frame.body as TrialSettlement);
        console.log(`PASS Java/TS Trial settlement ${path}`);
    }
    const guardFixtureArgument = process.argv.find(arg => arg.startsWith("--trial-guards="));
    if (guardFixtureArgument) {
        const directory = guardFixtureArgument.substring("--trial-guards=".length);
        for (let id = 1; id <= 1000; id++) {
            const replay = BattleReplayUtils.parse(readFileSync(`${directory}/team-${id}.pb`));
            assert.equal(replay.units.filter(unit => unit.faction === 2).length, 6);
            assert(replay.steps.some(step => step.kind === "skill.begin" && step.sourceId > 8),
                `试炼原守军第 ${id} 队必须真实出手`);
        }
        console.log("PASS Java/TS Trial guard replays 1–1000");
    }
}

/** 用实际客户端解码与奖励展示核对首战、最终宝箱和次日回退补奖。 */
function checkTrialSettlementFixture(receipt: TrialSettlement): void {
    const { state, action } = receipt;
    const battle = state.battle;
    if (battle) {
        assert.equal(battle.replay.scenario, `trial:${state.difficulty}:${battle.node}`);
        assert.doesNotThrow(() => BattleReplayUtils.encodeVerified(battle.replay));
    }
    if (action === "fight") {
        assert(battle, "试炼挑战回执应包含战报");
        return;
    }
    const notice = RewardUtils.fromActual(receipt.requestId, receipt.assetRevision, receipt.actual);
    assert(notice);
    const credited = new Map(notice.items.map(item => [item.itemId, item.credited]));
    if (action === "claim") {
        assert.equal(state.currentNode, 0);
        assert.equal(state.completedDifficulty, state.difficulty);
        assert.equal(state.nodes.filter(node => node.status === "cleared").length, 20);
        const finalChest = state.nodes[19];
        assert.equal(finalChest.type, "chest");
        assert.equal(finalChest.status, "cleared");
        assert.deepEqual(credited, new Map(finalChest.rewards.map(item => [item.itemId, item.quantity])));
        return;
    }
    assert.equal(action, "selectDifficulty");
    assert([2, 3].includes(state.difficulty));
    assert.equal(battle, undefined);
    assert.equal(state.currentNode, 5);
    assert.deepEqual(state.nodes.filter(node => node.status === "cleared").map(node => node.node), [1, 2, 3, 4]);
    assert.equal(state.nodes[3].type, "chest");
    assert(state.nodes[4].opponent, "回退落点应含可验证的六人守军");
    assert.deepEqual(credited, new Map(state.todayRewards.map(item => [item.itemId, item.quantity])));
    assert.deepEqual(credited, new Map(state.difficulty === 2
        ? [[900001, 480000], [901201, 710]] : [[900001, 820000], [901201, 1185]]));
}

/** 各层各造一份首席守军一击终结的最小战报，再逐层篡改守军。实际战斗另读 Java 产物。 */
function checkTowerRosterIdentity(): void {
    assert.equal(Object.keys(TOWER_REPLAY_ROSTERS).length, 1300);
    for (let floor = 1; floor <= 1300; floor++) {
        const guards = TOWER_REPLAY_ROSTERS[floor].map(([position, templateId, level, star]) => ({
            unitId: 8 + position, position, templateId, level, star, faction: 2, initialHp: 100, maxHp: 100, finalHp: 100,
        }));
        assert.equal(guards.length, 6);
        const hero = { unitId: 1, position: 1, templateId: 10101001, level: 1, star: 1, faction: 1,
            initialHp: 100, maxHp: 100, finalHp: 0 };
        const sourceId = guards[0].unitId;
        const cast = { sourceId, targetId: 1, configId: guards[0].templateId * 10, skillLevel: 0, skillType: 2 };
        const replay = {
            schemaVersion: 1, scenario: "tower:" + floor, outcome: "DEFENDER_WIN", rounds: 1, units: [hero, ...guards],
            phases: [{ round: 1, sourceId: 0, events: [] }, { round: 1, sourceId, events: [
                { ...cast, kind: "skill.begin" },
                { kind: "damage", sourceId, targetId: 1, configId: 1080200, actualHpChange: -100, reportedHpChange: -100, dead: true },
                { ...cast, kind: "skill.end" },
            ] }],
        };
        BattleReplayUtils.encodeVerified(replay);
        if (floor === 1300) {
            for (const scenario of ["tower:0", "tower:01", "tower:1301", "tower:1300:1"]) {
                assert.throws(() => BattleReplayUtils.encodeVerified({ ...replay, scenario }), /场景不支持/);
            }
        }
        const guard = guards[floor % guards.length];
        if (floor % 4 === 0) {
            guard.level++;
        } else if (floor % 4 === 1) {
            guard.templateId++;
        } else if (floor % 4 === 2) {
            guard.star++;
        } else {
            replay.units.pop();
        }
        assert.throws(() => BattleReplayUtils.encodeVerified(replay), /战报守军与原配置不符/);
    }
    console.log("PASS Tower 1–1300 roster identity, 1300 valid, 1300 mutations and 4 malformed scenarios rejected");
}

/** 检查全塔身份、第 68 层普攻素材，并保留早期 Java 战报验收入口。 */
function checkTowerReplays(): void {
    checkTowerRosterIdentity();
    const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
    type ActionRow = Parameters<typeof BattleAttackUtils.legacyActions>[0];
    const rows = JSON.parse(readFileSync(resolveBundleFile("config/buff.json"), "utf8")).rows as ActionRow[];
    const byId = new Map(rows.map(row => [row.idx, row]));
    const action = byId.get(1210100);
    assert(action, "缺少第 68 层普攻配置");
    const plan = BattleAttackUtils.plan(BattleAttackUtils.legacyActions(action)[0]);
    assert.equal(plan.effect?.paths.length, 6);
    for (const path of plan.effect!.paths) {
        readFileSync(resolveBundleFile(path.replace(/\/spriteFrame$/, ".png")));
    }

    const guards = process.argv.find(value => value.startsWith("--tower-guards="))?.slice("--tower-guards=".length);
    if (guards) {
        const actionIds = new Set<number>();
        let guardTurns = 0;
        for (let floor = 31; floor <= 70; floor++) {
            const replay = BattleReplayUtils.parse(readFileSync(join(guards, `guard-${floor}.pb`)));
            assert.equal(replay.scenario, `tower:${floor}`);
            const enemies = new Set(replay.units.filter(unit => unit.faction === 2).map(unit => unit.unitId));
            const attacks = replay.steps.filter(step => step.kind === "skill.begin" && enemies.has(step.sourceId));
            assert.equal(enemies.size, 6);
            assert(attacks.length > 0, `第 ${floor} 层守军必须实际出手`);
            guardTurns += attacks.length;
            for (const step of replay.steps) {
                if (step.kind === "presentation" && enemies.has(step.sourceId)) {
                    actionIds.add(step.configId);
                }
            }
        }
        const frames = new Set<string>();
        const sounds = new Set<string>();
        for (const id of actionIds) {
            const row = byId.get(id);
            assert(row, `缺少守军动作配置 ${id}`);
            for (const clip of BattleAttackUtils.legacyActions(row)) {
                const attack = BattleAttackUtils.plan(clip);
                attack.effect?.paths.forEach(path => frames.add(path));
                attack.sounds.forEach(sound => sounds.add(sound));
            }
        }
        for (const path of frames) {
            readFileSync(resolveBundleFile(path.replace(/\/spriteFrame$/, ".png")));
        }
        for (const sound of sounds) {
            readFileSync(resolveBundleFile("audio/" + sound + ".mp3"));
        }
        console.log(`PASS Java/TS Tower guards 31–70, ${guardTurns} actions, ${frames.size} frames, ${sounds.size} sounds`);
    }
    const clears = process.argv.find(value => value.startsWith("--tower-clears="))?.slice("--tower-clears=".length);
    if (clears) {
        for (let floor = 1; floor <= 70; floor++) {
            const replay = BattleReplayUtils.parse(readFileSync(join(clears, `tower-${floor}.pb`)));
            assert.equal(replay.scenario, `tower:${floor}`);
            assert.equal(replay.outcome, "ATTACKER_WIN");
        }
        console.log("PASS Java/TS Tower clear replays 1–70");
    }
    const full = process.argv.find(value => value.startsWith("--tower-v130="))?.slice("--tower-v130=".length);
    if (full) {
        const floors = [...Array.from({ length: 71 }, (_, i) => i + 1), 290, 300, 310, 360, 600, 601, 1299, 1300];
        for (const floor of floors) {
            const replay = BattleReplayUtils.parse(readFileSync(join(full, "tower-" + floor + ".pb")));
            assert.equal(replay.scenario, "tower:" + floor);
            assert.equal(replay.outcome, "ATTACKER_WIN");
        }
        const long = readdirSync(full).filter(name => /^tower-long-\d+\.pb$/.test(name));
        assert(long.length > 0, "缺少 15 回合塔战报");
        for (const name of long) {
            const replay = BattleReplayUtils.parse(readFileSync(join(full, name)));
            assert.equal(replay.scenario, "tower:" + name.slice("tower-long-".length, -3));
            assert(replay.steps.some(step => step.round === 15));
        }
        console.log("PASS Java/TS Tower V130", floors.length, "wins,", long.length, "15-round replays");
    }
}

/** 验证梦境命令往返，并从同一测试目录验证 Java 连战和守军战报的客户端解析。 */
function checkDreamlandWire(): void {
    const requestId = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const request = { version: 1, kind: "request", name: Protocol.DREAMLAND_ACT, id: requestId } as const;
    const body = { requestId, expectedVersion: 0, action: "START" };
    roundTrip({ ...request, body: { ...body, slots: [] } });
    const javaFixtureArgument = process.argv.find(arg => arg === "--dreamland-java" || arg.startsWith("--dreamland-java="));
    const fixtureFolder = javaFixtureArgument?.split("=", 2)[1] ?? "backend/target";
    if (javaFixtureArgument) {
        const limitArgument = process.argv.find(arg => arg.startsWith("--dreamland-floors="));
        const lastFloor = limitArgument ? Number(limitArgument.split("=", 2)[1]) : 35;
        assert(Number.isSafeInteger(lastFloor) && lastFloor > 0 && lastFloor <= 1500, "梦境校验楼层必须在配置范围内");
        for (let floor = 1; floor <= lastFloor; floor++) {
            const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(`${fixtureFolder}/chapter-dreamland-floor-${floor}.pb`));
            assert.equal(frame.name, Protocol.DREAMLAND_ACT);
            const receipt = frame.body as import("../assets/scripts/game/protocol/Protocol").DreamlandActData;
            assert.equal(receipt.state.maxFloor, lastFloor);
            assert.equal(receipt.state.highestFloor, floor - 1);
            assert.equal(receipt.state.battle?.floor, floor);
            assert.equal(receipt.state.battle?.won, true);
            const replay = receipt.state.battle?.replay;
            assert(replay);
            assert.equal(replay.scenario, `dreamland:${floor}`);
            assert.doesNotThrow(() => BattleReplayUtils.encodeVerified(replay), `第 ${floor} 层连战战报应可回放`);
        }
        console.log(`PASS Java/TS Dreamland floor 1–${lastFloor} battle reports`);
    }
    const guardFixtureArgument = process.argv.find(arg => arg.startsWith("--dreamland-guards-from="));
    if (guardFixtureArgument) {
        const firstFloor = Number(guardFixtureArgument.split("=", 2)[1]);
        const lastFloor = Number(process.argv.find(arg => arg.startsWith("--dreamland-floors="))?.split("=", 2)[1]);
        assert(Number.isSafeInteger(firstFloor) && Number.isSafeInteger(lastFloor)
            && firstFloor >= 1 && firstFloor <= lastFloor && lastFloor <= 1500);
        for (let floor = firstFloor; floor <= lastFloor; floor++) {
            const bytes = readFileSync(`${fixtureFolder}/dreamland-guard-replays/floor-${floor}.pb`);
            const replay = BattleReplayUtils.parse(bytes);
            assert(replay.steps.some(step => step.kind === "skill.begin" && step.sourceId > 8),
                `第 ${floor} 层的守军必须真实出手`);
        }
        console.log(`PASS Java/TS Dreamland guard replays ${firstFloor}–${lastFloor}`);
    }
}

/** 核对好友支援、绑定助战和排行独立回包。 */
function checkDreamlandSocialWire(): void {
    const roleId = "12d69bcd-16c2-418d-986e-f27764156e68";
    const peerId = "b21eb5c2-5d40-47cb-af0c-8ca04f92d513";
    const heroId = "65d961c9-ba29-424f-8986-d47a502a5098";
    const requestId = "b7fa5fe7-6231-42ea-92f5-c140aec03bf1";
    const request = { version: 1, kind: "request", id: requestId } as const;
    const response = { ...request, kind: "response", ok: true } as const;
    const assistQuery = { ...request, name: Protocol.DREAMLAND_ASSISTANCE, body: {} };
    const rankQuery = { ...request, name: Protocol.DREAMLAND_RANKING, body: {} };
    roundTrip(assistQuery);
    roundTrip(rankQuery);

    const hero = { roleId: peerId, roleName: "好友", heroId, templateId: 10304012, level: 35, star: 4, power: 6000 };
    const resetAtSeconds = 1795708800;
    const dispatchRewards = [{ itemId: 900101, quantity: 5000 }];
    const assist = { version: 3, resetAtSeconds, canSelect: true, maxAssistPower: 7500, selected: hero,
        available: [hero], dispatchRewards };
    const assistReply = { ...response, name: Protocol.DREAMLAND_ASSISTANCE, body: assist };
    roundTrip(assistReply);
    roundTrip({ ...assistReply, body: { ...assist, dispatched: { ...hero, roleId, roleName: "自己" }, available: [] } });

    const operation = { ...request, name: Protocol.DREAMLAND_ACT, body: { requestId, expectedVersion: 3,
        action: "SELECT_ASSIST", targetId: peerId, slots: [] } };
    roundTrip(operation);
    roundTrip({ ...operation, body: { ...operation.body, action: "DISPATCH_ASSIST", targetId: heroId } });
    roundTrip({ ...operation, body: { requestId, expectedVersion: 3, action: "CLEAR_ASSIST", slots: [] } });

    const leader = { roleId: peerId, name: "好友", level: 35, headId: 1, headBorderId: 0,
        power: 6020, floor: 8, rank: 1, achievedAtSeconds: 1795698800 };
    const own = { ...leader, roleId, name: "自己", floor: 0, rank: 0, achievedAtSeconds: 0 };
    const ranking = { entries: [leader], own, resetAtSeconds,
        rewardTiers: [{ minRank: 1, maxRank: 1, rewards: [{ itemId: 900202, quantity: 10 }] }] };
    const rankReply = { ...response, name: Protocol.DREAMLAND_RANKING, body: ranking };
    roundTrip(rankReply);
}

/** 梦境预估保留版本、站位与战力。 */
function checkDreamlandFormationPowerWire(): void {
    const requestId = "b7fa5fe7-6231-42ea-92f5-c140aec03bf1";
    const first = { position: 2, heroId: "65d961c9-ba29-424f-8986-d47a502a5098" };
    const second = { position: 3, heroId: "b21eb5c2-5d40-47cb-af0c-8ca04f92d513" };
    const body = { requestId, expectedVersion: 3, formationId: 1, slots: [first, second] };
    const request = { version: 1, kind: "request", name: Protocol.DREAMLAND_FORMATION_POWER, id: requestId, body } as const;
    const response = { ...request, kind: "response", ok: true, body: { requestId, version: 3, power: 12000 } };
    roundTrip(request);
    roundTrip({ ...request, body: { ...body, slots: [] } });
    roundTrip(response);
}

/** 升级历史保留版本零，已提交的进阶回执保留提交版本。 */
function checkHeroGrowthReceipts(): void {
    const requestId = "aad15d1b-be88-4b9e-8c84-075cbb9a52df";
    const identity = {
        requestId,
        roleId: "5f1b01d5-16e4-4dad-9d51-6f7b65a223a3",
        heroId: "65d961c9-ba29-424f-8986-d47a502a5098",
        configVersion: "initial",
        assetRevision: 0,
    };
    const reply = { version: 1, kind: "response", ok: true };
    roundTrip({
        ...reply,
        name: Protocol.HERO_LEVEL_UPGRADE_STATUS,
        body: { requestId, found: true, receipt: { ...identity, fromLevel: 1, toLevel: 2 } },
    });

    roundTrip({
        ...reply,
        name: Protocol.HERO_STAGE_ADVANCE_STATUS,
        body: { requestId, found: true, receipt: { ...identity, assetRevision: 2, fromStage: 0, toStage: 1 } },
    });
}

/** 聊天沿用服务端六个频道号，保留精确游标及范围，日志隐藏正文。 */
function checkChatWire(): void {
    assert.deepEqual(CHAT_CHANNEL_IDS, { system: 1, world: 2, guild: 3, private: 5, cross: 6, global: 7 });
    const requestId = "aad15d1b-be88-4b9e-8c84-075cbb9a52df";
    const roleId = "5f1b01d5-16e4-4dad-9d51-6f7b65a223a3";
    const text = "测试世界消息 🌟 #1#";
    const id = "9007199254740993";
    const legacyMessage = { id, roleId, text, name: "角色", avatarId: 1, borderId: 0, level: 18, sentAtSeconds: 1795622400 };
    const message = { ...legacyMessage, noticeArgs: [] };
    const page = { messages: [message], latestId: id, readThroughId: "0", unreadCount: 1,
        hasMore: false, hasNewer: false, canSend: true };
    const request = { version: 1, kind: "request", name: Protocol.CHAT_HISTORY, body: { afterId: id } };
    const response = { ...request, kind: "response", ok: true, body: page };
    roundTrip(request);
    roundTrip(response);
    const legacy = { version: 1, kind: "response", name: Protocol.CHAT_HISTORY, ok: true,
        body: { ...page, messages: [legacyMessage] } } as const;
    assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(legacy)), response);
    const attacker = { roleId, name: "录像攻方", level: 18, avatarId: 1, borderId: 0, power: 18888 };
    const defender = { ...attacker, roleId: requestId, name: "录像守方" };
    const video = { shareId: requestId, shareType: "VIDEO", videoType: 1, attacker, defender };
    const hero = { shareId: roleId, shareType: "HERO", templateId: 10304017, star: 5, level: 50, power: 18888 };
    roundTrip({ ...response, body: { ...page, messages: [message, { ...message, id: "9007199254740994", share: video },
        { ...message, id: "9007199254740995", share: hero }], latestId: "9007199254740995" } });
    roundTrip({ ...request, name: Protocol.CHAT_SEND, body: { requestId, text } });
    roundTrip({ ...response, name: Protocol.CHAT_SEND, body: { requestId, message } });
    roundTrip({ ...request, name: Protocol.CHAT_READ, body: { throughId: id } });
    roundTrip({ ...response, name: Protocol.CHAT_READ, body: { ...page, messages: [], readThroughId: id, unreadCount: 0 } });
    roundTrip({ version: 1, kind: "event", name: Protocol.CHAT_CHANGED, body: {} });
    const peerRoleId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const privateScope = { channel: CHAT_CHANNEL_IDS.private, peerRoleId };
    const privateMessage = { ...message, channel: CHAT_CHANNEL_IDS.private, serverId: "local-1" };
    const privatePage = { ...page, ...privateScope, scopeId: `${roleId}:${peerRoleId}`, messages: [privateMessage] };
    roundTrip({ ...request, body: { ...privateScope, beforeId: id } });
    roundTrip({ ...response, body: privatePage });
    roundTrip({ ...request, name: Protocol.CHAT_SEND, body: { ...privateScope, requestId, text } });
    roundTrip({ ...response, name: Protocol.CHAT_SEND, body: { requestId, message: privateMessage, peerRoleId } });
    roundTrip({ ...request, name: Protocol.CHAT_READ, body: { ...privateScope, throughId: id } });
    roundTrip({ ...request, name: Protocol.CHAT_OVERVIEW, body: {} });
    const channels = Object.values(CHAT_CHANNEL_IDS).map(channel => ({ channel, available: true, unreadCount: 1 }));
    const conversations = [{ roleId: peerRoleId, name: "私聊玩家", level: 24, avatarId: 1, borderId: 0,
        latestMessageId: id, unreadCount: 1 }];
    roundTrip({ ...response, name: Protocol.CHAT_OVERVIEW, body: { channels, conversations } });
    roundTrip({ ...response, body: { ...page, channel: CHAT_CHANNEL_IDS.system, scopeId: "local-1", canSend: false,
        messages: [{ ...message, roleId: "", name: "系统", level: 0, avatarId: 0, noticeId: 2, channel: CHAT_CHANNEL_IDS.system }] } });
    roundTrip({ ...response, body: { ...page, scopeId: "local-1",
        messages: [{ ...message, roleId: "", name: "系统", level: 0, avatarId: 0, noticeId: 1,
            text: "綾创建了花見公会。", noticeArgs: ["綾", "花見"] }] } });
    assert(!GameProtocolLogUtils.formatServerFrame(response).includes(text));
    if (process.argv.includes("--chat-java")) {
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/world-chat-history.pb"));
        assert.equal(frame.name, Protocol.CHAT_HISTORY);
        assert.equal((frame.body as { messages: readonly { text: string }[] }).messages[0]?.text, "离线期间的世界消息");
        console.log("PASS Java/TS world chat history and unread");
    }
}

/** 排行协议保留五种榜类、真实名次及已结算的点赞奖励。 */
function checkRankingWire(): void {
    const requestId = "aad15d1b-be88-4b9e-8c84-075cbb9a52df";
    const id = "5f1b01d5-16e4-4dad-9d51-6f7b65a223a3";
    const leader = { rank: 1, id, serverId: "local-2", name: "排行验收", score: 123456,
        level: 45, headId: 1, borderId: 0, badgeId: 0, leaderName: "" };
    const overview = { crossLevel: 40, resetAt: 1795622400, crossUnlocked: true,
        boards: [{ kind: "CROSS_POWER", leader, liked: true }] };
    const request = { version: 1, kind: "request" };
    const response = { version: 1, kind: "response", id: "rank", ok: true };
    const likeBody = { requestId, targetId: id, kind: "CROSS_POWER", resetAt: overview.resetAt };
    const notice = { schemaVersion: 1, receiptId: "20000000-2222-4222-8222-222222222222",
        requestId, roleId: id, assetRevision: 3, mode: "TIPS", items: [{ itemId: 900001, credited: 30000 }], heroes: [] };
    roundTrip({ ...request, name: Protocol.RANKING_OVERVIEW, body: {} });
    roundTrip({ ...request, name: Protocol.RANKING_LIST, body: { kind: "CHAPTER" } });
    roundTrip({ ...request, name: Protocol.RANKING_LIKE, body: likeBody });
    roundTrip({ ...response, name: Protocol.RANKING_OVERVIEW, body: overview });
    roundTrip({ ...response, name: Protocol.RANKING_LIST,
        body: { kind: "CROSS_POWER", entries: [leader], own: { ...leader, rank: 55 } } });
    roundTrip({ ...response, name: Protocol.RANKING_LIKE, body: { requestId, overview, notice } });
}

/** 邮件附件和好友礼物随认证信封往返，保留回执的操作编号。 */
function checkSocialWire(): void {
    const requestId = "aad15d1b-be88-4b9e-8c84-075cbb9a52df";
    const id = "5f1b01d5-16e4-4dad-9d51-6f7b65a223a3";
    const request = { version: 1, kind: "request" };
    const response = { version: 1, kind: "response", id: "social", ok: true };
    const event = { version: 1, kind: "event", connectionId: "c", body: {} };
    const attachment = { itemId: 900001, quantity: 80 };
    const legacy = { id, title: "远征纪念", createdAt: 1795622400,
        read: true, claimed: false, hasAttachments: true, templateParams: [] };
    const templateMailId = "e73b1929-f064-4b94-a12b-f8ac750741ea";
    const mailbox = { entries: [legacy, { ...legacy, id: templateMailId, titleLangId: 72014, templateParams: ["7"] }] };
    const detail = { id, content: "公会远征附件", attachments: [attachment], templateParams: [] };
    roundTrip({ ...request, name: Protocol.MAIL_LIST, body: {} });
    roundTrip({ ...request, name: Protocol.MAIL_CHANGE, body: { requestId, action: "OPEN", mailId: id } });
    roundTrip({ ...response, name: Protocol.MAIL_LIST, body: mailbox });
    roundTrip({ ...response, name: Protocol.MAIL_CHANGE, body: { requestId, state: mailbox, detail } });
    roundTrip({ ...response, name: Protocol.MAIL_CHANGE, body: { requestId, state: mailbox,
        detail: { ...detail, id: templateMailId, contentLangId: 75618, templateParams: ["7"] } } });
    roundTrip({ ...event, name: Protocol.MAIL_CHANGED });
    roundTrip({ ...request, name: Protocol.ROLE_SET_LANGUAGE, body: { languageId: 5 } });
    roundTrip({ ...response, name: Protocol.ROLE_SET_LANGUAGE, body: { roleId: id, languageId: 5 } });
    roundTrip({ ...request, name: Protocol.GM_TEMPLATE_MAIL, body: { requestId } });
    roundTrip({ ...response, name: Protocol.GM_TEMPLATE_MAIL, body: { requestId, templateMailId, legacyMailId: id } });

    const friend = { roleId: id, serverId: "local-1", name: "好友验收", level: 18, headId: 0, borderId: 0,
        power: 1200, lastLoginAt: 1795622400, giftState: 0, sentToday: false, requested: false };
    const friendState = { resetAt: 1795708800, friendLimit: 100, blockLimit: 50, sendLimit: 100, sentToday: 1,
        friendship: 10, friends: [friend], gifts: [], applications: [], blocked: [] };
    const notice = { schemaVersion: 1, receiptId: "20000000-2222-4222-8222-222222222222", requestId,
        roleId: id, assetRevision: 3, mode: "TIPS", items: [{ itemId: 900001, credited: 3000 }], heroes: [] };
    roundTrip({ ...request, name: Protocol.FRIEND_STATE, body: {} });
    roundTrip({ ...request, name: Protocol.FRIEND_SEARCH, body: { query: "" } });
    roundTrip({ ...request, name: Protocol.FRIEND_CHANGE,
        body: { requestId, action: "SEND", targetId: id, resetAt: friendState.resetAt } });
    roundTrip({ ...response, name: Protocol.FRIEND_STATE, body: friendState });
    roundTrip({ ...response, name: Protocol.FRIEND_SEARCH, body: { query: "", entries: [friend] } });
    roundTrip({ ...response, name: Protocol.FRIEND_CHANGE, body: { requestId, state: friendState, notice } });
    roundTrip({ ...event, name: Protocol.FRIEND_CHANGED });
}

/** 已有账号的超额成就、领取期次与提交后通知均能二进制往返。 */
function checkQuestWire(): void {
    const request = { version: 1, kind: "request", name: Protocol.QUEST_CLAIM };
    const quote = { requestId: "aad15d1b-be88-4b9e-8c84-075cbb9a52df", kind: "MILESTONE", id: 1, resetAt: 1795622400 };
    const achievement = { id: 104100, title: "加入公会", current: 3, target: 1, claimed: false,
        destination: "main_clan", rewards: [{ itemId: 900001, quantity: 50000 }] };
    const snapshot = { resetAt: quote.resetAt, activityPoints: 20, daily: [], achievements: [achievement],
        milestones: [{ id: 1, points: 20, claimed: false, rewards: [{ itemId: 900002, quantity: 50 }] }] };
    const event = { version: 1, kind: "event", name: Protocol.QUEST_CHANGED, connectionId: "c" };
    roundTrip({ ...request, name: Protocol.QUEST_LIST, body: {} });
    roundTrip({ ...request, body: quote });
    roundTrip({ version: 1, kind: "response", name: Protocol.QUEST_LIST, id: "q", ok: true, body: snapshot });
    roundTrip({ version: 1, kind: "response", name: Protocol.QUEST_CLAIM, id: "q", ok: true,
        body: { requestId: quote.requestId, snapshot } });
    roundTrip({ ...event, body: { completed: [{ id: achievement.id, title: achievement.title }] } });
    roundTrip({ ...event, body: { completed: [] } });
}
/** 公会进度、空公告及真实零战力继续走原有二进制协议。 */
function checkGuildWire(): void {
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_LIST, body: { query: "远征", page: 2 } });
    const command = { requestId: "aad15d1b-be88-4b9e-8c84-075cbb9a52df", action: "APPROVE", applicantId: "role" };
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_CHANGE, body: command });
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_CHANGE,
        body: { requestId: command.requestId, action: "CREATE", name: "远征", badgeId: 43 } });
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_CHANGE,
        body: { requestId: command.requestId, action: "UPDATE_NOTICE", guildId: "guild", description: "" } });
    const guild = { id: "guild", name: "远征", memberCount: 2, capacity: 15, description: "", badgeId: 43,
        level: 1, experience: 0, nextLevelExperience: 750 };
    for (const name of [Protocol.GUILD_LIST, Protocol.GUILD_CHANGE]) {
        roundTrip({ version: 1, kind: "response", name, id: "req", ok: true,
            body: { ...(name === Protocol.GUILD_CHANGE ? { requestId: command.requestId, guild } : {}),
                levelRequired: 18, createCostDiamonds: 100, nameLimit: 64,
                members: [{ id: "role", nickname: "测试", level: 18, leader: true, headId: 1, borderId: 0, power: 0 }],
                applications: [],
                guilds: [guild], page: 1, hasMore: false, appliedGuildIds: [], rejoinAtSeconds: 0 } });
    }
    roundTrip({ version: 1, kind: "event", name: Protocol.GUILD_UPDATED, connectionId: "c", body: {} });
    const guildId = "406060e1-5c6a-4ab8-9b03-24c759fb791f";
    const quote = { requestId: command.requestId, guildId, productId: 1, count: 2, resetAtSeconds: 1795968000 };
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_SHOP_BUY, body: quote });
    roundTrip({ version: 1, kind: "response", name: Protocol.GUILD_SHOP_BUY, id: "req", ok: true,
        body: { requestId: quote.requestId, guildId, resetAtSeconds: quote.resetAtSeconds,
            products: [{ productId: 1, itemId: 20104016, quantity: 30, cost: 1500, limit: 2, purchased: 2, purchasable: true }] } });
    roundTrip({ version: 1, kind: "request", name: Protocol.GUILD_DONATION_CLAIM,
        body: { requestId: command.requestId, guildId, resetAt: 1795622400, optionId: 1 } });
    const ranked = { rank: 1, guildId, serverId: "local-1", name: "远征", badgeId: 4, leaderName: "测试", power: 2294226 };
    roundTrip({ version: 1, kind: "response", name: Protocol.GUILD_RANKING, id: "req", ok: true,
        body: { entries: [ranked], own: ranked } });
    for (const guildName of [guild.name, ""]) {
        roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED,
            body: { ...state, role: { ...state.role, guildName, power: guildName ? 2294226 : 0 } } });
    }
}

/** 验证草稿战力的队员身份、空队及资产版本。 */
function checkFormationPowerWire(): void {
    const requestId = "aad15d1b-be88-4b9e-8c84-075cbb9a52df";
    const request = { version: 1, kind: "request" as const, name: Protocol.FORMATION_POWER,
        id: "formation-power-test", body: { requestId, heroIds: [] } };
    roundTrip(request);
    roundTrip({ version: 1, kind: "response", name: Protocol.FORMATION_POWER,
        id: request.id, ok: true, body: { ...request.body, power: 0, assetRevision: 20 } });
}
/** VIP 首包保留未同步进度及领取回执中的实际奖励。 */
function checkVipWire(): void {
    const roleId = "d5b56852-e92e-42cd-a2c0-c1de31dbf65a";
    const requestId = "c9f13dc0-a332-482c-8b11-caf560f7bf58";
    const command = { requestId, taskId: 100100 };
    const request = { version: 1, kind: "request" as const, name: Protocol.VIP_CLAIM, id: "request-vip", body: command };
    roundTrip(request);
    const vip = { level: 1, tasks: [{ id: 100500, target: 20, progress: 0, claimed: false },
        { id: 100700, target: 3, claimed: false }] };
    const snap = { version: 1, kind: "event" as const, name: Protocol.STATE_CHANGED, body: { ...state, vip } };
    roundTrip(snap);
    roundTrip({ ...snap, body: { ...state, vip: { level: 13, tasks: [] } } });
    const notice = { schemaVersion: 1, roleId, receiptId: "20e8c72b-51ac-450e-930b-d5d06eedd153",
        assetRevision: 3, mode: "POPUP", requestId, items: [{ itemId: 900002, credited: 20 }], heroes: [] };
    const response = { ...request, kind: "response" as const, ok: true,
        body: { ...command, roleId, assetRevision: 3, notice } };
    roundTrip(response);
    checkResponseIdentity(response, roleId, [
        { ...response.body, notice: { ...notice, roleId: requestId } },
        { ...response.body, notice: { ...notice, assetRevision: 4 } },
    ]);
    if (process.argv.includes("--vip-java")) {
        const javaReceipt = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/vip-claim-wire.pb"));
        const javaState = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/vip-state-wire.pb"));
        const body = javaReceipt.body as typeof response.body;
        const snapshot = javaState.body as typeof snap.body;
        assert.equal(javaReceipt.name, Protocol.VIP_CLAIM);
        assert.equal(javaState.name, Protocol.STATE_CHANGED);
        assert.equal(body.roleId, snapshot.role.id);
        assert.equal(body.assetRevision, snapshot.revision);
        assert.deepEqual(body.notice.items, [{ itemId: 900002, credited: 20 }]);
        assert(snapshot.vip.tasks.some(task => task.id === body.taskId && task.claimed));
    }
}

/** 快速战斗报价与实际奖励通过二进制请求和回执往返。 */
function checkQuickBattleWire(): void {
    const info = { version: 1, kind: "request" as const, name: Protocol.CHAPTER_QUICK_BATTLE_INFO };
    roundTrip({ ...info, body: {} });
    const quote = { unlocked: true, usedCount: 3, maxCount: 4, costDiamonds: 200,
        resetAt: 1795536000, tavernFull: false };
    roundTrip({ ...info, kind: "response", ok: true, body: quote });
    const roleId = "10000000-1111-4111-8111-111111111111";
    const requestId = "20000000-1111-4111-8111-111111111111";
    const receiptId = "30000000-1111-4111-8111-111111111111";
    const command = { requestId, resetAt: quote.resetAt, usedCount: quote.usedCount };
    const request = { ...info, name: Protocol.CHAPTER_QUICK_BATTLE_CLAIM, body: command };
    roundTrip(request);
    const receipt = { requestId, receiptId, roleId, assetRevision: 8,
        state: { ...quote, usedCount: 4, costDiamonds: 0 },
        actual: { roleId, items: [{ itemId: 900001, requested: 100, credited: 100, ignored: 0, reason: "NONE" }],
            wallet: { goldBefore: 0, goldAfter: 100, diamondsBefore: 200, diamondsAfter: 200 },
            stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [],
            spirits: { schemaVersion: 1, items: [] }, heroes: [] },
        notice: { schemaVersion: 1, roleId, receiptId, requestId, assetRevision: 8, mode: "POPUP",
            items: [{ itemId: 900001, credited: 100 }], heroes: [] } };
    const response = { ...request, kind: "response" as const, ok: true, body: receipt };
    roundTrip(response);
    checkResponseIdentity(response, roleId, [
        { ...receipt, notice: { ...receipt.notice, roleId: requestId } },
        { ...receipt, notice: { ...receipt.notice, assetRevision: 9 } },
    ]);

    if (process.argv.includes("--quick-battle-java")) {
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/chapter-quick-battle.pb"));
        assert.equal(frame.name, Protocol.CHAPTER_QUICK_BATTLE_CLAIM);
        const body = frame.body as typeof receipt;
        assert.equal(body.state.usedCount, 1);
        assert.equal(body.state.costDiamonds, 50);
        assert(body.actual.items.length > 0);
    }
}

/** 协议帧往返必须保持结构和整数，不截取 Buffer 池其他字节。 */
function roundTrip(frame:any){const bytes=GameProtocolCodecUtils.encodeGameFrame(frame);assert(bytes instanceof ArrayBuffer);assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(bytes),frame);}
/** 经过二进制转换后，由应用连接入口核对嵌套角色和资产版本。 */
function checkResponseIdentity(frame: GameFrame, roleId: string, wrongBodies: readonly object[]): void {
    const read = (value: GameFrame) => GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(value));
    MainSocketOptionsUtils.validateResponse(read(frame), roleId);
    for (const body of wrongBodies) {
        const decoded = read({ ...frame, body });
        assert.throws(() => MainSocketOptionsUtils.validateResponse(decoded, roleId), /角色|资产版本/);
    }
}

/** 核对充值请求、持久回执、整数边界及当前角色归属，可选与 Java 交换二进制帧。 */
function checkCommerceWire(): void {
    const id = "ed38e48a-bb70-4a35-b079-4133430efe97";
    const request = { version: 1, kind: "request", id } as const;
    const response = { version: 1, kind: "response", id, ok: true } as const;
    const orderId = "b664cc5a-a05d-4943-a371-803e44cf4731";
    const roleId = "commerce-protocol-role";
    const sandboxToken = "test-sandbox-credential";
    const catalogVersion = "catalog-1";
    const quote = { productId: "recharge_gem_1", category: "RECHARGE_DIAMOND", currency: "CNY",
        priceMinor: 600, baseDiamonds: 60, firstBonusDiamonds: 60, rechargeCredit: 600 };
    const pending = { ...quote, orderId, catalogVersion, channelScope: "SANDBOX", channelSku: "cny-600",
        status: "PENDING", createdAt: 1796054400 };
    const order = { ...pending, status: "FULFILLED", paidAt: 1796054401, fulfilledAt: 1796054402 };
    const receipt = { orderId, receiptId: "receipt-1", roleId, serverId: "local-1", productId: quote.productId,
        actualBaseDiamonds: 60, actualBonusDiamonds: 60, rechargeCredit: 600,
        totalRecharge: Number.MAX_SAFE_INTEGER, assetRevision: 2 };
    const create = { ...request, name: Protocol.COMMERCE_ORDER_CREATE,
        body: { productId: quote.productId, catalogVersion, requestId: "bdd4ee3f-95b4-477c-9db6-9e72215e9d88" } };
    const created = { ...response, name: create.name, body: { order: pending, sandboxToken } };
    const confirmed = { ...response, name: Protocol.COMMERCE_SANDBOX_CONFIRM, body: { order, receipt } };
    const synced = { ...response, name: Protocol.COMMERCE_ORDER_SYNC,
        body: { orders: [order], receipts: [receipt], nextCursor: "next-page", totalRecharge: receipt.totalRecharge } };
    const event = { version: 1, kind: "event", name: Protocol.COMMERCE_ORDER_FULFILLED, body: receipt } as const;
    roundTrip({ ...request, name: Protocol.COMMERCE_CATALOG, body: {} });
    roundTrip({ ...response, name: Protocol.COMMERCE_CATALOG, body: { catalogVersion,
        products: [{ ...quote, firstBonusAvailable: true, minLevel: 1 }], totalRecharge: 0, sandboxEnabled: false } });
    roundTrip(create);
    roundTrip(created);
    roundTrip({ ...created, body: { order: pending } });
    assert(!GameProtocolLogUtils.formatServerFrame(created).includes(sandboxToken));
    roundTrip({ ...request, name: confirmed.name, body: { orderId, sandboxToken, outcome: "SUCCESS" } });
    roundTrip(confirmed);
    roundTrip({ ...confirmed, body: { order: { ...pending, status: "CANCELLED" } } });
    roundTrip({ ...request, name: synced.name, body: {} });
    roundTrip({ ...request, name: synced.name, body: { orderId } });
    roundTrip({ ...request, name: synced.name, body: { limit: 20, cursor: "next-page" } });
    roundTrip(synced);
    roundTrip({ ...synced, body: { orders: [], receipts: [], totalRecharge: 0 } });
    roundTrip(event);
    assert.equal(MainSocketOptionsUtils.validatePush(event, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(event, "other-role"));
    checkResponseIdentity(confirmed, roleId, [{ order, receipt: { ...receipt, roleId: "other-role" } }]);
    checkResponseIdentity(synced, roleId, [{ ...synced.body, receipts: [receipt, { ...receipt, roleId: "other-role" }] }]);
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...event,
        body: { ...receipt, totalRecharge: Number.MAX_SAFE_INTEGER + 1 } }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, name: event.name, body: {} }));
    const tsFixture = process.argv.find(arg => arg.startsWith("--commerce-create-ts="));
    if (tsFixture) {
        writeFileSync(tsFixture.slice("--commerce-create-ts=".length),
            new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(create)));
    }
    const javaFixture = process.argv.find(arg => arg.startsWith("--commerce-fulfilled-java="));
    if (javaFixture) {
        const bytes = readFileSync(javaFixture.slice("--commerce-fulfilled-java=".length));
        assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(bytes), event);
        console.log("PASS Java → TS commerce fulfillment push");
    }
    console.log("PASS commerce wire contracts, safe integers, and receipt ownership");
}

/** 四类福利共享状态载荷，签到的二签请求和领奖回执保留各自的签次与实际到账。 */
function checkRetentionWire(): void {
    const requestId = "30000000-3333-4333-8333-333333333333";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const request = { version: 1, kind: "request", id: requestId, name: Protocol.RETENTION_STATUS, body: {} } as const;
    const tier = { tierIndex: 1, rewards: [{ itemId: 900001, quantity: 100 }], state: "CLAIMABLE" };
    const progress = { requiredLevel: 7, periodKey: "LOGIN", progress: 1, visible: true, redDot: true,
        completed: false, tiers: [tier] };
    const status = { roleId, serverDate: "2026-12-14", revision: 4_294_967_297, nextResetAtSeconds: 1_797_264_000,
        paidMinor: 600, sevenDayLogin: progress,
        monthlySignIn: { ...progress, requiredLevel: 6, periodKey: "2026-12", signedToday: 1, openingMonth: true,
            tiers: [{ ...tier, state: "CLAIMED", bonusState: "CLAIMABLE" }] },
        rechargeDaysLow: { ...progress, requiredLevel: 6, periodKey: "1", thresholdMinor: 99 },
        rechargeDaysHigh: { ...progress, requiredLevel: 13, periodKey: "1", thresholdMinor: 1499, progress: 0,
            redDot: false, tiers: [{ ...tier, state: "LOCKED" }] } };
    const reply = { ...request, kind: "response", ok: true, body: status } as const;
    roundTrip(request);
    roundTrip(reply);
    checkResponseIdentity(reply, roleId, [{ ...status, roleId: "other-role" }]);

    const { Kind, Slot } = mxzg.game.RetentionClaimRequest;
    const claim = { ...request, name: Protocol.RETENTION_CLAIM };
    const command = { requestId, kind: Kind.MONTHLY_SIGN_IN, periodKey: status.monthlySignIn.periodKey,
        tierIndex: 1, slot: Slot.PRIMARY };
    for (const body of [command, { ...command, slot: Slot.BONUS },
        { ...command, kind: Kind.SEVEN_DAY_LOGIN, periodKey: progress.periodKey },
        { ...command, kind: Kind.RECHARGE_DAYS_LOW, periodKey: status.rechargeDaysLow.periodKey },
        { ...command, kind: Kind.RECHARGE_DAYS_HIGH, periodKey: status.rechargeDaysHigh.periodKey }]) {
        roundTrip({ ...claim, body });
    }
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...claim, body: { ...command, kind: 5 } }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...claim, body: { ...command, slot: 3 } }));
    const actual = { roleId, items: [{ itemId: 900001, requested: 100, credited: 100, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 100, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const receipt = { requestId, receiptId: "receipt-1", roleId, assetRevision: 4_294_967_298, actual, status };
    const claimed = { ...reply, name: claim.name, body: receipt };
    roundTrip(claimed);
    checkResponseIdentity(claimed, roleId, [
        { ...receipt, roleId: "other-role" },
        { ...receipt, actual: { ...actual, roleId: "other-role" } },
        { ...receipt, status: { ...status, roleId: "other-role" } },
    ]);
    const changed = { version: 1, kind: "event", name: Protocol.RETENTION_CHANGED, body: status } as const;
    roundTrip(changed);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other-role"));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, name: changed.name }));

    if (process.argv.includes("--retention-java")) {
        const result = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/retention-claim-wire.pb"));
        const event = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/retention-changed-wire.pb"));
        assert.equal(result.name, claim.name);
        assert.equal(event.name, changed.name);
        const body = result.body as typeof receipt;
        MainSocketOptionsUtils.validateResponse(result, body.roleId);
        assert.equal(MainSocketOptionsUtils.validatePush(event, body.roleId), true);
        assert.deepEqual(event.body, body.status);
        assert.equal(body.status.sevenDayLogin.tiers[0].state, "CLAIMED");
        console.log("PASS Java → TS retention claim and changed");
    }
}

/** 空阵与空基准保留区别，跨角色回包不可投递。可与隔离 Java WebSocket 交换真实帧。 */
function checkHeroAdviceWire(): void {
    const roleId = "hero-advice-owner";
    const request = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333318", name: Protocol.HERO_ADVICE_STATUS, body: {} } as const;
    const reply = { ...request, kind: "response", ok: true, body: { roleId, heroes: [] } } as const;
    const score = { totalScore: 4_294_967_897, levelScore: 100, equipScore: 4_294_967_297, starScore: 500,
        gradeScore: 0, goddessScore: 0, guildTechScore: 0, spiritScore: 0 };
    const hero = { heroId: "hero-1", templateId: 10105008, position: 2, level: 1, star: 5, tier: 0,
        currentScore: score, hasServerPeak: false };
    roundTrip(request);
    roundTrip(reply);
    roundTrip({ ...reply, body: { roleId, heroes: [hero] } });
    roundTrip({ ...reply, body: { roleId, heroes: [{ ...hero, hasServerPeak: true, serverPeakScore: score }] } });
    checkResponseIdentity(reply, roleId, [{ roleId: "other-role", heroes: [] }]);
    const dir = process.env.MXZG_HERO_ADVICE_WIRE;
    if (dir) {
        writeFileSync(join(dir, "advice-query.pb"), new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(request)));
        if (process.env.MXZG_HERO_ADVICE_REPLY) {
            const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(dir, "advice-reply.pb")));
            assert.equal(frame.name, Protocol.HERO_ADVICE_STATUS);
            const state = frame.body as { roleId: string; heroes: (typeof hero)[] };
            MainSocketOptionsUtils.validateResponse(frame, state.roleId);
            assert.equal(state.heroes[0].templateId, hero.templateId);
            assert.equal(state.heroes[0].currentScore.levelScore, 100);
            assert.equal(state.heroes[0].hasServerPeak, true);
            console.log("PASS Java → TS heroAdvice.status");
        }
    }
}

/** 秘境商城往返保留成交明细，并隔离顶层、冻结货架与实际发奖的角色。 */
function checkSecretShopWire(): void {
    const roleId = "secret-shop-role";
    const requestId = "70000000-3333-4333-8333-333333333326";
    const offer = { productId: 1, itemId: 20105015, quantity: 50, costItemId: 901817, costQuantity: 35, buyLimit: 0 };
    const state = { roleId, currencyItemId: offer.costItemId, offers: [offer] };
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333325",
        name: Protocol.SECRET_SHOP_LIST, body: {} } as const;
    const listed = { ...query, kind: "response", ok: true, body: state } as const;
    const buy = { ...query, id: requestId, name: Protocol.SECRET_SHOP_BUY,
        body: { requestId, productId: offer.productId, count: 2 } };
    const actual = { roleId, items: [{ itemId: offer.itemId, requested: 100, credited: 100, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [{ itemId: offer.itemId, instanceId: "9007199254740993", beforeQuantity: 0, quantity: 100, afterQuantity: 100 }],
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const receipt = { ...buy.body, roleId, receiptId: "70000000-3333-4333-8333-333333333327",
        assetRevision: 4_294_967_298, actual, state };
    const bought = { ...buy, kind: "response", ok: true, body: receipt } as const;
    for (const frame of [query, listed, buy, bought]) {
        roundTrip(frame);
    }
    const other = { ...state, roleId: "other" };
    checkResponseIdentity(listed, roleId, [other]);
    checkResponseIdentity(bought, roleId, [
        { ...receipt, roleId: "other" },
        { ...receipt, state: other },
        { ...receipt, actual: { ...actual, roleId: "other" } },
    ]);
}

/** 成长礼包保留充值分、永久购买状态与日奖归属，回执冻结跨日领取日期。 */
function checkGrowthGiftWire(): void {
    const roleId = "growth-gift-role";
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333328",
        name: Protocol.GROWTH_GIFT_STATUS, body: {} } as const;
    const tier = { tierId: 1, needRecharge: 99, showNeedRecharge: 0, visible: true, unlocked: true, purchased: false,
        costDiamonds: 238, rewards: [{ itemId: 900701, quantity: 1 }] };
    const state = { roleId, totalRecharge: 99, currentTierId: 1, nextTierNeedRecharge: 499, supremeCardActive: true,
        dailyClaimed: false, dailyRewards: [{ itemId: 900002, quantity: 20 }], tiers: [tier] };
    const status = { ...query, kind: "response", ok: true, body: state } as const;
    const buy = { ...query, id: "70000000-3333-4333-8333-333333333329", name: Protocol.GROWTH_GIFT_BUY,
        body: { requestId: "70000000-3333-4333-8333-333333333330", tierId: tier.tierId } };
    const claim = { ...query, id: "70000000-3333-4333-8333-333333333331", name: Protocol.GROWTH_GIFT_DAILY_CLAIM,
        body: { requestId: "70000000-3333-4333-8333-333333333332" } };
    const actual = { roleId, items: [], wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 400, diamondsAfter: 162 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const purchased = { ...state, tiers: [{ ...tier, purchased: true }] };
    const bought = { ...buy, kind: "response", ok: true, body: { ...buy.body, roleId,
        receiptId: "70000000-3333-4333-8333-333333330001", assetRevision: 4_294_967_298, actual, state: purchased } } as const;
    const claimed = { ...claim, kind: "response", ok: true, body: { ...claim.body, roleId, tierId: 1,
        claimDate: "2026-12-17", receiptId: "70000000-3333-4333-8333-333333330002", assetRevision: 4_294_967_299,
        actual: { ...actual, wallet: { ...actual.wallet, diamondsBefore: 162, diamondsAfter: 182 } },
        state: { ...purchased, dailyClaimed: true } } } as const;
    for (const frame of [query, status, buy, bought, claim, claimed]) {
        roundTrip(frame);
    }
    checkResponseIdentity(status, roleId, [{ ...state, roleId: "other" }]);
    for (const frame of [bought, claimed]) {
        const receipt = frame.body;
        checkResponseIdentity(frame, roleId, [
            { ...receipt, roleId: "other" },
            { ...receipt, state: { ...receipt.state, roleId: "other" } },
            { ...receipt, actual: { ...receipt.actual, roleId: "other" } },
        ]);
    }
}

/** 殿堂榜允许展示他人，只有当前角色能接收状态及两种操作的冻结回执和到账明细。 */
function checkHeroPalaceWire(): void {
    const roleId = "palace-role", originServerId = "local-1", palaceType = 1;
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333333",
        name: Protocol.HERO_PALACE_STATUS, body: {} } as const;
    const leader = { rankNo: 1, roleId: "other", name: "先行者", level: 90, headId: 8, borderId: 14,
        imageId: 6, power: 4_294_967_298 };
    const board = { palaceType, noticeId: 181, seats: [leader, { ...leader, rankNo: 2, roleId, name: "本人" }],
        rewards: [1005014, 1005015, 1005016].map(itemId => ({ itemId, quantity: 1 })) };
    const state = { roleId, originServerId, requiredLevel: 20, servers: [{ originServerId, boards: [board] }],
        claimedTypes: [], worshippedTypes: [], canClaim: true, canWorship: true };
    const status = { ...query, kind: "response", ok: true, body: state } as const;
    const worship = { ...query, id: "70000000-3333-4333-8333-333333333334", name: Protocol.HERO_PALACE_WORSHIP,
        body: { requestId: "70000000-3333-4333-8333-333333330001", originServerId, palaceType } };
    const claim = { ...query, id: "70000000-3333-4333-8333-333333333335", name: Protocol.HERO_PALACE_CLAIM,
        body: { requestId: "70000000-3333-4333-8333-333333330002", palaceType } };
    const actual = { roleId, items: [{ itemId: 900001, requested: 30000, credited: 30000, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 30000, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const worshipped = { ...worship, kind: "response", ok: true, body: { ...worship.body, roleId, rankNo: 0,
        receiptId: "70000000-3333-4333-8333-333333330003", assetRevision: 4_294_967_297, actual,
        state: { ...state, worshippedTypes: [palaceType], canWorship: false } } } as const;
    const claimed = { ...claim, kind: "response", ok: true, body: { ...claim.body, roleId, originServerId, rankNo: 2,
        receiptId: "70000000-3333-4333-8333-333333330004", assetRevision: 4_294_967_298,
        actual: { ...actual, wallet: { ...actual.wallet, goldBefore: 30000 },
            items: [{ itemId: 1005015, requested: 1, credited: 1, ignored: 0, reason: "NONE" }],
            stacks: [{ itemId: 1005015, instanceId: "stack:1005015", beforeQuantity: 0, quantity: 1, afterQuantity: 1 }] },
        state: { ...worshipped.body.state, claimedTypes: [palaceType], canClaim: false } } } as const;
    for (const frame of [query, status, worship, worshipped, claim, claimed]) {
        assert.ok(Protocol.findProtocol(frame.name), frame.name);
        roundTrip(frame);
    }
    checkResponseIdentity(status, roleId, [{ ...state, roleId: "other" }]);
    for (const frame of [worshipped, claimed]) {
        const receipt = frame.body;
        checkResponseIdentity(frame, roleId, [
            { ...receipt, roleId: "other" },
            { ...receipt, actual: { ...receipt.actual, roleId: "other" } },
            { ...receipt, state: { ...receipt.state, roleId: "other" } },
        ]);
    }
}

/** 录像列表允许出现其他角色，英雄镜像属于发送者。八个回应的顶层 roleId 只能是当前查看者。 */
function checkVideoShareWire(): void {
    const roleId = "00000000-0000-4000-8000-000000000000";
    const requestId = "11111111-1111-4111-8111-111111111111";
    const shareId = "22222222-2222-4222-8222-222222222222";
    const hero = { id: "33333333-3333-4333-8333-333333333333", templateId: 10304017, level: 50, star: 5 };
    const entries = Array.from({ length: 30 }, (_, index) => {
        const peer = "44444444-4444-4444-8444-" + String(index + 1).padStart(12, "0");
        return { entryId: String(100 + index), replayId: String(200 + index), videoType: 1, scenario: "arena:pvp:" + peer,
            attacker: { roleId, name: "攻方", power: 4_294_967_297 }, defender: { roleId: peer, name: "守方" },
            won: true, createdAtSeconds: 1_800_028_800 - index };
    });
    const summary = entries[0];
    const entryId = summary.entryId;
    const battleReport = { schemaVersion: 1, scenario: summary.scenario, outcome: "ATTACKER_WIN", rounds: 1,
        units: [], phases: [], goddesses: [], dragons: [] };
    const detail = { shareId, senderRoleId: summary.defender.roleId, hero, skills: [{ skillId: 10001, level: 2 }],
        godEquipment: [], artifacts: [], artifactSlots: [], attributes: [{ type: 1, value: 4_294_967_299 }] };
    const request = { version: 1, kind: "request", id: requestId } as const;
    const receipt = { requestId, entryId };
    const share = { requestId, shareId, chatMessageId: "9007199254740993" };
    roundTrip({ ...request, name: Protocol.VIDEO_REPLAY, body: { shareId } });
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, kind: "response", ok: true,
        name: Protocol.VIDEO_REPLAY, body: { roleId, summary, battleReport: { ...battleReport,
            attackerName: "a".repeat(GAME_FRAME_LIMIT) } } }), /协议帧超限/);
    let rejected = 0;
    for (const [name, args, result] of [
        [Protocol.VIDEO_HALL, { videoType: 1 }, { videoType: 1, enabledTypes: [1, 2], entries }],
        [Protocol.VIDEO_PERSONAL, { kind: 2 }, { kind: 2, entries }],
        [Protocol.VIDEO_REPLAY, { entryId }, { summary, battleReport }],
        [Protocol.HERO_SHARE_DETAIL, { shareId }, detail],
        [Protocol.VIDEO_KEEP, receipt, { ...receipt, action: Protocol.VIDEO_KEEP }],
        [Protocol.VIDEO_UNKEEP, receipt, { ...receipt, action: Protocol.VIDEO_UNKEEP }],
        [Protocol.VIDEO_SHARE, { ...receipt, channel: 2 }, { ...share, action: Protocol.VIDEO_SHARE }],
        [Protocol.HERO_SHARE, { requestId, heroId: hero.id, channel: 3 }, { ...share, action: Protocol.HERO_SHARE }],
    ] as const) {
        assert.ok(Protocol.findProtocol(name));
        const response = { ...request, name, kind: "response", ok: true, body: { roleId, ...result } };
        roundTrip({ ...request, name, body: args });
        roundTrip(response);
        // 换号后旧连接的回包不得投递给列表中的任何一位对手。另测缺失归属，避免只依赖通用可选字段检查。
        const frame = GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(response));
        MainSocketOptionsUtils.validateResponse(frame, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: result }, roleId), /角色/);
        for (const { defender } of entries) {
            assert.throws(() => MainSocketOptionsUtils.validateResponse(frame, defender.roleId), /角色/);
            rejected++;
        }
    }
    assert.equal(rejected, 240);
    console.log('Video/share: 8 protocols, 240 cross-role and 8 missing-owner replies rejected');
    const directory = process.env.MXZG_VIDEO_FRAMES;
    if (directory) {
        checkVideoJavaFrames(directory, process.env.MXZG_VIDEO_TS_FRAMES);
    }
}

/** 三条神装写操作的请求和回执均需无损往返，保留候选版本有无、锁定顺序、真实扣费和资产版本。 */
function checkGodEquipmentImproveWire(): void {
    const roleId = "00000000-0000-4000-8000-000000000000";
    const requestId = "11111111-1111-4111-8111-111111111111";
    const instanceId = "22222222-2222-4222-8222-222222222222";
    const instanceIds = [instanceId, "33333333-3333-4333-8333-333333333333"];
    const header = { version: 1, kind: "request", id: requestId } as const;
    const target = { requestId, instanceId };
    const washModifiers = [{ type: 220, level: 20, locked: true }, { type: 223, level: 20, locked: false }];
    const consumed = [{ itemId: 901814, quantity: 4 }, { itemId: 900001, quantity: 100000 }, { itemId: 900002, quantity: 50 }];
    const rewards = [{ itemId: 901814, quantity: 91 }, { itemId: 900001, quantity: 4_294_967_296 }];
    const wash = Protocol.HERO_GOD_EQUIPMENT_WASH;
    const save = Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE;
    const recycle = Protocol.HERO_GOD_EQUIPMENT_RECYCLE;
    roundTrip({ ...header, name: wash, body: { ...target, lockSorts: [] } });
    roundTrip({ ...header, name: save, body: target });
    roundTrip({ ...header, name: save, body: { ...target, expectedCandidateRevision: 0 } });
    for (const [name, body, result] of [
        [wash, { ...target, lockSorts: [1] }, { ...target, washNum: 19, candidateRevision: 19, washModifiers, consumed }],
        [save, { ...target, expectedCandidateRevision: 19 }, { ...target, candidateRevision: 19 }],
        [recycle, { requestId, instanceIds }, { requestId, instanceIds, rewards }],
    ] as const) {
        assert.ok(Protocol.findProtocol(name));
        roundTrip({ ...header, name, body });
        const receipt = { ...result, assetRevision: 4_294_967_297 };
        const response = { ...header, name, kind: "response", ok: true, body: { ...receipt, roleId } };
        roundTrip(response);
        const frame = GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(response));
        MainSocketOptionsUtils.validateResponse(frame, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(frame, instanceId), /角色/);
        assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: receipt }, roleId), /角色/);
    }

    const directory = process.env.MXZG_GOD_EQUIPMENT_FRAMES;
    const output = process.env.MXZG_GOD_EQUIPMENT_TS_FRAMES;
    if (!directory) {
        return;
    }
    if (output) {
        assert.notEqual(resolve(output), resolve(directory));
        mkdirSync(output, { recursive: true });
    }
    for (const name of [wash, save, recycle]) {
        const read = (kind: "request" | "response") => {
            const file = name + "-" + kind + ".pb";
            const bytes = readFileSync(join(directory, file));
            assert.ok(bytes.length <= GAME_FRAME_LIMIT);
            const frame = GameProtocolCodecUtils.decodeGameFrame(bytes);
            assert.equal(frame.kind, kind);
            assert.equal(frame.name, name);
            roundTrip(frame);
            if (output) {
                writeFileSync(join(output, file), new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(frame)));
            }
            return frame;
        };
        const request = read("request");
        const response = read("response");
        assert.equal(response.id, request.id);
        assert.equal(response.ok, true);
        const result = response.body as { roleId: string; requestId: string };
        assert.equal(result.requestId, (request.body as { requestId: string }).requestId);
        MainSocketOptionsUtils.validateResponse(response, result.roleId);
    }
    console.log("PASS Java/TS god equipment wash, save and recycle: 6 real WebSocket frames");
}

/** 显式零价、零号基础属性和回包角色都要保留。 */
function checkHeroAwakenWire(): void {
    const name = Protocol.HERO_AWAKEN_SELECT;
    const body = { requestId: "r", heroId: "h", baseIndex: 0, specialIndices: [5, 2], expectedCostDiamonds: 0 };
    const frame = { version: 1, name, kind: "request", id: "x", connectionId: "a", body } as GameFrame;
    const roundTrip = GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(frame));
    assert.deepEqual(roundTrip.body, body);
    const response = { ...frame, kind: "response", ok: true, body: { roleId: "owner", assetRevision: 1 } } as GameFrame;
    MainSocketOptionsUtils.validateResponse(response, "owner");
    assert.throws(() => MainSocketOptionsUtils.validateResponse(response, "other"));
    assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...response, body: {} }, "owner"));
    checkJavaWireFrames([name], process.env.MXZG_HERO_AWAKEN_FRAMES, process.env.MXZG_HERO_AWAKEN_TS_FRAMES);
}

/** 评论不参与资产版本递增，外层及发评快照都须属于当前角色。 */
function checkHeroCommentWire(): void {
    const names = [Protocol.HERO_COMMENT_LIST, Protocol.HERO_COMMENT_LIKE_HERO,
        Protocol.HERO_COMMENT_POST, Protocol.HERO_COMMENT_VOTE];
    const roleId = "comment-role";
    for (const name of names) {
        const body = { roleId, state: { roleId } };
        const frame = { version: 1, name, kind: "response", ok: true, body } as GameFrame;
        MainSocketOptionsUtils.validateResponse(frame, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(frame, "other"));
        assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: {} }, roleId));
        if (name === Protocol.HERO_COMMENT_POST) {
            const other = { roleId, state: { roleId: "other" } };
            assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: other }, roleId));
        }
    }
    checkJavaWireFrames(names, process.env.MXZG_HERO_COMMENT_FRAMES, process.env.MXZG_HERO_COMMENT_TS_FRAMES);
}

/** 验证遗迹读写协议的归属与 Java 原始帧。重编码必须逐字节相同。 */
function checkRuinsWire(): void {
    const names = [Protocol.RUINS_STATE, Protocol.RUINS_CHALLENGE, Protocol.RUINS_BUY_COUNT,
        Protocol.RUINS_CLAIM_STAR_REWARD, Protocol.RUINS_SWEEP, Protocol.RUINS_RANK];
    const roleId = "ruins-role";
    const state = { roleId, assetRevision: 7 };
    for (const name of names) {
        const body = { roleId, assetRevision: 7, state, own: { id: roleId } };
        const frame = { version: 1, name, kind: "response", ok: true, body } as GameFrame;
        MainSocketOptionsUtils.validateResponse(frame, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(frame, "other"));
        if (name === Protocol.RUINS_RANK) {
            assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: { ...body, own: { id: "other" } } }, roleId));
        } else if (name !== Protocol.RUINS_STATE) {
            assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: { ...body, state: { ...state, roleId: "other" } } }, roleId));
            assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...frame, body: { ...body, assetRevision: 6 } }, roleId));
        }
    }
    checkJavaWireFrames(names, process.env.MXZG_GOD_RELIC_FRAMES, process.env.MXZG_GOD_RELIC_TS_FRAMES);
}

/** 有 Java 样本目录时校验每对信封，输出目录只接收与原始字节完全相符的帧。 */
function checkJavaWireFrames(names: readonly string[], directory?: string, output?: string): void {
    if (!directory) {
        return;
    }
    if (output) {
        assert.notEqual(resolve(output), resolve(directory));
        mkdirSync(output, { recursive: true });
    }
    for (const name of names) {
        const read = (kind: "request" | "response") => {
            const file = name + "-" + kind + ".pb";
            const bytes = readFileSync(join(directory, file));
            assert.ok(bytes.length <= GAME_FRAME_LIMIT);
            const frame = GameProtocolCodecUtils.decodeGameFrame(bytes);
            assert.equal(frame.kind, kind);
            assert.equal(frame.name, name);
            roundTrip(frame);
            if (output) {
                const regenerated = Buffer.from(GameProtocolCodecUtils.encodeGameFrame(frame));
                assert.deepEqual(regenerated, bytes, file);
                writeFileSync(join(output, file), regenerated);
            }
            return frame;
        };
        const request = read("request");
        const response = read("response");
        assert.equal(response.id, request.id);
        assert.equal(response.ok, true);
        const result = response.body as { roleId: string; requestId: string };
        assert.equal(result.requestId, (request.body as { requestId: string }).requestId);
        MainSocketOptionsUtils.validateResponse(response, result.roleId);
        if (name === Protocol.RUINS_CHALLENGE) {
            const reports = (response.body as { battleReports: object[] }).battleReports;
            for (const report of reports) {
                BattleReplayUtils.encodeVerified(report);
            }
        }
    }
    console.log("PASS Java/TS", names[0].slice(0, names[0].lastIndexOf(".")), names.length * 2, "frames");
}

/** 读取隔离库 WebSocket 样本，完整验证两种原始战报，并将 TS 重编码帧交回 Java 逐条复核。 */
function checkVideoJavaFrames(directory: string, output?: string): void {
    if (output) {
        assert.notEqual(resolve(directory), resolve(output));
        mkdirSync(output, { recursive: true });
    }
    const names = [Protocol.VIDEO_HALL, Protocol.VIDEO_PERSONAL, Protocol.VIDEO_REPLAY, Protocol.HERO_SHARE_DETAIL,
        Protocol.VIDEO_KEEP, Protocol.VIDEO_UNKEEP, Protocol.VIDEO_SHARE, Protocol.HERO_SHARE, Protocol.CHAT_HISTORY];
    const writes = [Protocol.VIDEO_KEEP, Protocol.VIDEO_UNKEEP, Protocol.VIDEO_SHARE, Protocol.HERO_SHARE];
    const cases = [...names, "video.replay-plunder", ...writes.map(name => name + "-conflict")];
    let maxFrameBytes = 0;
    for (const sample of cases) {
        const name = sample.replace(/-(?:plunder|conflict)$/, "");
        const read = (kind: string) => {
            const file = sample + "-" + kind + ".pb";
            const bytes = readFileSync(join(directory, file));
            maxFrameBytes = Math.max(maxFrameBytes, bytes.byteLength);
            assert.ok(bytes.byteLength <= GAME_FRAME_LIMIT);
            const frame = GameProtocolCodecUtils.decodeGameFrame(bytes);
            assert.equal(frame.kind, kind);
            assert.equal(frame.name, name);
            const encoded = GameProtocolCodecUtils.encodeGameFrame(frame);
            assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(encoded), frame);
            if (output) {
                writeFileSync(join(output, file), new Uint8Array(encoded));
            }
            return frame;
        };
        const request = read("request");
        const reply = read("response");
        assert.equal(reply.id, request.id);
        if (sample.endsWith("-conflict")) {
            assert.equal(reply.ok, false);
            assert.equal((reply.error as { code: string }).code, "IDEMPOTENCY_CONFLICT");
            continue;
        }
        assert.equal(reply.ok, true);
        if (name === Protocol.CHAT_HISTORY) {
            const { messages } = reply.body as { messages: { share?: { shareType: string } }[] };
            assert.deepEqual(new Set(messages.flatMap(m => m.share ? [m.share.shareType] : [])), new Set(["VIDEO", "HERO"]));
            continue;
        }
        const { roleId } = reply.body as { roleId: string };
        assert.ok(roleId);
        MainSocketOptionsUtils.validateResponse(reply, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(reply, "wrong-role"), /角色/);
        if (name === Protocol.VIDEO_REPLAY) {
            const { summary, battleReport } = reply.body as { summary: { scenario: string; videoType: number }; battleReport: object };
            const replay = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(battleReport));
            const plunder = sample.endsWith("-plunder");
            assert.equal(summary.videoType, plunder ? 2 : 1);
            assert.equal(replay.scenario, summary.scenario);
            assert.match(replay.scenario, plunder ? /^world-boss-plunder:/ : /^arena:pvp:/);
            assert.equal(replay.maxRounds, plunder ? 15 : 20);
            console.log(sample, "encodeVerified PASS, response bytes", GameProtocolCodecUtils.encodeGameFrame(reply).byteLength);
        }
    }
    console.log('Video/share Java ↔ TS:', cases.length * 2, 'frames, max bytes', maxFrameBytes);
}

/** 庇护所读写和主动推送共用角色隔离。榜单允许他人上榜，个人条目只认当前角色。 */
function checkShelterWire(): void {
    const roleId = "shelter-role";
    const heroId = "11111111-1111-4111-8111-111111111111";
    const requestId = "70000000-3333-4333-8333-333333333351";
    const query = { version: 1, kind: "request", id: requestId, name: Protocol.SHELTER_STATE, body: {} } as const;
    const fighter = { slot: 1, templateId: 10304017, star: 1, level: 58, hp: 1, maxHp: 10001, hpRate: 1, power: 30000 };
    const reward = { itemId: 901401, quantity: 100 };
    const buff = { attrId: 102, value: 50 };
    const state = { roleId, roundId: 4_294_967_297, startedAtSeconds: 1_800_028_800, endsAtSeconds: 1_800_201_600,
        maxClearedFloor: 100, maxClearedAtSeconds: 1_800_028_900, startFloor: 96, currentFloor: 101,
        revision: 4_294_967_299, winTimes: 25, teamLocked: true, team: [{ ...fighter, heroId }], bosses: [fighter],
        grids: [{ gridX: 1, gridY: 1, unlocked: true, flipped: false, collected: false, eventId: 0, gridType: 0 }],
        buffs: [buff], inventory: [{ itemId: 901603, quantity: 2, usedInRound: 1 }],
        shop: [{ shopIndex: 1, configId: 1, reward, cost: 60, discount: 80, purchased: false }],
        claimedKillRewards: [5, 10], earnings: [reward], mapId: "map38" };
    const status = { ...query, kind: "response", ok: true, body: state } as const;
    const own = { rank: 51, id: roleId, serverId: "local-1", name: "庇护", score: 100,
        level: 50, headId: 1, borderId: 0, badgeId: 0, leaderName: "" };
    const rank = { roleId, own, entries: [{ ...own, rank: 1, id: "other", score: 200 }] };
    const ranking = { ...status, name: Protocol.SHELTER_RANK, body: rank };
    const changed = { version: 1, kind: "event", name: Protocol.SHELTER_CHANGED, body: state } as const;
    for (const name of [query.name, ranking.name, changed.name]) {
        assert.ok(Protocol.findProtocol(name));
    }
    roundTrip(query);
    roundTrip(status);
    roundTrip({ ...query, name: ranking.name });
    roundTrip(ranking);
    roundTrip(changed);
    checkResponseIdentity(status, roleId, [{ ...state, roleId: "other" }]);
    checkResponseIdentity(ranking, roleId, [{ ...rank, roleId: "other" }, { ...rank, own: { ...own, id: "other" } }]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other"));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...query, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: query.name }));

    const actual = { roleId, items: [], stacks: [], wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const battleReport = { schemaVersion: 1, scenario: "shelter:101:1", outcome: "ATTACKER_WIN", rounds: 1,
        units: [], phases: [], goddesses: [], dragons: [] };
    const coord = { gridX: 1, gridY: 1 };
    const common = { requestId, expectedRoundId: state.roundId, expectedFloor: state.currentFloor };
    for (const [name, args, extra] of [
        [Protocol.SHELTER_LOCK_TEAM, { heroIds: [heroId] }, {}],
        [Protocol.SHELTER_CHALLENGE, { heroSlot: 1, bossIndex: 1, skipReplay: true }, { battleReport }],
        [Protocol.SHELTER_FLIP_GRID, coord, { buff }],
        [Protocol.SHELTER_COLLECT_GRID, coord, { specialItem: { itemId: 901602, quantity: 1 } }],
        [Protocol.SHELTER_NEXT_FLOOR, {}, {}],
        [Protocol.SHELTER_USE_ITEM, { itemId: 901602, heroSlot: 1 }, {}],
        [Protocol.SHELTER_USE_ITEM, { itemId: 901603, bossIndex: 5 }, {}],
        [Protocol.SHELTER_USE_ITEM, { itemId: 901604 }, {}],
        [Protocol.SHELTER_CLAIM_KILL_REWARD, { kills: 5 }, { actual }],
        [Protocol.SHELTER_SHOP_BUY, { shopIndex: 1 }, { actual }],
    ] as const) {
        assert.ok(Protocol.findProtocol(name));
        const body = { roleId, requestId, receiptId: "70000000-3333-4333-8333-333333333361", assetRevision: 4_294_967_301,
            operation: name.slice("shelter.".length).replace(/[A-Z]/g, c => "_" + c).toUpperCase(),
            skipReplay: name === Protocol.SHELTER_CHALLENGE, state, ...extra };
        const response = { ...status, name, body };
        roundTrip({ ...query, name, body: { ...common, ...args } });
        roundTrip(response);
        checkResponseIdentity(response, roleId, [{ ...body, roleId: "other" }, { ...body, state: { ...state, roleId: "other" } },
            { ...body, actual: { ...actual, roleId: "other" } }, ...("actual" in extra ? [{ ...body, actual: undefined }] : [])]);
    }
}

/** 技能店版本与英雄天赋槽位独立往返，逐层拒绝跨角色的回执、到账和货架。 */
function checkTalentWire(): void {
    const roleId = "talent-role";
    const heroId = "11111111-1111-4111-8111-111111111111";
    const requestId = "70000000-3333-4333-8333-333333333343";
    const expectedShelfVersion = 4_294_967_297;
    const query = { version: 1, kind: "request", id: requestId, name: Protocol.TALENT_SHOP_STATUS, body: {} } as const;
    const state = { roleId, shelfVersion: expectedShelfVersion, freeRefreshCount: 2, freeRefreshLimit: 3,
        nextFreeRefreshAtSeconds: 1_799_000_000, paidRefreshUsed: 0, paidRefreshLimit: 20,
        paidRefreshCost: { itemId: 901401, quantity: 200 }, items: [{ slotIndex: 1, configId: 41, itemId: 920001,
            quantity: 1, price: { itemId: 900002, quantity: 1600 }, discount: 80, purchased: false }] };
    const status = { ...query, kind: "response", ok: true, body: state } as const;
    roundTrip(query);
    roundTrip(status);
    checkResponseIdentity(status, roleId, [{ ...state, roleId: "other" }]);

    const actual = { roleId, items: [], stacks: [], wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const slot = 2;
    const skillType = 150010001;
    const common = { roleId, requestId, receiptId: "70000000-3333-4333-8333-333333333346", assetRevision: 4_294_967_301 };
    for (const [name, operation, level] of [[Protocol.HERO_TALENT_LEARN, "LEARN", 1],
        [Protocol.HERO_TALENT_UPGRADE, "UPGRADE", 2], [Protocol.HERO_TALENT_FORGET, "FORGET", 0]] as const) {
        const args = { requestId, heroId, slot };
        const learned = { slot, skillType: level ? skillType : 0, level };
        const hero = { id: heroId, templateId: 10505001, level: 100, star: 11, talents: { slots: [learned] } };
        const body = { ...common, operation, heroId, ...learned, hero, ...(level ? {} : { actual }) };
        const response = { ...status, name, body };
        assert.ok(Protocol.findProtocol(name));
        roundTrip({ ...query, name, body: operation === "LEARN" ? { ...args, skillType } : args });
        roundTrip(response);
        checkResponseIdentity(response, roleId, [{ ...body, roleId: "other" }, { ...body, actual: { ...actual, roleId: "other" } },
            ...(level ? [] : [{ ...body, actual: undefined }])]);
    }
    for (const [name, operation, slotIndex] of [[Protocol.TALENT_SHOP_REFRESH, "REFRESH", 0],
        [Protocol.TALENT_SHOP_BUY, "BUY", 1]] as const) {
        const args = { requestId, expectedShelfVersion };
        const body = { ...common, operation, slotIndex, state, ...(slotIndex ? { actual } : {}) };
        const response = { ...status, name, body };
        assert.ok(Protocol.findProtocol(name));
        roundTrip({ ...query, name, body: slotIndex ? { ...args, slotIndex } : args });
        roundTrip(response);
        checkResponseIdentity(response, roleId, [{ ...body, roleId: "other" }, { ...body, actual: { ...actual, roleId: "other" } },
            { ...body, state: { ...state, roleId: "other" } }, ...(slotIndex ? [{ ...body, actual: undefined }] : [])]);
    }
}

/** 星盘五条协议往返，四种回执分别验证角色、到账明细和星盘状态归属。 */
function checkAstrolabeWire(): void {
    const roleId = "astrolabe-role";
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333337",
        name: Protocol.ASTROLABE_STATUS, body: {} } as const;
    const state = { roleId, requiredLevel: 30, maxStar: 31, currentMainStar: 27, active: false,
        activeElements: [1, 2, 3, 4], litNodes: [], canDrawElement: true, canActivate: false, canLight: false };
    const status = { ...query, kind: "response", ok: true, body: state } as const;
    assert.ok(Protocol.findProtocol(query.name), query.name);
    roundTrip(query);
    roundTrip(status);
    checkResponseIdentity(status, roleId, [{ ...state, roleId: "other" }]);

    const complete = { ...state, activeElements: [1, 2, 3, 4, 5], canDrawElement: false, canActivate: true };
    const active = { ...complete, active: true, canActivate: false, canLight: true };
    const lit = { ...active, litNodes: [{ nodeIndex: 1, skillId: 0 }, { nodeIndex: 2, skillId: 0 },
        { nodeIndex: 3, skillId: 11 }] };
    const empty = { roleId, items: [], stacks: [], wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const refund = { ...empty, items: [{ itemId: 908002, requested: 10, credited: 10, ignored: 0, reason: "NONE" }],
        stacks: [{ itemId: 908002, instanceId: "stack:908002", beforeQuantity: 0, quantity: 10, afterQuantity: 10 }] };
    const actions = [
        [Protocol.ASTROLABE_DRAW_ELEMENT, "DRAW_ELEMENT", complete],
        [Protocol.ASTROLABE_ACTIVATE, "ACTIVATE", active],
        [Protocol.ASTROLABE_LIGHT, "LIGHT", lit],
        [Protocol.ASTROLABE_RESET, "RESET", active],
    ] as const;
    for (const [index, [name, operation, next]] of actions.entries()) {
        assert.ok(Protocol.findProtocol(name), name);
        const requestId = "70000000-3333-4333-8333-33333333001" + index;
        const node = operation === "LIGHT" ? lit.litNodes[2] : { nodeIndex: 0, skillId: 0 };
        const request = { ...query, id: requestId, name, body: operation === "LIGHT" ? { requestId, ...node } : { requestId } };
        const receipt = { roleId, requestId, receiptId: "70000000-3333-4333-8333-33333333002" + index, operation,
            drawnElement: operation === "DRAW_ELEMENT" ? 5 : 0, ...node, assetRevision: 4_294_967_297 + index,
            actual: operation === "RESET" ? refund : empty, state: next };
        const response = { ...request, kind: "response", ok: true, body: receipt } as const;
        roundTrip(request);
        roundTrip(response);
        checkResponseIdentity(response, roleId, [
            { ...receipt, roleId: "other" },
            { ...receipt, actual: { ...receipt.actual, roleId: "other" } },
            { ...receipt, state: { ...next, roleId: "other" } },
        ]);
    }
}

/** 祈愿兑换只提交属性，碎片到账、召唤资格和资产版本由 Java 回帧给出。 */
function checkHeroPrayerWire(): void {
    const roleId = "hero-prayer-role";
    const requestId = "70000000-3333-4333-8333-333333333322";
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333324",
        name: Protocol.HERO_PRAYER_STATUS, body: {} } as const;
    const draw = { ...query, id: requestId, name: Protocol.HERO_PRAYER_DRAW, body: { requestId, element: 2 } };
    const endsAtSeconds = 1_799_856_000;
    const status = { ...query, kind: "response", ok: true, body: { roleId, serverTimeSeconds: 1_797_264_000,
        active: true, endsAtSeconds, points: 45, cost: 30, durationDays: 30, productId: "hero_prayer_30d",
        priceMinor: 3000, currency: "CNY", orderPending: false } } as const;
    const actual = { roleId, items: [{ itemId: 20204013, requested: 50, credited: 50, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [{ itemId: 20204013, instanceId: "9007199254740993", beforeQuantity: 0, quantity: 50, afterQuantity: 50 }],
        experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const state = { schemaVersion: 1, firstNormalCompleted: false, normalFreeAtSeconds: 0, advancedFreeAtSeconds: 0,
        pointsExchangeAvailable: false, pointRechargeRequired: 3000, pointsCost: 1000, prayerEndsAtSeconds: endsAtSeconds };
    const receipt = { ...draw.body, receiptId: "70000000-3333-4333-8333-333333333323", roleId,
        assetRevision: 4_294_967_298, actual, state };
    const drawn = { ...draw, kind: "response", ok: true, body: receipt } as const;
    for (const frame of [query, draw, status, drawn]) {
        roundTrip(frame);
    }
    roundTrip({ ...status, body: { ...status.body, active: false, endsAtSeconds: 0, orderPending: true } });
    checkResponseIdentity(status, roleId, [{ ...status.body, roleId: "other" }]);
    checkResponseIdentity(drawn, roleId, [
        { ...receipt, roleId: "other" },
        { ...receipt, actual: { ...actual, roleId: "other" } },
    ]);
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
        version: 1, kind: "event", name: Protocol.HERO_PRAYER_DRAW, body: receipt,
    }));

    const dir = process.env.MXZG_HERO_PRAYER_WIRE;
    if (dir) {
        for (const request of [query, draw]) {
            writeFileSync(join(dir, request.name + ".request.pb"), new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(request)));
        }
        if (process.env.MXZG_HERO_PRAYER_REPLY) {
            for (const frame of [status, drawn]) {
                assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(dir, frame.name + ".pb"))), frame);
            }
            console.log("PASS Java → TS hero.prayer.status, hero.prayer.draw");
        }
    }
}

/** 在线奖励只传档位与领取轨道；角色归属覆盖回执、奖励明细、刷新状态和月卡推送。 */
function checkOnlineRewardWire(): void {
    const roleId = "online-reward-role";
    const requestId = "70000000-3333-4333-8333-333333333320";
    const query = { version: 1, kind: "request", id: "70000000-3333-4333-8333-333333333319",
        name: Protocol.ONLINE_REWARD_STATUS, body: {} } as const;
    const tier = { tierId: 100100, incrementSeconds: 60, requiredSeconds: 60, rewardItemId: 900002, rewardCount: 50,
        normalClaimed: true, doubleEligible: true, doubleClaimed: false };
    const state = { roleId, serverTimeSeconds: 1_797_264_000, onlineSeconds: 61, completed: false,
        hasActiveMonthCard: true, tiers: [tier] };
    const status = { ...query, kind: "response", ok: true, body: { ...state, hasActiveMonthCard: false } } as const;
    const changed = { version: 1, kind: "event", name: Protocol.ONLINE_REWARD_CHANGED, body: state } as const;
    const claim = { ...query, id: requestId, name: Protocol.ONLINE_REWARD_CLAIM,
        body: { requestId, tierId: tier.tierId, track: 2 } };
    const actual = { roleId, items: [{ itemId: tier.rewardItemId, requested: 50, credited: 50, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 50, diamondsAfter: 100 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const receipt = { ...claim.body, roleId, assetRevision: 4_294_967_298, actual, bonusMailQueued: false,
        state: { ...state, tiers: [{ ...tier, doubleClaimed: true }] } };
    const claimed = { ...claim, kind: "response", ok: true, body: receipt } as const;
    for (const frame of [query, status, changed, claim, claimed]) {
        roundTrip(frame);
    }
    roundTrip({ ...claim, body: { ...claim.body, track: 1 } });
    checkResponseIdentity(status, roleId, [{ ...status.body, roleId: "other" }]);
    checkResponseIdentity(claimed, roleId, [
        { ...receipt, roleId: "other" },
        { ...receipt, actual: { ...actual, roleId: "other" } },
        { ...receipt, state: { ...receipt.state, roleId: "other" } },
    ]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other"));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...query, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: query.name }));

    const dir = process.env.MXZG_ONLINE_REWARD_WIRE;
    if (dir) {
        for (const request of [query, claim]) {
            writeFileSync(join(dir, request.name + ".request.pb"), new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(request)));
        }
        if (process.env.MXZG_ONLINE_REWARD_REPLY) {
            for (const frame of [status, changed, claimed]) {
                assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(dir, frame.name + ".pb"))), frame);
            }
            console.log("PASS Java → TS onlineReward.status, onlineReward.claim, onlineReward.changed");
        }
    }
}

/** 七日目标独立于七日登录，领取必须携带轮次、目标类型、规则版本及确认钻价。 */
function checkSevenDayTargetWire(): void {
    const requestId = "70000000-3333-4333-8333-333333333333";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const request = { version: 1, kind: "request", id: requestId, name: Protocol.SEVEN_DAY_TARGET_STATUS, body: {} } as const;
    const task = { taskId: 84, day: 5, tab: 4, tabTitleKey: 2820, kind: 2, descKey: 53259,
        progress: 3000, target: 3000, diamondCost: 2500, rewards: [{ itemId: 2000004, quantity: 1 }],
        state: "CLAIMED", jumpType: 0, jumpArg: "main_pub_task", metric: "TOTAL_RECHARGE", condition: 0 };
    const status = { roleId, rulesVersion: "target-v1", revision: 4_294_967_297, active: true, visible: true,
        requiredLevel: 13, roundId: 1, currentDay: 5, startsAtSeconds: 1_797_264_000, endsAtSeconds: 1_797_868_800,
        nextStartsAtSeconds: 1_799_078_400, score: 20, maxScore: 119, redDot: true,
        dayRedDots: [false, true, false, false, false, false, false], tasks: [task],
        boxes: [{ boxId: 1, requiredScore: 20, rewards: [{ itemId: 900001, quantity: 100 }], state: "CLAIMABLE" }],
        icons: [2000004] };
    const reply = { ...request, kind: "response", ok: true, body: status } as const;
    roundTrip(request);
    roundTrip(reply);
    checkResponseIdentity(reply, roleId, [{ ...status, roleId: "other-role" }]);

    const { TargetKind } = mxzg.game.SevenDayTargetClaimRequest;
    const command = { requestId, roundId: status.roundId, targetKind: TargetKind.TASK, targetId: task.taskId,
        expectedDiamondCost: task.diamondCost, rulesVersion: status.rulesVersion };
    const claim = { ...request, name: Protocol.SEVEN_DAY_TARGET_CLAIM, body: command };
    roundTrip(claim);
    roundTrip({ ...claim, body: { ...command, targetKind: TargetKind.BOX, targetId: 1, expectedDiamondCost: 0 } });
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...claim, body: { ...command, targetKind: 3 } }));
    const spirit = { instanceId: "40000000-4444-4444-8444-444444444444", itemId: 2000004, abilityId: 1,
        skills: [{ sort: 1, skillId: 150010001, level: 3 }, { sort: 2, skillId: 150020001, level: 2 }] };
    const actual = { roleId, items: [{ itemId: spirit.itemId, requested: 1, credited: 1, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [spirit] },
        heroes: [] };
    const receipt = { requestId, receiptId: "target-receipt", roleId, assetRevision: 4_294_967_298, actual, status };
    const claimed = { ...reply, name: claim.name, body: receipt };
    roundTrip(claimed);
    checkResponseIdentity(claimed, roleId, [
        { ...receipt, roleId: "other-role" },
        { ...receipt, actual: { ...actual, roleId: "other-role" } },
        { ...receipt, status: { ...status, roleId: "other-role" } },
    ]);
    const changed = { version: 1, kind: "event", name: Protocol.SEVEN_DAY_TARGET_CHANGED, body: status } as const;
    roundTrip(changed);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other-role"));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: request.name }));

    const tsClaim = process.env.MXZG_SEVEN_TARGET_TS_CLAIM;
    if (tsClaim) {
        writeFileSync(tsClaim, new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(claim)));
    }
    const javaDir = process.env.MXZG_SEVEN_TARGET_JAVA_DIR;
    if (javaDir) {
        const response = GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(javaDir, "seven-target-claim.pb")));
        const event = GameProtocolCodecUtils.decodeGameFrame(readFileSync(join(javaDir, "seven-target-changed.pb")));
        assert.equal(response.name, claim.name);
        assert.equal(event.name, changed.name);
        const body = response.body as typeof receipt;
        MainSocketOptionsUtils.validateResponse(response, body.roleId);
        assert.equal(MainSocketOptionsUtils.validatePush(event, body.roleId), true);
        assert.deepEqual(event.body, body.status);
        assert.equal(body.status.tasks.length, 119);
        assert.equal(body.status.boxes.length, 4);
        assert.equal(body.status.tasks.find(row => row.taskId === 1)?.state, "CLAIMED");
        console.log("PASS Java → TS sevenTarget claim and changed");
    }
}

/** 核对首充状态、持久领奖回执、归属守卫与提交后通知。 */
function checkFirstRechargeWire(): void {
    const id = "ed38e48a-bb70-4a35-b079-4133430efe97";
    const roleId = "first-recharge-protocol-role";
    const serverId = "local-1";
    const requestId = "bdd4ee3f-95b4-477c-9db6-9e72215e9d88";
    const receiptId = "b664cc5a-a05d-4943-a371-803e44cf4731";
    const request = { version: 1, kind: "request", id } as const;
    const response = { version: 1, kind: "response", id, ok: true } as const;
    const status = { ...request, name: Protocol.COMMERCE_FIRST_RECHARGE_STATUS, body: {} };
    const claim = { ...request, name: Protocol.COMMERCE_FIRST_RECHARGE_CLAIM, body: { tierId: 1, requestId } };
    const rewards = [{ itemId: 20205021, quantity: 50 }, { itemId: 900202, quantity: 1 }];
    const firstTier = { tierId: 1, requiredRecharge: 600, qualified: true, qualifiedOn: "2026-12-04",
        hasClaimable: true, days: [{ day: 1, status: "CLAIMABLE", rewards },
            { day: 2, status: "LOCKED", rewards: [{ itemId: 1001008, quantity: 1 }] }] };
    const snapshot = { roleId, serverId, unlocked: true, completed: false, totalRecharge: Number.MAX_SAFE_INTEGER,
        nextUnlockAtMs: Date.UTC(2026, 11, 4, 16), tiers: [firstTier] };
    const rewardNotice = { schemaVersion: 1, receiptId, roleId, assetRevision: 7, mode: "POPUP", requestId,
        items: rewards.map(({ itemId, quantity }) => ({ itemId, credited: quantity })), heroes: [] };
    const receipt = { requestId, receiptId, roleId, serverId, tierId: 1, claimedDays: [1], assetRevision: 7, rewardNotice };
    const statusReply = { ...response, name: status.name, body: snapshot };
    const claimReply = { ...response, name: claim.name, body: receipt };
    const changed = { version: 1, kind: "event", name: Protocol.COMMERCE_FIRST_RECHARGE_CHANGED, body: {} } as const;

    for (const frame of [status, claim, { ...claim, body: {} }, statusReply, claimReply, changed]) {
        roundTrip(frame);
    }
    roundTrip({ ...statusReply, body: { ...snapshot, nextUnlockAtMs: 0, totalRecharge: 0, tiers: [{ ...firstTier,
        qualified: false, qualifiedOn: "", hasClaimable: false,
        days: firstTier.days.map(day => ({ ...day, status: "LOCKED" })) }] } });
    roundTrip({ ...statusReply, body: { ...snapshot, completed: true, nextUnlockAtMs: 0, tiers: [{ ...firstTier,
        hasClaimable: false, days: firstTier.days.map(day => ({ ...day, status: "CLAIMED" })) }] } });
    roundTrip({ ...response, name: claim.name, ok: false, body: null,
        error: { code: "FIRST_RECHARGE_REQUEST_CONFLICT", message: "请求已使用", retryable: false } });
    checkResponseIdentity(statusReply, roleId, [{ ...snapshot, roleId: "other-role" }]);
    checkResponseIdentity(claimReply, roleId, [{ ...receipt, roleId: "other-role" },
        { ...receipt, rewardNotice: { ...rewardNotice, roleId: "other-role" } },
        { ...receipt, rewardNotice: { ...rewardNotice, assetRevision: 8 } }]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...status, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: claim.name }));

    console.log("PASS first recharge wire contracts, receipt ownership and change push");
}

/** 检查限时触发礼包的兼容下单、空查询、状态推送和双层角色归属。 */
function checkTriggerGiftWire(): void {
    const id = "ed38e48a-bb70-4a35-b079-4133430efe97";
    const offerId = "b664cc5a-a05d-4943-a371-803e44cf4731";
    const roleId = "commerce-protocol-role";
    const request = { version: 1, kind: "request", id } as const;
    const status = { ...request, name: Protocol.COMMERCE_TRIGGER_GIFT_STATUS, body: {} };
    const offer = { offerId, productId: "trigger_gift_101", skuId: 101, kind: 4, tabGroup: 200, sortOrder: 2,
        priceMinor: 3000, currency: "CNY", remaining: 2, triggeredAtMs: 1796054400000, expiresAtMs: 1796061600000,
        rewards: [{ itemId: 905303, quantity: 1 }] };
    const create = { ...request, name: Protocol.COMMERCE_ORDER_CREATE, body: { offerId, productId: offer.productId,
        catalogVersion: "catalog-1", requestId: "bdd4ee3f-95b4-477c-9db6-9e72215e9d88" } };
    const snapshot = { roleId, unlocked: true, unlockLevel: 5, offers: [offer] };
    const reply = { ...status, kind: "response", ok: true, body: snapshot } as const;
    const changed = { version: 1, kind: "event", name: Protocol.COMMERCE_TRIGGER_GIFT_CHANGED,
        body: { roleId, newlyTriggeredOfferIds: [offerId], status: snapshot } } as const;
    roundTrip(create);
    roundTrip(status);
    roundTrip(reply);
    roundTrip({ ...reply, body: { ...snapshot, unlocked: false, offers: [] } });
    roundTrip(changed);
    roundTrip({ ...changed, body: { ...changed.body, newlyTriggeredOfferIds: [] } });
    checkResponseIdentity(reply, roleId, [{ ...snapshot, roleId: "other-role" }]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other-role"));
    const wrongPush = { ...changed, body: { ...changed.body, status: { ...snapshot, roleId: "other-role" } } };
    const decoded = GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(wrongPush));
    assert.throws(() => MainSocketOptionsUtils.validatePush(decoded, roleId));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...status, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: status.name }));

    const tsWire = process.argv.find(arg => arg.startsWith("--trigger-gift-ts="))?.slice("--trigger-gift-ts=".length);
    if (tsWire) {
        writeFileSync(tsWire, new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(create)));
    }
    const javaWire = process.argv.find(arg => arg.startsWith("--trigger-gift-java="))?.slice("--trigger-gift-java=".length);
    if (javaWire) {
        assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(readFileSync(javaWire)), changed);
    }
    console.log("PASS trigger gift wire contracts, receipt ownership and change push");
}

/** 核对双月卡状态、实际到账回执、角色归属和空通知方向。 */
function checkMonthCardWire(): void {
    const id = "ed38e48a-bb70-4a35-b079-4133430efe97";
    const roleId = "month-card-protocol-role";
    const serverId = "local-1";
    const requestId = "bdd4ee3f-95b4-477c-9db6-9e72215e9d88";
    const receiptId = "b664cc5a-a05d-4943-a371-803e44cf4731";
    const request = { version: 1, kind: "request", id } as const;
    const response = { version: 1, kind: "response", id, ok: true } as const;
    const status = { ...request, name: Protocol.COMMERCE_MONTH_CARD_STATUS, body: {} };
    const claim = { ...request, name: Protocol.COMMERCE_MONTH_CARD_CLAIM, body: { cardType: 1, requestId } };
    const card = { cardType: 1, thresholdCredit: 3000, cycleCredit: 3000, active: true,
        startsOn: "2026-12-07", endsOnExclusive: "2027-01-06", durationDays: 30, dailyDiamonds: 120,
        claimedDays: 1, claimableDays: 2, todayClaimed: false, pendingSettlementDays: 4 };
    const snapshot = { serverId, roleId, open: true, cards: [card, { ...card, cardType: 2, active: false,
        startsOn: "", endsOnExclusive: "", thresholdCredit: 9800, dailyDiamonds: 380, claimedDays: 0,
        claimableDays: 0, pendingSettlementDays: 0 }], nextResetAtEpochMillis: Date.UTC(2026, 11, 9, 16) };
    const assetVersion = 7;
    const rewards = { schemaVersion: 1, receiptId, roleId, assetRevision: assetVersion, mode: "POPUP", requestId,
        items: [{ itemId: 900002, credited: 240 }], heroes: [] };
    const receipt = { requestId, receiptId, serverId, roleId, cardType: 1, claimedDaysDelta: 2, rewards, assetVersion };
    const statusReply = { ...response, name: status.name, body: snapshot };
    const claimReply = { ...response, name: claim.name, body: receipt };
    const changed = { version: 1, kind: "event", name: Protocol.COMMERCE_MONTH_CARD_CHANGED, body: {} } as const;

    for (const frame of [status, claim, { ...claim, body: {} }, { ...claim, body: { cardType: 4294967297, requestId } },
        statusReply, claimReply, changed]) {
        roundTrip(frame);
    }
    checkResponseIdentity(statusReply, roleId, [{ ...snapshot, roleId: "other-role" }]);
    checkResponseIdentity(claimReply, roleId, [{ ...receipt, roleId: "other-role" },
        { ...receipt, rewards: { ...rewards, roleId: "other-role" } },
        { ...receipt, rewards: { ...rewards, assetRevision: assetVersion + 1 } }]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...status, name: changed.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: claim.name }));
    console.log("PASS month card wire contracts, receipt ownership and change push");
}

/** 校验两类基金与英雄自选箱载荷，按请求和回复的实际方向与 Java 交换帧。 */
function checkFundChoiceWire(): void {
    const id = "ed38e48a-bb70-4a35-b079-4133430efe97";
    const requestId = "bdd4ee3f-95b4-477c-9db6-9e72215e9d88";
    const receiptId = "b664cc5a-a05d-4943-a371-803e44cf4731";
    const serverId = "local-1";
    const roleId = "fund-choice-wire-role";
    const heroInstanceId = "9007199254740993";
    const serverTimeMs = 1796832000000;
    const nextTransitionAtMs = 1797004800000;
    const cycleId = 4294967297;
    const assetVersion = Number.MAX_SAFE_INTEGER;
    const request = { version: 1, kind: "request", id } as const;
    const response = { version: 1, kind: "response", id, ok: true } as const;
    const status = { ...request, name: Protocol.COMMERCE_FUND_STATUS, body: {} };
    const claim = { ...request, name: Protocol.COMMERCE_FUND_CLAIM,
        body: { productId: "month_fund_22", cycleId, requestId } };
    const growthClaim = { ...claim, body: { productId: "growth_fund", tierId: 18, requestId } };
    const choice = { ...request, name: Protocol.BAG_CHOICE_USE,
        body: { itemId: 905302, quantity: 1, optionIndex: 22, requestId } };
    const changed = { version: 1, kind: "event", name: Protocol.COMMERCE_FUND_CHANGED, body: {} } as const;
    const growth = { open: true, productId: "growth_fund", priceMinor: 6800, purchased: true,
        purchasePending: false, redDot: true, tiers: [{ tierId: 18, level: 165, claimed: false,
            claimable: true, rewards: [{ itemId: 900002, quantity: 2806 }] }] };
    const product = { productId: "month_fund_22", priceMinor: 32800, purchased: true, purchasePending: false,
        purchasedOn: "2026-12-08", expiresAtMs: nextTransitionAtMs, claimedDays: 1, claimableDays: 0,
        pendingSettlementDays: 0, redDot: false, days: [{ day: 0, rewards: [{ itemId: 900002, quantity: 6560 }] },
            { day: 1, rewards: [{ itemId: 900002, quantity: 1800 }] }] };
    const month = { open: true, cycleId, windowStartsAtMs: serverTimeMs, windowEndsAtMs: nextTransitionAtMs,
        settlesAtMs: nextTransitionAtMs, cooldownEndsAtMs: 0, purchaseOpen: true, passActive: true,
        redDot: false, products: [product] };
    const state = { serverId, roleId, serverTimeMs, nextTransitionAtMs, growth, month };
    const notice = { schemaVersion: 1, receiptId, roleId, requestId, assetRevision: assetVersion, mode: "POPUP" };
    const fundRewards = { ...notice, items: [{ itemId: 900002, credited: 1800 }], heroes: [] };
    const heroRewards = { ...notice, items: [], heroes: [{ instanceId: heroInstanceId, templateId: 10405017,
        level: 1, star: 5, stage: 0 }] };
    const statusReply = { ...response, name: status.name, body: state };
    const claimReply = { ...response, name: claim.name, body: { requestId, receiptId, serverId, roleId,
        productId: claim.body.productId, cycleId, tierId: 0, claimedDaysDelta: 1, rewards: fundRewards, assetVersion, state } };
    const choiceReply = { ...response, name: choice.name, body: { serverId, roleId, itemId: 905302, quantity: 1,
        optionIndex: 22, rewards: heroRewards, assetRevision: assetVersion } };

    for (const frame of [status, claim, growthClaim, choice, statusReply, claimReply, choiceReply, changed]) {
        roundTrip(frame);
    }
    checkResponseIdentity(statusReply, roleId, [{ ...state, roleId: "other-role" }]);
    checkResponseIdentity(claimReply, roleId, [{ ...claimReply.body, state: { ...state, roleId: "other-role" } },
        { ...claimReply.body, rewards: { ...fundRewards, assetRevision: 1 } }]);
    checkResponseIdentity(choiceReply, roleId, [{ ...choiceReply.body, rewards: { ...heroRewards, roleId: "other-role" } },
        { ...choiceReply.body, rewards: { ...heroRewards, assetRevision: 1 } }]);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, name: changed.name, body: {} }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: claim.name }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...changed, name: choice.name }));

    const tsWire = process.argv.find(arg => arg.startsWith("--v104-ts-wire="))?.slice("--v104-ts-wire=".length);
    if (tsWire) {
        for (const [name, frame] of Object.entries({ status, claim, choice })) {
            writeFileSync(join(tsWire, `ts-${name}.pb`), new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(frame)));
        }
    }
    const javaWire = process.argv.find(arg => arg.startsWith("--v104-java-wire="))?.slice("--v104-java-wire=".length);
    if (javaWire) {
        for (const [name, frame] of Object.entries({ status: statusReply, claim: claimReply, changed, choice: choiceReply })) {
            const bytes = readFileSync(join(javaWire, `java-${name}.pb`));
            assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(bytes), frame);
        }
        console.log("PASS Java → TypeScript fund status, fund claim, fund changed and bag choice");
    }
    console.log("PASS fund and choice box wire contracts, optional fields, and receipt ownership");
}

/** 复验酒馆四个消息的二进制载荷与领奖归属。 */
function checkTavernDispatchWire(): void {
    const id = "d2775714-1086-4271-aa41-2178d5b2e14e";
    const taskId = "b23878c2-b570-4f69-a068-41a45777fc51";
    const heroId = "a0a0b300-84f8-49dc-93ff-c1b6ca0d766d";
    const request = { version: 1, kind: "request", id } as const;
    const response = { version: 1, kind: "response", id, ok: true } as const;
    const state = {
        roleId: id, assetRevision: 2, adventurePoints: 2000, adventurePointLimit: 4000,
        freeRefreshes: 3, resetAt: 1796054400, refreshItemId: 900402, refreshGemCost: 30,
        tasks: [{
            taskId, configId: 11, stars: 5, durationSeconds: 3600, pointCost: 100, heroLimit: 2,
            requirements: [{minStar: 4, element: 0, profession: 0}],
            rewards: [{itemId: 900001, quantity: 100}], heroIds: [], endsAt: 0,
        }],
    };
    roundTrip({ ...request, name: Protocol.TAVERN_DISPATCH_LIST, body: {} });
    roundTrip({ ...response, name: Protocol.TAVERN_DISPATCH_LIST, body: state });
    roundTrip({ ...request, name: Protocol.TAVERN_DISPATCH_REFRESH, body: {requestId: id, expectedRevision: 2} });
    roundTrip({ ...request, name: Protocol.TAVERN_DISPATCH_START, body: {requestId: id, taskId, heroIds: [heroId]} });
    roundTrip({ ...request, name: Protocol.TAVERN_DISPATCH_CLAIM, body: {requestId: id, taskId} });
    const receipt = { requestId: id, receiptId: taskId, roleId: id, assetRevision: 2, state };
    roundTrip({ ...response, name: Protocol.TAVERN_DISPATCH_REFRESH, body: receipt });
    const claim = {
        ...response, name: Protocol.TAVERN_DISPATCH_CLAIM, body: {
            ...receipt, rewardNotice: {
                schemaVersion: 1, requestId: id, receiptId: taskId, roleId: id, assetRevision: 2,
                mode: "POPUP", items: [{itemId: 900001, credited: 100}], heroes: [],
            },
        },
    };
    roundTrip(claim);
    checkResponseIdentity(claim, id, [
        { ...claim.body, state: { ...state, roleId: taskId } },
        { ...claim.body, state: { ...state, assetRevision: 3 } },
        { ...claim.body, rewardNotice: { ...claim.body.rewardNotice, roleId: taskId } },
        { ...claim.body, rewardNotice: { ...claim.body.rewardNotice, assetRevision: 3 } },
    ]);
    const javaFile = process.argv.find(arg => arg.startsWith("--tavern-java="))?.slice("--tavern-java=".length);
    if (javaFile) {
        const frame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(javaFile));
        assert.equal(frame.name, Protocol.TAVERN_DISPATCH_CLAIM);
        assert.equal(frame.ok, true);
        const body = frame.body as typeof claim.body;
        assert.equal(body.receiptId, body.rewardNotice.receiptId);
        assert.ok(body.rewardNotice.items.length > 0);
        console.log("PASS Java/TS tavern dispatch claim");
    }
}

/** 验证信封字段、登记方向和 Protobuf 单一载荷约束。 */
function checkEnvelope(): void {
    const request = { version: 1, kind: "request", name: Protocol.SESSION_HEARTBEAT, body: {} };
    const failure = { ...request, kind: "response", ok: false, body: null,
        error: { code: "BUSY", message: "BUSY", retryable: true } };
    for (const frame of [
        { ...request, version: 2 },
        { ...request, body: [] },
        { ...request, kind: "invalid" },
        { ...request, name: Protocol.STATE_CHANGED },
        { ...request, ok: true },
        { ...request, error: failure.error },
        { ...failure, ok: undefined, error: undefined },
        { ...failure, error: undefined },
        { ...failure, error: { code: "BUSY" } },
        { ...failure, body: {} },
        { ...failure, ok: true, body: { serverTimeMs: 1 } },
        { ...failure, name: "unknown.message" },
    ]) {
        assert.throws(() => GameProtocolCodecUtils.encodeGameFrame(frame));
    }

    const { body: _body, ...header } = request;
    for (const frame of [
        { ...header, version: 2, empty: {} },
        { ...header, kind: "invalid", empty: {} },
        { ...header, kind: "response", empty: {} },
        { ...header, kind: "response", ok: false, error: failure.error, empty: {} },
        { ...header, kind: "response", ok: false, error: failure.error, name: "unknown.message" },
        { ...header, heartbeat: { serverTimeMs: 1 } },
        { ...header, empty: {}, heartbeat: { serverTimeMs: 1 } },
    ]) {
        const bytes = mxzg.game.Frame.encode(frame).finish();
        assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(bytes));
    }
}

/** 执行协议往返、信封边界、浏览器运行时和可选 Java 互通检查。 */
function main(){
 checkEnvelope();
 checkGuildWire();
 checkQuestWire();
 checkRankingWire();
 checkSocialWire();
 checkChatWire();
 checkHeroGrowthReceipts();
 checkArenaSeasonWire();
 checkFormationPowerWire();
 checkVipWire();
 checkTavernDispatchWire();
 checkQuickBattleWire();
 for(const locked of [true,false]) roundTrip({version:1,kind:"event",name:Protocol.STATE_CHANGED,body:{...state,heroes:[{id:"hero",templateId:1,level:1,star:1,locked,deployed:true,stage:0,baseStats:{hp:120,atk:30,def:10,spd:100}}]}});
 const instance="9223372036854775807";
 roundTrip({version:1,kind:"event",name:Protocol.STATE_CHANGED,connectionId:"conn",body:{...state,
 inventory:[{itemId:900102,quantity:2,instanceId:instance}],
 timedInventory:{serverTimeSeconds:100,items:[{instanceId:instance,itemId:123,activeAtSeconds:50,expiresAtSeconds:200},{instanceId:"other-instance",itemId:123,activeAtSeconds:60,expiresAtSeconds:300}]}}});

 const spirits = {schemaVersion: 1, items: [instance, "another-spirit"].map((instanceId, index) => ({
     instanceId, itemId: 2000002 + index, abilityId: 1, skills: [{sort: 1, skillId: 1, level: 1}]
 }))};
 roundTrip({version: 1, kind: "event", name: Protocol.STATE_CHANGED,
     body: {...state, spiritInventory: spirits}});
 roundTrip({version: 1, kind: "event", name: Protocol.STATE_CHANGED,
     body: {...state, spiritInventory: {schemaVersion: 1, items: []}}});

 roundTrip({version:1,kind:"request",name:Protocol.SESSION_LOGIN,id:"req",body:{account:"test",serverId:"local-1",clientInstanceId:"instance"}});
 roundTrip({version:1,kind:"request",name:Protocol.SESSION_AUTHENTICATE,id:"req",body:{accessToken:"a".repeat(43),clientInstanceId:"instance"}});
 for(const name of [Protocol.SESSION_HEARTBEAT,Protocol.SERVERS_LIST])roundTrip({version:1,kind:"request",name,id:"req",body:{}});
 const accepted={version:1,kind:"response",name:Protocol.SESSION_LOGIN,id:"req",ok:true,body:{connectionId:"conn",roleId:"role",serverTimeMs:1,initial:state,session:{accessToken:"a".repeat(43),expiresAt:"2099-01-01T00:00:00Z"}}};roundTrip(accepted);
 const change={version:1,kind:"event",name:Protocol.STATE_CHANGED,connectionId:"conn",body:state};roundTrip(change);
 roundTrip({version:1,kind:"response",name:Protocol.SERVERS_LIST,id:"req",ok:true,body:{items:[]}});
 roundTrip({version:1,kind:"response",name:Protocol.SESSION_HEARTBEAT,id:"req",ok:false,body:null,error:{code:"BUSY",message:"BUSY",retryable:true}});
 for(const value of ["text",new Uint8Array(GAME_FRAME_LIMIT+1),new Uint8Array([10,127])])assert.throws(()=>GameProtocolCodecUtils.decodeGameFrame(value));
 assert.throws(()=>GameProtocolCodecUtils.encodeGameFrame({...change,body:{...state,revision:2**53}}));
 const Frame=(mxzg as any).game.Frame;
 // 生成器encode会为required标量写0，须构造真正缺字段的字节，不能把0误当协议缺失。
 const {Writer} = createRequire(process.cwd()+"/client/package.json")("protobufjs/minimal");
 const brokenItem = Writer.create().uint32(10).string(instance).uint32(16).uint32(2000002).finish();
 const brokenInventory = Writer.create().uint32(8).uint32(1).uint32(18).bytes(brokenItem).finish();
 const snapshotBytes = (mxzg as any).game.Snapshot.encode(state).finish();
 const spiritField = Writer.create().uint32(82).bytes(brokenInventory).finish();
 const missingAbility = Writer.create().uint32(8).uint32(1).uint32(18).string("event")
     .uint32(26).string(Protocol.STATE_CHANGED).uint32(98)
     .bytes(new Uint8Array([...snapshotBytes, ...spiritField])).finish();
 assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(missingAbility));
 assert.throws(()=>GameProtocolCodecUtils.decodeGameFrame(Frame.encode({version:1,kind:"event",name:Protocol.STATE_CHANGED,empty:{}}).finish()));
 const unsafe=Frame.encode(Frame.fromObject({version:1,kind:"event",name:Protocol.STATE_CHANGED,snapshot:{...state,revision:"9007199254740993"}})).finish();assert.throws(()=>GameProtocolCodecUtils.decodeGameFrame(unsafe));
 assert.throws(()=>GameProtocolCodecUtils.decodeGameFrame(Frame.encode({version:1,kind:"response",name:Protocol.SESSION_LOGIN,ok:true,accepted:{connectionId:"c",roleId:"r",serverTimeMs:1}}).finish()));
 const log=GameProtocolLogUtils.formatServerFrame(accepted);assert(log.includes("物品种类数：1")&&log.includes('"quantity": 4')&&log.includes("role"));assert(!log.includes("a".repeat(43)));assert.equal((accepted.body.session as any).accessToken,"a".repeat(43));
 assert.equal(GameProtocolLogUtils.formatServerFrame({version:1,kind:"response",name:Protocol.SESSION_HEARTBEAT,body:{serverTimeMs:1}}),"");
 const router=new ProtocolRouter(),handled:any[]=[];const receiver={onNotify:(name:any,data:any)=>handled.push({name,data})},stop=router.register(receiver,[Protocol.STATE_CHANGED]);router.dispatch(receiver,change);assert.equal(handled[0].name,Protocol.STATE_CHANGED);assert.throws(()=>router.dispatch(receiver,accepted));stop();assert.throws(()=>router.dispatch(receiver,change));
 const {buildSync}=createRequire(process.cwd()+"/client/package.json")("esbuild");const browser=buildSync({entryPoints:["client/assets/scripts/game/protocol/GameProtocolCodecUtils.ts"],bundle:true,platform:"browser",format:"iife",globalName:"Codec",write:false,target:"es2017"}).outputFiles[0].text;
 const sandbox:any={};runInNewContext(browser,sandbox);const codec=sandbox.Codec.GameProtocolCodecUtils;const value=codec.decodeGameFrame(codec.encodeGameFrame(change));assert.equal(value.body.role.nickname,"测试😀");assert.equal(value.body.role.gold,0);
 assert.throws(()=>GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(GAME_FRAME_LIMIT+1)));
 assert.throws(()=>GameProtocolCodecUtils.encodeGameFrame({version:1,kind:"request",name:"session.login",body:{account:"x".repeat(GAME_FRAME_LIMIT+1),serverId:"local-1"}}));
 assert(GAME_FRAME_LIMIT===262144);console.log("PASS PB login/init/state contracts, required fields, safe integers, routing, readable redacted logs, browser runtime");
 if (process.argv.includes("--spirit-wire")) {
     checkSpiritWire();
 }
 checkChapterRewardWire();
 checkNormalSummonWire();
 checkRoleNameWire();
 checkWelcomeGiftWire();
 checkFullSummonWire();
 checkEquipmentWire();
 checkHeroLockWire();
 checkArtifactAndGodShopWire();
 checkMarketWire();
 checkBlackMarketWire();
 checkSmithWire();
 checkDailyDungeonWire();
 checkProphetWire();
 checkProgressionBattleWire();
 checkGmToolsWire();
}

/** 圣器独立实例和神装商店日周期都保留在统一快照和各自的二进制回包中。 */
function checkArtifactAndGodShopWire(): void {
    const roleId = "701cd02e-38af-4093-a435-5216f8b2a421";
    const heroId = "5e26f085-cc45-4aa0-8080-697c37e748f1";
    const instanceId = "54589b2b-7357-4dce-a83d-17026925c149";
    const requestId = "d6aec724-6097-4f52-9c47-8d78a49a30ba";
    const resetAt = 2_500_000_000;
    const artifact = { version: 1, id: "artifact", name: Protocol.HERO_ARTIFACT_CHANGE };
    const activation = {
        requestId, heroId, slot: 1, action: "ACTIVATE",
        materialInstanceIds: [], materialHeroIds: [], replacementItemIds: [],
    };
    roundTrip({ ...artifact, kind: "request", body: activation });
    roundTrip({ ...artifact, kind: "response", ok: true,
        body: { requestId, roleId, heroId, slot: 1, action: "ACTIVATE", instanceId, templateId: 908101, assetRevision: 3 } });

    const shop = { version: 1, id: "god-shop", name: Protocol.HERO_GOD_EQUIPMENT_SHOP_BUY };
    const order = { requestId, productId: 1, count: 2, resetAt };
    roundTrip({ ...shop, kind: "request", body: order });
    roundTrip({ ...shop, kind: "response", ok: true, body: { ...order, roleId, purchased: 2, assetRevision: 4 } });
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
        ...shop, kind: "request", body: { ...order, resetAt: 2 ** 53 },
    }));
    roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED, body: {
        ...state,
        artifacts: { items: [{ heroId, instanceId, templateId: 908101, slot: 1 }], slots: [{ heroId, slot: 1 }] },
        godEquipment: {
            requiredRoleLevel: 70, requiredWorldLevel: 1, requiredHeroStar: 6, worldLevel: 1,
            items: [], drawCount: 0, freeDraw: true, shop: { resetAt, purchases: [{ productId: 1, purchased: 2 }] },
        },
    } });
}

/** 验证二进制锁定和解锁保留明确的布尔值，拒绝缺失必填值。 */
function checkHeroLockWire(): void {
    const request = { version: 1, id: "hero-lock", kind: "request", name: Protocol.HERO_LOCK_SET };
    const response = { ...request, kind: "response", ok: true };
    const requestId = "701cd02e-38af-4093-a435-5216f8b2a421";
    const heroId = "5e26f085-cc45-4aa0-8080-697c37e748f1";
    for (const locked of [true, false]) {
        const body = { requestId, heroId, locked };
        roundTrip({ ...request, body });
        roundTrip({ ...response, body: { ...body, assetRevision: 5 } });
    }
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, body: { requestId, heroId } }));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...response, body: { requestId, heroId, locked: false } }));
}

/** 验证大额货币、大于32位的时间和专用 GM 载荷，修改请求不接受客户端指定角色。 */
function checkGmToolsWire(): void {
    const request = { version: 1, kind: "request", id: "gm-test", connectionId: "conn" };
    const response = { ...request, kind: "response", ok: true };
    const requestId = "701cd02e-38af-4093-a435-5216f8b2a421";
    const grant = { requestId, kind: "item", configId: 900001, quantity: 10_000_000 };
    roundTrip({ ...request, name: Protocol.GM_GRANT, body: grant });
    roundTrip({ ...response, name: Protocol.GM_GRANT, body: grant });
    for (const { name, body } of [
        { name: Protocol.GM_LEVEL_SET, body: { requestId, level: 15 } },
        { name: Protocol.GM_CHAPTER_SET, body: { requestId, mission: 20 } },
    ]) {
        roundTrip({ ...request, name, body });
        roundTrip({ ...response, name, body });
        const bytes = GameProtocolCodecUtils.encodeGameFrame({ ...request, name,
            body: { ...body, roleId: "another-role" } });
        assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(bytes).body, body);
    }
    roundTrip({ ...request, name: Protocol.GM_TIME_GET, body: {} });
    for (const unixSeconds of [0, 2_500_000_000]) {
        roundTrip({ ...request, name: Protocol.GM_TIME_SET, body: { unixSeconds } });
    }
    roundTrip({ ...response, name: Protocol.GM_TIME_GET, body: { serverTimeMs: 2_500_000_000_000, overridden: false } });
    roundTrip({ ...response, name: Protocol.GM_TIME_SET, body: { serverTimeMs: 2_500_000_000_000, overridden: true } });
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request,
        name: Protocol.GM_TIME_SET, body: { unixSeconds: 2 ** 53 } }));
}

/** 命名只发送昵称，确认状态随角色快照同步，保留未命名与旧快照缺字段的区别。 */
function checkRoleNameWire(): void {
    const randomRequest = { version: 1, kind: "request", name: Protocol.ROLE_NAME_RANDOM, id: "random" };
    const setRequest = { version: 1, kind: "request", name: Protocol.ROLE_NAME_SET, id: "set" };
    const randomResponse = { ...randomRequest, kind: "response", ok: true };
    const setResponse = { ...setRequest, kind: "response", ok: true };
    const nickname = "苍穹";
    roundTrip({ ...randomRequest, body: {} });
    roundTrip({ ...randomResponse, body: { nickname } });
    roundTrip({ ...setRequest, body: { nickname } });
    roundTrip({ ...setResponse, body: {} });
    roundTrip({ ...setResponse, ok: false, body: null,
        error: { code: "ROLE_NAME_EXISTS", message: "ROLE_NAME_EXISTS", retryable: false } });
    for (const firstNamed of [false, true]) {
        const snapshot = { ...state, role: { ...state.role, firstNamed } };
        roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED, body: snapshot });
    }
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...setRequest, body: {} }));
    const bytes = GameProtocolCodecUtils.encodeGameFrame({ ...setRequest, body: { nickname, roleId: "other" } });
    assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(bytes).body, { nickname });
    const Frame = (mxzg as any).game.Frame;
    assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(Frame.encode({ ...randomResponse, empty: {} }).finish()));
}

/** 新手赠礼只请求当前角色，复用实际到账回执并保持快照缺字段和 false 的区别。 */
function checkWelcomeGiftWire(): void {
    const request = { version: 1, kind: "request", name: Protocol.ROLE_WELCOME_CLAIM, id: "welcome" };
    const response = { ...request, kind: "response", ok: true };
    const notice = {
        schemaVersion: 1, receiptId: "20000000-2222-4222-8222-222222222222",
        roleId: state.role.id, assetRevision: state.revision + 1, mode: "POPUP",
        items: [{ itemId: 900002, credited: 492 }], heroes: [],
    };
    roundTrip({ ...request, body: {} });
    roundTrip({ ...response, body: notice });
    roundTrip({ ...response, body: null, ok: false,
        error: { code: "WELCOME_GIFT_UNAVAILABLE", message: "当前没有可领取的新手赠礼", retryable: false } });
    for (const welcomeGiftAvailable of [false, true]) {
        roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED,
            body: { ...state, role: { ...state.role, welcomeGiftAvailable } } });
    }
    const Frame = (mxzg as any).game.Frame;
    assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(Frame.encode({ ...response, empty: {} }).finish()));
}

/** 普通单抽和历史首抽共用请求与到账结构；客户端只能提交操作编号。 */
function checkNormalSummonWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const receiptId = "20000000-2222-4222-8222-222222222222";
    const hero = { instanceId: "30000000-3333-4333-8333-333333333333", templateId: 1234, level: 1, star: 2, stage: 0 };
    const actual = {
        roleId: "role-A", heroes: [hero],
        items: [{ itemId: hero.templateId, requested: 1, credited: 1, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] },
    };
    const receipt = {
        schemaVersion: 1, requestId, receiptId, roleId: actual.roleId, assetRevision: 2, actual,
        state: { schemaVersion: 1, firstNormalCompleted: true, normalFreeAtSeconds: 1234567890 },
    };
    const frame = { version: 1, kind: "response", name: Protocol.HERO_FIRST_SUMMON, id: "req", ok: true };
    const lookup = { ...frame, name: Protocol.HERO_FIRST_SUMMON_STATUS };
    const normal = { ...frame, name: Protocol.HERO_NORMAL_SUMMON };
    const request = { version: 1, kind: "request", name: Protocol.HERO_NORMAL_SUMMON, id: "req" };
    roundTrip({ ...request, body: { requestId } });
    roundTrip({ ...normal, body: receipt });
    roundTrip({ ...frame, body: receipt });
    roundTrip({ ...lookup, body: { requestId, found: true, receipt } });
    roundTrip({ ...lookup, body: { requestId, found: false } });
}

/** 六种抽取与积分兑换共用强类型协议，回包中重复模板各有真实实例。 */
function checkFullSummonWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const receiptId = "20000000-2222-4222-8222-222222222222";
    const request = { version: 1, kind: "request", name: Protocol.HERO_SUMMON, id: "summon" };
    const response = { ...request, kind: "response", ok: true };
    const summonState = { schemaVersion: 1, firstNormalCompleted: false, normalFreeAtSeconds: 0,
        advancedFreeAtSeconds: 1700000000, pointsExchangeAvailable: false, pointRechargeRequired: 200000,
        pointsCost: 1000, prayerEndsAtSeconds: 0 };
    roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED, body: { ...state, heroSummon: summonState } });
    for (const [pool, count] of [
        ["NORMAL", 1], ["NORMAL", 10], ["FRIENDSHIP", 1], ["FRIENDSHIP", 10],
        ["ADVANCED", 1], ["ADVANCED", 10], ["POINTS", 1],
    ] as const) {
        const body = { requestId, pool, count };
        const templateId = 10405001;
        const heroes = Array.from({ length: count }, (_, index) => ({
            instanceId: "30000000-3333-4333-8333-3333333333" + String(index).padStart(2, "0"),
            templateId, level: 1, star: 5, stage: 0,
        }));
        const actual = {
            roleId: state.role.id, heroes,
            items: [{ itemId: templateId, requested: count, credited: count, ignored: 0, reason: "NONE" }],
            wallet: { goldBefore: 0, goldAfter: 0, diamondsBefore: 0, diamondsAfter: 0 },
            stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [],
            spirits: { schemaVersion: 1, items: [] },
        };
        const receipt = { ...body, schemaVersion: 1, receiptId, roleId: state.role.id, assetRevision: 3,
            state: summonState, actual };
        roundTrip({ ...request, body });
        roundTrip({ ...response, body: receipt });
        if (pool === "ADVANCED") {
            roundTrip({ ...request, body: { ...body, maxDiamonds: 198 } });
        }
    }
    roundTrip({ ...response, body: null, ok: false,
        error: { code: "SUMMON_DIAMOND_CONFIRM_REQUIRED", message: "需重新确认钻石消耗", retryable: false } });
}

/** 普通市场端到端载荷携带真实售罄和停售标记。 */
function checkMarketWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const offer = { productId: 22, itemId: 900102, quantity: 250, costItemId: 900001,
        costQuantity: 1000, purchaseLimit: 2, purchased: 2, discount: 80, purchasable: false };
    const shelf = { shelfVersion: 9, offers: [offer], freeRefreshes: 5, freeRefreshLimit: 5,
        paidRefreshes: 0, paidRefreshLimit: 10, nextFreeRefreshAt: 0, nextPaidResetAt: 1700000000,
        refreshCostItemId: 900002, refreshCostQuantity: 50 };
    const buy = { requestId, shelfVersion: 9, productId: offer.productId, count: 1 };
    const refresh = { requestId, shelfVersion: 9 };
    const receipt = { requestId, roleId, assetRevision: 6, state: shelf };
    const request = { version: 1, kind: "request", id: "market" };
    const response = { ...request, kind: "response", ok: true };
    roundTrip({ ...request, name: Protocol.MARKET_LIST, body: {} });
    roundTrip({ ...response, name: Protocol.MARKET_LIST, body: shelf });
    roundTrip({ ...request, name: Protocol.MARKET_BUY, body: buy });
    roundTrip({ ...response, name: Protocol.MARKET_BUY, body: receipt });
    roundTrip({ ...request, name: Protocol.MARKET_REFRESH, body: refresh });
    roundTrip({ ...response, name: Protocol.MARKET_REFRESH, body: { ...receipt, assetRevision: 0 } });
    roundTrip({ ...response, name: Protocol.MARKET_BUY, ok: false, body: null,
        error: { code: "MARKET_SHELF_CHANGED", message: "货架已更新", retryable: false } });
}

/** 核对黑市页签、宽整数货架及限购；可附加核对 Java 实际购买回执。 */
function checkBlackMarketWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const offer = { productId: 22, itemId: 900102, quantity: 250, costItemId: 900002,
        costQuantity: 80, purchaseLimit: 2, purchased: 0, discount: 80, purchasable: true };
    const tab = { shopType: 100800, name: "摊位", minimumLevel: 1, available: true };
    const unknownTab = { shopType: 101000, name: "英雄", minimumLevel: 1, available: false };
    const shelf = { shopType: tab.shopType, shelfVersion: 4_294_967_311, nextRefreshAt: 1710000000,
        currencyItemId: 900002, offers: [offer], tabs: [tab, unknownTab] };
    const buy = { requestId, shopType: tab.shopType, shelfVersion: shelf.shelfVersion, productId: offer.productId, count: 1 };
    const receipt = { requestId, roleId, assetRevision: 6, state: shelf };
    const request = { version: 1, kind: "request", id: "black-market" };
    const response = { ...request, kind: "response", ok: true };
    roundTrip({ ...request, name: Protocol.BLACK_MARKET_LIST, body: { shopType: tab.shopType } });
    roundTrip({ ...response, name: Protocol.BLACK_MARKET_LIST, body: shelf });
    roundTrip({ ...request, name: Protocol.BLACK_MARKET_BUY, body: buy });
    roundTrip({ ...response, name: Protocol.BLACK_MARKET_BUY, body: receipt });
    const preview = { ...shelf, shopType: unknownTab.shopType, nextRefreshAt: 0,
        offers: [{ ...offer, purchaseLimit: 0, purchased: 7, purchasable: false }] };
    roundTrip({ ...response, name: Protocol.BLACK_MARKET_LIST, body: preview });
    if (process.argv.includes("--black-market-java")) {
        const javaFrame = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/black-market-receipt.pb"));
        assert.equal(javaFrame.name, Protocol.BLACK_MARKET_BUY);
        assert.equal(javaFrame.kind, "response");
        assert.equal(javaFrame.ok, true);
        const javaReceipt = javaFrame.body as BlackMarketReceipt;
        assert.ok(javaReceipt.requestId && javaReceipt.roleId && javaReceipt.assetRevision > 0);
        assert.equal(javaReceipt.state.shopType, BLACK_MARKET_STALL);
        assert.ok(javaReceipt.state.nextRefreshAt > 0);
        assert.equal(javaReceipt.state.offers[0]?.purchased, 1);
        console.log("PASS Java/TS black market receipt");
    }
}

/** 校验装备预演、确认绑定版本与 Java 实际成交回执。 */
function checkSmithWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const request = { version: 1, kind: "request", id: "smith" };
    const response = { ...request, kind: "response", ok: true };
    const quote = { slot: 1, assetRevision: 1, goldCost: 10982, rewards: [{ itemId: 1001003, quantity: 1 }] };
    const command = { requestId, slot: 1, expectedRevision: 1 };
    const receipt = { requestId, roleId, ...quote, itemId: 0, count: 0, assetRevision: 2 };
    roundTrip({ ...request, name: Protocol.SMITH_PREVIEW, body: { slot: 1 } });
    roundTrip({ ...response, name: Protocol.SMITH_PREVIEW, body: quote });
    roundTrip({ ...request, name: Protocol.SMITH_FORGE, body: { requestId, itemId: 1001002, count: 1 } });
    roundTrip({ ...request, name: Protocol.SMITH_FORGE_ALL, body: command });
    roundTrip({ ...response, name: Protocol.SMITH_FORGE_ALL, body: receipt });
    if (process.argv.includes("--smith-java")) {
        const actual = GameProtocolCodecUtils.decodeGameFrame(readFileSync("backend/target/smith-receipt.pb"));
        assert.equal(actual.name, Protocol.SMITH_FORGE_ALL);
        assert.equal(actual.ok, true);
        assert.deepEqual((actual.body as typeof receipt).rewards, quote.rewards);
        console.log("PASS Java/TS smith equipment receipt");
    }
}

/** 五类日常副本按关卡交付独立次数和结算，战报必须对应正确类型。 */
function checkDailyDungeonWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const roleId = "20000000-2222-4222-8222-222222222222";
    const battleId = "30000000-3333-4333-8333-333333333333";
    const request = { version: 1, kind: "request", id: "dailyDungeon" };
    const response = { ...request, kind: "response", ok: true };
    const preview = [{ itemId: 900001, quantity: 100_000 }, { itemId: 900102, quantity: 20 }];
    const state = { stageId: 1, titleLanguageId: 1, wins: 0, freeLimit: 2, totalLimit: 4,
        nextCostDiamonds: 0, resetAtSeconds: 1700000000, power: 100, requiredPower: 1,
        // 空 repeated 不发送到线上，解码旧回执时仍返回空数组。
        cleared: false, unlocked: true, canChallenge: true, rewardPreview: preview, stages: [] };
    const replay = { schemaVersion: 1, scenario: "dungeon:gold:1", outcome: "ATTACKER_WIN", rounds: 1,
        units: [], phases: [], goddesses: [], dragons: [] };
    const actual = { roleId, items: preview.map(row => ({
        itemId: row.itemId, requested: row.quantity, credited: row.quantity, ignored: 0, reason: "NONE",
    })), wallet: { goldBefore: 0, diamondsBefore: 80, goldAfter: 100_000, diamondsAfter: 80 },
    stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [] };
    const won = { requestId, roleId, assetRevision: 6, battleId, won: true, sweep: false, replay,
        state: { ...state, wins: 1, cleared: true }, actual };
    const lost = { ...won, won: false, assetRevision: 0, replay: { ...replay, outcome: "DEFENDER_WIN" }, state };
    delete (lost as Partial<typeof won>).actual;
    const swept = { ...won, sweep: true, state: { ...won.state, wins: 2, nextCostDiamonds: 50 } };
    delete (swept as Partial<typeof won>).replay;
    roundTrip({ ...request, name: Protocol.DAILY_DUNGEON_LIST, body: {} });
    roundTrip({ ...response, name: Protocol.DAILY_DUNGEON_LIST, body: state });
    for (const sweep of [false, true]) {
        roundTrip({ ...request, name: Protocol.DAILY_DUNGEON_CHALLENGE, body: { requestId, sweep, maxDiamonds: 0 } });
    }
    roundTrip({ ...request, name: Protocol.DAILY_DUNGEON_CHALLENGE,
        body: { requestId, stageId: 2, sweep: false, maxDiamonds: 0 } });
    for (const body of [won, lost, swept]) {
        roundTrip({ ...response, name: Protocol.DAILY_DUNGEON_CHALLENGE, body });
    }
    const stageOne = { stageId: 1, titleLanguageId: 1, minimumLevel: 15, ribbon: 1, requiredPower: 1,
        cleared: true, unlocked: true, canChallenge: true, rewardPreview: preview };
    const stageTwo = { stageId: 2, titleLanguageId: 2, minimumLevel: 15, ribbon: 2, requiredPower: 30_000,
        cleared: false, unlocked: true, canChallenge: true,
        rewardPreview: [{ itemId: 900001, quantity: 150_000 }, { itemId: 900102, quantity: 30 }] };
    const list = { ...state, power: 31_000, cleared: true, wins: 1, stages: [stageOne, stageTwo] };
    roundTrip({ ...response, name: Protocol.DAILY_DUNGEON_LIST, body: list });
    const second = { ...list, stageId: 2, titleLanguageId: 2, requiredPower: 30_000, wins: 2, nextCostDiamonds: 50,
        rewardPreview: stageTwo.rewardPreview, stages: [stageOne, { ...stageTwo, cleared: true }] };
    const secondResult = { ...won, replay: { ...replay, scenario: "dungeon:gold:2" }, state: second };
    roundTrip({ ...response, name: Protocol.DAILY_DUNGEON_CHALLENGE, body: secondResult });
    const experienceRewards = [{ itemId: 900101, quantity: 60_000 }];
    const experience = { ...state, rewardPreview: experienceRewards,
        stages: [{ ...stageOne, minimumLevel: 17, cleared: false, rewardPreview: experienceRewards }] };
    roundTrip({ ...request, name: Protocol.EXPERIENCE_DUNGEON_LIST, body: {} });
    roundTrip({ ...response, name: Protocol.EXPERIENCE_DUNGEON_LIST, body: experience });
    roundTrip({ ...request, name: Protocol.EXPERIENCE_DUNGEON_CHALLENGE,
        body: { requestId, stageId: 1, sweep: false, maxDiamonds: 0 } });
    const experienceResult = { ...won,
        replay: { ...replay, scenario: "dungeon:experience:1" },
        state: { ...experience, cleared: true, wins: 1, stages: [{ ...experience.stages[0], cleared: true }] },
        actual: { ...actual, items: [{ itemId: 900101, requested: 60_000, credited: 60_000, ignored: 0, reason: "NONE" }],
            wallet: { ...actual.wallet, goldAfter: 0 } },
    };
    roundTrip({ ...response, name: Protocol.EXPERIENCE_DUNGEON_CHALLENGE, body: experienceResult });
    for (const [kind, list, challenge, level, itemId, quantity] of [
        ["hero", Protocol.HERO_DUNGEON_LIST, Protocol.HERO_DUNGEON_CHALLENGE, 18, 20_003_000, 10],
        ["fetter", Protocol.FETTER_DUNGEON_LIST, Protocol.FETTER_DUNGEON_CHALLENGE, 22, 901501, 4],
        ["spirit", Protocol.SPIRIT_DUNGEON_LIST, Protocol.SPIRIT_DUNGEON_CHALLENGE, 60, 901401, 60],
    ] as const) {
        const rewardPreview = [{ itemId, quantity }];
        const snapshot = { ...state, rewardPreview,
            stages: [{ ...stageOne, minimumLevel: level, cleared: false, rewardPreview }] };
        const receipt = { ...experienceResult, replay: { ...replay, scenario: `dungeon:${kind}:1` },
            state: { ...snapshot, wins: 1, cleared: true, stages: [{ ...snapshot.stages[0], cleared: true }] },
            actual: { ...experienceResult.actual,
                items: [{ itemId, requested: quantity, credited: quantity, ignored: 0, reason: "NONE" }] } };
        roundTrip({ ...request, name: list, body: {} });
        roundTrip({ ...response, name: list, body: snapshot });
        roundTrip({ ...request, name: challenge, body: { requestId, stageId: 1, sweep: false, maxDiamonds: 0 } });
        roundTrip({ ...response, name: challenge, body: receipt });
    }
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
        ...request, name: Protocol.DAILY_DUNGEON_CHALLENGE, body: { requestId, maxDiamonds: 0 },
    }));
}

/** 先知四个请求和三种结果形态，英雄实例保持字符串，枚举在线上使用编号。 */
function checkProphetWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const request = { version: 1, kind: "request", id: requestId };
    const response = { ...request, kind: "response", ok: true };
    const roleId = "role";
    const state = { roleId, revision: 1, totalDraws: 1, firstDrawAvailable: false, poolMiss: [1, 0, 0, 0] };
    const pending = { beginRequestId: requestId, sourceInstanceId: "9007199254740993", sourceTemplateId: 10104004,
        sourceStar: 4, targetTemplateId: 10104005, paidCount: 20 };
    const receipt = { requestId, state, assetRevision: 4_294_967_298 };
    roundTrip({ ...request, name: Protocol.PROPHET_STATE, body: {} });
    roundTrip({ ...response, name: Protocol.PROPHET_STATE, body: { ...state, pending } });
    roundTrip({ ...request, name: Protocol.PROPHET_DRAW, body: { requestId, pool: 1 } });
    roundTrip({ ...response, name: Protocol.PROPHET_DRAW, body: { ...receipt, actual: {
        roleId, items: [[20105007, 50], [900602, 30], [900603, 1]].map(([itemId, quantity]) =>
            ({ itemId, requested: quantity, credited: quantity, ignored: 0, reason: "NONE" })),
        wallet: { goldBefore: 0, diamondsBefore: 0, goldAfter: 0, diamondsAfter: 0 },
        stacks: [], experience: [], tavern: [], bonuses: [], timedItems: [], spirits: { schemaVersion: 1, items: [] }, heroes: [],
    } } });
    roundTrip({ ...request, name: Protocol.PROPHET_SWAP_BEGIN, body: { requestId, heroId: pending.sourceInstanceId,
        expectedTemplateId: pending.sourceTemplateId, expectedStar: pending.sourceStar } });
    roundTrip({ ...response, name: Protocol.PROPHET_SWAP_BEGIN, body: { ...receipt, state: { ...state, pending } } });
    for (const decision of [1, 2]) {
        roundTrip({ ...request, name: Protocol.PROPHET_SWAP_RESOLVE, body: { requestId, beginRequestId: requestId, decision } });
    }
    roundTrip({ ...response, name: Protocol.PROPHET_SWAP_RESOLVE, body: receipt });
    for (const name of [Protocol.PROPHET_DRAW, Protocol.PROPHET_SWAP_BEGIN, Protocol.PROPHET_SWAP_RESOLVE]) {
        const frame = { ...response, name, body: receipt };
        MainSocketOptionsUtils.validateResponse(frame, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(frame, "other-role"));
    }
    assert.throws(() => MainSocketOptionsUtils.validateResponse({ ...response, name: Protocol.PROPHET_DRAW,
        body: { ...receipt, actual: { roleId: "other-role" } } }, roleId));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...request, name: Protocol.PROPHET_SWAP_RESOLVE,
        body: { requestId, beginRequestId: requestId, decision: 3 } }));
}

/** 验证爬塔与竞技场的业务请求；支持逐份解码 Java 实战的冻结战报。 */
function checkProgressionBattleWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const request = { version: 1, kind: "request", id: requestId };
    roundTrip({ ...request, name: Protocol.TOWER_STATE, body: {} });
    roundTrip({ ...request, name: Protocol.TOWER_FORMATION_SAVE, body: {
        expectedVersion: 0, formationId: 1, slots: [{ position: 2, heroId: requestId }],
    } });
    roundTrip({ ...request, name: Protocol.TOWER_CHALLENGE, body: { requestId, floor: 1 } });
    const report = { floor: 70, slot: "SELF_RECENT", reportId: requestId };
    const reply = { ...request, kind: "response", ok: true };
    roundTrip({ ...request, name: Protocol.TOWER_REPORTS, body: { floor: 70 } });
    roundTrip({ ...reply, name: Protocol.TOWER_REPORTS, body: { floor: 70, entries: [] } });
    roundTrip({ ...reply, name: Protocol.TOWER_REPORTS, body: { floor: 70, entries: [{
        slot: "LOWEST_POWER", reportId: requestId, roleName: "旅人", avatarId: 1, avatarFrameId: 0,
        level: 65, combatPower: 4_294_967_298, clearedAtSeconds: 1_797_000_000, formationId: 1,
        heroes: [{ position: 2, templateId: 1001, level: 80, star: 5 }],
    }] } });
    roundTrip({ ...request, name: Protocol.TOWER_REPORT, body: { floor: 70, slot: "LOWEST_POWER" } });
    roundTrip({ ...request, name: Protocol.TOWER_REPORT, body: report });
    roundTrip({ ...reply, name: Protocol.TOWER_REPORT, body: { ...report, replay: {
        schemaVersion: 1, scenario: "tower:70", outcome: "ATTACKER_WIN", rounds: 1,
        units: [], phases: [], goddesses: [], dragons: [],
    } } });
    roundTrip({ ...request, name: Protocol.TOWER_SWEEP, body: { requestId, floor: 1, maxDiamonds: 0 } });
    roundTrip({ ...request, name: Protocol.TOWER_MILESTONE_CLAIM, body: { requestId, milestoneId: 1 } });
    roundTrip({ ...request, name: Protocol.ARENA_STATE, body: {} });
    roundTrip({ ...request, name: Protocol.ARENA_REFRESH, body: {} });
    roundTrip({ ...request, name: Protocol.ARENA_CHALLENGE, body: { requestId, opponentId: 1 } });
    roundTrip({ ...request, name: Protocol.ARENA_REPLAY, body: { battleId: requestId } });
    roundTrip({ ...request, name: Protocol.ARENA_TICKET_BUY, body: { requestId, quantity: 1 } });
    if (!process.argv.includes("--progression-battle-java")) {
        return;
    }
    const names = Array.from({ length: 10 }, (_, index) => "tower-" + (index + 1));
    names.push("arena-loss", "arena-win-2", "arena-win-3");
    for (const name of names) {
        const bytes = readFileSync("backend/target/chapter-vip-" + name + ".pb");
        const frame = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(bytes));
        const replay = (frame.body as { replay: object }).replay;
        const parsed = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(replay));
        assert(parsed.steps.length > 0);
        assert.equal(parsed.maxRounds, name.startsWith("tower") ? 15 : 20);
    }
    console.log("PASS Java/TS Fantasy Tower and Arena settlements and replay parsing");
}

/** 竞技场真人目标与机器人互斥，赛季周箱、防守与商店的新二进制载荷完整往返。 */
function checkArenaSeasonWire(): void {
    const requestId = "10000000-1111-4111-8111-111111111111";
    const self = "20000000-2222-4222-8222-222222222222";
    const target = "30000000-3333-4333-8333-333333333333";
    const request = { version: 1, kind: "request", id: "arena-request" };
    const response = { version: 1, kind: "response", id: "arena-request", ok: true };
    const ends = 1795708800;
    const reward = { itemId: 900901, quantity: 500 };
    const notice = { schemaVersion: 1, receiptId: target, requestId, roleId: self, assetRevision: 3,
        mode: "POPUP", items: [{ itemId: reward.itemId, credited: reward.quantity }], heroes: [] };
    const row = { rank: 1, roleId: target, name: "竞技测试", level: 20, score: 1200, power: 2200,
        headId: 1, borderId: 0, receivedLikes: 2, liked: true };
    const ranking = { entries: [row], own: { ...row, roleId: self, rank: 0, liked: false }, likesRemaining: 9, dailyEndsAt: ends };
    const tier = { minRank: 1, maxRank: 1, rewards: [reward] };
    const season = { seasonEndsAt: ends, dailyEndsAt: ends, seasonChallenges: 10,
        dailyTiers: [tier], seasonTiers: [tier], chests: [{ id: 1, requiredChallenges: 10, boxPic: 1, rewards: [reward], claimed: true }] };
    const defense = { formationId: 1, version: 1, slots: [{ position: 2, heroId: target }], fallback: false };
    const shop = { currencyBalance: 0, refreshAt: ends,
        offers: [{ id: 8, requiredLevel: 1, purchaseLimit: 0, purchased: 1, price: 250, rewards: [reward] }] };
    roundTrip({ ...request, name: Protocol.ARENA_CHALLENGE, body: { requestId, opponentId: 0, opponentRoleId: target } });
    roundTrip({ ...request, name: Protocol.ARENA_CHEST_CLAIM, body: { requestId, chestId: 1, seasonEndsAt: ends } });
    roundTrip({ ...request, name: Protocol.ARENA_LIKE, body: { requestId, targetRoleId: target, dailyEndsAt: ends } });
    roundTrip({ ...request, name: Protocol.ARENA_DEFENSE_SAVE,
        body: { requestId, expectedVersion: 0, formationId: defense.formationId, slots: defense.slots } });
    roundTrip({ ...request, name: Protocol.ARENA_SHOP_BUY, body: { requestId, offerId: 8, quantity: 1, refreshAt: ends } });
    roundTrip({ ...response, name: Protocol.ARENA_RANKING, body: ranking });
    roundTrip({ ...response, name: Protocol.ARENA_SEASON, body: season });
    roundTrip({ ...response, name: Protocol.ARENA_CHEST_CLAIM, body: { requestId, state: season, notice } });
    roundTrip({ ...response, name: Protocol.ARENA_LIKE, body: { requestId, ranking, notice } });
    roundTrip({ ...response, name: Protocol.ARENA_DEFENSE_SAVE, body: { requestId, defense } });
    roundTrip({ ...response, name: Protocol.ARENA_SHOP_BUY, body: { requestId, state: shop, notice } });
    if (process.argv.includes("--arena-java")) {
        const bytes = readFileSync("backend/target/arena-pvp-settlement.pb");
        const frame = GameProtocolCodecUtils.decodeGameFrame(bytes);
        assert.equal(frame.name, Protocol.ARENA_CHALLENGE);
        const receipt = frame.body as { replay: object; record: { opponentRoleId: string } };
        assert(receipt.record.opponentRoleId);
        const parsed = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(receipt.replay));
        assert.equal(parsed.maxRounds, 20);
        assert(parsed.units.some(unit => unit.faction === 1));
        assert(parsed.units.some(unit => unit.faction === 2));
        assert(parsed.steps.length > 0);
        console.log("PASS Java/TS authoritative player arena settlement and replay");
    }
}

/** 四种装备操作保留字符串实例、来源配置和回执版本。 */
function checkEquipmentWire(): void {
    const heroId = "20000000-2222-4222-8222-222222222222";
    const requestId = "10000000-1111-4111-8111-111111111111";
    const equipmentId = "9223372036854775807";
    const request = { version: 1, kind: "request", name: Protocol.HERO_EQUIPMENT_CHANGE, id: "equipment" };
    const response = { ...request, kind: "response", ok: true };
    const unchanged = { roleId: state.role.id, changed: false, assetRevision: 0 };
    const changed = { ...unchanged, changed: true, assetRevision: 4 };
    const equip = { requestId, heroId, action: "EQUIP", equipmentId: "stack:" + heroId + ":1001001" };
    const unequip = { requestId, heroId, action: "UNEQUIP", equipmentId, slot: 1, expectedTemplateId: 1001001 };
    const equipAll = { requestId, heroId, action: "EQUIP_ALL" };
    const unequipAll = { ...equipAll, action: "UNEQUIP_ALL" };
    for (const body of [equip, unequip, equipAll, unequipAll]) {
        roundTrip({ ...request, body });
        roundTrip({ ...response, body: { ...body, ...changed } });
    }
    roundTrip({ ...response, body: { ...unequipAll, slot: 0, expectedTemplateId: 0, ...unchanged } });
    roundTrip({ ...response, ok: false, body: null,
        error: { code: "HERO_EQUIPMENT_CHANGED", message: "装备已变化", retryable: false } });
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
        ...request, body: { ...equip, equipmentId: 1234 },
    }));
    const Frame = (mxzg as any).game.Frame;
    assert.throws(() => GameProtocolCodecUtils.decodeGameFrame(
        Frame.encode({ ...response, heroEquipmentChangeRequest: equip }).finish()));
    const hero = { id: heroId, templateId: 1, level: 1, star: 1,
        equipment: { items: [{ instanceId: equipmentId, templateId: 1001001, slot: 1, soulLevel: 0 }] },
        panelStats: { values: { hp: 100, atk: 20, def: 8, spd: 12 },
            includedSources: ["GROWTH", "EQUIPMENT"], pendingSources: [], complete: false, power: 148 } };
    roundTrip({ version: 1, kind: "event", name: Protocol.STATE_CHANGED, body: { ...state, heroes: [hero] } });
}

/** 主线追加的实际明细复用原协议类型；旧回执缺扩展保持缺失，历史钱包只用于核对不提交资产。 */
function checkChapterRewardWire(): void {
    const actual = {
        roleId: "chapter-role",
        items: [{ itemId: 900003, requested: 60, credited: 60, ignored: 0, reason: "NONE" }],
        wallet: { goldBefore: 100, goldAfter: 100, diamondsBefore: 10, diamondsAfter: 20 },
        stacks: [],
        experience: [{ beforeLevel: 1, beforeExperience: 119, requested: 60, accepted: 60,
            ignored: 0, level: 2, experience: 59, diamonds: 10 }],
        tavern: [],
        bonuses: [{ source: "ROLE_LEVEL_UP", itemId: 900002, quantity: 10 }],
        timedItems: [],
        spirits: { schemaVersion: 1, items: [] },
        heroes: [],
    };
    const receipt = { action: "SETTLED", battleId: "11223344-1122-4122-8122-112233441122",
        state: { maxCleared: 1, assetRevision: 5 }, rewards: [{ itemId: 900003, quantity: 60 }],
        experience: { beforeLevel: 1, beforeExp: 119, beforeThreshold: 120,
            afterLevel: 2, afterExp: 59, afterThreshold: 360 }, actual };
    const frame = { version: 1, kind: "response", name: Protocol.CHAPTER_CLAIM,
        id: "chapter-reward", ok: true, body: receipt };
    roundTrip(frame);
    const { actual: _actual, ...legacy } = receipt;
    roundTrip({ ...frame, body: legacy });
    const { buildSync } = createRequire(process.cwd() + "/client/package.json")("esbuild");
    const source = buildSync({ entryPoints: ["client/assets/scripts/game/protocol/GameProtocolCodecUtils.ts"],
        bundle: true, platform: "browser", format: "iife", globalName: "ChapterCodec", write: false,
        target: "es2017" }).outputFiles[0].text;
    const sandbox: any = {};
    runInNewContext(source, sandbox);
    const codec = sandbox.ChapterCodec.GameProtocolCodecUtils;
    const restored = codec.decodeGameFrame(codec.encodeGameFrame(frame));
    assert.equal(restored.body.actual.bonuses[0].quantity, 10);
    assert.equal(restored.body.actual.experience[0].beforeExperience, 119);
    assert.equal(restored.body.rewards.some((row: any) => row.itemId === 900002), false,
        "升级赠钻不混进原首通基础奖励");
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({ ...frame,
        body: { ...receipt, actual: { ...actual, bonuses: [{ source: "ROLE_LEVEL_UP", itemId: 900002,
            quantity: Number.MAX_SAFE_INTEGER + 1 }] } } }));
    const wire = process.argv.find(value => value.startsWith("--chapter-reward-java="))?.slice(22);
    if (wire) {
        const javaFrame = GameProtocolCodecUtils.decodeGameFrame(readFileSync(wire));
        const body = javaFrame.body as any;
        assert.equal(javaFrame.name, Protocol.CHAPTER_CLAIM);
        assert.equal(body.action, "SETTLED");
        assert(body.actual.bonuses.some((row: any) => row.source === "ROLE_LEVEL_UP"
            && row.itemId === 900002 && row.quantity > 0));
        assert(!body.rewards.some((row: any) => row.itemId === 900002));
        console.log("PASS Java/TS actual chapter reward frame");
    }
    console.log("PASS chapter actual rewards, separate level bonuses, legacy absence and browser codec");
}

/** 对照独立Java测试收到的实际WS二进制，核对事件/重连实例身份和属性均不变。 */
function checkSpiritWire(): void {
    const event = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(readFileSync("backend/target/spirit-event.pb")));
    const restored = GameProtocolCodecUtils.decodeGameFrame(new Uint8Array(readFileSync("backend/target/spirit-restored.pb")));
    const current = event.body as any;
    const initial = (restored.body as any).initial;
    assert.equal(event.name, Protocol.STATE_CHANGED);
    assert.equal(restored.name, Protocol.SESSION_AUTHENTICATE);
    assert.equal((restored.body as any).session, undefined, "跨语言夹具不得携带凭证");
    assert.deepEqual(initial.spiritInventory, current.spiritInventory);
    assert.equal(initial.revision, current.revision);
    assert.equal(current.spiritInventory.schemaVersion, 1);
    const items = current.spiritInventory.items;
    assert.equal(items.length, 2);
    assert.equal(new Set(items.map((item: any) => item.instanceId)).size, 2);
    for (const item of items) {
        assert.equal(item.itemId, 2000002);
        assert.equal(typeof item.instanceId, "string");
        assert(item.abilityId > 0);
        assert.equal(item.skills.length, 1);
        assert(item.skills[0].skillId > 0);
    }
    assert(!current.inventory.some((item: any) => item.itemId === 2000002));
    console.log("PASS Java/TS SpiritInventory binary event/reconnect identity and attributes");
}
checkDreamlandWire();
checkTowerReplays();
checkDreamlandSocialWire();
checkTrialWire();
checkRainbowWire();
checkGuildTechnologyWire();
checkGuildDungeonWire();
checkGuildWarWire();
checkSmithUpgradeWire();
checkGoddessWire();
checkGuildDungeonGuardReplays();
checkWorldBossWire();
checkDreamlandFormationPowerWire();
checkCommerceWire();
checkRetentionWire();
checkHeroAdviceWire();
checkOnlineRewardWire();
checkSecretShopWire();
checkGrowthGiftWire();
checkHeroPalaceWire();
checkAstrolabeWire();
checkTalentWire();
checkShelterWire();
checkVideoShareWire();
checkGodEquipmentImproveWire();
    checkHeroCommentWire();
    checkHeroAwakenWire();
    checkRuinsWire();
checkHeroPrayerWire();
checkSevenDayTargetWire();
checkFirstRechargeWire();
checkMonthCardWire();
/** 验证战令四种请求/回包、提交后推送和嵌套角色。可输出本轮 Java 互通输入。 */
function checkHeroPassWire(): void {
    const roleId = "20000000-2222-4222-8222-222222222222";
    const requestId = "30000000-3333-4333-8333-333333333333";
    const seasonId = 2;
    const status = { roleId, active: true, unlocked: true, unlockLevel: 10, seasonId, turnIndex: 2,
        startsAtMs: 1795708800000, endsAtMs: 1798300800000, premiumUnlocked: true,
        premiumProductId: "hero_pass_premium", premiumPriceMinor: 19800, premiumCurrency: "CNY",
        premiumBonusXp: 3000, premiumImmediateRewards: [{itemId: 900002, quantity: 3960}],
        premiumPreviewRewards: [{itemId: 905302, quantity: 1}], level: 4, maxLevel: 40, xp: 4300,
        xpPerLevel: 1000, diamondPerLevel: 600, dailyBonusXp: 100, hasClaimableReward: true, hasClaimableTask: true,
        tiers: [{level: 1, freeRewards: [{itemId: 900602, quantity: 2}],
            premiumRewards: [{itemId: 905301, quantity: 1}], freeClaimed: false, premiumClaimed: false}],
        dailyTasks: [{taskId: 85, periodKey: "D-2026-11-27", kind: "LOGIN", target: 0, goal: 1, progress: 1,
            xp: 100, claimed: false}], weeklyTasks: [], seasonTasks: [],
        dailyEndsAtMs: 1795795200000, weeklyEndsAtMs: 1796313600000 };
    const notice = {schemaVersion: 1, receiptId: requestId, roleId, assetRevision: 8, mode: "POPUP",
        items: [{itemId: 900002, credited: 600}], heroes: []};
    const commands = [
        {name: Protocol.COMMERCE_HERO_PASS_STATUS, body: {}, reply: status},
        {name: Protocol.COMMERCE_HERO_PASS_CLAIM_REWARD, body: {seasonId, claimAll: true, requestId},
            reply: {receiptId: requestId, roleId, notice, status}},
        {name: Protocol.COMMERCE_HERO_PASS_CLAIM_TASK, body: {seasonId, taskId: 85, periodKey: "D-2026-11-27", requestId},
            reply: {receiptId: requestId, roleId, grantedXp: 100, status}},
        {name: Protocol.COMMERCE_HERO_PASS_BUY_LEVELS, body: {seasonId, levels: 1, requestId},
            reply: {receiptId: requestId, roleId, diamondsSpent: 600, newLevel: 4, status}},
    ];
    for (const command of commands) {
        const frame = {version: 1, kind: "request", id: requestId, name: command.name, body: command.body} as const;
        roundTrip(frame);
        const reply = {...frame, kind: "response", ok: true, body: command.reply} as const;
        roundTrip(reply);
        MainSocketOptionsUtils.validateResponse(reply, roleId);
        assert.throws(() => MainSocketOptionsUtils.validateResponse(reply, "other-role"));
    }
    const changed = {version: 1, kind: "event", name: Protocol.COMMERCE_HERO_PASS_CHANGED, body: {roleId, status}} as const;
    roundTrip(changed);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush({
        ...changed, body: {roleId, status: {...status, roleId: "other-role"}},
    }, roleId));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({
        version: 1, kind: "request", id: requestId, name: changed.name, body: {},
    }));
    if (process.env.MXZG_HERO_PASS_TS_BUY) {
        const buy = commands[3];
        writeFileSync(process.env.MXZG_HERO_PASS_TS_BUY, Buffer.from(GameProtocolCodecUtils.encodeGameFrame({
            version: 1, kind: "request", name: buy.name, id: requestId, body: buy.body,
        })));
    }
    if (process.env.MXZG_HERO_PASS_JAVA_CHANGED) {
        const decoded = GameProtocolCodecUtils.decodeGameFrame(readFileSync(process.env.MXZG_HERO_PASS_JAVA_CHANGED));
        assert.equal(decoded.name, changed.name);
        MainSocketOptionsUtils.validatePush(decoded, roleId);
        assert.equal((decoded.body as {status: {seasonId: number; xp: number}}).status.seasonId, 2);
        assert.equal((decoded.body as {status: {seasonId: number; xp: number}}).status.xp, 4300);
        console.log("Hero Pass Java push decoded by TypeScript");
    }
}

checkHeroPassWire();

/** 验证冒险日记查询、三种领奖意图和状态推送可互通，角色边界覆盖嵌套快照和奖励。 */
function checkAdventureDiaryWire(): void {
    const roleId = "20000000-2222-4222-8222-222222222222";
    const requestId = "30000000-3333-4333-8333-333333333333";
    const task = {roundId: 2, kind: "TASK", key: 85, periodKey: "D-2026-11-27", requestId};
    const rewards = [{itemId: 900002, quantity: 60}];
    const state = {roleId, active: true, unlocked: true, unlockLevel: 13, roundId: 2, totalRounds: 8,
        dayIndex: 1, startsAtMs: 1795708800000, endsAtMs: 1796313600000, dayEndsAtMs: 1795795200000,
        nextStartsAtMs: 1797523200000, level: 1, maxLevel: 8, xp: 35, nextLevelXp: 80, currency: "CNY",
        accruedMinor: 1500, hasClaimableTask: true, hasClaimableLevel: true, hasClaimableRecharge: true,
        tasks: [{taskId: 85, periodKey: task.periodKey, kind: "LOGIN", target: 0, goal: 1, progress: 1,
            xp: 15, claimed: false}], levelTiers: [{level: 1, requiredXp: 30, rewards, claimed: false}],
        rechargeTiers: [{tierId: 1, requiredMinor: 1500, rewards, claimed: false}]};
    const notice = {schemaVersion: 1, receiptId: requestId, roleId, assetRevision: 8, mode: "POPUP",
        items: [{itemId: 900002, credited: 60}], heroes: []};
    const status = {version: 1, kind: "request", id: requestId, name: Protocol.COMMERCE_ADVENTURE_DIARY_STATUS,
        body: {}} as const;
    roundTrip(status);
    const reply = {...status, kind: "response", ok: true, body: state} as const;
    roundTrip(reply);
    MainSocketOptionsUtils.validateResponse(reply, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(reply, "other-role"));

    const claim = {...status, name: Protocol.COMMERCE_ADVENTURE_DIARY_CLAIM, body: task};
    roundTrip(claim);
    for (const kind of ["LEVEL", "RECHARGE"]) {
        roundTrip({...claim, body: {roundId: 2, kind, key: 1, requestId}});
    }
    const claimed = {...claim, kind: "response", ok: true,
        body: {receiptId: requestId, roleId, grantedXp: 15, status: state}} as const;
    roundTrip(claimed);
    MainSocketOptionsUtils.validateResponse(claimed, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse(claimed, "other-role"));
    assert.throws(() => MainSocketOptionsUtils.validateResponse({...claimed,
        body: {...claimed.body, status: {...state, roleId: "other-role"}}}, roleId));
    const awarded = {...claimed, body: {...claimed.body, grantedXp: 0, notice}};
    roundTrip(awarded);
    MainSocketOptionsUtils.validateResponse(awarded, roleId);
    assert.throws(() => MainSocketOptionsUtils.validateResponse({...awarded,
        body: {...awarded.body, notice: {...notice, roleId: "other-role"}}}, roleId));

    const changed = {version: 1, kind: "event", name: Protocol.COMMERCE_ADVENTURE_DIARY_CHANGED,
        body: {roleId, status: state}} as const;
    roundTrip(changed);
    assert.equal(MainSocketOptionsUtils.validatePush(changed, roleId), true);
    assert.throws(() => MainSocketOptionsUtils.validatePush(changed, "other-role"));
    assert.throws(() => MainSocketOptionsUtils.validatePush({...changed,
        body: {roleId, status: {...state, roleId: "other-role"}}}, roleId));
    assert.throws(() => GameProtocolCodecUtils.encodeGameFrame({...status, name: changed.name}));

    if (process.env.MXZG_ADVENTURE_DIARY_TS_CLAIM) {
        writeFileSync(process.env.MXZG_ADVENTURE_DIARY_TS_CLAIM,
            new Uint8Array(GameProtocolCodecUtils.encodeGameFrame(claim)));
    }
    if (process.env.MXZG_ADVENTURE_DIARY_JAVA_CHANGED) {
        const decoded = GameProtocolCodecUtils.decodeGameFrame(readFileSync(process.env.MXZG_ADVENTURE_DIARY_JAVA_CHANGED));
        assert.equal(decoded.name, changed.name);
        MainSocketOptionsUtils.validatePush(decoded, roleId);
        const body = decoded.body as typeof changed.body;
        assert.equal(body.status.roundId, 2);
        assert.equal(body.status.accruedMinor, 1500);
        assert.equal(body.status.tasks[0].periodKey, task.periodKey);
        console.log("Adventure Diary Java push decoded by TypeScript");
    }
}

checkAdventureDiaryWire();
checkGuildHistoryWire();
checkTriggerGiftWire();
checkFundChoiceWire();
main();
