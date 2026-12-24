/** 英雄评论串行写入与会话边界。使用真实开放条件，在认证通道出口模拟断线与迟到。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { HeroCommentController } from "../assets/scripts/features/hero/HeroCommentController";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroCommentEvent } from "../assets/scripts/features/hero/utils/HeroCommentEvent";
import { HeroCommentUtils } from "../assets/scripts/features/hero/utils/HeroCommentUtils";
import type { HeroCommentState } from "../assets/scripts/features/hero/data/HeroCommentData";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

/** Creator 按输入框左上角定位失焦文本，两个 Label 都必须使用左上锚点。 */
function checkInputAnchors(): void {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/hero/prefabs/HeroCommentView.prefab", "utf8"));
    const input = rows.find((row: any) => row.__type__ === "cc.EditBox");
    for (const ref of [input._textLabel, input._placeholderLabel]) {
        const node = rows[rows[ref.__id__].node.__id__];
        const transform = node._components.map((part: any) => rows[part.__id__])
            .find((part: any) => part.__type__ === "cc.UITransform");
        const { x, y } = transform._anchorPoint;
        assert.deepEqual([x, y], [0, 1], node._name);
    }
}

/** 文本计数与服务器的 Unicode 码点规则一致，首尾空白和换行不占额度。 */
function checkText(): void {
    const utils = HeroCommentUtils;
    assert.equal(utils.clean(" \n 甲\r\n乙 丙  \r"), "甲乙 丙");
    assert.equal(utils.showLength(" \r\n\t "), 0);
    assert.equal(utils.showLength("AÿĀ火水😀"), 10);
    assert.equal(utils.showLength("A".repeat(100)), 100);
    assert.equal(utils.showLength("A".repeat(101)), 101);
    assert.equal(utils.showLength("あ".repeat(50)), 100);
    assert.equal(utils.showLength("好".repeat(51)), 102);
    assert.equal(utils.MAX_LENGTH, 100);
}

/** 本服评论服务以模板标识，重放的旧状态不可覆盖最新列表。 */
async function checkSession(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    await ConfigFixtureUtils.installReal();
    checkInputAnchors();
    checkText();
    const role = { id: "reader", level: 17 };
    const roster = HeroRosterModel.instance;
    roster.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
    const first = 10305010;
    const next = 10405008;
    const initial: HeroCommentState = {
        templateId: first, roleId: role.id, requiredReadLevel: 18, requiredWriteLevel: 23,
        maxPostCount: 2, myPostCount: 0, heroLikeCount: 4, heroLiked: false, entries: [],
    };
    const requests: Array<{ name: string; body: any; reply: (v: object) => void; fail: (e: unknown) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        requests.push({ name, body, reply: value => accept({ version: 1, kind: "response", ok: true, name, body: value }), fail });
    };
    const take = (name: string) => {
        assert.equal(requests.length, 1);
        const sent = requests.shift()!;
        assert.equal(sent.name, name);
        return sent;
    };
    const controller = HeroCommentController.instance;
    const toast = GlobalUI.instance.toast;
    GlobalUI.instance.toast = () => {};
    const posted: number[] = [];
    const off = GlobalEvent.instance.on(HeroCommentEvent.Posted, posted, id => posted.push(id));
    controller.configure({ deliver }, { snapshot: { role } } as AccountModel);
    controller.initialize();
    try {
        assert.equal(controller.open(first), false);
        role.level = 18;
        assert(controller.open(first));
        controller.enter(first);
        take(Protocol.HERO_COMMENT_LIST).reply(initial);
        assert.equal(controller.state, initial);
        role.level = 22;
        assert(!controller.writable);
        controller.likeHero();
        controller.vote("100", 2);
        controller.post("中文");
        assert.equal(requests.length, 0);
        role.level = 23;
        assert(controller.writable);
        controller.post(" \n ");
        controller.post("あ".repeat(51));
        assert.equal(requests.length, 0);
        controller.post(" \r中文\n 日本語 ");
        controller.post("重复点击");
        const sent = take(Protocol.HERO_COMMENT_POST);
        assert.equal(sent.body.content, "中文 日本語");
        assert(sent.body.requestId);
        sent.fail(new SocketFailure("DISCONNECTED"));
        controller.resume();
        const replay = take(Protocol.HERO_COMMENT_POST);
        assert.deepEqual(replay.body, sent.body);
        sent.reply({});
        assert(controller.busy);
        replay.reply({ ...sent.body, state: { ...initial, heroLikeCount: 1 } });
        assert.deepEqual(posted, [first]);
        assert.equal(controller.state?.heroLikeCount, 4);
        const current = { ...initial, myPostCount: 2, heroLikeCount: 6 };
        take(Protocol.HERO_COMMENT_LIST).reply(current);
        controller.post("超额");
        assert.equal(requests.length, 0);
        controller.likeHero();
        const like = take(Protocol.HERO_COMMENT_LIKE_HERO);
        controller.pause();
        controller.leave(first);
        controller.enter(next);
        controller.resume();
        const rescued = take(Protocol.HERO_COMMENT_LIKE_HERO);
        assert.deepEqual(like.body, rescued.body);
        rescued.reply({ ...like.body, heroLiked: true });
        const list = take(Protocol.HERO_COMMENT_LIST);
        assert.equal(list.body.templateId, next);
        controller.leave(next);
        controller.enter(first);
        list.reply({ ...initial, templateId: next });
        assert.equal(controller.state, null);
        const entry = { commentId: "11", authorRoleId: "other", authorName: "a", authorAvatar: 1, authorLevel: 23,
            createdAt: 1, content: "好", myVote: 0, hot: true, likes: 3, dislikes: 0 };
        take(Protocol.HERO_COMMENT_LIST).reply({ ...current, entries: [entry], heroLiked: true });
        controller.likeHero();
        assert.equal(requests.length, 0);
        controller.vote("11", 2);
        const vote = take(Protocol.HERO_COMMENT_VOTE);
        controller.pause();
        controller.resume();
        const retried = take(Protocol.HERO_COMMENT_VOTE);
        assert.deepEqual(vote.body, retried.body);
        controller.resetSession();
        retried.reply({ ...retried.body, dislikes: 1 });
        controller.resume();
        assert.equal(controller.state, null);
        assert(!controller.busy);
        assert.equal(requests.length, 0);
    } finally {
        off();
        GlobalUI.instance.toast = toast;
        controller.dispose();
        roster.reset();
    }
}

void checkSession().then(() => console.log("PASS hero comment length, gate, quota, replay, late frames and logout"));
