/** 资源范围和动作测试共用 W3 双向路径表。只转换历史证据，运行时不提供旧址回退。 */
const assert = require('node:assert/strict');

const root = 'client/assets/bundles/resources/effects/';
const moves = [
    // 两侧子目录优先于父目录，包含目录本身的 .meta。
    ['skill/hero-skill', 'battle/status/dizzy'],
    ['skill', 'battle/skill'],
    ['skill-effect', 'battle/status'],
    ['hero-beattack', 'battle/hit/hero-beattack'],
    ...['legacy-frozen', 'legacy-stone', 'legacy-spine-pma'].map(name => [name + '.effect', 'shader/' + name + '.effect']),
];

/** 只匹配完整目录段或文件名，身份不明的路径不可静默归入原树。 */
function project(relative, from) {
    for (const move of moves) {
        const prefix = move[from];
        if (relative === prefix || relative === prefix + '.meta' || relative.startsWith(prefix + '/')) {
            return move[1 - from] + relative.slice(prefix.length);
        }
    }
    return null;
}

/** 将历史修复证据中的完整文件地址映射至当前工作树，并拒绝多对一映射。 */
function currentEffectFile(file) {
    assert(file.startsWith(root) && !file.includes('\\') && !file.split('/').includes('..'),
        '历史特效证据路径越界：' + file);
    const relative = file.slice(root.length);
    const current = project(relative, 0);
    assert(current && project(current, 1) === relative, '未登记的历史特效路径：' + file);
    return root + current;
}

/** 真实新址逆投影至原树；W3 新归仓部分单独核对完整摘要。 */
function originalEffectRelative(relative) {
    const previous = project(relative, 1);
    if (previous) assert.equal(project(previous, 0), relative, '特效路径非一对一：' + relative);
    return previous;
}

module.exports = { currentEffectFile, originalEffectRelative };
