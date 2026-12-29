/** 冥域魔都战报与展示回归。两域四个难度边界取自 V137 Java 全回合战报，离线自包含。 */
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { ComicBattleState } from "../assets/scripts/features/battle/ui/ComicBattleState";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { ComicBattleTimelineUtils } from "../assets/scripts/features/battle/utils/ComicBattleTimelineUtils";
import { HADES_RULES } from "../assets/scripts/game/config/HadesRules.generated";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import type { HadesChallengeReceipt } from "../assets/scripts/features/hades/data/HadesData";
import { BlackMarketController } from "../assets/scripts/features/blackmarket/BlackMarketController";
import { BlackMarketModel } from "../assets/scripts/features/blackmarket/BlackMarketModel";
import type { BlackMarketState } from "../assets/scripts/features/blackmarket/data/BlackMarketData";
import { BlackMarketView } from "../assets/scripts/features/blackmarket/ui/BlackMarketView";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagRandomBoxUtils } from "../assets/scripts/features/bag/utils/BagRandomBoxUtils";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { HadesEvent } from "../assets/scripts/features/hades/utils/HadesEvent";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const decode = (bytes: Buffer) => mxzg.game.BattleReplay.decode(bytes);
type Report = ReturnType<typeof decode>;

/** 与庇护所样本同格式。每帧为四字节小端长度加原始 Protobuf，固定顺序为各域 1/6/7/12。 */
function readSamples(): Buffer[] {
    const data = gunzipSync(readFileSync("client/tools/fixtures/hades-replays.pb.gz"));
    assert.equal(createHash("sha256").update(data).digest("hex"),
        "78c37174fbfbf0fca9fb6fd2def936cdf6def517749696d0a5c4481111521740");
    const samples: Buffer[] = [];
    for (let i = 0; i < data.length;) {
        const length = data.readUInt32LE(i);
        i += 4;
        assert(length && i + length <= data.length);
        samples.push(data.subarray(i, i + length));
        i += length;
    }
    assert.equal(samples.length, 8);
    return samples;
}

/** 原包往返逐字节一致。守军血量已经包含被动，反击按普通攻击入队。 */
function checkReplay(bytes: Buffer, index: number): void {
    const input = decode(bytes);
    const domain = index < 4 ? 1 : 2;
    const floor = [1, 6, 7, 12][index % 4];
    assert.equal(input.scenario, `hades:${domain}:${floor}`);
    const encoded = BattleReplayUtils.encodeVerified(input);
    assert.deepEqual(Buffer.from(encoded), bytes);
    const parsed = BattleReplayUtils.parse(encoded);
    assert.equal(parsed.maxRounds, 30);
    assert.equal(parsed.steps[parsed.steps.length - 1].round, 30);
    assert.equal(parsed.outcome, "DEFENDER_WIN");
    assert(!ComicBattleTimelineUtils.versus(parsed.scenario));
    const boss = parsed.units.find(unit => unit.faction === 2)!;
    const initial = new ComicBattleState(parsed, 0);
    assert.equal(initial.maxHp.get(boss.unitId), Number(input.units[1].maxHp));
    const timeline = ComicBattleTimelineUtils.plan(parsed);
    const casts = Array.from(timeline.casts.values()).filter(cast => cast.source === boss.unitId);
    assert.deepEqual(casts.slice(0, 2).map(cast => cast.action), domain === 1 ? ["skill1", "skill3"] : ["skill1", "attack"]);
    assert(casts.some(cast => cast.action === "skill3"));
    if (domain === 2) {
        assert.equal(parsed.steps[casts[1].id].round, 1);
        assert.equal(casts[1].release - casts[1].start, 500);
    }
    console.log(input.scenario, parsed.steps.length, "steps", casts.length, "boss casts");
}

/** 每次仅变更一个约束，避免让后续血量不一致等错误掩盖真正被测分支。 */
function checkRefusals(bytes: Buffer): void {
    const reject = (pattern: RegExp, mutate: (input: Report) => void) => {
        const value = decode(bytes);
        mutate(value);
        assert.throws(() => BattleReplayUtils.encodeVerified(value), pattern);
    };
    for (const scenario of ["hades:0:1", "hades:3:1", "hades:1:0", "hades:2:13", "hades:01:1",
        "hades:1:01", "hades:1:1 ", "hades:1:1\n", "hades:1:1:1", "chapter:lineup:1"]) {
        reject(/版本或场景/, row => { row.scenario = scenario; });
    }
    reject(/守军/, row => { row.units[1].position = 1; row.units[1].unitId = 9; });
    reject(/守军/, row => { row.units[1].templateId++; });
    reject(/守军/, row => { row.units[1].star--; });
    reject(/守军/, row => { row.units[1].level++; });
    reject(/守军/, row => { row.units.push({ ...row.units[1], position: 1, unitId: 9 }); });
    reject(/初始生命/, row => { row.units[0].initialHp = 1; });
    reject(/初始生命/, row => { row.units[1].initialHp = 1; });
    reject(/版本或场景/, row => { row.rounds = 31; });
    reject(/最终血量/, row => { row.units[1].finalHp = 0; });
    reject(/胜负/, row => { row.outcome = "ATTACKER_WIN"; });
}

