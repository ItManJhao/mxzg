"""只读检查运行源码的本地导入、架构边界、模块目录和手写代码约定。

扫描 client/assets/scripts 中的 TypeScript，生成文件、声明及第三方源码跳过文件命名和导出写法检查。
静态结果不覆盖Prefab或运行时计算的引用，不能单独据此删除资源。
事件检查按静态记号识别直接调用，正则字面量与模板插值中的代码需结合上下文核对。
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "client/assets/scripts"
BASELINE = ROOT / "tools/architecture-baseline.json"
STRING_TOKEN = r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|`(?:\\.|[^`\\])*`'
COMMENT_TOKEN = r"//[^\n]*|/\*[\s\S]*?\*/"
TOKENS = re.compile(STRING_TOKEN + "|" + COMMENT_TOKEN)
IMPORTS = re.compile(
    r'\b(?:from\s+|import\s*|(?:import|require)\s*\(\s*)'
    r'(?P<quote>["\'`])(?P<module>(?:\.{1,2}/|db://assets/)[^"\'`\n]+)(?P=quote)|'
    + STRING_TOKEN
)
PROTOCOL_TOKENS = re.compile(TOKENS.pattern + r"|[A-Za-z_$][\w$]*")
EVENT_TOKENS = re.compile(TOKENS.pattern + r"|[\w$]+|\?\.|=>|[^\s]", re.DOTALL)
STATIC_EVENT_TEMPLATE = re.compile(r"`(?:\\.|[^`\\$]|\$(?!\{))*`", re.DOTALL)
FEATURE_DIRECTORIES = {"data", "ui", "utils"}
MEMBER_ACCESS = {".", "?."}
LOCAL_EVENT_METHODS = {"emit", "onEvent"}
DISPATCHER_EVENT_METHODS = {"emit", "on", "once", "off"}
DISPATCHER_MODULE_NAMES = {"EventDispatcher", "EventDispatcher.ts", "EventDispatcher.js"}
PROTOCOL_CONSTANTS = re.compile(r'\bstatic\s+readonly\s+(\w+)\s*=\s*(["\'])([a-z][a-z\d.-]*)\2')
SESSION_PROTOCOLS = {
    "SERVERS_LIST", "SESSION_LOGIN", "SESSION_AUTHENTICATE", "SESSION_HEARTBEAT", "SESSION_KICKED", "STATE_CHANGED",
}
KERNEL_TRANSPORT = {"platform/GameSocketClient.ts", "platform/SessionProtocol.ts"}
PROJECT_PROTOCOL_MODULES = {
    "platform/Protocol.ts", "platform/GameProtocol.generated.ts", "platform/GameProtocolCodecUtils.ts",
    "platform/GameProtocolLogUtils.ts",
}
FAILURE_KEYS = (
    "new_violations", "stale_exceptions", "unresolved_imports", "source_convention_violations",
    "kernel_protocol_violations", "feature_directory_violations", "event_convention_violations",
)
FREE_FUNCTION = re.compile(r"\bexport\s+(?:default\s+)?(?:declare\s+)?(?:async\s+)?function\b")
EXPORTED_VALUE = re.compile(r"\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:[^;]+?)?\s*=(?!=|>)")
FUNCTION_VALUE = re.compile(
    r"(?:async\s+)?(?:function\b|(?:<[\s\S]*?>\s*)?\([^;]*?\)\s*(?::[^;]*?)?=>|[A-Za-z_$][\w$]*\s*=>)"
)


def source_convention_issues(relative: str, text: str) -> list[str]:
    """检查手写运行TS的文件名和明确函数导出形态，不误判类型、常量及类静态方法。"""
    name = Path(relative).name
    # 声明、协议/配置生成器及第三方保持各自格式；构建脚本不在运行scripts扫描根下。
    if (name.endswith(".d.ts") or ".generated." in name
            or any(part in {"vendor", "third-party", "third_party"} for part in Path(relative).parts)
            or re.match(r"\s*/\*\*?\s*(?:Generated\b|由[^\n]*生成)", text)):
        return []
    issues = []
    if not re.fullmatch(r"[A-Z][A-Za-z0-9]*\.ts", name):
        issues.append("手写运行TS文件名必须使用有语义的PascalCase")
    # 保留换行和长度，忽略注释及字面量里的示例；这里只检查明确声明，不推断变量的运行时类型。
    clean = TOKENS.sub(lambda match: re.sub(r"[^\n]", " ", match[0]), text)
    if FREE_FUNCTION.search(clean):
        issues.append("自由导出函数应收进对应类的显式静态入口")
    for match in EXPORTED_VALUE.finditer(clean):
        if FUNCTION_VALUE.match(clean[match.end():].lstrip()):
            issues.append("函数变量导出应收进对应类的显式静态入口：" + match[1])
    return issues


def check_convention_rules() -> None:
    """自检正反例，保证规则拒绝自由导出，同时保留类型、常量和生成器边界。"""
    valid = """export interface Data { value: number; }
