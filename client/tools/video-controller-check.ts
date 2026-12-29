/** 录像馆控制器专项。仅替换认证通道出口，真实路由交付四读四写，覆盖异步迟到、断线重试及换号。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import type { VideoSummary } from "../assets/scripts/features/video/data/VideoData";
import { VideoController } from "../assets/scripts/features/video/VideoController";
import { VideoEvent } from "../assets/scripts/features/video/utils/VideoEvent";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";

interface Pending {
    name: string;
    body: { requestId?: string };
    reply(payload: object): void;
    fail(code: string): void;
}

const controller = VideoController.instance;
const model = controller.model;
const account = new AccountModel();
const role = { id: "viewer", serverId: "local-1", nickname: "玩家", level: 18, gold: 0, diamonds: 0 };
const row: VideoSummary = {
    entryId: "9007199254740993", replayId: "9007199254740994", videoType: 1, scenario: "arena:pvp:peer",
    attacker: { roleId: role.id, name: "A" }, defender: { roleId: "peer", name: "B" },
    won: true, createdAtSeconds: 1_800_028_800,
};
const requestQueue: Pending[] = [];
const toasts: string[] = [];
const deliver: AccountOperations["deliver"] = (name, body, receive, fail) => new Promise(resolve => {
    requestQueue.push({
        name, body: body as Pending["body"],
        reply(payload) {
            const frame = { name, kind: "response", version: 1, ok: true, body: { roleId: role.id, ...payload } };
            try {
                MainSocketOptionsUtils.validateResponse(frame, role.id);
                receive(frame);
            } catch (error) {
                fail(error);
            } finally {
                resolve();
            }
        },
        fail(code) {
            fail(new SocketFailure(code));
            resolve();
        },
    });
});

/** 检查每个请求的身份、参数和写单号，允许测试控制回包顺序。 */
function take(name: string, fields: object, write = false): Pending {
    const request = requestQueue.shift();
    assert.equal(request?.name, name);
    if (write) {
        assert.ok(request!.body.requestId);
        fields = { ...fields, requestId: request!.body.requestId };
    }
    assert.deepEqual(request!.body, fields);
    return request!;
}

function toast(key: string): void {
    assert.ok(GlobalI18n.instance.text(key), key);
    assert.equal(toasts.pop(), GlobalI18n.instance.t(key));
}

/** 同签只接受最后一次读取，不同签可以反序返回。跨入口收藏识别录像号，移除按收藏条目号。 */
function lists(): void {
    const publicPage = { videoType: 1, enabledTypes: [1, 2], entries: [row] };
    controller.refreshHall(1);
    const old = take(Protocol.VIDEO_HALL, { videoType: 1 });
    controller.refreshHall(2);
    const second = take(Protocol.VIDEO_HALL, { videoType: 2 });
    controller.refreshHall(1);
    take(Protocol.VIDEO_HALL, { videoType: 1 }).reply(publicPage);
    second.reply({ ...publicPage, videoType: 2, entries: [] });
    old.reply({ ...publicPage, entries: [] });
    assert.deepEqual(model.enabledTypes, [1, 2]);
    assert.deepEqual(model.hallByType.get(1), [row]);
    assert.deepEqual(model.hallByType.get(2), []);

    const mine = { ...row, entryId: "321" };
    controller.refreshPersonal(1);
    take(Protocol.VIDEO_PERSONAL, { kind: 1 }).reply({ kind: 1, entries: [mine] });
    controller.keep(row);
    controller.keep(mine);
    const keep = take(Protocol.VIDEO_KEEP, { entryId: row.entryId }, true);
    assert.equal(requestQueue.length, 0);
    assert.equal(controller.busy, true);
    assert.equal(model.isFavorite(row.replayId), false);
    const saved = { ...row, entryId: "654" };
    keep.reply({ requestId: keep.body.requestId, entryId: saved.entryId });
    assert.deepEqual(model.favorites, [saved]);
    take(Protocol.VIDEO_PERSONAL, { kind: 2 }).reply({ kind: 2, entries: [saved] });
    controller.keep(mine);
    toast("video.already");
    assert.equal(requestQueue.length, 0);
    controller.unkeep(saved.entryId);
    const remove = take(Protocol.VIDEO_UNKEEP, { entryId: saved.entryId }, true);
    remove.reply({ requestId: remove.body.requestId, entryId: saved.entryId });
    take(Protocol.VIDEO_PERSONAL, { kind: 2 }).reply({ kind: 2, entries: [] });
    assert.equal(model.isFavorite(row.replayId), false);
    assert.deepEqual(model.history, [mine]);

    for (let i = 0; i <= 30; i++) {
        model.confirmFavorite(String(i), { ...row, replayId: "battle-" + i });
    }
    assert.equal(model.favorites.length, 30);
    assert.equal(model.isFavorite("battle-0"), false);
    assert.equal(model.favorites[0].entryId, "30");
}

