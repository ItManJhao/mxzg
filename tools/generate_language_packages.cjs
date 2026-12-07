/**
 * 按项目语种清单生成最小首屏文本和完整语种 ZIP。回退词条在打包时选择，
 * 同一客户端只加载当前语种，不需要下载兜底语言的文件。
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { zipSync, unzipSync } = require('../client/node_modules/fflate');

const FORMAT = 1;
const ZIP_TIME = new Date(2000, 0, 1, 0, 0, 0);
const BOOT_LIMIT = 30 * 1024;
const SOURCE_TABLES = new Set(['language.json', 'loadingtips.json']);
const SOURCE_DIR = 'config/i18n';
const MANIFEST = 'lang-manifest.json';

const json = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
const bytesOf = value => Buffer.from(JSON.stringify(value), 'utf8');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** 用于源表扫描和产物登记，两种语种产物都独立于共享配置包。 */
function languageArtifact(file) {
    return file === MANIFEST || /^lang-boot-[A-Za-z0-9-]+\.json$/.test(file) || /^lang-[A-Za-z0-9-]+\.bin$/.test(file);
}

function localizationEnabled(projectRoot) {
    return fs.existsSync(path.join(projectRoot, SOURCE_DIR, 'locales.json'));
}

/** 在相同参数位置比较占位符。翻译允许把 %s 改成 [1] 等显式位置。 */
function placeholderSignature(text) {
    let sequential = 0;
    return [...text.matchAll(/%[%sdg]|\[([1-9]\d*)\]/g)]
        .filter(match => match[0] !== '%%')
        .map(match => match[1] === undefined ? ++sequential : Number(match[1]))
        .sort((a, b) => a - b).join(',');
}

