/** 静态验证背包事件和窗口接入类型，由编译器检查接受和拒绝的用法。 */
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { BagEvent } from "../assets/scripts/features/bag/utils/BagEvent";
import type { BagUpdateData } from "../assets/scripts/features/bag/data/BagEventData";
import { BagController } from "../assets/scripts/features/bag/BagController";
import type { IViewBinding } from "../assets/scripts/kernel/framework/ui/UIRegistry";

function checkEventAndLifecycleTypes(data: BagUpdateData): void {
    const events = GlobalEvent.instance;
    events.emit(BagEvent.BagUpdate, data);
    events.on(BagEvent.BagUpdate, value => { const revision: number = value.revision; return revision; });
    events.once(BagEvent.BagUpdate, value => { const revision: number = value.revision; return revision; });
    const unknownBagEvent = "bag.typo";
    // @ts-expect-error Event names must be declared by a module.
    events.emit(unknownBagEvent, data);
    // @ts-expect-error Wrong event payload cannot compile.
    events.emit(BagEvent.BagUpdate, { revision: "wrong" });
    // @ts-expect-error Change payloads are immutable.
    data.added.push({itemId: 1, quantity: 1});
    // @ts-expect-error Snapshot item quantities are immutable.
    if (data.removed[0]) data.removed[0].quantity = 2;
    // @ts-expect-error A module Controller is not a window's show/close adapter.
    const pageBinding: IViewBinding = BagController.instance;
    void pageBinding;
}
void checkEventAndLifecycleTypes;
