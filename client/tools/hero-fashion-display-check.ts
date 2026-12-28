/** 皮肤三窗展示回归。真实配置、名册与窗口逻辑，仅替换绘制、确认弹框和网络出口。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Node } from "cc";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroFashionUtils as Fashion } from "../assets/scripts/features/fashion/utils/HeroFashionUtils";
import { HeroFashionController } from "../assets/scripts/features/fashion/HeroFashionController";
import { HeroFashionView } from "../assets/scripts/features/fashion/ui/HeroFashionView";
import { HeroFashionVoucherView } from "../assets/scripts/features/fashion/ui/HeroFashionVoucherView";
import { HeroFashionShopView } from "../assets/scripts/features/fashion/ui/HeroFashionShopView";
import { CommerceController } from "../assets/scripts/features/commerce/CommerceController";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { HERO_FASHION_RULES } from "../assets/scripts/game/config/HeroFashionRules.generated";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const root = "client/assets/";
const read = (name: string) => readFileSync(root + name, "utf8");
const ctrl = HeroFashionController.instance;
const stock = new Map<number, number>();
const shop = { open: true, reason: "", serverDay: 8, minimumDay: 8, minimumLevel: 24, sandboxEnabled: true, blockedFashionIds: [] as number[] };
const id = 30201211;
const templateId = 10205021;
const heroId = "9007199254740993";

/** 八券白名单来自四款生效定义。用整份原道具表反证另外五十券不进入激活、分解链。 */
function checkRules(): void {
    const items = JSON.parse(read("bundles/resources/config/item.json")).rows;
    const tickets = items.filter(row => row.mode === 13);
    assert.equal(tickets.length, 58);
    const open = [906202, 906203, 906211, 906212, 906231, 906232, 906291, 906292];
    for (const row of tickets) {
        const result = Fashion.ticket(row.idx);
        const index = open.indexOf(row.idx);
        if (index < 0) {
            assert(!result);
            assert(!ItemDetailUtils.read(row, { inventory: true }));
        } else {
            assert.deepEqual(result?.ticket, { itemId: row.idx, seconds: index % 2 ? 604800 : 0, fragments: index % 2 ? 10 : 48 });
        }
    }
    assert(ItemDetailUtils.fromItemStall(items.find(row => row.idx === 906201)));
    for (const row of HERO_FASHION_RULES.fashions) {
        assert.deepEqual(Fashion.forTemplate(row.templateId), [row]);
        for (const level of row.levels) {
            const values = Fashion.attributes(row.fashionId, level.level, false);
            assert.deepEqual(values.map(item => item.code), [201, 102, row.fashionId === id ? 207 : 208, 101]);
            for (const { code, value } of values) {
                const n = level.attributes[code];
                assert.equal(value, code === 101 ? String(n) : n / 100 + "%");
            }
        }
    }
    assert.equal(Fashion.attributes(30205221, 8, true)[1].value, "6% → 5%");
    assert.equal(Fashion.attributes(30205221, 9, true)[1].value, "5% → 6%");
    assert.equal(Fashion.attributes(30205221, 10, true)[1].value, "6%");
    assert.equal(Fashion.remaining(604800, 1), "168:00:00");
    assert.equal(Fashion.remaining(100, 100), "00:00:01");
    assert.equal(Fashion.remaining(100, 101), "00:00:00");
}