/** 获取打包输入及内容摘要。构建机可只核对产物，无需在 Creator 进程运行 Python。 */
function inputs(projectRoot, bundleDirectory) {
    const app = path.join(projectRoot, SOURCE_DIR);
    const sourceFiles = {
        workbook: path.join(projectRoot, 'config/gameconfig/language.xlsx'),
        questDaily: path.join(projectRoot, 'config/gameconfig/dailytaskmain.xlsx'),
        questAchievement: path.join(projectRoot, 'config/gameconfig/achievement.xlsx'),
        locales: path.join(app, 'locales.json'),
        strings: path.join(app, 'ui-strings.json'),
        loadingTips: path.join(bundleDirectory, 'loadingtips.json'),
        compiler: __filename,
        exporter: path.join(projectRoot, 'tools/export_gameconfig.py'),
    };
    const byteEntries = Object.entries(sourceFiles).map(([key, file]) => [key, fs.readFileSync(file)]);
    const source = Object.fromEntries(byteEntries.map(([key, bytes]) => [key, sha(sourceFiles[key].endsWith('.xlsx')
        ? bytes : Buffer.from(bytes.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'), 'utf8'))]));
    const sources = Object.fromEntries(byteEntries);
    const config = json(sources.locales);
    const strings = json(sources.strings);
    const tips = json(sources.loadingTips).rows.map(({ idx, tips }) => ({ idx, tips }));
    const types = new Map(json(fs.readFileSync(path.join(bundleDirectory, 'languagetype.json'))).rows
        .map(row => [row.idx, row.lang_key]));
    assert.equal(config.format, FORMAT, '不支持的语种配置版本');
    const tags = config.locales.map(spec => spec.locale);
    assert.equal(new Set(tags).size, tags.length, '语种标签重复');
    assert.equal(new Set(config.locales.map(spec => spec.languageId)).size, tags.length, '角色语言 ID 重复');
    const names = new Set();
    for (const spec of config.locales) {
        assert(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(spec.locale), '非法 BCP-47 语种：' + spec.locale);
        assert.equal(types.get(spec.languageId), spec.column, '工作簿语种列与角色语言 ID 不一致：' + spec.locale);
        for (const alias of [spec.locale, ...spec.aliases]) {
            assert(!names.has(alias.toLowerCase()), '语种别名重叠：' + alias);
            names.add(alias.toLowerCase());
        }
    }
    assert(config.fallback.length && config.fallback.every(locale => tags.includes(locale)), '存在无效语种兜底');
    assert.equal(new Set(tips.map(row => row.idx)).size, tips.length, '启动提示 ID 重复');
    return { config, strings, tips, source };
}

/** 首屏读取启动提示和启动期应用文案，项目公共组件等玩法文案留在登录后语言包。 */
function startupKeys({ config, strings, tips }) {
    const fullOnly = config.fullOnlyAppPrefixes ?? [];
    const appKeys = Object.keys(strings).filter(key => !fullOnly.some(prefix => key.startsWith(prefix)));
    return new Set([...tips.map(row => String(row.tips)), ...appKeys]);
}

/** 打包首屏与全部语言文本，保留工作簿的实际键集合和可审计的回退统计。 */
function buildLanguages(projectRoot, input, crc32) {
    const python = process.env.MXZG_PYTHON || 'python';
    let projection;
    try {
        projection = execFileSync(python, [path.join(projectRoot, 'tools/export_gameconfig.py'), '--language-projection'], {
            cwd: projectRoot,
            maxBuffer: 48 * 1024 * 1024,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' },
        });
    } catch (error) {
        const reason = error.status != null ? `退出码 ${error.status}`
            : `错误码 ${error.code ?? error.signal ?? '未知'}`;
        const detail = error.stderr?.toString('utf8').trim() || error.message;
        throw new Error(`语言包生成失败：Python "${python}"（${reason}）\n${detail}`);
    }
    const sourceRows = json(projection);
    const { config, strings, tips } = input;
    const tags = config.locales.map(spec => spec.locale);
    const keys = new Set(sourceRows.map(row => String(row[0])));
    assert.equal(keys.size, sourceRows.length, '发布语种工作簿键重复');
    const selected = startupKeys(input);
    assert(tips.every(row => keys.has(String(row.tips))), '启动提示引用缺失的工作簿键');
    const appRows = Object.entries(strings).map(([key, values]) => {
        assert(!keys.has(key), '应用静态文案覆盖工作簿键：' + key);
        assert(Object.keys(values).every(locale => tags.includes(locale)), '出现未登记语言列：' + key);
        return [key, ...tags.map(locale => values[locale] ?? null)];
    });
    const artifacts = new Map();
    const descriptor = (name, version, raw) => ({ path: 'config/' + name.slice(0, name.lastIndexOf('.')),
        version, crc32: crc32(raw), bytes: raw.length });
    const locales = config.locales.map(({ column, ...spec }, index) => {
        const fallback = config.fallback.filter(locale => locale !== spec.locale);
        const fallbackIndexes = fallback.map(locale => tags.indexOf(locale) + 1);
        const fallbackCounts = Object.fromEntries([...fallback, 'key'].map(locale => [locale, 0]));
        let missing = 0;
        let incompatible = 0;
        const rows = [...sourceRows, ...appRows].map(([key, ...values]) => {
            const valueAt = i => values[i - 1] === null ? '' : String(values[i - 1]);
            const baseSlot = config.fallback.map(locale => tags.indexOf(locale) + 1).reverse()
                .find(i => valueAt(i).trim());
            const signature = baseSlot === undefined ? '' : placeholderSignature(valueAt(baseSlot));
            const valid = text => text.trim() && placeholderSignature(text) === signature;
            const own = valueAt(index + 1);
            if (valid(own)) {
                return { key, value: own };
            }
            if (!own.trim()) {
                missing++;
            } else {
                incompatible++;
            }
            const fallbackIndex = fallbackIndexes.find(i => valid(valueAt(i)));
            if (fallbackIndex !== undefined) {
                fallbackCounts[tags[fallbackIndex - 1]]++;
                return { key, value: valueAt(fallbackIndex) };
            }
            fallbackCounts.key++;
            return { key, value: String(key) };
        });
        const content = bytesOf({ rows });
        const version = 'i18n-v1:' + sha(content);
        const fullName = 'lang-' + spec.locale + '.bin';
        const fullBytes = Buffer.from(zipSync({
            'manifest.json': [bytesOf({ format: FORMAT, locale: spec.locale, version,
                file: { name: 'messages.json', crc32: crc32(content), bytes: content.length } }), { mtime: ZIP_TIME }],
            'messages.json': [content, { mtime: ZIP_TIME }],
        }, { level: 9 }));
        const bootName = 'lang-boot-' + spec.locale + '.json';
        const bootData = { format: FORMAT, locale: spec.locale,
            rows: rows.filter(row => selected.has(String(row.key))), loadingTips: tips };
        const bootVersion = 'i18n-v1:' + sha(bytesOf(bootData));
        const bootBytes = bytesOf({
            format: FORMAT,
            locale: spec.locale,
            version: bootVersion,
            rows: bootData.rows,
            loadingTips: bootData.loadingTips,
        });
        assert(bootBytes.length < BOOT_LIMIT, '启动语言包超过 30 KiB：' + spec.locale);
        artifacts.set(fullName, fullBytes);
        artifacts.set(bootName, bootBytes);
        return { ...spec, boot: descriptor(bootName, bootVersion, bootBytes), full: descriptor(fullName, version, fullBytes),
            stats: { missing, incompatible, fallback: fallbackCounts } };
    });
    const manifest = { format: FORMAT, fallback: config.fallback, source: input.source,
        workbookKeys: sourceRows.length, extraKeys: appRows.length, locales };
    artifacts.set(MANIFEST, bytesOf(manifest));
    return { artifacts, manifest };
}

/** 检查发布数据能独立读出，并匹配当前工作簿、清单和各自字节签名。 */
function verifyLanguages(bundleDirectory, input, crc32) {
    const read = file => fs.readFileSync(path.join(bundleDirectory, file));
    const manifest = json(read(MANIFEST));
    const names = [MANIFEST];
    assert.equal(manifest.format, FORMAT, '语言包格式不符');
    assert.deepEqual(manifest.source, input.source, '语言分包来源有变化，请用 --write 重新生成');
    assert.deepEqual(manifest.fallback, input.config.fallback, '语言分包回退链有变化');
    assert.equal(manifest.extraKeys, Object.keys(input.strings).length, '语言分包缺少应用文案');
    assert.equal(manifest.locales.length, input.config.locales.length, '语种包数量不符');
    assert(manifest.workbookKeys > 0, '语言分包没有工作簿键');
    for (const [index, spec] of manifest.locales.entries()) {
        const { column, ...expected } = input.config.locales[index];
        const { boot, full, stats, ...actual } = spec;
        assert.deepEqual(actual, expected, '语种清单被替换');
        const bootName = 'lang-boot-' + spec.locale + '.json';
        const fullName = 'lang-' + spec.locale + '.bin';
        const bootBytes = read(bootName);
        const fullBytes = read(fullName);
        for (const [asset, bytes, name] of [[boot, bootBytes, bootName], [full, fullBytes, fullName]]) {
            assert.equal(asset.path, 'config/' + name.slice(0, name.lastIndexOf('.')));
            assert.equal(asset.bytes, bytes.length, '语种资产字节数不符：' + name);
            assert.equal(asset.crc32, crc32(bytes), '语种资产 CRC 不符：' + name);
        }
        assert(bootBytes.length < BOOT_LIMIT, '启动语言包超过 30 KiB：' + spec.locale);
        const data = json(bootBytes);
        const bootData = { format: data.format, locale: data.locale, rows: data.rows, loadingTips: data.loadingTips };
        assert.equal(bootData.format, FORMAT);
        assert.equal(bootData.locale, spec.locale);
        assert.equal(boot.version, 'i18n-v1:' + sha(bytesOf(bootData)));
        assert.equal(data.version, boot.version);
        assert.deepEqual(bootData.loadingTips, input.tips, '启动提示清单不符');
        const layers = unzipSync(fullBytes);
        assert.deepEqual(Object.keys(layers).sort(), ['manifest.json', 'messages.json']);
        const content = Buffer.from(layers['messages.json']);
        const archive = json(Buffer.from(layers['manifest.json']));
        assert.deepEqual(archive, { format: FORMAT, locale: spec.locale, version: 'i18n-v1:' + sha(content),
            file: { name: 'messages.json', crc32: crc32(content), bytes: content.length } });
        assert.equal(full.version, archive.version, '完整语种内容版本不符');
        const { rows } = json(content);
        assert.equal(rows.length, manifest.workbookKeys + manifest.extraKeys, '完整语种缺少文案');
        const lookup = new Map(rows.map(row => [String(row.key), row.value]));
        assert.equal(lookup.size, rows.length, '完整语种存在重复键');
        const expectedBootKeys = startupKeys(input);
        assert.deepEqual(new Set(bootData.rows.map(row => String(row.key))), expectedBootKeys, '启动语种文案范围不符');
        assert.equal(bootData.rows.length, expectedBootKeys.size, '启动语种存在重复键');
        for (const row of bootData.rows) {
            assert.equal(row.value, lookup.get(String(row.key)), '首屏和完整语言包文本不一致');
        }
        assert.equal(stats.missing + stats.incompatible, Object.values(stats.fallback).reduce((a, b) => a + b, 0));
        names.push(bootName, fullName);
    }
    assert.deepEqual(fs.readdirSync(bundleDirectory).filter(languageArtifact).sort(), names.sort(),
        '存在未登记或缺失的语种产物');
    return { manifest, names };
}

/** 复用已通过验证的产物，写入模式仅在缺失或失效时重读工作簿。 */
function generateLanguagePackages({ projectRoot, bundleDirectory, check, crc32, writeChanged, writeMeta }) {
    if (!localizationEnabled(projectRoot)) {
        return undefined;
    }
    const input = inputs(projectRoot, bundleDirectory);
    const changed = [];
    let verified;
    if (!check) {
        try {
            verified = verifyLanguages(bundleDirectory, input, crc32);
        } catch {
            const built = buildLanguages(projectRoot, input, crc32);
            for (const [name, bytes] of built.artifacts) {
                const file = path.join(bundleDirectory, name);
                if (writeChanged(file, bytes)) {
                    changed.push(file);
                }
            }
        }
    }
    const { manifest, names } = verified ?? verifyLanguages(bundleDirectory, input, crc32);
    for (const name of names) {
        const file = path.join(bundleDirectory, name);
        if (writeMeta(file, check)) changed.push(file + '.meta');
    }
    return { manifest, changed };
}

module.exports = { SOURCE_TABLES, languageArtifact, localizationEnabled, placeholderSignature, generateLanguagePackages };
