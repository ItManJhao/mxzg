/** 检查公共组件的显示状态、复用及 Creator 销毁顺序。 */
import { strict as assert } from "node:assert";
import { Button, Color, Label, Node, Sprite } from "cc";
import { BagItemView } from "../assets/scripts/features/bag/ui/BagItemView";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { CommonDialogShell } from "../assets/scripts/features/common/ui/CommonDialogShell";
import { CurrencyBar } from "../assets/scripts/features/common/ui/CurrencyBar";
import { PriceButton } from "../assets/scripts/features/common/ui/PriceButton";
import { RewardStrip } from "../assets/scripts/features/common/ui/RewardStrip";
import { LocalizedNumberUtils } from "../assets/scripts/features/common/utils/LocalizedNumberUtils";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { CountdownLabel } from "../assets/scripts/kernel/framework/ui/CountdownLabel";
import { I18nSprite } from "../assets/scripts/kernel/framework/ui/I18nSprite";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { UIButton } from "../assets/scripts/kernel/framework/ui/UIButton";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";

const i18n = (locale: string, thousand = "", million = "") => ({
    locale,
    t: (key: string | number) => key === "commonUi.tenThousand" ? thousand : million,
});

const en = i18n("en");
assert.equal(LocalizedNumberUtils.formatCompact(999, en), "999");
assert.equal(LocalizedNumberUtils.formatCompact(1_999, en), "1.9K");
assert.equal(LocalizedNumberUtils.formatCompact(1_005_000, en), "1M");
assert.equal(LocalizedNumberUtils.formatCompact(-1_500_000_000, en), "-1.5B");
assert.equal(LocalizedNumberUtils.formatCompact(9_999, i18n("zh-Hans", "万", "亿")), "9999");
assert.equal(LocalizedNumberUtils.formatCompact(15_100, i18n("zh-Hans", "万", "亿")), "1.5万");
assert.equal(LocalizedNumberUtils.formatCompact(47_800, i18n("zh-Hant", "萬", "億")), "4.7萬");
assert.equal(LocalizedNumberUtils.formatCompact(251_500_000, i18n("ja", "万", "億")), "2.5億");

class PriceFixture extends PriceButton {
    public mount(): void { super.onLoad(); super.onEnable(); }
    public hide(): void { super.onDisable(); }
    public show(): void { super.onEnable(); }
    public release(): void { super.onDestroy(); }
}

class ClickFixture extends UIButton {
    public mount(): void { super.onEnable(); }
    public release(): void { super.onDestroy(); }
}

const node = new Node("PriceButton");
const engineButton = node.addComponent(Button);
const sprite = node.addComponent(Sprite);
const button = node.addComponent(ClickFixture);
button.throttleMs = 0;
button.grayTargets = [sprite];
button.mount();
const stateSwitch = node.addComponent(UIStateSwitch);
const kinds = ["realMoney", "currency", "free", "done"];
const sections = kinds.map(kind => {
    const section = new Node(kind);
    section.parent = node;
    return section;
});
function label(parent: Node): Label {
    const child = new Node("Label");
    child.parent = parent;
    return child.addComponent(Label);
}
const currentPrice = label(sections[0]);
const originalPrice = label(sections[0]);
const discountNode = new Node("DiscountTag");
discountNode.parent = sections[0];
const discount = label(discountNode);
const currencyIcon = sections[1].addComponent(Sprite);
const currencyAmount = label(sections[1]);
const freeLabel = label(sections[2]);
const freeTranslation = freeLabel.node.addComponent(I18nText);
const doneLabel = label(sections[3]);
const doneTranslation = doneLabel.node.addComponent(I18nText);
const redDotAnchor = new Node("RedDotAnchor");
redDotAnchor.parent = sections[2];
const price = Object.assign(new PriceFixture(), {
    node, button, stateSwitch, sections, currentPrice, originalPrice, discountNode, discount, currencyIcon, currencyAmount,
    freeLabel, freeTranslation, doneLabel, doneTranslation, redDotAnchor,
});
const originalSet = GlobalRes.setSprite;
const originalFace = BagItemCatalog.face;
const paints: unknown[] = [];
GlobalRes.setSprite = (_node, source) => { paints.push(source); };
BagItemCatalog.face = () => ({ title: "", typeLine: "", body: "", icon: "icon", frame: "frame", fallback: "fallback",
    category: "all" as ReturnType<typeof BagItemCatalog.face>["category"], hiddenInBag: false });
