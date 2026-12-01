"""只读检查运行源码的本地导入、架构边界、文件命名和自由函数导出。

扫描 client/assets/scripts 中的 TypeScript，生成文件、声明及第三方源码跳过人工写法检查。
静态结果不覆盖Prefab或运行时计算的引用，不能单独据此删除资源。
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
PROTOCOL_CONSTANTS = re.compile(r'\bstatic\s+readonly\s+(\w+)\s*=\s*(["\'])([a-z][a-z\d.-]*)\2')
SESSION_PROTOCOLS = {
    "SERVERS_LIST", "SESSION_LOGIN", "SESSION_AUTHENTICATE", "SESSION_HEARTBEAT", "SESSION_KICKED", "STATE_CHANGED",
}
KERNEL_TRANSPORT = {"platform/GameSocketClient.ts", "platform/SessionProtocol.ts"}
PROJECT_PROTOCOL_MODULES = {
    "platform/Protocol.ts", "platform/GameProtocol.generated.ts", "platform/GameProtocolCodecUtils.ts",
    "platform/GameProtocolLogUtils.ts", "platform/HeroGrowthProtocolUtils.ts",
}
FAILURE_KEYS = (
    "new_violations", "stale_exceptions", "unresolved_imports", "source_convention_violations",
    "kernel_protocol_violations",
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
    business_names = business_protocol_names((SCRIPTS / "platform/Protocol.ts").read_text(encoding="utf-8-sig"))
    files = sorted(SCRIPTS.rglob("*.ts"))
    edges, unresolved, sizes, conventions, protocol_violations = [], [], [], [], []
    for path in files:
        text = path.read_text(encoding="utf-8-sig")
        name = path.relative_to(SCRIPTS).as_posix()
        sizes.append({"file": name, "lines": len(text.splitlines())})
        conventions.extend({"file": name, "reason": reason} for reason in source_convention_issues(name, text))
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
        "scope": "runtime TypeScript imports, kernel protocol references and conventions; source assets excluding .meta",
        "script_files": len(files), "import_edges": len(edges),
        "largest_files": sorted(sizes, key=lambda v: (-v["lines"], v["file"]))[:12],
        "prefabs": len(list((ROOT / "client/assets/bundles").rglob("*.prefab"))),
        "resources": {"files": resource_files, "bytes": resource_bytes,
                      "mib": round(resource_bytes / 1024 / 1024, 2)},
        "boundary_exceptions": violations, "new_violations": new,
        "stale_exceptions": stale, "unresolved_imports": unresolved,
        "source_convention_violations": conventions, "kernel_protocol_violations": protocol_violations,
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