export type Callback = () => void;
export const CONSTANT = { callback: () => 1 };
export class SampleUtils { public static run(): number { return 1; } }
// export function oldExample() {}
const text = 'export const oldExample = () => 1';"""
    assert source_convention_issues("framework/SampleUtils.ts", valid) == []
    for statement in ("export function run() {}", "export async function run() {}",
                      "export const run = () => 1;", "export const run = value => value;",
                      "export const run = async <T>(value: T): Promise<T> => value;",
                      "export const run: () => number = () => 1;"):
        assert source_convention_issues("framework/SampleUtils.ts", statement), statement
    assert source_convention_issues("framework/sampleUtils.ts", valid)
    assert source_convention_issues("framework/example.d.ts", "export function run(): void;") == []
    assert source_convention_issues("platform/GameProtocol.generated.ts", "export function decode() {}") == []
    assert source_convention_issues("config/GConfig.ts", "/** Generated configuration. */\nexport function legacy() {}") == []


def feature_directory_issues(features: Path) -> list[dict]:
    """逐模块核对直属子目录，空目录也参与检查。"""
    issues = []
    for module in sorted(path for path in features.iterdir() if path.is_dir()):
        directories = {path.name for path in module.iterdir() if path.is_dir()}
        if directories != FEATURE_DIRECTORIES:
            issues.append({"directory": f"features/{module.name}",
                           "missing": sorted(FEATURE_DIRECTORIES - directories),
                           "unexpected": sorted(directories - FEATURE_DIRECTORIES)})
    return issues


def event_member(words: list[str], end: int) -> tuple[str, int]:
    """由成员名向前读取点访问或字符串下标，返回成员名和接收者末尾位置。"""
    if end >= 2 and words[end] == "]" and words[end - 2] == "[" and words[end - 1][0] in "\"'`":
        receiver = end - 3
        if receiver >= 0 and words[receiver] == "?.":
            receiver -= 1
        return words[end - 1][1:-1], receiver
    if end >= 2 and words[end - 1] in MEMBER_ACCESS:
        return words[end], end - 2
    return "", -1


def event_argument(words: list[str], argument: int) -> bool:
    """从首参数向前识别事件调用，跳过分组括号、显式类型参数和可选调用点。"""
    end = argument - 1
    while end >= 0 and words[end] == "(":
        end -= 1
    if end == argument - 1 or end < 0:
        return False

    depth = 0
    while end >= 0 and (depth or words[end] == ">"):
        if words[end] == ">":
            depth += 1
        elif words[end] == "<":
            depth -= 1
        end -= 1
    if end >= 0 and words[end] == "?.":
        end -= 1

    method, receiver = event_member(words, end)
    if receiver < 0:
        return False
    if method in DISPATCHER_EVENT_METHODS and words[receiver] != "this":
        instance, receiver = event_member(words, receiver)
        expected = "EventDispatcher" if instance == "instance" else ""
    else:
        expected = "this" if method in LOCAL_EVENT_METHODS else ""
    return receiver >= 0 and words[receiver] == expected and (receiver == 0 or words[receiver - 1] not in MEMBER_ACCESS)


def source_event_issues(relative: str, text: str) -> list[dict]:
    """定位业务事件的裸字符串和放错目录的派发器类型增补。"""
    parts = relative.split("/")
    check_calls = parts[0] in {"features", "app"}
    allows_augmentation = parts[0] == "framework" or (
        len(parts) == 4 and parts[0] == "features" and parts[2] == "utils" and parts[3].endswith("Event.ts")
    )
    if not check_calls and allows_augmentation:
        return []

    # 注释跳过，字符串作为完整记号保留，示例文字里的调用与声明不会被当成代码。
    tokens = [match for match in EVENT_TOKENS.finditer(text) if not match[0].startswith(("//", "/*"))]
    words = [match[0] for match in tokens]
    issues = []
    for index, literal in enumerate(words):
        is_string = len(literal) >= 2 and literal[0] in {'"', "'"}
        if not is_string and not STATIC_EVENT_TEMPLATE.fullmatch(literal):
            continue
        if check_calls and event_argument(words, index):
            reason = "事件参数必须引用事件常量：" + literal
        elif is_string and not allows_augmentation and index >= 2 and words[index - 2:index] == ["declare", "module"]:
            target = literal[1:-1]
            if target not in DISPATCHER_MODULE_NAMES and not (
                target.startswith(("./", "../", "db://assets/")) and target.rsplit("/", 1)[-1] in DISPATCHER_MODULE_NAMES
            ):
                continue
            reason = "EventDispatcher 类型增补应放在 features/<模块>/utils/*Event.ts 或 framework"
        else:
            continue
        issues.append({"file": relative, "line": text.count("\n", 0, tokens[index].start()) + 1, "reason": reason})
    return issues


def check_event_rules() -> None:
    """自检事件入口、注释、模板字符串和类型增补边界。"""
    event_calls = '''this.emit("shop.updated", undefined);
this /* receiver */ . onEvent( /* event */ 'shop.updated', this.refresh);
EventDispatcher . instance . emit(`shop.updated`, undefined);
EventDispatcher.instance.on("shop.updated", this.refresh);
EventDispatcher.instance.once("shop.updated", this.refresh);
EventDispatcher.instance.off("shop.updated", this.refresh);
this.emit(("shop.updated"), undefined);
EventDispatcher.instance.on<Keys<Map<"shop.updated", unknown>>>("shop.updated", this.refresh);
this.onEvent?.<"shop.updated">("shop.updated", this.refresh);
EventDispatcher.instance?.on?.("shop.updated", this.refresh);
EventDispatcher["instance"]?.['off']("shop.updated", this.refresh);
this[`emit`]("shop.updated", undefined);'''
    for source in ("features/shop/ShopController.ts", "app/remake/ShopBinding.ts"):
        assert [issue["line"] for issue in source_event_issues(source, event_calls)] == list(
            range(1, len(event_calls.splitlines()) + 1)
        )
    assert source_event_issues("platform/ShopBinding.ts", event_calls) == []
    valid = '''this.emit(ShopEvent.Updated, undefined);
this.onEvent(`shop.${action}`, this.refresh);
EventDispatcher.instance.offTarget("shop.updated");
holder.this.emit("shop.updated", undefined);
declare module "third-party/EventDispatcher" { interface Counter {} }
// this.emit("example", undefined);
/* declare module "../../framework/EventDispatcher" {} */
const example = 'EventDispatcher.instance.emit("shop.updated", undefined)';'''
    assert source_event_issues("features/shop/ShopController.ts", valid) == []

    augmentation = 'declare /* target */ module "../../framework/EventDispatcher" { interface EventPayloads {} }'
    for source in ("features/shop/ShopController.ts", "features/shop/data/ShopEvent.ts",
                   "features/shop/utils/ShopUtils.ts", "features/shop/utils/nested/ShopEvent.ts",
                   "app/remake/ShopEvent.ts", "platform/ShopEvent.d.ts"):
        assert source_event_issues(source, augmentation), source
    for source in ("features/shop/utils/ShopEvent.ts", "framework/ShopEvent.ts"):
        assert source_event_issues(source, augmentation) == [], source
    assert source_event_issues("features/shop/ShopController.ts", 'declare module "./Other" {}') == []


def strip_comments(text: str) -> str:
    return TOKENS.sub(lambda m: " " if m[0].startswith(("//", "/*")) else m[0], text)


def source_imports(text: str) -> list[str]:
    """提取相对路径和 Creator 资源别名，覆盖重导出、类型和字面量动态导入。"""
    return [match["module"] for match in IMPORTS.finditer(strip_comments(text)) if match["module"]]


def is_reusable_kernel(source: str) -> bool:
    return source.partition("/")[0] in {"core", "framework"} or source in KERNEL_TRANSPORT


def business_protocol_names(catalog: str) -> set[str]:
    """从项目目录读取玩法协议的常量名和线上名称，新增消息自动进入审计。"""
    return {name for symbol, _, wire_name in PROTOCOL_CONSTANTS.findall(strip_comments(catalog))
            if symbol not in SESSION_PROTOCOLS for name in (symbol, wire_name)}


def protocol_references(text: str, business_names: set[str]) -> list[str]:
    """检测玩法协议常量和线上名，包括别名访问及字面量消息名。"""
    words = (match[0].strip('"\'`') for match in PROTOCOL_TOKENS.finditer(text))
    return sorted(business_names.intersection(words))


def project_dependencies(edges: set[tuple[str, str]]) -> set[str]:
    """沿导入反向找出依赖项目模块的外层文件，定位内核首次跨越的边。"""
    layers = {"app", "config", "features"}
    dependencies = set(PROJECT_PROTOCOL_MODULES)
    importers: dict[str, set[str]] = {}
    for source, target in edges:
        if is_reusable_kernel(source):
            continue
        importers.setdefault(target, set()).add(source)
        if target.partition("/")[0] in layers:
            dependencies.add(target)
    pending = list(dependencies)
    while pending:
        for source in importers.get(pending.pop(), set()) - dependencies:
            dependencies.add(source)
            pending.append(source)
    return dependencies


def boundary_violation(source: str, target: str, dependencies: set[str]) -> str | None:
    """按相对源码目录识别反向导入，返回未通过的职责约束。"""
    source_layer = source.partition("/")[0]
    target_layer = target.partition("/")[0]
    if is_reusable_kernel(source) and target_layer in {"app", "config", "features"}:
        return "reusable kernel depends on project assembly, configuration or features"
    if is_reusable_kernel(source) and target in dependencies:
        return "reusable kernel depends on project protocol or imports a module tied to the project"
    if target_layer == "app" and source_layer in {"features", "framework", "platform", "config", "core"}:
        return "lower layer depends on application composition"
    if source_layer in {"framework", "platform", "config", "core"} and target_layer in {"features", "module", "ui"}:
        return "shared layer depends on business or legacy UI"
    if source_layer == "config" and target_layer == "framework":
        return "config depends on framework; compose the resource reader in app"
    if source_layer == "module" and target_layer in {"ui", "features"}:
        return "module depends on presentation or features"
    return None


def check_boundary_rules() -> None:
    """自检内核边界、项目路径语法以及协议目录的通用例外。"""
    source = """