/** 世界与公会分享分别验证成功、限频、会籍拒绝与同请求号断线续发。 */
async function writes(): Promise<void> {
    assert.equal(controller.inGuild, false);
    assert.equal(await controller.share({ heroId: "no-guild" }, 3), false);
    toast("video.requireGuild");
    account.replace({ busy: false, error: "", role: { ...role, level: 17, guildName: "Guild" } });
    for (const channel of [2, 3] as const) {
        assert.equal(await controller.share({ heroId: "locked" }, channel), false);
        toast("video.locked");
    }
    assert.equal(requestQueue.length, 0);
    account.replace({ busy: false, error: "", role: { ...role, guildName: "Guild" } });
    assert.equal(controller.inGuild, true);
    for (const [name, source, channel, cooldown] of [
        [Protocol.VIDEO_SHARE, { entryId: row.entryId! }, 2, "video.coolBattle"],
        [Protocol.HERO_SHARE, { heroId: "9007199254740995" }, 2, "video.coolHero"],
        [Protocol.HERO_SHARE, { heroId: "9007199254740995" }, 3, "video.coolHero"],
    ] as const) {
        const input = { ...source, channel };
        const sent = controller.share(source, channel);
        assert.equal(await controller.share(source, channel), false);
        const first = take(name, input, true);
        assert.equal(requestQueue.length, 0);
        controller.pause();
        controller.resume();
        const retried = take(name, input, true);
        assert.deepEqual(retried.body, first.body);
        first.reply(first.body);
        assert.equal(controller.busy, true, "旧连接迟到回执不能完成新尝试");
        retried.reply(retried.body);
        assert.equal(await sent, true);
        toast("video.sent");
        const rejected = controller.share(source, channel);
        const next = take(name, input, true);
        assert.notEqual(next.body.requestId, first.body.requestId);
        next.fail("SHARE_COOLDOWN");
        assert.equal(await rejected, false);
        toast(cooldown);
    }
    const denied = controller.share({ entryId: row.entryId! }, 3);
    take(Protocol.VIDEO_SHARE, { entryId: row.entryId, channel: 3 }, true).fail("SHARE_CHANNEL_UNAVAILABLE");
    assert.equal(await denied, false);
    toast("video.requireGuild");
}

/** 真竞技场战报走既有校验器。补读胜负只保留布尔值，点击仍独立鉴权，关窗作废未决请求。 */
async function previews(): Promise<void> {
    const raw = gunzipSync(readFileSync("client/tools/fixtures/talent-replays.pb.gz"));
    const battleReport = mxzg.game.Frame.decode(raw.subarray(4, 4 + raw.readUInt32LE())).arenaReplay!;
    const replay = { summary: row, battleReport };
    const owner = new BaseView();
    const played: Uint8Array[] = [];
    const stop = GlobalEvent.instance.on(VideoEvent.REPLAY, played, event => {
        assert.equal(event.owner, owner);
        played.push(event.bytes);
    });
    owner.runOpen();
    try {
        controller.playEntry(row.entryId!, owner);
        const entry = take(Protocol.VIDEO_REPLAY, { entryId: row.entryId });
        entry.reply(replay);
        assert.equal(played.length, 1);
        assert.equal(BattleReplayUtils.parse(played[0]).scenario, battleReport.scenario);
        assert.equal(requestQueue.length, 0);
        const statuses: boolean[] = [];
        controller.verdict("card", won => statuses.push(won));
        controller.verdict("card", won => statuses.push(won));
        controller.verdict("next", won => statuses.push(won));
        const pending = take(Protocol.VIDEO_REPLAY, { shareId: "card" });
        assert.equal(requestQueue.length, 0);
        pending.reply(replay);
        await Promise.resolve();
        take(Protocol.VIDEO_REPLAY, { shareId: "next" }).reply({ ...replay, summary: { ...row, won: false } });
        controller.verdict("next", won => statuses.push(won));
        assert.deepEqual(statuses, [true, true, false, false]);
        assert.equal(played.length, 1);
        controller.playShared("card", owner);
        take(Protocol.VIDEO_REPLAY, { shareId: "card" }).reply(replay);
        assert.equal(played.length, 2);
        controller.playShared("card", owner);
        const stale = take(Protocol.VIDEO_REPLAY, { shareId: "card" });
        owner.runClose();
        stale.reply(replay);
        assert.equal(played.length, 2);
        owner.runOpen();
        controller.playShared("card", owner);
        take(Protocol.VIDEO_REPLAY, { shareId: "card" }).fail("SHARE_NOT_VISIBLE");
        toast("video.expired");
        const hero = { id: "frozen", templateId: 10105007, level: 150, star: 11 };
        controller.heroDetail("hero", "发送者", owner);
        take(Protocol.HERO_SHARE_DETAIL, { shareId: "hero" }).reply({
            shareId: "hero", senderRoleId: "sender", hero, skills: [], godEquipment: [],
            artifacts: [], artifactSlots: [], attributes: [],
        });
        assert.deepEqual(model.detail!.hero, hero);
        assert.equal(model.detail!.senderName, "发送者");
        controller.heroDetail("hero", "发送者", owner);
        const late = take(Protocol.HERO_SHARE_DETAIL, { shareId: "hero" });
        account.replace({ busy: false, error: "", role });
        controller.accessChanged();
        late.reply({ shareId: "hero", hero });
        assert.equal(model.detail, null);
        assert.equal(model.verdict("card"), undefined);
        assert.equal(controller.inGuild, false);
    } finally {
        owner.runDispose();
        stop();
    }
}

