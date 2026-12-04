/**
 * 验收独立语种资产、回退后的占位符契约，并限制显式登记的 V2 新目录硬编码中文。
 * V1 现有脚本和日志不纳入该文案门禁。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('../client/node_modules/@babel/parser');
const { unzipSync } = require('../client/node_modules/fflate');
const { createBundlePaths } = require('./bundle-paths.cjs');
const { buildConfigPackage, crc32 } = require('./generate_config_package.cjs');
const { generateLanguagePackages, placeholderSignature } = require('./generate_language_packages.cjs');

const ROOT = path.resolve(__dirname, '..');
const HANS = /\p{Script=Han}/u;

/** AST 只遍历代码节点，不将注释、诊断日志或中文文件头误判为界面文案。 */
function chineseLiterals(source, file) {
    const tree = parse(source, { sourceType: 'module', plugins: ['typescript', 'decorators-legacy'] });
    const findings = [];
    function nameOf(node) {
        if (node?.type === 'Identifier') return node.name;
        if (node?.type === 'MemberExpression' || node?.type === 'OptionalMemberExpression') {
            return nameOf(node.object) + '.' + nameOf(node.property);
        }
        return '';
    }
    function diagnosticArgument(node) {
        if (node.type === 'StringLiteral') return;
        if (node.type === 'TemplateLiteral') return node.expressions.forEach(visit);
        if (node.type === 'BinaryExpression' && node.operator === '+') {
            diagnosticArgument(node.left);
            diagnosticArgument(node.right);
        } else {
            visit(node);
        }
    }
    function visit(node, parent) {
        if (!node || typeof node.type !== 'string') return;
        if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
            const callee = nameOf(node.callee);
            if (callee.startsWith('GlobalLog.') || callee.startsWith('console.')) return;
        }
        // 只排除直接抛出或交给失败通道的诊断，显示 err.message 的内联文案仍受门禁约束。
        const errorChannel = parent?.type === 'ThrowStatement' || (parent?.type === 'CallExpression'
            && (['reject', 'Promise.reject'].includes(nameOf(parent.callee))
                || (parent.callee.object?.type === 'ThisExpression' && parent.callee.property?.name === 'failOpen')));
        if (errorChannel && node.type === 'NewExpression' && ['Error', 'TypeError', 'RangeError'].includes(nameOf(node.callee))) {
            node.arguments.forEach(diagnosticArgument);
            return;
        }
        const value = node.type === 'TemplateElement' ? node.value.cooked
            : node.type === 'StringLiteral' ? node.value : undefined;
        if (value && HANS.test(value)) {
            findings.push(file + ':' + node.loc.start.line + ' ' + value.slice(0, 44));
        }
        for (const child of Object.values(node)) {
            if (Array.isArray(child)) child.forEach(entry => visit(entry, node));
            else visit(child, node);
        }
    }
    visit(tree.program);
    return findings;
}

/** 扫描受管的新模块路径，源码或路径异常时失败并报告具体文件位置。 */
function checkV2Sources(projectRoot, sourceDirectories, sourceFiles = []) {
    const base = path.join(projectRoot, 'client/assets/scripts');
    function walk(directory) {
        return fs.readdirSync(directory, { withFileTypes: true }).flatMap(info => {
            assert(!info.isSymbolicLink(), 'V2 文案门禁目录包含链接：' + info.name);
            const pathname = path.join(directory, info.name);
            if (info.isDirectory()) return walk(pathname);
            if (!pathname.endsWith('.ts') || pathname.endsWith('.generated.ts') || pathname.endsWith('.d.ts')) return [];
            return chineseLiterals(fs.readFileSync(pathname, 'utf8'), path.relative(projectRoot, pathname));
        });
    }
    const directories = sourceDirectories.flatMap(relative => {
        assert(/^(game|features)\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(relative),
            'V2 文案门禁须登记项目源码相对目录：' + relative);
        return walk(path.join(base, relative));
    });
    const files = sourceFiles.flatMap(relative => {
        assert(/^(kernel|game|features)\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.ts$/.test(relative),
            'V2 文案门禁须登记源码文件相对路径：' + relative);
        const pathname = path.join(base, relative);
        assert(fs.lstatSync(pathname).isFile(), 'V2 文案门禁必须登记真实源码：' + relative);
        return chineseLiterals(fs.readFileSync(pathname, 'utf8'), relative);
    });
    assert.deepEqual([...directories, ...files], [], 'V2 新模块界面文字必须使用语种键');
}

