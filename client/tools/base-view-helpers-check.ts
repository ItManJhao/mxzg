/** 用离线引擎验证窗口公共绑定和关闭、重开的完整生命周期。 */
import { strict as assert } from "node:assert";
import { Button, Node, UITransform } from "cc";
import { EventDispatcher } from "../assets/scripts/framework/EventDispatcher";
import { BaseView } from "../assets/scripts/framework/ui/BaseView";
import { SuperContent } from "../assets/scripts/framework/ui/SuperContent";
import { SuperScroll } from "../assets/scripts/framework/ui/SuperScroll";
import { ViewportLayoutUtils } from "../assets/scripts/framework/ui/ViewportLayoutUtils";

declare module "../assets/scripts/framework/EventDispatcher" {
    interface EventPayloads {
        "test.view.binding": number;
    }
}

class BindingView extends BaseView {
    readonly button = new Node("Button").addComponent(Button);
    readonly nodeButton = new Node("NodeButton");
    readonly panel = new Node("Panel").addComponent(UITransform);
    readonly scroll = new Node("Scroll").addComponent(SuperScroll);
    readonly content = new Node("List");
    readonly calls: unknown[] = [];

    onOpen(): void {
        this.panel.setContentSize(500, 400);
        this.scroll.content = this.content;
        this.onClick(this.button, () => this.calls.push("button"));
        this.onClick(this.nodeButton, () => this.calls.push("node"));
        this.onEvent("test.view.binding", payload => this.calls.push(payload));
        this.bindPanelScale(this.panel, 0.9, 0.8, visible => this.calls.push(visible));
        this.bindScroll<string>(this.scroll, (_node, item, index) => this.calls.push([item, index]),
            (item, index) => this.calls.push([index, item]));
    }
}

const readVisible = ViewportLayoutUtils.readVisibleBox;
ViewportLayoutUtils.readVisibleBox = () => ({ width: 400, height: 300 });
const view = new Node("Fixture").addComponent(BindingView);
view.content.addComponent(SuperContent);
const emit = (): void => {
    view.button.node.emit(Button.EventType.CLICK);
    view.nodeButton.emit(Button.EventType.CLICK);
    EventDispatcher.instance.emit("test.view.binding", 10);
    view.content.emit(SuperContent.RENDER_ITEM, view.nodeButton, "row", 2);
    view.content.emit(SuperContent.SELECT_ITEM, "row", 2);
};
const expected = [{ width: 400, height: 300 }, "button", "node", 10, ["row", 2], [2, "row"]];
try {
    view.runOpen();
    assert.equal(view.panel.node.scale.x, 0.6);
    assert.equal(view.node.getComponent(UITransform)?.width, 400);
    assert.equal(view.node.getComponent(UITransform)?.height, 300);
    emit();
    assert.deepEqual(view.calls, expected);
    view.runClose();
    emit();
    assert.deepEqual(view.calls, expected);

    view.runOpen();
    emit();
    assert.deepEqual(view.calls, [...expected, ...expected]);
    view.content.destroy();
    view.nodeButton.destroy();
    view.runDispose();
    EventDispatcher.instance.emit("test.view.binding", 10);
    assert.deepEqual(view.calls, [...expected, ...expected]);
} finally {
    view.runDispose();
    ViewportLayoutUtils.readVisibleBox = readVisible;
}
console.log("BaseView: click, event, panel scale, scroll, close and reopen");
