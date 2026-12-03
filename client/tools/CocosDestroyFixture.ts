/** 复现 Creator 预览版在调用销毁钩子后清空组件字段的时序。 */
export function destructComponent(component: object): void {
    (component as { onDestroy(): void }).onDestroy();
    const fields = component as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
        fields[key] = null;
    }
}
