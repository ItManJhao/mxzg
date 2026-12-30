/** 浮空岛展示回归。V138 真实雷顿战报、后台连播、道具来源和 102200 八件货架。 */
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MailDisplayUtils } from "../assets/scripts/features/mail/utils/MailDisplayUtils";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { BattleSessionManager } from "../assets/scripts/features/battle/BattleSessionManager";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import { ComicBattleTimelineUtils } from "../assets/scripts/features/battle/utils/ComicBattleTimelineUtils";
import { BlackMarketController } from "../assets/scripts/features/blackmarket/BlackMarketController";
import { BlackMarketModel } from "../assets/scripts/features/blackmarket/BlackMarketModel";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { FloatingIslandsController } from "../assets/scripts/features/floating/FloatingIslandsController";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { AncientBattlefieldView } from "../assets/scripts/features/ruins/ui/AncientBattlefieldView";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import type { FloatingIslandsChallengeReceipt } from "../assets/scripts/features/floating/data/FloatingIslandsData";
import { FloatingIslandsEvent } from "../assets/scripts/features/floating/utils/FloatingIslandsEvent";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { mxzg } from "../assets/scripts/game/protocol/GameProtocol.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

/** V138 拆单 1 battle/sample.pb 原件，离线回归不依赖验收目录。 */
const sample = gunzipSync(Buffer.from(
    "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", "base64"));
const decode = () => mxzg.game.BattleReplay.decode(sample);

/** 每次只改一项，检查真正被拒的原因。伤害统计仅取我方英雄，不能用 Boss 扣血量代替。 */
function checkReplay(): void {
    assert.equal(createHash("sha256").update(sample).digest("hex"),
        "4c3d84c5993b0bc9dc2df0ea280879959bde3c30b0e77683ec7249a3326c22d0");
    const input = decode();
    assert.equal(input.scenario, "floating:2026-12-29");
    const bytes = BattleReplayUtils.encodeVerified(input);
    assert.deepEqual(Buffer.from(bytes), sample);
    const parsed = BattleReplayUtils.parse(bytes);
    assert.equal(parsed.maxRounds, 15);
    assert.equal(parsed.steps.length, 965);
    assert.equal(parsed.steps.at(-1)!.round, 15);
    assert(!ComicBattleTimelineUtils.versus(parsed.scenario));
    assert.equal(input.units.filter(row => row.faction === 1).reduce((sum, row) => sum + Number(row.totalDamage), 0), 3540);
    const reject = (reason: RegExp, mutate: (row: ReturnType<typeof decode>) => void) => {
        const report = decode();
        mutate(report);
        assert.throws(() => BattleReplayUtils.encodeVerified(report), reason);
    };
    for (const scenario of ["floating:2026-2-10", "floating:", "floating:2026-02-29", "floating:2026-13-04",
        input.scenario + ":1", "float:2026-12-29"]) {
        reject(/版本或场景/, row => { row.scenario = scenario; });
    }
    reject(/版本或场景/, row => { row.rounds = 16; });
    reject(/守军/, row => { row.units.at(-1)!.position = 4; });
    reject(/守军/, row => { row.units.at(-1)!.star = 13; });
    reject(/守军/, row => { row.units.at(-1)!.level = 249; });
    reject(/守军/, row => { row.units.at(-1)!.templateId = 10701002; });
    reject(/初始生命/, row => { row.units.at(-1)!.maxHp = 43718499000001; });
    reject(/初始生命/, row => { row.units.at(-1)!.initialHp = 43718498999999; });
    reject(/初始生命/, row => { row.units[0].initialHp = Number(row.units[0].initialHp) - 1; });
    reject(/守军/, row => { row.units.push({ ...row.units.at(-1)!, unitId: 10, position: 2 }); });
    reject(/缺少对战阵营/, row => { row.units.pop(); });
}

