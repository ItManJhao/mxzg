/** 庇护所控制器离线集成。仅拦截认证通道出口，使用实际会话装配、推送、导航红点及回执分发。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import type { ShelterActionReceipt, ShelterState } from "../assets/scripts/features/shelter/data/ShelterData";
import { ShelterController } from "../assets/scripts/features/shelter/ShelterController";
import { ShelterEvent } from "../assets/scripts/features/shelter/utils/ShelterEvent";
import { AccountComposition } from "../assets/scripts/game/app/AccountComposition";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { DevelopmentPreview } from "../assets/scripts/game/app/DevelopmentPreview";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalClock } from "../assets/scripts/kernel/core/GlobalClock";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

interface Pending {
    name: string;
    body: { requestId?: string; expectedRoundId?: number; expectedFloor?: number; skipReplay?: boolean };
    reply(result: unknown): void;
    fail(error: unknown): void;
}

const role = { id: "shelter", serverId: "local-1", nickname: "测试", level: 49, gold: 0, diamonds: 0 };
const controller = ShelterController.instance;
const state = () => controller.model.state;
const dot = () => GlobalRedDot.instance.isVisible(GameRedDotKey.SHELTER);
const requests: Pending[] = [];
const initial: ShelterState = {
    roleId: role.id, roundId: 1000, startedAtSeconds: 1000, endsAtSeconds: 173800, revision: 1,
    maxClearedFloor: 0, maxClearedAtSeconds: 0, startFloor: 1, currentFloor: 1, winTimes: 0,
    teamLocked: false, team: [], bosses: [], grids: [], buffs: [], inventory: [], shop: [],
    claimedKillRewards: [], earnings: [], mapId: "map38",
};

const deliver: AccountOperations["deliver"] = async (name, body, receive, fail) => {
    if (name.startsWith("shelter.")) {
        requests.push({
            name, body: body as Pending["body"], fail,
            reply(result) {
                const frame = { name, kind: "response", version: 1, ok: true, body: result };
                try {
                    MainSocketOptionsUtils.validateResponse(frame, role.id);
                    receive(frame);
                } catch (error) {
                    fail(error);
                }
            },
        });
    }
};

function take(name: string): Pending {
    const request = requests.shift();
    assert.equal(request?.name, name);
    assert.equal(requests.length, 0, "同一操作不应重复发包");
    return request!;
}

function write(name: string, fields: object): Pending {
    const request = take(name);
    assert.ok(request.body.requestId);
    assert.deepEqual(request.body, {
        requestId: request.body.requestId,
        expectedRoundId: state()!.roundId, expectedFloor: state()!.currentFloor, ...fields,
    });
    return request;
}

function receipt(request: Pending, operation: ShelterActionReceipt["operation"], snapshot: ShelterState,
    extra: object = {}): object {
    return {
        requestId: request.body.requestId, roleId: role.id, operation, state: snapshot, receiptId: "receipt",
        assetRevision: 8, skipReplay: request.body.skipReplay ?? false, ...extra,
    };
}

/** 走真实应用装配和角色快照，重排到达顺序验证原单及换号边界。 */
async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    GlobalClock.instance.synchronize(1_000_000);
    const account = await AccountComposition.create("ws://127.0.0.1:18080/api/v1/game/socket");
    const preview = new DevelopmentPreview(null, null, () => true);
    const modules = new ApplicationModules(account, preview, () => false, () => {}, () => {}, () => false);
    const original = AccountOperations.prototype.deliver;
    const toast = GlobalUI.instance.toast;
    const messages: string[] = [];
    GlobalUI.instance.toast = message => { messages.push(message); };
    AccountOperations.prototype.deliver = deliver;
    const settled: string[] = [];
    const unbind = GlobalEvent.instance.on(ShelterEvent.Settled, settled, r => settled.push(r.operation));
    let revision = 0;
    const response = (name: string, level = 50) => {
        const snapshot = { revision: ++revision, role: { ...role, level }, inventory: [], heroes: [] };
        const event = name === Protocol.STATE_CHANGED;
        account.socket.onState!({ version: 1, kind: event ? "event" : "response", name,
            ok: !event, body: event ? snapshot : { initial: snapshot } });
    };
    const push = (snapshot: ShelterState) => {
        const frame = { version: 1, kind: "event", name: Protocol.SHELTER_CHANGED, body: snapshot };
        if (MainSocketOptionsUtils.validatePush(frame, role.id)) {
            account.socket.onPush!(frame);
        }
    };
    try {
        account.model.replace({ busy: false, error: "", role });
        response(Protocol.SESSION_LOGIN, 49);
        modules.setHomeReady(true);
        controller.refresh();
        assert.equal(requests.length, 0);
        assert.equal(dot(), false);
        response(Protocol.STATE_CHANGED);
        controller.setVisible(true);
        take(Protocol.SHELTER_STATE).reply(initial);
        assert.equal(state(), initial);
        assert.equal(dot(), true);
        assert.equal(GlobalRedDot.instance.isVisible(GameRedDotKey.DUNGEON), true);

        const ids = ["9007199254740993", "17"];
        controller.lockTeam(ids);
        controller.lockTeam(["18"]);
        const lock = write(Protocol.SHELTER_LOCK_TEAM, { heroIds: [...ids] });
        ids.pop();
        assert.equal((lock.body as { heroIds: string[] }).heroIds.length, 2);
        const locked = { ...initial, revision: 2, teamLocked: true };
        push(locked);
        assert.equal(controller.busy, true, "先到的推送不能释放原单");
        assert.equal(dot(), false);
        lock.reply(receipt(lock, "LOCK_TEAM", locked));
        lock.reply(receipt(lock, "LOCK_TEAM", locked));
        push(initial);
        assert.equal(state(), locked);
        assert.deepEqual(settled, ["LOCK_TEAM"]);

        for (const skipReplay of [false, true]) {
            controller.challenge(1, 2, skipReplay);
            const duel = write(Protocol.SHELTER_CHALLENGE, { heroSlot: 1, bossIndex: 2, skipReplay });
            duel.reply(receipt(duel, "CHALLENGE", { ...locked, revision: state()!.revision + 1, winTimes: 5 },
                { battleReport: { scenario: "shelter:1:2", outcome: "ATTACKER_WIN" } }));
        }
        assert.equal(dot(), true);
        controller.claimKillReward(5);
        const kill = write(Protocol.SHELTER_CLAIM_KILL_REWARD, { kills: 5 });
        const claimed = { ...state()!, revision: 5, claimedKillRewards: [5] };
        kill.reply(receipt(kill, "CLAIM_KILL_REWARD", claimed, { actual: { roleId: role.id } }));
        assert.equal(dot(), false);
        controller.flipGrid(1, 3);
        const flip = write(Protocol.SHELTER_FLIP_GRID, { gridX: 1, gridY: 3 });
        flip.reply(receipt(flip, "FLIP_GRID", { ...claimed, revision: 6 }));
        controller.collectGrid(1, 3);
        const collect = write(Protocol.SHELTER_COLLECT_GRID, { gridX: 1, gridY: 3 });
        collect.reply(receipt(collect, "COLLECT_GRID", { ...claimed, revision: 7 }));
        for (const args of [{ itemId: 901602, heroSlot: 1 }, { itemId: 901603, bossIndex: 3 }, { itemId: 901604 }]) {
            controller.useItem(args.itemId, args.heroSlot, args.bossIndex);
            const item = write(Protocol.SHELTER_USE_ITEM, args);
            item.reply(receipt(item, "USE_ITEM", { ...claimed, revision: state()!.revision + 1 }));
        }
        controller.shopBuy(3);
        const buy = write(Protocol.SHELTER_SHOP_BUY, { shopIndex: 3 });
        buy.reply(receipt(buy, "SHOP_BUY", { ...claimed, revision: 11 }, { actual: { roleId: role.id } }));
        controller.nextFloor();
        const floor = write(Protocol.SHELTER_NEXT_FLOOR, {});
        const second = { ...claimed, revision: 12, currentFloor: 2 };
        floor.reply(receipt(floor, "NEXT_FLOOR", second));
        assert.equal(new Set(settled).size, 8);
        controller.loadRank();
        const rank = { roleId: role.id, entries: [], own: { id: role.id, rank: 53 } };
        take(Protocol.SHELTER_RANK).reply(rank);
        assert.equal(controller.model.rank, rank);
        assert.equal(state(), second);

        controller.loadRank();
        const lostRank = take(Protocol.SHELTER_RANK);
        lostRank.fail(new SocketFailure("TIMEOUT"));
        response(Protocol.SESSION_AUTHENTICATE);
        const board = requests.shift()!;
        assert.equal(board.name, Protocol.SHELTER_STATE);
        const latestRank = { ...rank, own: { id: role.id, rank: 41 } };
        take(Protocol.SHELTER_RANK).reply(latestRank);
        board.reply(second);
        lostRank.reply(rank);
        assert.equal(controller.model.rank, latestRank, "重连续查榜单，旧连接不能覆盖新名次");

        const effects = settled.length;
        controller.challenge(2, 1, false);
        const closed = take(Protocol.SHELTER_CHALLENGE);
        controller.setVisible(false);
        controller.setVisible(true);
        const after = { ...second, revision: 13 };
        closed.reply(receipt(closed, "CHALLENGE", after, { battleReport: { scenario: "shelter:2:1" } }));
        assert.equal(settled.length, effects, "离场前的单挑不能在新窗口播放");
        assert.equal(state(), after);
        controller.flipGrid(1, 2);
        const lost = write(Protocol.SHELTER_FLIP_GRID, { gridX: 1, gridY: 2 });
        lost.fail(new SocketFailure("TIMEOUT"));
        controller.collectGrid(1, 2);
        assert.equal(requests.length, 0);
        response(Protocol.SESSION_AUTHENTICATE);
        const retry = take(Protocol.SHELTER_FLIP_GRID);
        assert.deepEqual(retry.body, lost.body);
        retry.fail(new SocketFailure("BUSY"));
        GlobalClock.instance.synchronize(1_010_000);
        controller.tick();
        const again = take(Protocol.SHELTER_FLIP_GRID);
        assert.deepEqual(again.body, lost.body);
        lost.reply(receipt(lost, "FLIP_GRID", { ...second, revision: 14 }));
        assert.equal(state(), after);
        again.reply(receipt(again, "FLIP_GRID", { ...second, revision: 14 }));
        assert.equal(state(), after, "冻结原单不能覆盖最新读状态");
        const current = { ...after, revision: 15 };
        take(Protocol.SHELTER_STATE).reply(current);
        assert.equal(settled.length, effects);

        GlobalClock.instance.synchronize(current.endsAtSeconds * 1000);
        controller.tick();
        controller.tick();
        const next = { ...initial, roundId: current.endsAtSeconds, endsAtSeconds: current.endsAtSeconds + 172800 };
        take(Protocol.SHELTER_STATE).reply(next);
        push(next);
        push(current);
        assert.equal(state(), next);
        assert.equal(messages.length, 1, "换轮一次提示");
        controller.lockTeam(["17"]);
        take(Protocol.SHELTER_LOCK_TEAM).fail(new SocketFailure("SHELTER_ROUND_CHANGED"));
        const last = { ...initial, roundId: next.endsAtSeconds, endsAtSeconds: next.endsAtSeconds + 172800 };
        take(Protocol.SHELTER_STATE).reply(last);
        assert.equal(state(), last);
        assert.equal(messages.length, 2);
        controller.lockTeam(["17"]);
        const old = take(Protocol.SHELTER_LOCK_TEAM);
        push({ ...last, revision: 4, teamLocked: true });
        old.reply(receipt(old, "LOCK_TEAM", { ...last, revision: 3 }));
        assert.equal(state()?.revision, 4);
        assert.equal(settled.length, effects);
        controller.loadRank();
        const previousRank = take(Protocol.SHELTER_RANK);
        controller.refresh();
        const previous = take(Protocol.SHELTER_STATE);
        account.model.replace({ busy: false, role: null, error: "" });
        previous.reply(last);
        previousRank.reply(rank);
        assert.equal(state(), null);
        assert.equal(controller.model.rank, null);
        assert.equal(controller.busy, false);
        assert.equal(dot(), false);
        assert.equal(requests.length, 0);
        console.log("庇护所控制通过 Lv.49/50、2 读 8 写、推送乱序、离场、断线原单、秒钟换轮、错误换轮、排行榜、红点和换号隔离");
    } finally {
        unbind();
        GlobalUI.instance.toast = toast;
        AccountOperations.prototype.deliver = original;
        preview.dispose();
        modules.dispose();
        account.controller.dispose();
        GlobalClock.instance.invalidate();
    }
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
