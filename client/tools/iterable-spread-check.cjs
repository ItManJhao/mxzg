/** 检查 Creator loose 构建中的展开与解构。统一检查入口调用本脚本，源类型由客户端 tsconfig 和 TypeChecker 提供。 */
const assert = require('node:assert/strict');
const { dirname, relative, resolve, sep } = require('node:path');

const root = resolve(__dirname, '../..');
const configPath = resolve(root, 'client/tsconfig.json');
const creatorPath = process.env.MXZG_CREATOR_PATH || 'C:/ProgramData/cocos/editors/Creator/3.8.8/CocosCreator.exe';

/** 优先使用工作区编译器；Creator 安装自带的版本可直接用于离线检查。 */
function loadTypeScript() {
    if (process.env.MXZG_TYPESCRIPT_MODULE) {
        return require(process.env.MXZG_TYPESCRIPT_MODULE);
    }
    let modulePath;
    try {
        modulePath = require.resolve('typescript');
    } catch {
        modulePath = resolve(dirname(creatorPath), 'resources/app.asar.unpacked/node_modules/typescript');
    }
    return require(modulePath);
}

/** 每个非空联合成员都必须是数组；品牌数组等交叉类型保留原有数组约束。 */
function hasArrayType(ts, checker, type) {
    if (type.isUnion()) {
        const defined = type.types.filter(member => !(member.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
        return defined.length > 0 && defined.every(member => hasArrayType(ts, checker, member));
    }
    if (type.isIntersection()) {
        return type.types.some(member => hasArrayType(ts, checker, member));
    }
    if (type.isTypeParameter()) {
        const constraint = checker.getBaseConstraintOfType(type);
        return Boolean(constraint && hasArrayType(ts, checker, constraint));
    }
    return checker.isArrayType(type) || checker.isTupleType(type);
}

/** 赋值解构的剩余目标也使用 SpreadElement，沿模式向上区分真实展开。 */
function isAssignmentPattern(ts, node) {
    const parent = node.parent;
    if (ts.isBinaryExpression(parent)) {
        return parent.left === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
    }
    if (ts.isForOfStatement(parent) || ts.isForInStatement(parent)) {
        return parent.initializer === node;
    }
    if (ts.isArrayLiteralExpression(parent) || ts.isObjectLiteralExpression(parent)
        || ts.isSpreadElement(parent) || ts.isParenthesizedExpression(parent)
        || (ts.isPropertyAssignment(parent) && parent.initializer === node)) {
        return isAssignmentPattern(ts, parent);
    }
    return false;
}

/** 收集当前文件的风险点。绑定模式保留参数、循环元素和嵌套元素各自推断出的类型。 */
function scanFile(ts, checker, sourceFile) {
    const findings = [];

    function check(kind, position, type, expression = position) {
        if (hasArrayType(ts, checker, type)) {
            return false;
        }
        const { line, character } = sourceFile.getLineAndCharacterOfPosition(position.getStart(sourceFile));
        findings.push({
            line: line + 1,
            column: character + 1,
            kind,
            type: checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation),
            expression: expression.getText(sourceFile).replace(/\r?\n\s*/g, ' '),
        });
        return true;
    }

    function visit(node) {
        if (ts.isSpreadElement(node)) {
            if (!ts.isArrayLiteralExpression(node.parent) || !isAssignmentPattern(ts, node.parent)) {
                check('展开', node.expression, checker.getTypeAtLocation(node.expression));
            }
        } else if (ts.isArrayBindingPattern(node)) {
            const initializer = node.parent.initializer;
            const typeNode = ts.isVariableDeclaration(node.parent) && initializer ? initializer : node;
            if (!check('解构', node, checker.getTypeAtLocation(typeNode), initializer ?? node) && initializer && initializer !== typeNode) {
                check('解构', node, checker.getTypeAtLocation(initializer), initializer);
            }
        } else if (ts.isArrayLiteralExpression(node) && isAssignmentPattern(ts, node)) {
            const expression = ts.isBinaryExpression(node.parent) ? node.parent.right : node;
            check('解构', node, checker.getTypeOfAssignmentPattern(node), expression);
        }
        ts.forEachChild(node, visit);
    }

    visit(sourceFile);
    return findings;
}

/** 在内存中编译正反例，断言每个负例的诊断位置和表达式。 */
function selfTest(ts) {
    const options = { target: ts.ScriptTarget.ES2017, strict: true, types: [] };
    const shared = [
        'export {};',
        'declare const array: number[], tuple: readonly [number, number], map: Map<number, number>;',
        'declare const set: Set<number>, mixed: number[] | Set<number>, dynamic: any, opaque: unknown;',
        'declare function call(...values: number[]): void;',
        'declare class Box { constructor(...values: number[]); }',
        'let value = 0, rest: number[];',
    ];
    const positive = [
        '[...array, ...tuple]; call(...array); new Box(...tuple);',
        'const [first] = array; [value, ...rest] = tuple;',
        'const [fromSet] = Array.from(set); call(...Array.from(set));',
        'for (const [key, item] of map) {}',
        'for ([value, value] of map) {}',
        '[[value]] = [array];',
        'const object = { ...set };',
        'function copy<T extends readonly number[]>(items: T | undefined) { return [...items]; }',
        'function combine(items: number[] | readonly [string] | null) { return [...items]; }',
        'function brand(items: number[] & { brand: string }) { return [...items]; }',
    ];
    const negative = [
        ['[...new Set([1])];', 'new Set([1])'],
        ['[...map.values()];', 'map.values()'],
        ['call(...set);', 'set'],
        ['new Box(...set);', 'set'],
        ['[..."text"];', '"text"'],
        ['[...mixed];', 'mixed'],
        ['[...dynamic];', 'dynamic'],
        ['[...opaque];', 'opaque'],
        ['const [first] = set;', 'set'],
        ['const [[nested]] = [set];', '[nested]'],
        ['function bind([item]: ReadonlySet<number>) {}', '[item]'],
        ['for (const [entry] of [set]) {}', '[entry]'],
        ['[value, ...rest] = set;', 'set'],
        ['[[value]] = [set];', '[value]'],
        ['for ([value] of [set]) {}', '[value]'],
    ];
    const fixtures = new Map([
        ['array.ts', [...shared, ...positive].join('\n')],
        ['non-array.ts', [...shared, ...negative.map(([source]) => source)].join('\n')],
    ]);
    const host = ts.createCompilerHost(options);
    const getSourceFile = host.getSourceFile;
    host.getSourceFile = (fileName, ...args) => fixtures.has(fileName)
        ? ts.createSourceFile(fileName, fixtures.get(fileName), options.target, true)
        : getSourceFile(fileName, ...args);
    const program = ts.createProgram([...fixtures.keys()], options, host);
    const checker = program.getTypeChecker();
    assert.deepEqual(scanFile(ts, checker, program.getSourceFile('array.ts')), []);
    const findings = scanFile(ts, checker, program.getSourceFile('non-array.ts'));
    assert.deepEqual(findings.map(({ line, expression }) => [line, expression]),
        negative.map(([, expression], index) => [shared.length + 1 + index, expression]));
    console.log(`内存自测通过，命中 ${findings.length} 个预期负例。`);
}

/** 按 Creator 配置加载类型，只报告手写客户端运行时脚本中的风险点。 */
function main(ts) {
    const config = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
        ...ts.sys,
        onUnRecoverableConfigFileDiagnostic: diagnostic => {
            throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
        },
    });
    const program = ts.createProgram(config.fileNames, config.options);
    const diagnostics = [...config.errors, ...program.getOptionsDiagnostics()];
    if (diagnostics.length) {
        throw new Error(ts.formatDiagnostics(diagnostics, {
            getCanonicalFileName: fileName => fileName,
            getCurrentDirectory: () => root,
            getNewLine: () => '\n',
        }));
    }

    selfTest(ts);
    const checker = program.getTypeChecker();
    let scanned = 0;
    let violations = 0;
    for (const sourceFile of program.getSourceFiles()) {
        const path = relative(root, sourceFile.fileName).split(sep).join('/');
        if (!path.startsWith('client/assets/scripts/') || !path.endsWith('.ts')
            || sourceFile.isDeclarationFile || path.endsWith('.generated.ts')) {
            continue;
        }
        scanned++;
        for (const finding of scanFile(ts, checker, sourceFile)) {
            const { line, column, kind, type, expression } = finding;
            console.error(`${path}:${line}:${column} ${kind} ${type} (${expression})`);
            violations++;
        }
    }
    assert.ok(scanned > 0, 'client/assets/scripts/ 下没有纳入 TypeScript 工程的运行时脚本。');
    console.log(`TypeScript ${ts.version} 扫描 ${scanned} 个文件，发现 ${violations} 处非数组展开或解构。`);
    process.exitCode = violations ? 1 : 0;
}

try {
    main(loadTypeScript());
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
