/** 生成当前实际Prefab的身份索引与玩法准入；资源按实际路径加载，不生成图片或模块资源清单。 */
const fs = require('fs');
const path = require('path');
const { bundleEntries, resolveAssetPath } = require('./bundle-paths.cjs');
const root = path.resolve(__dirname, '..');
const assets = path.join(root, 'client/assets');
const check = process.argv.includes('--check');
/** 按稳定顺序收集文件；只为Prefab身份校验读取meta，不生成UUID加载回退。 */
function files(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))
        .flatMap(entry => entry.isDirectory() ? files(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
}
/** 检查生成文本内容，兼容Git在Windows检出时转换的换行；正常模式只写内容变化文件。 */
function write(relative, text) {
    const file = path.join(root, relative);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
    const expected = text.replace(/\r\n/g, '\n');
    if (check) {
        if (current !== expected) {
            throw Error('生成结果已过期：' + relative);
        }
    } else if (current !== expected) {
        fs.writeFileSync(file, text);
    }
}
const prefabIds = {};
const sources = bundleEntries();
for (const file of files(assets).filter(file => file.endsWith('.prefab'))) {
    if (!sources.some(source => file.startsWith(source.directory + path.sep))) {
        throw Error('Prefab没有实际Bundle归属：' + file);
    }
    const relative = path.relative(assets, file).split(path.sep).join('/').replace(/\.prefab$/, '');
    prefabIds[relative] = JSON.parse(fs.readFileSync(file + '.meta', 'utf8')).uuid;
}
// UUID 索引随 Prefab 改名重建，其他导出的入口常量由既有文件保留。
const catalogFile = path.join(root, 'client/assets/scripts/game/config/PrefabCatalog.ts');
let catalog = fs.readFileSync(catalogFile, 'utf8');
catalog = catalog.replace(/export const PREFAB_UUID[^=]*=\s*\{[\s\S]*?\n\};/, 'export const PREFAB_UUID: Readonly<Record<string, string>> = ' + JSON.stringify(Object.fromEntries(Object.entries(prefabIds).sort()), null, 2) + ';');
write('client/assets/scripts/game/config/PrefabCatalog.ts', catalog);
console.log("预制体索引验证：" + Object.keys(prefabIds).length + " Prefab；不生成资源名称清单");

// GM 等新增资源登记后同步运行时准入清单；只生成索引，不删除资源。
const prefabPlan = JSON.parse(fs.readFileSync(path.join(root, 'tools/prefab-plan.json'), 'utf8'));
const plannedPaths = [...new Set(prefabPlan.groups.flatMap(group => group.names.map(name => {
    const file = resolveAssetPath(group.directory + '/' + name + '.prefab', { current: true });
    return path.relative(assets, file).split(path.sep).join('/').replace(/\.prefab$/, '');
})))].sort();
write('client/assets/scripts/game/config/PrefabPlanUtils.ts', '/** 由tools/prefab-plan.json和generate_resources.cjs生成的Prefab准入查询，不手工修改。 */\nconst paths = new Set<string>([\n' + plannedPaths.map(value => '    ' + JSON.stringify(value)).join(',\n') + '\n]);\n\n/** 当前阶段允许加载的Prefab地址查询，不表示玩法全部开放。 */\nexport class PrefabPlanUtils {\n    private constructor() { }\n\n    /** 地址存在于当前生成计划时返回true，供统一加载器拒绝退役页面。 */\n    public static prefabInPlan(assetPath: string): boolean {\n        return paths.has(assetPath);\n    }\n}\n');
