/** 离线 UI 专项读取真实 CommonPanel 母版，在内存展开直接嵌套，保留业务 Prefab 的对象编号。 */
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

type Ref = { __id__: number };
const directory = "client/assets/bundles/module/common/prefabs";
const panels = new Map(readdirSync(directory).filter(file => /^CommonPanel\d+\.prefab$/.test(file))
    .map(file => [JSON.parse(readFileSync(join(directory, file + ".meta"), "utf8")).uuid, join(directory, file)]));

/** 每次实例化分配独立的目标表。只替换原嵌套根，避免重排宿主的引用。 */
function mount(rows: any[], root: Ref, file: string): Map<string, number> {
    const at = (ref: Ref) => rows[ref.__id__];
    const stub = at(root);
    const info = at(stub._prefab);
    const offset = rows.length - 2;
    const local = (index: number) => index === 1 ? root.__id__ : index + offset;
    const template = JSON.parse(readFileSync(file, "utf8"), (_, value) => {
        if (value?.__id__ > 0) {
            value.__id__ = local(value.__id__);
        }
        return value;
    });
    assert.equal(template[0].data.__id__, root.__id__);
    rows[root.__id__] = { ...template[1], _parent: stub._parent, _prefab: stub._prefab };
    rows.push(...template.slice(2));
    const targets = new Map<string, number>();
    template.forEach((object: any, index: number) => {
        const ref = object._prefab ?? object.__prefab;
        if (ref) {
            targets.set(at(ref).fileId, local(index));
        }
    });

    const instance = at(info.instance);
    for (const group of instance.mountedChildren.map(at)) {
        const parent = target(rows, targets, group.targetInfo);
        for (const child of group.nodes) {
            at(child)._parent = parent;
            at(parent)._children.push(child);
        }
    }
    for (const group of instance.mountedComponents.map(at)) {
        const parent = target(rows, targets, group.targetInfo);
        for (const component of group.components) {
            at(component).node = parent;
            at(parent)._components.push(component);
        }
    }
    for (const override of instance.propertyOverrides.map(at)) {
        assign(at(target(rows, targets, override.targetInfo)), override.propertyPath, override.value);
    }
    return targets;
}

function target(rows: any[], targets: Map<string, number>, ref: Ref): Ref {
    const ids = rows[ref.__id__].localID;
    assert.equal(ids.length, 1);
    const id = targets.get(ids[0]);
    assert(id, "无法解析面板目标 " + ids[0]);
    return { __id__: id };
}

function assign(owner: any, path: string[], value: unknown): void {
    const slot = path.slice(0, -1).reduce((object, key) => object[key], owner);
    slot[path[path.length - 1]] = value;
}

/** 外层脚本的跨面板字段由 Creator 在挂载及属性覆盖之后回填，含组件数组的单个槽位。 */
export function readFixture<T = any>(file: string): T {
    const rows = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!file.endsWith(".prefab")) {
        return rows;
    }
    const at = (ref: Ref) => rows[ref.__id__];
    const owner = at(at(rows[0].data)._prefab);
    const instances = new Map<number, Map<string, number>>();
    for (const root of owner.nestedPrefabInstanceRoots ?? []) {
        const panel = panels.get(at(at(root)._prefab).asset.__uuid__);
        if (panel) {
            instances.set(root.__id__, mount(rows, root, panel));
        }
    }
    for (const ref of owner.targetOverrides ?? []) {
        const binding = at(ref);
        const source = binding.sourceInfo
            ? target(rows, instances.get(binding.source.__id__)!, binding.sourceInfo) : binding.source;
        assign(at(source), binding.propertyPath, target(rows, instances.get(binding.target.__id__)!, binding.targetInfo));
    }
    return rows;
}