const clicks: string[] = [];
function state(expected: string): void {
    assert.equal(stateSwitch.currentState, expected);
    assert.deepEqual(sections.map(section => section.active), kinds.map(kind => kind === expected));
}
function click(): void { node.emit(Button.EventType.CLICK); }

/** onDestroy 之后，Creator 会丢弃实例自己的对象和函数引用。 */
function clearOwnFields(component: object): void {
    for (const key of Object.keys(component)) {
        Reflect.set(component, key, null);
    }
}

function checkLateCleanup(): void {
    for (const ctor of [CommonDialogShell, CurrencyBar, PriceButton, RewardStrip, CountdownLabel, I18nText, I18nSprite]) {
        const component = new ctor() as unknown as { onDisable(): void; onDestroy(): void };
        component.onDestroy();
        clearOwnFields(component);
        assert.doesNotThrow(() => {
            component.onDisable();
            component.onDestroy();
        }, ctor.name + " 的销毁清理可安全重复执行");
    }
}

async function checkInterruptedSpriteFallback(): Promise<void> {
    const art = new Node("TranslatedAnimation").addComponent(I18nSprite);
    art.frameCount = 1;
    art.pathTemplate = "reward/ui/{locale}/title-{frame}";
    art.fallbackPath = "reward/ui/title-{frame}";
    const i18n = GlobalI18n.instance;
    const originalPaths = i18n.spritePaths;
    const originalFrame = GlobalRes.getSpriteFrame;
    const candidate = Promise.withResolvers<never>();
    const missing = new Error("Localized frame unavailable");
    const requested: unknown[] = [];
    try {
        i18n.spritePaths = template => [template.replace("{locale}", "ja")];
        GlobalRes.getSpriteFrame = (_owner, path) => {
            requested.push(path);
            return candidate.promise;
        };
        const pending = art.loadFrames();
        art["onDestroy"]();
        clearOwnFields(art);
        candidate.reject(missing);
        await assert.rejects(pending, error => error === missing);
        assert.deepEqual(requested, ["reward/ui/ja/title-0"]);
    } finally {
        i18n.spritePaths = originalPaths;
        GlobalRes.getSpriteFrame = originalFrame;
    }
}

try {
    price.mount();
    price.configure({ kind: "realMoney", price: "$4.99", originalPrice: "$11.99", discount: "-60%" }, () => clicks.push("money"));
    state("realMoney");
    assert.equal(currentPrice.string, "$4.99");
    assert.equal(originalPrice.string, "$11.99");
    assert.equal(discount.string, "-60%");
    assert.equal(discountNode.active, true);
    click();
    price.configure({ kind: "realMoney", price: "¥780" }, () => clicks.push("fixed"));
    assert.equal(originalPrice.node.active, false);
    assert.equal(discountNode.active, false);
    assert.equal(discount.node.active, true);
    click();

    price.configure({ kind: "currency", itemId: 900002, amount: 7000, affordable: false }, () => clicks.push("short"));
    state("currency");
    assert.equal(currencyAmount.string, "7000");
    assert.deepEqual(currencyAmount.color, new Color(255, 116, 107));
    assert.deepEqual(paints.at(-1), ["icon", "fallback"]);
    click();
    price.configure({ kind: "currency", itemId: 900002, amount: 10, affordable: true }, () => clicks.push("enough"));
    assert.deepEqual(currencyAmount.color, new Color());
    click();

    price.configure({ kind: "free", textKey: "gift.claim" }, () => clicks.push("free"));
    state("free");
    assert.equal(freeTranslation.langKey, "gift.claim");
    click();
    price.configure({ kind: "done", textKey: "gift.soldOut" }, () => clicks.push("done"));
    state("done");
    assert.equal(doneTranslation.langKey, "gift.soldOut");
    assert.equal(engineButton.interactable, false);
    assert.equal(sprite.grayscale, true);
    click();
    price.configure({ kind: "free" }, () => clicks.push("reopened"));
    assert.equal(engineButton.interactable, true);
    assert.equal(sprite.grayscale, false);
    price.hide();
    click();
    price.show();
    click();
    assert.deepEqual(clicks, ["money", "fixed", "short", "enough", "free", "reopened"]);
} finally {
    button.release();
    clearOwnFields(button);
    price.release();
    GlobalRes.setSprite = originalSet;
    BagItemCatalog.face = originalFace;
}