/** 切页时只退前台。旧画面回调不能覆盖后台游标，跳过后仍持有原回执。 */
function checkSessions(bytes: Buffer): void {
    let now = 0;
    const manager = new BattleSessionManager(() => now);
    const receipt = { domain: 1, floor: 1, won: false, battleReport: decode(bytes) } as HadesChallengeReceipt;
    let released = 0;
    try {
        const session = manager.startHades(receipt, "test");
        manager.attach(session, () => { released++; });
        assert.equal(manager.hasTimer, false);
        manager.progress(session, 1);
        manager.setSpeed(session, 2);
        manager.detach(session);
        assert.equal(released, 1);
        assert(manager.hasTimer);
        now += 5000;
        const resumed = manager.get("hades")!;
        const index = resumed.stepIndex;
        assert(index > 1 && index < resumed.report.steps.length);
        assert.equal(resumed.logicalMs, resumed.timeline.times[0] + 10000);
        assert.equal(resumed.payload, receipt);
        assert.equal(resumed.speed, 2);
        manager.attach(resumed, () => { released++; });
        manager.progress(session, 0);
        assert.equal(session.stepIndex, index);
        for (const bad of [{ domain: 2 }, { floor: 2 }, { won: true }]) {
            assert.throws(() => manager.startHades({ ...receipt, ...bad }, "bad"), /冥域/);
            assert.equal(manager.get("hades"), session);
        }
        manager.finish(resumed, true);
        manager.detach(resumed);
        assert.equal(manager.get("hades")?.payload, receipt);
        assert(resumed.finished && !manager.hasTimer);
        manager.resetSession();
        assert.equal(manager.get("hades"), undefined);
        const hidden = manager.startHades(receipt, "hidden");
        now += hidden.timeline.duration;
        assert(manager.get("hades")?.finished);
        assert.equal(manager.hasTimer, false);
        manager.clear(hidden);
        manager.startHades(receipt, "background");
        assert(manager.hasTimer);
    } finally {
        manager.resetSession();
    }
    assert(!manager.hasTimer && !manager.get("hades"));
}

/** 在真实站位上另构先手龙击败首领的短报，女神仅保留冻结徽章，两个独立来源均不能挤入卡槽。 */
function checkCompanions(bytes: Buffer): void {
    const original = decode(bytes);
    const goddess = { type: 10101, skin: 2, level: 1, skillLevel: 1, skillId: 200010001, breakLevel: 1, fashionId: 10601 };
    const dragon = { sourceId: 21, targetId: 10, configId: 400020001, skillLevel: 5, skillType: 1 };
    const hp = Number(original.units[1].maxHp);
    const report = {
        schemaVersion: 1, scenario: original.scenario, outcome: "ATTACKER_WIN", rounds: 1,
        units: original.units.map(row => ({ ...row, finalHp: row.faction === 1 ? row.initialHp : 0 })),
        goddesses: [{ unitId: 19, faction: 1, goddess, initialEnergy: 0, finalEnergy: 0 }],
        dragons: [{ unitId: 21, faction: 1, levelIndex: 217, stage: 7, relicUnlock: 4,
            slotSkills: [dragon.configId, 0, 0, 0], slotSkillLevels: [5, 0, 0, 0] }],
        phases: [{ round: 1, sourceId: 0, events: [
            { ...dragon, kind: "skill.begin", dragonNextRound: 4 },
            { kind: "damage", sourceId: 21, targetId: 10, configId: 11002205, actualHpChange: -hp, reportedHpChange: -hp, dead: true },
            { ...dragon, kind: "skill.end" },
        ] }],
    };
    const parsed = BattleReplayUtils.parse(BattleReplayUtils.encodeVerified(report));
    assert.equal(parsed.units.length, 2);
    assert.equal(parsed.goddesses[0].goddess.fashionId, 10601);
    const casts = Array.from(ComicBattleTimelineUtils.plan(parsed).casts.values());
    assert.deepEqual(casts.map(cast => cast.action), ["dragon"]);
    goddess.fashionId = 0;
    assert.throws(() => BattleReplayUtils.encodeVerified(report), /女神快照/);
    goddess.fashionId = 10601;
    report.dragons[0].faction = 2;
    assert.throws(() => BattleReplayUtils.encodeVerified(report), /圣龙来源/);
}