/** 关页只释放前台，回看按倍速快进，错误场次不能替换在播战报，跳过后仍按原回执结算。 */
function checkSessions(): void {
    let now = 0;
    const manager = new BattleSessionManager(() => now);
    const receipt = { sessionDay: "2026-12-29", damage: 3540, battleReport: decode() } as FloatingIslandsChallengeReceipt;
    let released = 0;
    try {
        const session = manager.startFloating(receipt, "test");
        assert.throws(() => manager.startFloating({ ...receipt, sessionDay: "2026-12-30" }, "bad"), /浮空岛/);
        assert.throws(() => manager.startFloating({ ...receipt, battleReport: { scenario: "floating:2026-12-29" } }, "bad"));
        assert.equal(manager.get("floating"), session);
        manager.attach(session, () => { released++; });
        assert(!manager.hasTimer);
        manager.progress(session, 1);
        manager.setSpeed(session, 2);
        manager.detach(session);
        assert.equal(released, 1);
        assert(manager.hasTimer);
        now += 5000;
        const resumed = manager.get("floating")!;
        assert(resumed.stepIndex > 1 && resumed.stepIndex < resumed.report.steps.length);
        assert.equal(resumed.logicalMs, resumed.timeline.times[0] + 10000);
        assert.equal(resumed.speed, 2);
        manager.attach(resumed, () => { released++; });
        manager.finish(resumed, true);
        manager.detach(resumed);
        assert(resumed.finished && !manager.hasTimer);
        assert.equal(manager.get("floating")?.payload, receipt);
        manager.clear(resumed);
        const hidden = manager.startFloating(receipt, "hidden");
        now += hidden.timeline.duration;
        assert(manager.get("floating")?.finished);
        assert(!manager.hasTimer);
        manager.clear(hidden);
        manager.startFloating(receipt, "background");
        assert(manager.hasTimer);
    } finally {
        manager.resetSession();
    }
    assert(!manager.hasTimer && !manager.get("floating"));
}

/** 用真实词条驱动背包详情，核对来源按钮文字、先关窗再导航及多来源匹配。 */
function checkSources(): void {
    const actions: string[] = [];
    const stopOpen = GlobalEvent.instance.on(FloatingIslandsEvent.Open, () => actions.push("open"));
    const stopShop = GlobalEvent.instance.on(FloatingIslandsEvent.Shop, () => actions.push("shop"));
    try {
        for (const [itemId, source, key] of [[902034, 76, "floating.title"], [902001, 79, "floating.shop"]] as const) {
            const row = ProjectConfigStore.instance.requireConfig(GlobalConfig.Item, itemId);
            assert.equal(ItemDetailUtils.floatingSource(row), source);
            assert.equal(ItemDetailUtils.floatingSource({ ...row, source: '[{"source":99}]' }), undefined);
            const detail = ItemDetailUtils.read(row, { inventory: true });
            assert.equal(detail?.bottomAction, "source");
            assert.equal(detail?.detailLabel, GlobalI18n.instance.t(key));
            const view = new BagInfoView() as any;
            view.detail = detail;
            view.closeAction = () => actions.push("close");
            view.showSourceNotice();
        }
        assert.deepEqual(actions, ["close", "open", "close", "shop"]);
    } finally {
        stopShop();
        stopOpen();
    }
}

/** 只模拟认证通道。真实八件商品跑过货架、数量上限、购买与回执，余额只能随背包快照变化。 */
function checkShop(): void {
    const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/black-market-rules.json", "utf8"));
    const tab = rules.tabs.find(row => row.shopType === 102200);
    const { shopType, minimumLevel, currencyItemId } = tab;
    assert.equal(minimumLevel, 80);
    assert.equal(currencyItemId, 902034);
    assert.equal(tab.refreshMode, 0);
    const offers = tab.products.map(row => ({ ...row, productId: row.id, purchasable: true, purchased: 0 }));
    assert.deepEqual(offers.map(row => [row.itemId, row.quantity, row.costQuantity]), [
        [20405007, 50, 50000], [20505014, 50, 50000], [20305014, 50, 37500], [20105020, 50, 37500],
        [20205022, 50, 37500], [20005000, 50, 7500], [902001, 100, 7500], [901401, 1000, 5000],
    ]);
    const state = { shopType, currencyItemId, shelfVersion: 1, nextRefreshAt: 0, tabs: [{ ...tab, available: true }], offers };
    const requests: Array<{ name: string; body: any; reply: (value: object) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept) => {
        requests.push({ name, body, reply: value => accept({ name, body: value, kind: "response", ok: true, version: 1 }) });
    };
    const shelf = BlackMarketModel.instance;
    const shop = BlackMarketController.instance;
    const balance = (quantity: number) => BagModel.instance.replaceAll([{ itemId: currencyItemId, quantity, instanceId: "1" }]);
    shop.configure({ deliver }, new AccountModel());
    shop.initialize();
    try {
        shop.setVisible(true, shopType);
        const query = requests.shift()!;
        assert.equal(query.name, Protocol.BLACK_MARKET_LIST);
        assert.deepEqual(query.body, { shopType: 102200 });
        query.reply(state);
        const ids = new Set<string>();
        for (const offer of shelf.snapshot!.offers) {
            const { productId, costQuantity } = offer;
            assert.equal(offer.costItemId, currencyItemId);
            assert.equal(offer.purchaseLimit, 0);
            const buy = () => shop.buy(shopType, state.shelfVersion, productId, 1);
            balance(costQuantity - 1);
            assert.equal(shop.maximum(offer), 0);
            buy();
            assert.equal(requests.length, 0);
            balance(costQuantity * 2);
            assert.equal(shop.maximum(offer), 2);
            buy();
            buy();
            assert.equal(requests.length, 1);
            const order = requests.shift()!;
            assert.equal(order.name, Protocol.BLACK_MARKET_BUY);
            const { requestId } = order.body;
            assert(requestId && !ids.has(requestId));
            ids.add(requestId);
            assert.deepEqual(order.body, { requestId, shopType, shelfVersion: state.shelfVersion, productId, count: 1 });
            order.reply({ requestId, state });
            assert(!shop.busy);
            assert.equal(shop.balance(currencyItemId), costQuantity * 2);
        }
        assert.equal(ids.size, 8);
        shop.buy(shopType, 1, 8, 1);
        const late = requests.shift()!;
        shop.resetSession();
        late.reply({ requestId: late.body.requestId, state });
        assert.equal(shelf.snapshot, null);
        assert.equal(shop.selectedShopType, null);
        assert(!shop.busy && !requests.length);
    } finally {
        shop.dispose();
        BagModel.instance.reset();
    }
}