/** 特型奖励条使用预制固定格和已有虚拟列表，关闭时清除旧选择。 */
function checkAuthoredRewardStrips(): void {
    const fixedSlots = [new Node("RebornRefund"), new Node("LeftoverShard")];
    const fixed = Object.assign(new RewardStrip(), { node: new Node("FixedRewards"), fixedSlots });
    Object.defineProperty(fixed, "enabledInHierarchy", { value: true });
    const paints: string[] = [];
    fixed["onEnable"]();
    const first = { itemId: 1, quantity: 5 };
    const second = { itemId: 2, quantity: 10 };
    fixed.configure([first, second], undefined, (node, row) => {
        paints.push(node.name + ":" + (row?.quantity ?? "-"));
    });
    fixed.clear();
    assert.deepEqual(paints, ["RebornRefund:5", "LeftoverShard:10", "RebornRefund:-", "LeftoverShard:-"]);
    assert.deepEqual(fixedSlots.map(node => node.active), [false, false]);
    fixed["onDestroy"]();
    assert.equal(fixedSlots.every(node => node.isValid), true, "固定格归预制体节点树");

    const content = new Node("VirtualRewardsContent");
    const scroll = Object.assign(new SuperScroll(), { content });
    const cell = new Node("RecycledReward");
    cell.addComponent(BagItemView).show = () => undefined;
    const data: number[][] = [];
    Object.defineProperty(scroll, "list", { get: () => ({
        setData(rows: readonly { quantity: number }[], paint: (node: Node, row: { quantity: number }) => void) {
            data.push(rows.map(row => row.quantity));
            for (const row of rows) {
                paint(cell, row);
            }
        },
        clear() {
            data.push([]);
        },
    }) });
    const virtual = Object.assign(new RewardStrip(), { node: new Node("VirtualRewards"), scroll });
    Object.defineProperty(virtual, "enabledInHierarchy", { value: true });
    const selected: number[] = [];
    virtual["onEnable"]();
    virtual.configure([first], row => selected.push(row.quantity), (_node, row) => paints.push("virtual:" + row?.quantity));
    content.emit(SuperContent.SELECT_ITEM, first);
    virtual.configure([second], row => selected.push(row.quantity), (_node, row) => paints.push("virtual:" + row?.quantity));
    content.emit(SuperContent.SELECT_ITEM, second);
    virtual.clear();
    virtual["onDisable"]();
    content.emit(SuperContent.SELECT_ITEM, first);
    assert.deepEqual(data, [[5], [10], []]);
    assert.deepEqual(paints.slice(-2), ["virtual:5", "virtual:10"]);
    assert.deepEqual(selected, [5, 10]);
    content.destroy();
    assert.doesNotThrow(() => virtual["onDestroy"]());
}

async function checkDestruction(): Promise<void> {
    checkAuthoredRewardStrips();
    checkLateCleanup();
    await checkInterruptedSpriteFallback();
    console.log("Phase 2 common UI: price states, fixed and virtual reward slots, compact numbers, child-first destruction and cancelled sprite fallback");
}

void checkDestruction().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
