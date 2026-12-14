/** 先知树主界面回归。检查旋球与查看分区、四列名册、挂起重开和放弃二次确认。 */
import { strict as assert } from "node:assert";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { ConfirmView } from "../assets/scripts/features/common/ui/ConfirmView";
import { ProphetController } from "../assets/scripts/features/prophet/ProphetController";
import { ProphetModel } from "../assets/scripts/features/prophet/ProphetModel";
import { ProphetTreeView } from "../assets/scripts/features/prophet/ui/ProphetTreeView";
import { ProphetTreeUtils } from "../assets/scripts/features/prophet/utils/ProphetTreeUtils";
import { readFixture } from "./CommonPanelFixture";
import { installUiLocale } from "./LocalizedUiFixture";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

function prefab(): void {
    const base = "client/assets/bundles/module/";
    const rows = readFixture(base + "prophet/prefabs/ProphetTreeView.prefab");
    const at = ref => rows[ref.__id__];
    const view = rows.find(row => row._orbs && row._lenses);
    assert.equal(view._frames.length, 15);
    assert.equal(view._balances.length, 3);
    assert.equal(view._orbs.length, 4);
    view._orbs.forEach((ref, i) => {
        const orb = at(at(ref).node);
        const lens = at(at(view._lenses[i]).node);
        assert.deepEqual(orb._parent, lens._parent);
        assert.notEqual(orb, lens);
        const height = node => at(node._components[0])._contentSize.height;
        assert(orb._lpos.y - height(orb) / 2 >= lens._lpos.y + height(lens) / 2);
    });
    const list = at(view._list);
    assert(list.vertical && !list.horizontal);
    const grid = at(list._content)._components.map(at).find(row => row.cellPrefab);
    assert.equal(grid.columns, 4);
    assert.equal(grid.cellPrefab.__uuid__, readFixture(base + "altar/prefabs/AltarHeroCell.prefab.meta").uuid);
    assert.equal(view._heroes.length, 2);
    assert.equal(view._elements.length, 4);
    assert.equal(at(view._tabs).tabs.length, 2);
}

async function main(): Promise<void> {
    prefab();
    await installUiLocale();
    await ConfigFixtureUtils.installReal();
    const heroes = [10104004, 10204005, 10305006, 10405005, 10505005, 10105010].map((templateId, i) => ({
        id: String(i), templateId, star: [4, 4, 5, 5, 5, 6][i], level: 1, locked: i === 1, deployed: i === 2,
    }));
    HeroRosterModel.instance.replace({ heroes, error: "" } as any);
    const all = ProphetTreeUtils.candidates(0);
    assert.deepEqual(all.map(row => row.hero.id), ["0", "1", "2"]);
    assert.deepEqual(all.map(row => row.blocked), [false, true, true]);
    assert.deepEqual(ProphetTreeUtils.candidates(1).map(row => row.hero.id), ["0"]);

    const view = new ProphetTreeView() as any;
    const button = () => ({ node: { active: false } });
    const tabs = { selectedKey: "summon", select(key: string) { this.selectedKey = key; } };
    const portraits: number[] = [];
    Object.assign(view, { _tabs: tabs, _balances: [], _summon: {}, _swap: {}, _prompt: button(),
        _begin: button(), _quote: {}, _accept: button(), _discard: button(), _marks: [],
        _list: { list: { setData() {} } }, _draw: {}, _drawLabel: {}, _fill: {}, _luck: {}, _glow: {},
        portrait(side: number, id: number) { portraits[side] = id; } });
    const state = { roleId: "one", revision: 1, totalDraws: 30, firstDrawAvailable: false, poolMiss: [0, 0, 0, 30] };
    ProphetModel.instance.replace(state, "one");
    view.render();
    assert.equal(view._luck.string, "30/30");
    assert.equal(view._glow.active, true);
    view.rotate(1);
    view.rotate(2);
    assert.equal(view.pool, 1);
    assert.equal(view._draw.interactable, false);
    view.rotation = 0;
    tabs.select("swap");
    view.selectHero(all[0]);
    assert.equal(view._quote.string, "20 置换");
    assert.equal(ProphetController.instance.busy, false);
    await installUiLocale("ja");
    heroes[2].deployed = false;
    HeroRosterModel.instance.replace({ heroes, error: "" } as any);
    view.selectHero(ProphetTreeUtils.candidates(3)[0]);
    assert.equal(view._quote.string, "100 置換");
    tabs.select("summon");
    const pending = { beginRequestId: "start", sourceInstanceId: "0", sourceTemplateId: 10104004,
        sourceStar: 4, targetTemplateId: 10104005, paidCount: 20 };
    ProphetModel.instance.replace({ ...state, revision: 2, pending }, "one");
    view.render();
    assert.equal(tabs.selectedKey, "swap");
    assert.deepEqual(portraits, [10104004, 10104005]);
    assert(!view._begin.node.active && view._accept.node.active && view._discard.node.active);
    const decisions: unknown[] = [];
    let confirm: () => void;
    GlobalUI.instance.openChild = (async (_owner, ctor, args) => {
        assert.equal(ctor, ConfirmView);
        confirm = (args as any).onConfirm;
    }) as any;
    ProphetController.instance.swapResolve = (request, decision) => !!decisions.push([request, decision]);
    view.discard();
    view.onClose();
    assert.equal(decisions.length, 0);
    assert.equal(ProphetModel.instance.snapshot?.pending, pending);
    confirm!();
    assert.deepEqual(decisions, [["start", "DISCARD"]]);
    console.log("PASS Prophet tree controls, protected roster, guarantee, pending and confirmation");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
