/** 检查排行榜 Prefab 中的动态文本区域与头像、点赞和分数列之间的间距。 */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const SHRINK = 2;

function readPrefab(name) {
    const path = join(__dirname, "../assets/bundles/module/ranking/prefabs", `${name}.prefab`);
    return JSON.parse(readFileSync(path, "utf8"));
}

function child(prefab, parent, name) {
    const node = parent._children.map(ref => prefab[ref.__id__]).find(entry => entry._name === name);
    assert(node, `${parent._name} 未找到 ${name}`);
    return node;
}

function component(prefab, node, type) {
    const result = node._components.map(ref => prefab[ref.__id__]).find(entry => entry.__type__ === type);
    assert(result, `${node._name} 未绑定 ${type}`);
    return result;
}

function bounds(prefab, node) {
    const { _anchorPoint: anchor, _contentSize: size } = component(prefab, node, "cc.UITransform");
    const left = node._lpos.x - size.width * anchor.x;
    const bottom = node._lpos.y - size.height * anchor.y;
    return { left, right: left + size.width, bottom, top: bottom + size.height };
}

function leftAlignedText(prefab, parent, name) {
    const node = child(prefab, parent, name);
    const label = component(prefab, node, "cc.Label");
    assert.equal(label._horizontalAlign, 0, `${name} 必须左对齐`);
    assert.equal(label._overflow, SHRINK, `${name} 的长文本必须缩放`);
    assert.equal(label._enableWrapText, false, `${name} 必须保持单行`);
    return bounds(prefab, node);
}

function verifyBoard() {
    const prefab = readPrefab("RankingBoardCell");
    const card = prefab[1];
    const cardBounds = bounds(prefab, card);
    const badge = bounds(prefab, child(prefab, card, "CrossFirstBadge"));
    const portrait = bounds(prefab, child(prefab, card, "PortraitBorder"));
    const like = bounds(prefab, child(prefab, card, "LikeButton"));
    assert(cardBounds.left <= badge.left && badge.right < portrait.left);
    const names = ["LeaderNameLabel", "ServerLabel", "ScoreLabel", "CrossScoreLabel"];
    const [leader, server, score, crossScore] = names.map(name => {
        const label = leftAlignedText(prefab, card, name);
        assert(label.left >= portrait.right + 6, `${name} 必须避开头像边框`);
        assert(label.right <= like.left - 5, `${name} 必须避开点赞入口`);
        assert(label.bottom >= cardBounds.bottom && label.top <= cardBounds.top);
        return label;
    });
    assert([server, score, crossScore].every(label => label.left === leader.left));
    assert(leader.bottom >= server.top && server.bottom >= crossScore.top && leader.bottom >= score.top);
}

function verifyEntry(prefab, row) {
    const portrait = bounds(prefab, child(prefab, row, "PortraitBorder"));
    const score = bounds(prefab, child(prefab, row, "ScoreLabel"));
    for (const name of ["NameLabel", "SubtitleLabel"]) {
        const label = leftAlignedText(prefab, row, name);
        assert(label.left >= portrait.right + 6, `${row._name} 的 ${name} 必须避开头像边框`);
        assert(label.right <= score.left - 6, `${row._name} 的 ${name} 必须避开分数列`);
    }
}

verifyBoard();
const entry = readPrefab("RankingEntryCell");
verifyEntry(entry, entry[1]);
const detail = readPrefab("RankingDetailView");
const panel = child(detail, detail[1], "Panel");
const own = child(detail, panel, "OwnRankRow");
verifyEntry(detail, own);
const ribbon = bounds(detail, child(detail, panel, "OwnRankRibbon"));
const name = bounds(detail, child(detail, own, "NameLabel"));
const server = bounds(detail, child(detail, own, "ServerTag"));
const subtitle = bounds(detail, child(detail, own, "SubtitleLabel"));
assert(own._lpos.y + name.top + 3 <= ribbon.bottom, "本人排名丝带不得遮挡昵称");
assert(name.bottom >= server.top && server.bottom >= subtitle.top, "本人跨服信息不得与昵称或等级重叠");
assert(own._lpos.y + subtitle.bottom >= bounds(detail, own).bottom, "本人等级必须留在底框内");
console.log("ranking layout: board text, detail entries and own rank row passed");
