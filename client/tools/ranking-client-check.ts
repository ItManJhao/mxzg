/** 用真实语言包核对榜卡与计分格式。模拟认证通道检查塔内直达、回执与换号隔离。 */
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { installUiLocale } from "./LocalizedUiFixture";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import type { RankingBoardKind, RankingOverviewData } from "../assets/scripts/features/ranking/data/RankingData";
import { RankingController } from "../assets/scripts/features/ranking/RankingController";
import { RankingModel } from "../assets/scripts/features/ranking/RankingModel";
import { RankingBoardCell } from "../assets/scripts/features/ranking/ui/RankingBoardCell";
import { RankingDisplayUtils } from "../assets/scripts/features/ranking/ui/RankingDisplayUtils";

const kinds: RankingBoardKind[] = ["CHAPTER", "TOWER", "GUILD", "ARENA", "POWER", "CROSS_GUILD", "CROSS_POWER"];
const leader = { id: "leader", name: "测试", serverId: "1", score: 12345, rank: 1, level: 40,
    headId: 0, borderId: 0, badgeId: 1, leaderName: "会长" };
const overview: RankingOverviewData = {
    resetAt: 123, crossLevel: 40, crossUnlocked: true,
    boards: kinds.map(kind => ({ kind, leader, liked: kind !== "TOWER" && kind !== "ARENA" })),
};
const liked = { ...overview, boards: overview.boards.map(b => ({ ...b, liked: b.kind !== "ARENA" })) };

/** 同一虚拟格顺次重绘所有榜，核对图、标题、单位以及点赞按钮和红点是否一同复位。 */
async function checkCards(locale: string): Promise<void> {
    await installUiLocale(locale);
    const ja = locale === "ja";
    const units = ja ? ["ステージ", "階層", "戦力", "ポイント", "戦力"] : ["关卡", "层数", "战力", "积分", "战力"];
    const titles = ja ? ["幻境の塔", "アリーナ"] : ["幻境之塔", "竞技场"];
    const button = { node: { active: false }, interactable: false };
    const score = { node: {}, string: "" };
    let title = "", art = "", dot = false;
    const cell = new RankingBoardCell();
    Object.assign(cell, {
        node: {}, face: {}, border: {}, crossFirstBadge: {}, displayName: {}, serverName: { node: {} },
        caption: { setKey(key: string) { title = GlobalI18n.instance.t(key); } },
        likeButton: button, likeDot: { setVisible(value: boolean) { dot = value; } }, score, crossScore: { node: {} },
    });
    const setSprite = GlobalRes.setSprite;
    GlobalRes.setSprite = (node, source) => { if (node === cell.node) { art = String(source); } };
    try {
        for (const [index, board] of overview.boards.entries()) {
            const kind = board.kind;
            const value = ["CHAPTER", "TOWER", "ARENA"].includes(kind) ? "12345" : "1.2万";
            art = "";
            cell.paint(board, false);
            assert.ok(art && existsSync("client/assets/bundles/module/" + art + ".png"), kind);
            assert.equal(score.string, (units[index] ?? units[4]) + " " + value);
            assert.equal(RankingDisplayUtils.formatScore(kind, leader.score), value);
            assert.equal(dot, kind === "TOWER");
            assert.equal(button.node.active, dot);
            assert.equal(button.interactable, dot);
            if (kind === "TOWER" || kind === "ARENA") {
                assert.equal(title, titles[kind === "TOWER" ? 0 : 1]);
                assert.ok(RankingDisplayUtils.title(kind).includes(title));
            }
        }
        cell.paint(overview.boards[1], true);
        assert.ok(dot && !button.interactable);
        cell.paint(overview.boards[3], false);
        assert.ok(!dot && !button.node.active && !button.interactable);
    } finally {
        GlobalRes.setSprite = setSprite;
    }
}

/** 让点赞前的总览晚于点赞回执，确认不回滚红点。换号后旧角色回包不得重建详情。 */
async function checkRequests(): Promise<void> {
    type RequestBody = { kind?: string; requestId?: string };
    const requests: { name: string; body: RequestBody; reply(body: unknown): void }[] = [];
    const operations = {
        deliver(name, body, accept) {
            return new Promise<void>(resolve => {
                requests.push({
                    name,
                    body: body as RequestBody,
                    reply(result) {
                        accept({ version: 2, kind: "response", ok: true, name, body: result });
                        resolve();
                    },
                });
            });
        },
    } as AccountOperations;
    const model = RankingModel.instance;
    const controller = RankingController.instance;
    const rewards: unknown[] = [];
    controller.configure(operations, notice => rewards.push(notice));
    controller.initialize();
    controller.setHomeReady(true);
    controller.loadDetail("POWER");
    controller.loadDetail("TOWER");
    controller.refreshVisible();
    assert.deepEqual(requests.map(r => [r.name, r.body.kind]), [[Protocol.RANKING_LIST, "TOWER"]]);
    const detail = { kind: "TOWER", entries: [leader], own: leader };
    requests[0].reply(detail);
    await Promise.resolve();
    assert.equal(model.detailFor("TOWER"), detail);
    controller.closeDetail("TOWER");
    controller.refreshVisible();
    assert.equal(requests.length, 1);
    controller.setUnlocked(true);
    assert.equal(requests[1].name, Protocol.RANKING_OVERVIEW);
    requests[1].reply(overview);
    await Promise.resolve();
    assert.equal(model.hasPendingLike, true);
    controller.setVisible(true);
    controller.like("ARENA");
    controller.like("TOWER");
    controller.like("TOWER");
    assert.deepEqual(requests.slice(2).map(r => r.name), [Protocol.RANKING_OVERVIEW, Protocol.RANKING_LIKE]);
    assert.equal(requests[3].body.kind, "TOWER");
    const notice = { amount: 30000 };
    requests[3].reply({ requestId: requests[3].body.requestId, overview: liked, notice });
    await Promise.resolve();
    requests[2].reply(overview);
    assert.deepEqual(rewards, [notice]);
    assert.equal(model.hasPendingLike, false);
    controller.like("TOWER");
    controller.like("ARENA");
    assert.equal(requests.length, 4);
    controller.loadDetail("TOWER");
    controller.resetSession();
    requests[4].reply(detail);
    assert.equal(model.state, null);
    assert.equal(model.detailFor("TOWER"), null);
    assert.equal(model.hasPendingLike, false);
    assert.equal(RankingModel.canLike({ kind: "TOWER", liked: false }), false);
    controller.dispose();
}

async function main(): Promise<void> {
    await checkCards("zh-Hans");
    await checkCards("ja");
    await checkRequests();
    console.log("排行榜通过简日双语五榜与跨服两榜、点赞红点、塔内直达、回执迟到和换号检查");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
