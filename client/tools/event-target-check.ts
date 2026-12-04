/** 验证目标事件、异常清理，以及装备和铁匠铺候选窗的同批刷新；使用本地引擎替身和内存数据。 */
import { strict as assert } from "node:assert";
import { Button, Label, Node, UITransform } from "cc";
import { BaseView } from "../assets/scripts/kernel/framework/ui/BaseView";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { EventScope } from "../assets/scripts/kernel/framework/EventScope";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { UIStateSwitch } from "../assets/scripts/kernel/framework/ui/UIStateSwitch";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { BagEvent } from "../assets/scripts/features/bag/utils/BagEvent";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroRosterEvent } from "../assets/scripts/features/hero/utils/HeroRosterEvent";
import { HeroEquipmentPickerView } from "../assets/scripts/features/hero/ui/HeroEquipmentPickerView";
import { SmithPickerView } from "../assets/scripts/features/smith/ui/SmithPickerView";
import { TestEvent } from "./utils/TestEvent";
const bus = GlobalEvent.instance;
const owner = { count: 0, update(value: number) { this.count += value; } };
const other = { count: 0, update: owner.update };
bus.on(TestEvent.Target, owner, owner.update);
bus.on(TestEvent.Target, owner, owner.update);
bus.on(TestEvent.Target, other, other.update);
assert.equal(bus.targetListenerCount(owner), 1);
bus.emit(TestEvent.Target, 2);
assert.equal(owner.count, 2);
assert.equal(other.count, 2);
bus.offTarget(owner);
bus.emit(TestEvent.Target, 3);
assert.equal(owner.count, 2);
assert.equal(other.count, 5);
bus.off(TestEvent.Target, other, other.update);
let onceCalls = 0;
const once = () => { onceCalls++; bus.emit(TestEvent.Target, 1); };
bus.once(TestEvent.Target, owner, once);
bus.emit(TestEvent.Target, 1);
assert.equal(onceCalls, 1);
assert.equal(bus.targetListenerCount(owner), 0);
bus.on(TestEvent.Target, owner, owner.update);
GlobalEvent.batchNotifications(() => { bus.emit(TestEvent.Target, 7); bus.offTarget(owner); });
assert.equal(owner.count, 2);
bus.on(TestEvent.Target, other, () => bus.offTarget(owner));
bus.on(TestEvent.Target, owner, owner.update);
bus.emit(TestEvent.Target, 8);
assert.equal(owner.count, 2);
bus.offTarget(other);
assert.equal(bus.listenerCount(TestEvent.Target), 0);
class TargetView extends BaseView {
    calls = 0;
    /** 打开时直接登记目标监听，由 BaseView 负责关闭清理。 */
    onOpen(): void { bus.on(TestEvent.Target, this, this.update); }
    /** 记录交付次数，检查回调的 this 绑定。 */
    update(): void { this.calls++; }
}
const view = new TargetView();
for (let i = 0; i < 3; i++) {
    view.runOpen();
    view.runOpen();
    assert.equal(bus.targetListenerCount(view), 1);
    bus.emit(TestEvent.Target, 1);
    view.runClose();
    assert.equal(bus.targetListenerCount(view), 0);
}
assert.equal(view.calls, 3);
view.runOpen(); view.onDestroy();
assert.equal(bus.targetListenerCount(view), 0);
class BrokenBind extends TargetView {
    /** 模拟绑定中途失败，验证打开失败也不会遗留目标监听。 */
    onBind(): void { bus.on(TestEvent.Target, this, this.update); throw new Error("bind failed"); }
}
const broken = new BrokenBind();
assert.throws(() => broken.runOpen(), /bind failed/);
assert.equal(bus.targetListenerCount(broken), 0);
class BrokenClose extends TargetView {
    disposed = false;
    /** 模拟关闭业务抛错，框架仍必须执行销毁和解除监听。 */
    onClose(): void { throw new Error("close failed"); }
    /** 记录 dispose 钩子是否在关闭异常后仍被执行。 */
    dispose(): void { this.disposed = true; }
}
const brokenClose = new BrokenClose(); brokenClose.runOpen();
assert.throws(() => brokenClose.runDispose(), /close failed/);
assert.equal(brokenClose.disposed, true);
assert.equal(bus.targetListenerCount(brokenClose), 0);

// 已经开始绘制的窗口可能关闭自身并触发业务通知，其余页面要先收到这次通知再绘制。
const order: string[] = [];
const paintSecond = () => { order.push("第二页"); };
bus.once(TestEvent.Target, () => {
    order.push("业务通知");
    GlobalEvent.afterNotifications(paintSecond);
});
GlobalEvent.batchNotifications(() => {
    GlobalEvent.afterNotifications(() => {
        order.push("第一页");
        bus.emit(TestEvent.Target, 1);
    });
    GlobalEvent.afterNotifications(paintSecond);
});
assert.deepEqual(order, ["第一页", "业务通知", "第二页"]);

