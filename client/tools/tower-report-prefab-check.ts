/** 从真实嵌套实例核验塔战报的母版换皮、双槽可视区、行绑定与操作留白。 */
import { strict as assert } from "node:assert";
import { readFixture } from "./CommonPanelFixture";

const base = "client/assets/bundles/module/tower/prefabs/";
const report = readFixture(base + "TowerReportView.prefab");
const cell = readFixture(base + "TowerReportCell.prefab");
const detail = readFixture(base + "TowerFloorDetailView.prefab");
type Ref = { __id__: number };

function component(rows: any[], node: any, type: string) {
    return node._components.map((ref: Ref) => rows[ref.__id__]).find((entry: any) => entry.__type__ === type);
}

function size(rows: any[], node: any) {
    return component(rows, node, "cc.UITransform")._contentSize;
}

/** 按挂载关系检查按钮文案和背景的独立尺寸，防止中文正常但日语被截断。 */
function checkCaption(rows: any[], button: Ref, key: string) {
    const target = rows[rows[button.__id__].node.__id__];
    const text = rows.find(entry => entry.langKey === key);
    const caption = rows[text.node.__id__];
    assert.equal(rows[caption._parent.__id__], target);
    const bounds = size(rows, caption);
    assert(text.shrink && bounds.width > 0 && bounds.height > 0);
    assert(size(rows, target).width - bounds.width >= 28);
}

const view = report.find((entry: any) => entry.reports && entry.battleHost);
const panel = report[report[view.panel.__id__].node.__id__];
const shell = report[panel._prefab.__id__];
assert.equal(shell.asset.__uuid__, readFixture("client/assets/bundles/module/common/prefabs/CommonPanel2.prefab.meta").uuid);
const overrides = report[shell.instance.__id__].propertyOverrides.map((ref: Ref) => report[ref.__id__]);
assert(overrides.every((entry: any) => ["_contentSize", "langKey", "_active"].includes(entry.propertyPath.join("."))));
assert.equal(report[report[view.closeButton.__id__].node.__id__]._name, "CloseButton");
assert.equal(report.find((entry: any) => entry._name === "RulesButton")._active, false);
const title = report.find((entry: any) => entry.langKey === "tower.reportTitle");
assert.equal(report[title.node.__id__]._name, "TitleLabel");
const scroll = report[view.reports.__id__];
const port = report[scroll.node.__id__];
const empty = report[report[view.emptyLabel.__id__].node.__id__];
assert.equal(report[port._parent.__id__]._name, "ContentSlot");
assert.equal(empty._parent.__id__, port._parent.__id__);
assert.deepEqual(empty._lpos, port._lpos);
assert(scroll.vertical && !scroll.horizontal && !report[view.battleHost.__id__]._active);
const content = report.find((entry: any) => entry.cellPrefab && entry.node.__id__ === scroll._content.__id__);
assert.equal(content.cellPrefab.__uuid__, readFixture(base + "TowerReportCell.prefab.meta").uuid);
const row = cell.find((entry: any) => entry.replayButton);
const bounds = size(cell, cell[row.node.__id__]);
const mask = size(report, report[report[scroll._content.__id__]._parent.__id__]);
assert(content.paddingTop + 2 * bounds.height + content.spacingY + content.paddingBottom <= mask.height);
assert(content.paddingLeft + bounds.width + content.paddingRight <= mask.width);
for (const fields of [row.heroIcons, row.heroLevels, row.heroStars]) {
    assert.equal(new Set(fields.map((ref: Ref) => ref.__id__)).size, 6);
}
assert.notEqual(row.lowestRibbon.__id__, row.selfRibbon.__id__);
checkCaption(cell, row.replayButton, "tower.reportReplay");
const floor = detail.find((entry: any) => entry.reportButton);
checkCaption(detail, floor.reportButton, "tower.reportButton");
for (const [index, ref] of floor.enemyIcons.entries()) {
    const icon = detail[detail[ref.__id__].node.__id__];
    const label = detail[detail[floor.enemyLabels[index].__id__].node.__id__];
    const iconBottom = icon._lpos.y - size(detail, icon).height / 2;
    assert(iconBottom >= label._lpos.y + size(detail, label).height / 2 + 3, "守军头像与名字至少间隔 3px");
}
console.log("PASS 幻境塔战报原生 CommonPanel2、双槽、阵容绑定与双语按钮留白");