/** 查验实际 Prefab，包含继承自母窗的面板、关闭键和每个数组插槽。 */
function checkBindings(): void {
    const source = (name: string) => read("scripts/features/fashion/ui/" + name + ".ts");
    for (const name of ["HeroFashionCell", "HeroFashionView", "HeroFashionShopView", "HeroFashionVoucherView"]) {
        const rows = JSON.parse(read("bundles/module/fashion/prefabs/" + name + ".prefab"));
        const cell = name === "HeroFashionCell";
        const binding = rows.find(row => cell ? row.worn : row.panel && "closeButton" in row);
        assert(binding, name);
        const text = (cell ? "" : source("HeroFashionDialog")) + source(name);
        for (const field of text.matchAll(/@property\(([^)]+)\)\s+(?:private |protected |public )?(\w+)/g)) {
            const key = field[2];
            if (key === "closeButton") {
                const nested = rows.find(row => row.__type__ === "cc.TargetOverrideInfo"
                    && row.source?.__id__ === rows.indexOf(binding) && row.propertyPath[0] === key);
                assert(rows[nested?.target?.__id__] && rows[nested?.targetInfo?.__id__], name + "." + key);
                continue;
            }
            const slots = field[1].startsWith("[") ? binding[key] : [binding[key]];
            assert.equal(slots?.length, key === "attributes" ? 4 : field[1].startsWith("[") ? 2 : 1, name + "." + key);
            assert(slots.every(ref => rows[ref?.__id__]), name + "." + key);
        }
    }
}

/** 伪造渲染控件和点击，直接验证真实窗口投影。 */
function control() {
    return {
        node: { active: true }, disabled: false, text: [] as unknown[],
        setKey(...values: unknown[]) { this.text = values; },
        setDisabled(value: boolean) { this.disabled = value; },
    };
}

function state(level?: number, endTimeSeconds = 0): void {
    const fashions = level == null ? [] : [{ fashionId: id, templateId, level, endTimeSeconds }];
    ctrl.model.replace({ roleId: "owner", assetRevision: 1, shop, fashions });
}

/** 两种券同时持有时可分别明确点选，转永久走二次确认，卸下和初强均须显式发送零。 */
function checkActions(): void {
    const view = new Node("fashion").addComponent(HeroFashionView);
    const sent: unknown[] = [];
    let confirm: () => void;
    const calls = { activate: ctrl.activate, equip: ctrl.equip, upgrade: ctrl.upgrade };
    const roster = (fashionId = 0) => HeroRosterModel.instance.replace({ status: "ready", error: "",
        heroes: [{ id: heroId, templateId, level: 1, star: 5, fashionId }] } as any);
    Object.assign(view, { args: { heroId }, chosen: id, confirm(_key, _message, next) { confirm = next; } });
    const keys = () => view["actions"]().map(action => action?.key);
    try {
        ctrl.activate = item => sent.push(item);
        ctrl.equip = (hero, skin) => sent.push([hero, skin]);
        ctrl.upgrade = (skin, level) => sent.push([skin, level]);
        roster();
        state();
        assert.deepEqual(keys(), ["trialMarket", "shop"]);
        stock.set(906231, 3);
        stock.set(906232, 4);
        assert.deepEqual(keys(), ["activateTrial", "activatePermanent"]);
        view["action"](false);
        view["action"](true);
        assert.deepEqual(sent.splice(0), [906232, 906231]);
        state(0, 100);
        assert.deepEqual(keys(), ["equip", "convert"]);
        view["action"](true);
        assert.deepEqual(sent, []);
        confirm!();
        assert.deepEqual(sent.splice(0), [906231]);
        view["action"](false);
        roster(id);
        state(0);
        assert.deepEqual(keys(), ["remove", "upgrade"]);
        view["action"](false);
        view["action"](true);
        assert.deepEqual(sent, [[heroId, id], [heroId, 0], [id, 0]]);
        state(10);
        assert.deepEqual(keys(), ["remove", "max"]);
        assert(!view["actions"]()[1]!.run);
        view["chosen"] = 0;
        assert.equal(keys()[1], "restore");
        roster();
        assert.equal(keys()[1], "worn");
        stock.clear();
        for (const skin of [30101001, 30205221]) {
            view["chosen"] = skin;
            assert.deepEqual(keys(), ["trialMarket", undefined]);
        }
    } finally {
        Object.assign(ctrl, calls);
        view.node.destroy();
    }
}