/** 真实产物、语言隔离和文案门禁在同一离线检查中验收。 */
function main() {
    const bundle = createBundlePaths(ROOT).bundleInfo('config');
    const locales = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/i18n/locales.json'), 'utf8'));
    const { manifest } = generateLanguagePackages({
        projectRoot: ROOT, bundleDirectory: bundle.directory, check: true, crc32,
        writeMeta: (file, check) => {
            assert.equal(check, true);
            const meta = JSON.parse(fs.readFileSync(file + '.meta', 'utf8'));
            assert.equal(meta.importer, file.endsWith('.bin') ? 'buffer' : 'json');
            return false;
        },
    });
    const rows = new Map();
    for (const spec of manifest.locales) {
        const archive = unzipSync(fs.readFileSync(path.join(bundle.directory, path.basename(spec.full.path) + '.bin')));
        const full = JSON.parse(Buffer.from(archive['messages.json']).toString('utf8')).rows;
        const boot = JSON.parse(fs.readFileSync(path.join(bundle.directory, path.basename(spec.boot.path) + '.json'), 'utf8'));
        assert(boot.rows.some(row => row.key === 'boot.cityEffects'), '主城特效进度须在启动包内');
        for (const key of ['common.countdown.days', 'commonUi.free', 'showcase.title']) {
            assert(full.some(row => row.key === key) && !boot.rows.some(row => row.key === key),
                '登录后组件文案只在完整语言包：' + key);
        }
        rows.set(spec.locale, full);
    }
    const base = rows.get(manifest.fallback[manifest.fallback.length - 1]);
    const taskTitles = new Map([...rows].map(([locale, entries]) => [locale, new Map(entries
        .filter(row => String(row.key).startsWith('quest.task.')).map(row => [row.key, row.value]))]));
    const titleCount = taskTitles.get('zh-Hans').size;
    if (titleCount) {
        for (const [locale, titles] of taskTitles) {
            assert.equal(titles.size, titleCount, '任务标题缺少对应语种：' + locale);
            assert.equal([...titles.values()].some(text => /\[[12]\]/.test(text)), false, '任务标题保留未展开占位符');
        }
        assert.notEqual(taskTitles.get('en').get('quest.task.1'), taskTitles.get('zh-Hans').get('quest.task.1'));
    }
    for (const [locale, translation] of rows) {
        translation.forEach((row, index) => {
            assert.equal(row.key, base[index].key, '完整语种键错位：' + locale + '/' + row.key);
            assert.equal(placeholderSignature(row.value), placeholderSignature(base[index].value),
                '占位符契约不符：' + locale + '/' + row.key);
        });
    }
    const common = buildConfigPackage(ROOT);
    const baseArchive = unzipSync(common.bytes);
    for (const legacy of ['language.json', 'loadingtips.json']) {
        assert(!baseArchive[legacy], '共享包不应携带语种源表');
        const entry = common.entries.find(item => item.file === legacy);
        assert(common.excluded.includes(entry.uuid), '语种源表须从 Creator Bundle 排除：' + legacy);
    }
    assert.deepEqual(chineseLiterals('// 中文注释\nGlobalLog.shared.classified("APP", "warn", "测试日志");\n'
        + 'const label = t("ui.action");', 'safe.ts'), []);
    assert.deepEqual(chineseLiterals('const title = "直接标题"; const tag = `中文${user}`;', 'reject.ts'),
        ['reject.ts:1 直接标题', 'reject.ts:1 中文']);
    assert.deepEqual(chineseLiterals('throw new Error(`缺少绑定 ${node.name}`);', 'debug.ts'), []);
    assert.deepEqual(chineseLiterals('throw new Error(toast("提示"));', 'visible.ts'), ['visible.ts:1 提示']);
    assert.deepEqual(chineseLiterals('label.string = new Error("错误提示").message;', 'visible.ts'), ['visible.ts:1 错误提示']);
    checkV2Sources(ROOT, locales.v2SourceDirectories, locales.v2SourceFiles);
    console.log('多语言门禁通过：' + manifest.locales.length + ' 语种，' + manifest.workbookKeys
        + ' 工作簿键，' + manifest.extraKeys + ' 应用键，' + locales.v2SourceDirectories.length + ' 个 V2 目录，'
        + locales.v2SourceFiles.length + ' 个 V2 文件。');
}

if (require.main === module) main();
module.exports = { chineseLiterals, checkV2Sources };
