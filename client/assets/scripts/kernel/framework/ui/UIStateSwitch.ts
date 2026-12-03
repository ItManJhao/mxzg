/** 统一管理一组节点的显示状态，支持多个状态共享同一节点。 */
import { _decorator, Component, Node } from "cc";

const { ccclass, property } = _decorator;

@ccclass("UIStateItem")
export class UIStateItem {
    @property state = "";
    @property([Node]) nodes: Node[] = [];
}

@ccclass("UIStateSwitch")
export class UIStateSwitch extends Component {
    @property([UIStateItem]) states: UIStateItem[] = [];
    @property initialState = "";

    private state = "";

    public get currentState(): string { return this.state; }

    /** 替换配置并同步节点，移出配置的节点同时隐藏。 */
    public configure(states: readonly UIStateItem[], initialState = states[0]?.state ?? ""): void {
        const nextNodes = this.collectNodes(states);
        for (const item of this.states) {
            for (const node of item.nodes) {
                if (node?.isValid && !nextNodes.has(node)) {
                    node.active = false;
                }
            }
        }
        this.states = [...states];
        this.state = states.some(item => item.state === initialState) ? initialState : "";
        this.refresh();
    }

    /** 激活已配置的状态节点组，未知状态保留当前显示。 */
    public setState(state: string): boolean {
        if (!this.states.some(item => item.state === state)) {
            return false;
        }
        this.state = state;
        this.refresh();
        return true;
    }

    protected onLoad(): void {
        this.configure(this.states, this.state || this.initialState || this.states[0]?.state);
    }

    private refresh(): void {
        const active = this.collectNodes(this.states.filter(item => item.state === this.state));
        const nodes = this.collectNodes(this.states);
        for (const node of nodes) {
            if (node?.isValid) {
                node.active = active.has(node);
            }
        }
    }

    private collectNodes(items: readonly UIStateItem[]): Set<Node> {
        const nodes = new Set<Node>();
        for (const item of items) {
            for (const node of item.nodes) {
                nodes.add(node);
            }
        }
        return nodes;
    }
}
