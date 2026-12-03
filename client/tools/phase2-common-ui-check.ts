/** 检查公共货币缩写和价格按钮状态转换，包括复用后的文案、夹具绑定与点击清理。 */
import { strict as assert } from "node:assert";
import { Button, Color, Label, Node, Sprite } from "cc";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { PriceButton } from "../assets/scripts/features/common/ui/PriceButton";
import { LocalizedNumberUtils } from "../assets/scripts/features/common/utils/LocalizedNumberUtils";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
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
    price.release();
    button.release();
    GlobalRes.setSprite = originalSet;
    BagItemCatalog.face = originalFace;
}

console.log("Phase 2 common UI: four price states, affordability click, reuse and locale-specific compact numbers");