/** 第四卡实际绑定、等级与世界门槛、奖励灰态、红点均随渲染刷新。 */
function checkEntrance(): void {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/ruins/prefabs/AncientBattlefieldView.prefab", "utf8"));
    const bindings = rows.find(row => row.cards);
    const node = ref => rows[rows[ref.__id__].node?.__id__ ?? ref.__id__];
    assert.deepEqual(bindings.cards.map(ref => node(ref)._name),
        ["ShelterCard", "GodRelicCard", "HadesCard", "FloatingCard", "TimeTowerCard"]);
    const fourth = node(bindings.cards[3]);
    for (const field of ["gates", "dots", "marks"]) {
        let child = node(bindings[field].at(-2));
        while (child._parent && child !== fourth) {
            child = rows[child._parent.__id__];
        }
        assert(child === fourth, field);
    }
    const controller = FloatingIslandsController.instance;
    const role = { level: 84 };
    controller.configure({} as any, { snapshot: { role } } as AccountModel);
    controller.initialize();
    const dots = GlobalRedDot.instance;
    const view = new AncientBattlefieldView() as any;
    Object.assign(view, {
        controller: role, args: { floatingGate: () => controller.gateCode, hadesGate: () => "HADES_LOCKED",
            timeTowerGate: () => "TIME_TOWER_ROLE_LEVEL" },
        gates: bindings.gates.map(() => ({ setKey(key) { this.key = key; } })),
        prizes: bindings.prizes.map(() => ({ show(item, locked) { this.value = [item.itemId, locked]; } })),
        marks: bindings.marks.map(() => ({})), dots: bindings.dots.map(() => ({})), frames: bindings.frames.map(() => ({})),
    });
    try {
        dots.set(GameRedDotKey.FLOATING, true);
        for (const [level, worldLevel, gate] of [[84, 1, "FLOATING_ROLE_LEVEL"], [85, 0, "FLOATING_WORLD_LEVEL"], [85, 1, ""]] as const) {
            role.level = level;
            HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel } } as any);
            view.render();
            assert.equal(view.gates[3].key, gate ? "floating.failure." + gate : "ruins.enter");
            assert.equal(view.dots[3].active, !gate);
            assert.equal(view.marks[4].grayscale, !!gate);
            assert.deepEqual(view.prizes.slice(10, 13).map(row => row.value), [902034, 900002, 900001].map(id => [id, !!gate]));
        }
    } finally {
        dots.set(GameRedDotKey.FLOATING, false);
        controller.dispose();
        HeroRosterModel.instance.reset();
    }
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    checkReplay();
    checkSessions();
    checkShop();
    checkEntrance();
    for (const locale of ["zh-Hans", "ja"] as const) {
        await installUiLocale(locale);
        checkSources();
        const body = MailDisplayUtils.content({ id: "damage", attachments: [], content: "legacy",
            contentLangId: 990000562, templateParams: ["5000000000"] });
        assert(body.includes("5000000000") && body.includes(locale === "ja" ? "累計" : "累计"));
        assert.doesNotMatch(body, /击退|击杀|撃殺|撃破/);
    }
    console.log("PASS floating: 31406-byte Java replay, 965 steps, 16 refusals, resume/skip/reset, fourth card, sources 76/79 and 8 purchases");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
