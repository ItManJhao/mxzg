/** 按真实组件生命周期核对长屏、标准屏、平板的内容完整性、背景覆盖和重启退订。 */
import { strict as assert } from "node:assert";
import { Node, UITransform, view } from "cc";
import { SafeAreaViewport } from "../assets/scripts/kernel/framework/ui/SafeAreaViewport";

const restore = { ...view };
const page = new Node("Page");
const content = new Node("Content");
const background = new Node("Artwork");
const listeners = new Set<() => void>();
let width = 750;
let height = 1334;

function child(node: Node, w: number, h: number): void {
    node.parent = page;
    node.setPosition(25, -55, 0);
    node.addComponent(UITransform).setContentSize(w, h);
}

function check(node: Node, expected: number): void {
    assert.equal(node.position.x, 0);
    assert.equal(node.position.y, 0);
    assert(Math.abs(node.scale.x - expected) < 1e-6);
    assert.equal(node.scale.x, node.scale.y);
}

try {
    page.addComponent(UITransform);
    child(content, 750, 1334);
    child(background, 750, 1720);
    view.getVisibleSize = () => ({ width, height });
    view.on = (type, callback) => {
        assert.equal(type, "canvas-resize");
        listeners.add(callback);
    };
    view.off = (type, callback) => {
        assert.equal(type, "canvas-resize");
        listeners.delete(callback);
    };
    const viewport = page.addComponent(SafeAreaViewport);
    viewport.contentRoot = content;
    viewport.backgroundRoot = background;
    viewport.onEnable();
    assert.equal(listeners.size, 1);
    check(content, 1);
    check(background, 1);
    for (const [w, h] of [[750, 1334], [393, 852], [860, 1640], [768, 1024], [640, 1280], [360, 900]]) {
        width = w;
        height = h;
        for (const listener of listeners) listener();
        check(content, Math.min(w / 750, h / 1334));
        check(background, Math.max(w / 750, h / 1720));
        assert(content.scale.x * 750 <= w + 0.001 && content.scale.y * 1334 <= h + 0.001);
        assert(background.scale.x * 750 >= w - 0.001 && background.scale.y * 1720 >= h - 0.001);
    }
    const stale = [...listeners][0];
    viewport.onDisable();
    assert.equal(listeners.size, 0);
    width = 540;
    height = 960;
    stale();
    check(content, 360 / 750);
    viewport.backgroundRoot = null;
    viewport.designWidth = 720;
    viewport.designHeight = 1280;
    viewport.onEnable();
    check(content, 0.75);
    viewport.onDestroy();
    assert.equal(listeners.size, 0);
    console.log("SafeAreaViewport passed: 6 sizes, contain/cover, optional art, resize, disable, stale callback, destroy");
} finally {
    page.destroy();
    Object.assign(view, restore);
}