import type { Table } from /* comment */ '../config/Table';
import '../config/Boot';
export { Compose } from 'db://assets/scripts/app/remake/Compose';
type Hero = import('../features/hero/Hero').Hero;
const load = () => import(`../features/feature/Feature`);
const get = () => require('../config/Data');
// import '../features/example';
const example = "import '../features/example'";
"""
    assert source_imports(source) == [
        "../config/Table", "../config/Boot", "db://assets/scripts/app/remake/Compose", "../features/hero/Hero",
        "../features/feature/Feature", "../config/Data",
    ]
    dependencies = project_dependencies({
        ("platform/Router.ts", "platform/Protocol.ts"),
        ("platform/Adapter.ts", "platform/Router.ts"),
        ("platform/TableReader.ts", "config/Table.ts"),
    })
    for source in ("framework/Example.ts", "core/Example.ts", *KERNEL_TRANSPORT):
        for target in ("config/Table.ts", "features/hero/Hero.ts", "app/remake/Compose.ts"):
            assert boundary_violation(source, target, dependencies), (source, target)
        for target in (*PROJECT_PROTOCOL_MODULES, "platform/Adapter.ts", "platform/TableReader.ts"):
            assert boundary_violation(source, target, dependencies), (source, target)
        assert boundary_violation(source, "core/ServerClock.ts", dependencies) is None
        assert boundary_violation(source, "platform/SessionProtocol.ts", dependencies) is None
    assert boundary_violation("app/remake/Compose.ts", "core/ServerClock.ts", dependencies) is None

    names = business_protocol_names('''
public static readonly QUEST_CHANGED = "quest.changed";
public static readonly SESSION_LOGIN = "session.login";
// static readonly EXAMPLE = "example.message";
''')
    assert names == {"QUEST_CHANGED", "quest.changed"}
    assert protocol_references("Wire.QUEST_CHANGED;", names) == ["QUEST_CHANGED"]
    assert protocol_references("Wire['QUEST_CHANGED'];", names) == ["QUEST_CHANGED"]
    assert protocol_references('`quest.changed`; "quest.changed";', names) == ["quest.changed"]
    assert protocol_references('Protocol.SESSION_LOGIN; "session.login"; // QUEST_CHANGED', names) == []


def inventory():
    """生成架构及写法检查报告；规则失败只报告，不修改源码、资源或历史例外。"""
    check_convention_rules()
    check_boundary_rules()
    check_event_rules()
    business_names = business_protocol_names((SCRIPTS / "platform/Protocol.ts").read_text(encoding="utf-8-sig"))
    files = sorted(SCRIPTS.rglob("*.ts"))
    edges, unresolved, sizes, conventions, protocol_violations, event_violations = [], [], [], [], [], []
    for path in files:
        text = path.read_text(encoding="utf-8-sig")
        name = path.relative_to(SCRIPTS).as_posix()
        sizes.append({"file": name, "lines": len(text.splitlines())})
        conventions.extend({"file": name, "reason": reason} for reason in source_convention_issues(name, text))
        event_violations.extend(source_event_issues(name, text))
        if is_reusable_kernel(name):
            protocol_violations.extend({"file": name, "protocol": ref}
                                       for ref in protocol_references(text, business_names))
        for spec in source_imports(text):
            target = (ROOT / "client/assets" / spec.removeprefix("db://assets/")
                      if spec.startswith("db://assets/") else path.parent / spec)
            candidates = (target,) if target.suffix == ".ts" else (Path(str(target) + ".ts"), target / "index.ts")
            resolved = next((p.resolve() for p in candidates if p.is_file()), None)
            if resolved is None:
                unresolved.append({"file": name, "import": spec})
                continue
            try:
                dest = resolved.relative_to(SCRIPTS).as_posix()
            except ValueError:
                unresolved.append({"file": name, "import": spec})
                continue
            edges.append((name, dest))
    edges = set(edges)
    dependencies = project_dependencies(edges)
    violations = []
    for src, dest in sorted(edges):
        reason = boundary_violation(src, dest, dependencies)
        if reason:
            violations.append({"from": src, "to": dest, "reason": reason})
    accepted = json.loads(BASELINE.read_text(encoding="utf-8"))["exceptions"]
    allowed = {(v["from"], v["to"]) for v in accepted}
    current = {(v["from"], v["to"]) for v in violations}
    new = [v for v in violations if (v["from"], v["to"]) not in allowed]
    stale = [v for v in accepted if (v["from"], v["to"]) not in current]
    assets = ROOT / "client/assets/bundles"
    resource_bytes, resource_files = 0, 0
    for path in assets.rglob("*"):
        if path.is_file() and path.suffix != ".meta":
            resource_bytes += path.stat().st_size
            resource_files += 1
    return {
        "scope": "runtime TypeScript imports, kernel protocol references, feature directories and source conventions; "
                 "source assets excluding .meta",
        "script_files": len(files), "import_edges": len(edges),
        "largest_files": sorted(sizes, key=lambda v: (-v["lines"], v["file"]))[:12],
        "prefabs": len(list((ROOT / "client/assets/bundles").rglob("*.prefab"))),
        "resources": {"files": resource_files, "bytes": resource_bytes,
                      "mib": round(resource_bytes / 1024 / 1024, 2)},
        "boundary_exceptions": violations, "new_violations": new,
        "stale_exceptions": stale, "unresolved_imports": unresolved,
        "source_convention_violations": conventions, "kernel_protocol_violations": protocol_violations,
        "feature_directory_violations": feature_directory_issues(SCRIPTS / "features"),
        "event_convention_violations": event_violations,
    }


def main():
    """输出本轮只读报告，任一架构、导入或写法违规都返回失败状态。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true", help="Print the complete inventory as JSON")
    args = parser.parse_args()
    report = inventory()
    if args.json:
        print(json.dumps(report, ensure_ascii=True, indent=2))
    else:
        print("Scripts: {script_files}; imports: {import_edges}; prefabs: {prefabs}".format(**report))
        print("Resources (source, excluding meta): {files} files, {mib} MiB".format(**report["resources"]))
        for row in report["largest_files"][:5]:
            print("  {lines:5} lines  {file}".format(**row))
        print("Accepted boundary debt: {}".format(len(report["boundary_exceptions"])))
        for key in FAILURE_KEYS:
            for row in report[key]:
                print(key + ": " + json.dumps(row, ensure_ascii=True))
    return 1 if any(report[key] for key in FAILURE_KEYS) else 0


if __name__ == "__main__":
    raise SystemExit(main())