/** 配置中双券尚无来源，补为 99 后仍须按券种区分。实际触发详情按钮检查关窗和商品编号。 */
function checkTickets(): void {
    const paths: (string | number)[] = [];
    const off = GlobalEvent.instance.on(HadesEvent.STALL, id => paths.push(id));
    const item = (id: number) => ProjectConfigStore.instance.requireConfig(GlobalConfig.Item, id);
    const source = '[{"source":99}]';
    try {
        for (const [id, product] of [[901826, 22], [901827, 23]]) {
            const row = item(id);
            assert.equal(ItemDetailUtils.hadesProduct({ ...row, source: undefined }), product);
            assert.equal(ItemDetailUtils.hadesProduct({ ...row, source }), product);
            assert.equal(ItemDetailUtils.hadesProduct({ ...row, source: '[{"source":61}]' }), undefined);
            const detail = ItemDetailUtils.read(row, { inventory: true });
            assert.equal(detail?.bottomAction, "source");
            assert.equal(detail?.description, GlobalI18n.instance.t("hades.ticket.source"));
            assert.equal(detail?.detailLabel, GlobalI18n.instance.t("bag.source.blackMarketItems"));
            const view = new BagInfoView() as any;
            view.detail = detail;
            view.closeAction = () => paths.push("close");
            view.showSourceNotice();
        }
        assert.deepEqual(paths, ["close", 22, "close", 23]);
        assert.equal(ItemDetailUtils.hadesProduct({ ...item(902054), source }), undefined);
        assert(ItemDetailUtils.fromItemStall(item(906201)));
    } finally {
        off();
    }

    const boxes = Array.from(new Set(HADES_RULES.floors.flatMap(row =>
        row.sweepReward.map(reward => reward.itemId).filter(id => id >= 904001 && id <= 904204))));
    assert.equal(boxes.length, 28);
    try {
        BagModel.instance.replaceAll(boxes.map(itemId => ({ itemId, quantity: 1, instanceId: String(itemId) })));
        for (const id of boxes) {
            assert(ItemDetailUtils.read(item(id), { inventory: true })?.showUse);
            assert.equal(BagRandomBoxUtils.stock(id)?.maximum, 1);
        }
    } finally {
        BagModel.instance.reset();
    }
}

/** 货架过滤和乱序后按商品编号定位，刷新或切签不能反复拉走玩家的滚动位置。 */
function checkShelf(): void {
    const shopType = 100800;
    const offers = [23, 3, 22].map(productId => ({ productId }));
    BlackMarketController.instance.setVisible(true, shopType);
    try {
        BlackMarketModel.instance.replace({ shopType, tabs: [], offers } as BlackMarketState);
        const positions: number[] = [];
        const shelf = { node: {}, list: { setData() {} }, toStart() {}, centerItem(i: number) { positions.push(i); } };
        for (const productId of [22, 23]) {
            const page = new BlackMarketView() as any;
            Object.assign(page, {
                args: { shopType, productId }, revealProduct: productId, _tabs: shelf,
                _shelf: shelf, _prophetShelf: { node: {} }, _elements: {}, _elementTabs: { select() {} },
                _status: {}, _resetFooter: {}, _shelfNotice: {}, _currencyCounter: {},
            });
            page.render();
            page.render();
        }
        assert.deepEqual(positions, [2, 0]);
    } finally {
        BlackMarketController.instance.setVisible(false);
        BlackMarketModel.instance.reset();
    }
}

/** 漫画舞台从宿主的同级节点借图，核对真实 Prefab 和地图子资源，避免开战误用默认底图。 */
function checkMap(): void {
    const read = (path: string) => JSON.parse(readFileSync("client/assets/bundles/" + path, "utf8"));
    const rows = read("module/hades/prefabs/HadesView.prefab");
    const background = rows.find(row => row._name === "BattleBackground");
    const host = rows.find(row => row._name === "BattleHost");
    assert(background._active);
    assert.equal(background._parent.__id__, host._parent.__id__);
    const sprite = background._components.map(ref => rows[ref.__id__]).find(row => row.__type__ === "cc.Sprite");
    const map = read("resources/chapter/ui/" + HADES_RULES.map + ".jpg.meta");
    assert.equal(sprite._spriteFrame.__uuid__, map.subMetas.f9941.uuid);
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const samples = readSamples();
    samples.forEach(checkReplay);
    samples.forEach(checkRefusals);
    checkSessions(samples[0]);
    checkCompanions(samples[0]);
    checkTickets();
    checkShelf();
    checkMap();
    console.log("PASS hades 8 Java reports, 160 invalid reports, playback, frozen companions, reset, both tickets, filtered stall, 28 boxes and map54");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
