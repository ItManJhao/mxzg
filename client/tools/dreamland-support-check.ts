/** 好友支援关窗回归。Creator 可能先销毁嵌套按钮，再销毁持有按钮引用的列表卡。 */
import { strict as assert } from "node:assert";
import { Button, Node } from "cc";
import { DreamlandSupportCell } from "../assets/scripts/features/dreamland/ui/DreamlandSupportCell";

class ClosingSupportCell extends DreamlandSupportCell {
    /** 装配真实按钮监听，跳过与销毁顺序无关的 Prefab 字段。 */
    public bind(button: Button): void {
        Object.assign(this, { actionButton: button, validateBindings: () => {} });
        this.onLoad();
    }

    /** Creator 允许先销毁嵌套按钮节点。 */
    public close(): void {
        this.onDestroy();
    }
}

const buttonNode = new Node("SupportButton");
const button = buttonNode.addComponent(Button);
const closing = new ClosingSupportCell();
closing.bind(button);
let removed = false;
buttonNode.off = (event, _callback, context) => {
    assert.equal(event, Button.EventType.CLICK);
    assert.equal(context, closing);
    removed = true;
};
closing.close();
assert(removed, "仍存活的选择按钮需要解绑");

const nestedNode = new Node("NestedSupportButton");
const nestedCell = new ClosingSupportCell();
nestedCell.bind(nestedNode.addComponent(Button));
Object.defineProperty(nestedNode, "isValid", { value: false });
nestedNode.off = () => { throw new Error("销毁的选择按钮不能再次解绑"); };
assert.doesNotThrow(() => nestedCell.close());
console.log("PASS 好友支援卡片按两种销毁顺序清理按钮");