/** 重连队列满载后补读可见签、放弃已关页请求，分享写操作始终复用原单。 */
async function saturated(): Promise<void> {
    let visible = true;
    controller.refreshHall(1);
    controller.refreshPersonal(1, () => visible);
    const share = controller.share({ heroId: "frozen" }, 2);
    take(Protocol.VIDEO_HALL, { videoType: 1 }).fail("BUSY");
    take(Protocol.VIDEO_PERSONAL, { kind: 1 }).fail("BUSY");
    const first = take(Protocol.HERO_SHARE, { heroId: "frozen", channel: 2 }, true);
    first.fail("BUSY");
    visible = false;
    await new Promise(resolve => setTimeout(resolve, 500));
    take(Protocol.VIDEO_HALL, { videoType: 1 }).reply({ videoType: 1, enabledTypes: [1, 2], entries: [row] });
    const retry = take(Protocol.HERO_SHARE, { heroId: "frozen", channel: 2 }, true);
    assert.deepEqual(first.body, retry.body);
    retry.reply(retry.body);
    assert.equal(await share, true);
    toast("video.sent");
    assert.equal(requestQueue.length, 0);
}

/** 旧会话的读写均不得污染下一角色。 */
async function reset(): Promise<void> {
    controller.refreshHall(1);
    const list = take(Protocol.VIDEO_HALL, { videoType: 1 });
    const sent = controller.share({ heroId: "old" }, 2);
    const receipt = take(Protocol.HERO_SHARE, { heroId: "old", channel: 2 }, true);
    controller.resetSession();
    list.reply({ videoType: 1, enabledTypes: [1, 2], entries: [row] });
    receipt.reply(receipt.body);
    assert.equal(await sent, false);
    assert.equal(controller.busy, false);
    assert.equal(model.hallByType.size, 0);
    assert.deepEqual(model.enabledTypes, []);
    assert.deepEqual(model.favorites, []);
    assert.deepEqual(model.history, []);
    assert.equal(requestQueue.length, 0);
}

/** 区服认证只回传当前公会名；重连改会、退会、降级或发单后换会都不能转投新公会。 */
async function changedMembership(): Promise<void> {
    for (const [guildName, level, paused] of [
        ["Another", 18, true], ["", 18, true], ["Guild", 17, true], ["Another", 18, false],
    ] as const) {
        account.replace({ busy: false, error: "", role: { ...role, guildName: "Guild" } });
        let closed = 0;
        const priorToasts = toasts.length;
        const sent = controller.share({ heroId: "member" }, 3, () => { closed++; });
        const prior = take(Protocol.HERO_SHARE, { heroId: "member", channel: 3 }, true);
        if (paused) {
            controller.pause();
        }
        account.replace({ busy: false, error: "", role: { ...role, guildName, level } });
        if (paused) {
            controller.resume();
        } else {
            controller.accessChanged();
        }
        assert.equal(requestQueue.length, 0, "失权原单不能续发");
        assert.equal(controller.busy, false);
        assert.equal(await sent, false);
        assert.equal(closed, 1);
        prior.reply(prior.body);
        assert.equal(closed, 1);
        assert.equal(toasts.length, priorToasts, "失权后迟到回执不应再提示成功");
    }
    account.replace({ busy: false, error: "", role });
}

async function main(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    const roster = HeroRosterModel.instance;
    roster.replace({ ...roster.snapshot, godEquipment: { requiredRoleLevel: 70, requiredWorldLevel: 1,
        requiredHeroStar: 6, worldLevel: 1, items: [], drawCount: 0, freeDraw: false } });
    const original = GlobalUI.instance.toast;
    GlobalUI.instance.toast = message => { toasts.push(message); };
    account.replace({ busy: false, error: "", role });
    controller.configure({ deliver }, account);
    controller.initialize();
    try {
        lists();
        await writes();
        await previews();
        await changedMembership();
        await saturated();
        await reset();
    } finally {
        controller.dispose();
        roster.reset();
        GlobalUI.instance.toast = original;
    }
}

void main().then(() => console.log("录像馆控制器通过四读四写、收藏去重、真实战报、分享限频、重连原单及换号清理"))
    .catch(error => { console.error(error); process.exitCode = 1; });
