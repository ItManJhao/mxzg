/** 管理页签选中与锁定状态，并在组件显示期独占点击和红点绑定。 */
import { _decorator, Button, Component, Node } from "cc";
import { RedDotBinding } from "./RedDotBinding";
import { UIButton } from "./UIButton";

const { ccclass, property } = _decorator;

@ccclass("UITabItem")
export class UITabItem {
    @property key = "";
    @property(Button) button: Button | null = null;
    @property(Node) normalNode?: Node | null = null;
    @property(Node) selectedNode?: Node | null = null;
    @property(Node) lockNode?: Node | null = null;
    @property(Node) redDotAnchor?: Node | null = null;
    @property locked?: boolean = false;
}

interface TabState {
    readonly item: UITabItem;
    locked: boolean;
    dotPath?: string;
    dot?: { binding: RedDotBinding; dispose: () => void };
    unbind?: () => void;
}

@ccclass("UITabGroup")
export class UITabGroup extends Component {
    @property([UITabItem]) tabs: UITabItem[] = [];
    @property initialKey = "";

    /** 玩家再次点击已选页签时，可由页面刷新或重试该页。 */
    public onReselect?: (key: string) => void;
    public onLockedClick?: (key: string) => void;

    private readonly entries = new Map<string, TabState>();
    private readonly listeners = new Set<(key: string) => void>();
    private active = false;
    private selected = "";

    public get selectedKey(): string { return this.selected; }

    /** 替换页签配置并释放旧节点监听、红点及其在途加载。初次初始化不发变更通知。 */
    public configure(tabs: readonly UITabItem[], initialKey = this.initialKey): void {
        if (!this.entries) {
            return;
        }
        this.detach();
        this.entries.clear();
        this.tabs = [...tabs];
        for (const item of tabs) {
            if (item.key && item.button) {
                this.entries.set(item.key, { item, locked: item.locked ?? false });
            }
        }
        const initial = this.entries.get(initialKey);
        this.selected = initial && !initial.locked ? initialKey : this.firstUnlocked();
        this.render();
        this.attach();
    }

    /** 选择可用页签。锁定时只报告点击，重复选择不派发。 */
    public select(key: string, emit = true): boolean {
        this.ensureConfigured();
        const entry = this.entries?.get(key);
        if (!entry?.item.button?.isValid) {
            return false;
        }
        if (entry.locked) {
            if (emit) {
                this.onLockedClick?.(key);
            }
            return false;
        }
        this.updateSelection(key, emit);
        return true;
    }

    /** 锁定当前页签时回落到首个可用页签，所有页签锁定则清空选择。 */
    public setLocked(key: string, locked: boolean): void {
        this.ensureConfigured();
        const entry = this.entries?.get(key);
        if (!entry || entry.locked === locked) {
            return;
        }
        entry.locked = locked;
        if ((locked && this.selected === key) || (!locked && !this.selected)) {
            this.updateSelection(this.firstUnlocked(), true);
        } else {
            this.render();
        }
    }

    /** 绑定同一页签的新红点路径，传 null 解除，停用时保留路径供恢复。 */
    public bindRedDot(key: string, redDotPath: string | null): void {
        this.ensureConfigured();
        const entry = this.entries?.get(key);
        if (!entry) {
            return;
        }
        entry.dot?.dispose();
        entry.dotPath = redDotPath ?? undefined;
        this.attachDot(entry);
    }

    /** 退订独立于组件字段，宿主可在页签组件析构后清理。 */
    public onChange(listener: (key: string) => void): () => void {
        const listeners = this.listeners;
        listeners?.add(listener);
        return () => { listeners?.delete(listener); };
    }

    protected onLoad(): void {
        this.ensureConfigured();
    }

    protected onEnable(): void {
        this.ensureConfigured();
        this.active = true;
        this.attach();
    }

    protected onDisable(): void {
        this.active = false;
        this.detach();
    }

    protected onDestroy(): void {
        this.onDisable();
        this.listeners?.clear();
        this.onReselect = undefined;
        this.onLockedClick = undefined;
        this.entries?.clear();
    }

    /** 宿主 onOpen 可能先于此组件的生命周期，此时可直接读取已反序列化的页签。 */
    private ensureConfigured(): void {
        if (this.entries?.size === 0 && this.tabs?.length) {
            this.configure(this.tabs);
        }
    }

    private firstUnlocked(): string {
        for (const [key, entry] of this.entries) {
            if (!entry.locked && entry.item.button?.isValid) {
                return key;
            }
        }
        return "";
    }

    private updateSelection(next: string, emit: boolean): void {
        if (next === this.selected) {
            return;
        }
        this.selected = next;
        this.render();
        if (emit) {
            const listeners = this.listeners;
            for (const listener of Array.from(listeners ?? [])) {
                if (listeners?.has(listener)) {
                    listener(next);
                }
            }
        }
    }

    private render(): void {
        for (const [key, { item, locked, dot }] of this.entries) {
            const selected = key === this.selected;
            if (item.normalNode?.isValid) {
                item.normalNode.active = !selected;
            }
            if (item.selectedNode?.isValid) {
                item.selectedNode.active = selected;
            }
            if (item.lockNode?.isValid) {
                item.lockNode.active = locked;
            }
            dot?.binding.refresh();
        }
    }

    private attach(): void {
        if (!this.active) {
            return;
        }
        for (const [key, entry] of this.entries?.entries() ?? []) {
            const node = entry.item.button?.node;
            if (node?.isValid && !entry.unbind) {
                const click = () => {
                    if (key === this.selected && !entry.locked) {
                        this.onReselect?.(key);
                    } else {
                        this.select(key);
                    }
                };
                entry.unbind = UIButton.bind(node, click);
            }
            this.attachDot(entry);
        }
    }

    private attachDot(entry: TabState): void {
        const anchor = entry.item.redDotAnchor;
        if (!this.active || !anchor?.isValid || !entry.dotPath || entry.dot) {
            return;
        }
        const binding = RedDotBinding.atAnchor(anchor, entry.dotPath, () => !entry.locked);
        const dispose = () => {
            binding.dispose();
            entry.dot = undefined;
            if (anchor.isValid) {
                anchor.off(Node.EventType.NODE_DESTROYED, dispose);
            }
        };
        anchor.once(Node.EventType.NODE_DESTROYED, dispose);
        entry.dot = { binding, dispose };
    }

    private detach(): void {
        for (const entry of this.entries?.values() ?? []) {
            entry.unbind?.();
            entry.unbind = undefined;
            entry.dot?.dispose();
        }
    }
}
