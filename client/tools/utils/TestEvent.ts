/** 事件派发和窗口绑定检查共用的测试事件，载荷由测试用例提供。 */
export const TestEvent = {
    Target: "check.target",
    ViewBinding: "test.view.binding",
} as const;

declare module "../../assets/scripts/framework/EventDispatcher" {
    interface EventPayloads {
        [TestEvent.Target]: number;
        [TestEvent.ViewBinding]: number;
    }
}