/** 装配页面实际访问的滚动组件，只在 setData 入口记录绘制次数，跳过引擎的格子布局。 */
function countingList(onPaint: () => void): SuperScroll {
    const scroll = new Node("Scroll").addComponent(SuperScroll);
    scroll.content = new Node("Content");
    scroll.content.addComponent(SuperContent).setData = onPaint;
    scroll.toStart = () => {};
    return scroll;
}

/** 通过两处正式页面的打开、关页和 setData 核对多轮通知的绘制次数及显示期隔离。 */
function checkPickerRefreshes(): void {
    const baseline = EventScope.snapshot();
    const heroId = "00000000-0000-4000-8000-000000000001";
    HeroRosterModel.instance.replace({
        status: "ready", error: "",
        heroes: [{ id: heroId, level: 1, templateId: 10101001, star: 1, equipment: { items: [] } }],
    });
    const paints = [0, 0];
    const equipment = new Node("Equipment").addComponent(HeroEquipmentPickerView);
    const equipmentPanel = new Node("Panel");
    equipmentPanel.parent = equipment.node;
    equipment.panel = equipmentPanel.addComponent(UITransform);
    equipment.titleLabel = new Node().addComponent(Label);
    equipment.emptyLabel = new Node().addComponent(Label);
    equipment.closeButton = new Node().addComponent(Button);
    equipment.list = countingList(() => { paints[0]++; });
    const inventory = new Node("InventoryFrame");
    inventory.parent = equipmentPanel;
    equipment.equippedRow = new Node("EquippedRow");
    equipment.equippedRow.parent = inventory;
    const equipmentState = equipmentPanel.addComponent(UIStateSwitch);
    equipmentState.configure([
        { state: "equipped", nodes: [equipment.equippedRow] },
        { state: "empty", nodes: [] },
    ], "equipped");
    const action = new Node("ActionButton");
    action.addComponent(Button);
    action.parent = equipment.equippedRow;

    const smith = new Node("Smith").addComponent(SmithPickerView);
    const pair = <T>(create: () => T): T[] => [create(), create()];
    const panels = pair(() => new Node().addComponent(UITransform));
    const pickerState = smith.node.addComponent(UIStateSwitch);
    pickerState.configure([{ state: "spirit", nodes: [panels[0].node] }, { state: "god", nodes: [panels[1].node] }]);
    Object.assign(smith, {
        panels,
        pickerState,
        categoryBar: countingList(() => {}),
        itemLists: pair(() => countingList(() => { paints[1]++; })),
        counts: pair(() => new Node().addComponent(Label)),
        accepts: pair(() => new Node().addComponent(Button)),
        cancels: pair(() => new Node().addComponent(Button)),
    });
    const open = () => {
        equipment.runOpen({ heroId, slot: 1 });
        smith.runOpen({ limit: 1, selected: [], candidates: () => [], confirm: () => {} });
    };
    const bagUpdated = () => bus.emit(BagEvent.BagUpdate, {
        revision: 1, reason: "unknown", initialSync: false, added: [], removed: [], quantityChanged: [],
    });
    const rosterUpdated = () => bus.emit(HeroRosterEvent.Updated, { revision: 1 });
    open();
    assert.deepEqual(paints, [1, 1], "首屏在打开时立即绘制");
    assert.equal(equipmentState.currentState, "empty", "无已穿装备时切换到空槽状态");
    assert.equal(equipment.equippedRow.active, false);
    GlobalEvent.batchNotifications(() => {
        bagUpdated();
        GlobalEvent.publishNotification(rosterUpdated);
        bagUpdated();
    });
    assert.deepEqual(paints, [2, 2], "首轮背包和后续轮名册只重绘一次");
    bagUpdated();
    assert.deepEqual(paints, [3, 3], "独立背包通知在返回前绘制");
    rosterUpdated();
    assert.deepEqual(paints, [4, 4], "独立名册通知在返回前绘制");

    bus.once(BagEvent.BagUpdate, () => {
        equipment.runClose();
        smith.runClose();
    });
    bagUpdated();
    assert.deepEqual(paints, [4, 4], "通知中关页取消两份待绘制列表");
    open();
    bus.once(BagEvent.BagUpdate, () => {
        equipment.runClose();
        smith.runClose();
        open();
    });
    bagUpdated();
    assert.deepEqual(paints, [6, 6], "同批重新打开只执行新显示期的首屏绘制");
    rosterUpdated();
    assert.deepEqual(paints, [7, 7], "重开后可以继续响应新通知");
    equipment.runDispose();
    smith.runDispose();
    assert.equal(bus.targetListenerCount(equipment), 0);
    assert.equal(bus.targetListenerCount(smith), 0);
    assert.equal(EventScope.snapshot(), baseline);
}

checkPickerRefreshes();
console.log("event-target passed: scoped events and both inventory pickers across batched delivery, close and reopen");