/** 数量上下限与库存同步，只有确认时提交当前券和对应数量。 */
function checkVoucher(itemId: number, fragments: number): void {
    const view = new Node("voucher").addComponent(HeroFashionVoucherView);
    const binding = new Map<object, () => void>();
    const amount = control(), refund = control(), recycle = control(), activateButton = control();
    const plus = {}, minus = {}, all = {};
    let confirm: () => void;
    let render: () => void;
    const sent: number[][] = [];
    const saved = ctrl.decompose;
    try {
        state();
        ctrl.decompose = (item, count) => sent.push([item, count]);
        stock.set(itemId, 3);
        Object.assign(view, {
            minus, plus, all, amount, refund, recycle, activateButton, titleText: control(), owner: control(),
            stock: control(), activateText: control(), bindPanelScale() {}, preview() {},
            onClick(key, run) { binding.set(key, run); },
            confirm(_key, _message, next) { confirm = next; },
            show(refresh) { render = refresh; render(); },
        });
        view.runOpen({ itemId });
        binding.get(minus)!();
        assert.deepEqual(amount.text, ["fashion.amount", 1]);
        binding.get(all)!();
        binding.get(plus)!();
        assert.deepEqual(refund.text, ["fashion.return", 3 * fragments]);
        stock.set(itemId, 2);
        render!();
        assert.deepEqual(refund.text, ["fashion.return", 2 * fragments]);
        binding.get(recycle.node)!();
        assert.deepEqual(sent, []);
        confirm!();
        assert.deepEqual(sent, [[itemId, 2]]);
    } finally {
        ctrl.decompose = saved;
        view.runDispose();
        stock.clear();
    }
}

/** 已预占商品只可续付本角色原单，沙盒关闭时两档禁止购买。 */
function checkShop(): void {
    const view = new Node("shop").addComponent(HeroFashionShopView);
    const pair = () => [control(), control()];
    const buy = pair(), gifts = pair(), prices = pair(), captions = pair();
    Object.assign(view, { buy, gifts, prices, captions, names: pair(), heroes: pair(), notice: control() });
    const commerce = CommerceController.instance;
    const pending = ctrl.pending;
    Object.defineProperty(commerce, "canUseQuote", { configurable: true, value: true });
    try {
        ctrl.pending = () => false;
        state();
        shop.blockedFashionIds = [id];
        view["render"]();
        assert.deepEqual(buy.map(button => button.disabled), [true, false]);
        assert.deepEqual(captions[0].text, ["fashion.blocked"]);
        for (let i = 0; i < 2; i++) {
            assert.deepEqual(gifts[i].text, ["fashion.gift", "2,880"]);
            assert.equal(prices[i].text[0], "fashion.price");
        }
        ctrl.pending = product => product === 3303;
        view["render"]();
        assert(!buy[0].disabled);
        assert.deepEqual(captions[0].text, ["fashion.resume"]);
        shop.sandboxEnabled = false;
        view["render"]();
        assert(buy.every(button => button.disabled));
    } finally {
        shop.sandboxEnabled = true;
        shop.blockedFashionIds = [];
        ctrl.pending = pending;
        Reflect.deleteProperty(commerce, "canUseQuote");
        view.node.destroy();
    }
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    checkRules();
    const quantity = BagModel.instance.quantity;
    BagModel.instance.quantity = item => stock.get(item) ?? 0;
    try {
        for (const locale of ["zh-Hans", "ja"]) {
            await installUiLocale(locale);
            checkActions();
            checkVoucher(906231, 48);
            checkVoucher(906232, 10);
            checkShop();
        }
        checkBindings();
    } finally {
        BagModel.instance.quantity = quantity;
        ctrl.model.reset();
    }
    console.log("皮肤双语三窗通过，含 8 券 / 50 未开放券、44 级属性、体验转正、拆解确认、沙盒禁购与预占恢复");
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
