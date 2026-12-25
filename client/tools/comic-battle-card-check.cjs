/** 漫画卡槽专项。读生产 Prefab，替换渲染器和角色时钟，实跑卡面选择、动作、死亡与助战复用。 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { transformSync } = require(process.env.MXZG_ESBUILD_MODULE || "esbuild");
const ui = "client/assets/scripts/features/battle/ui/";
const battle = "client/assets/bundles/module/battle/";
const json = path => JSON.parse(fs.readFileSync(path, "utf8"));
const data = json(battle + "prefabs/ComicBattleCardSlot.prefab");
const component = (node, type) => node._components.map(c => data[c.__id__]).find(c => c.__type__ === type);
const at = name => data.find(c => c.__type__ === "cc.Node" && c._name === name);
const transform = name => component(at(name), "cc.UITransform");
const bounds = name => [transform(name)._contentSize.width, transform(name)._contentSize.height];
assert.deepEqual(bounds("ComicBattleCardSlot"), [226, 248]);
assert.deepEqual(bounds("Role_Breakout_BottomClip"), [900, 900]);
assert.equal(transform("Role_Breakout_BottomClip")._anchorPoint.y, 0);
assert.equal(at("Role_Breakout_BottomClip")._lpos.y, -124);
assert.equal(component(at("Role_Breakout_BottomClip"), "cc.Mask")._type, 0);
assert.equal(component(at("Slot_Mask_Group"), "cc.Mask")._type, 2);
assert.deepEqual(bounds("Faction_Icon"), [44, 44]);
assert.deepEqual(bounds("Buff_Grid_Layout"), [124, 60]);
for (let i = 0; i < 8; i++) {
    const name = "Buff_" + (i + 1);
    assert.deepEqual(bounds(name), [28, 28]);
    assert.deepEqual([at(name)._lpos.x, at(name)._lpos.y], [-14 - 32 * (i % 4), 14 + 32 * Math.floor(i / 4)]);
}
const skin = data[1]._components.map(c => data[c.__id__]).find(c => c.allies);
const names = new Map(fs.readdirSync(battle + "ui/comic").filter(n => n.endsWith(".png")).map(name =>
    [json(battle + "ui/comic/" + name + ".meta").subMetas.f9941.uuid, name.slice(0, -4)]));
assert(![...names.values()].some(name => /_(title|label)$/.test(name)));
const frames = {};
for (const [key, value] of Object.entries(skin)) {
    if (Array.isArray(value)) {
        frames[key] = value.map(item => names.get(item.__uuid__));
        assert(frames[key].every(Boolean), "卡面绑定缺失 " + key);
    }
}
assert.equal(new Set(Object.values(frames).flat()).size, 38);

// 只替换 Creator 属性与渲染器，状态机和动作全部来自生产脚本。
class Color { constructor(r, g, b, a = 255) { Object.assign(this, { r, g, b, a }); } }
class Graphics {
    clear() { this.points = []; }
    moveTo(x, y) { this.points = [[x, y]]; }
    lineTo(x, y) { this.points.push([x, y]); }
    close() {} fill() {} stroke() {} circle() {} roundRect() {}
}
class Node {
    constructor(record) {
        if (typeof record === "string") {
            record = { _name: record, _children: [], _components: [], _active: true, _lpos: { x: 0, y: 0, z: 0 } };
        }
        this.name = record._name;
        this.active = record._active;
        this.position = record._lpos;
        this.scale = record._lscale;
        this.children = record._children.map(ref => new Node(data[ref.__id__]));
        this.children.forEach(child => { child.parent = this; });
        this.components = {};
        for (const ref of record._components) {
            const value = data[ref.__id__];
            const type = value.__type__.replace(/^cc\./, "");
            this.components[type] = Object.assign(type === "Graphics" ? new Graphics() : {}, {
                node: this, opacity: value._opacity, outlineWidth: value._outlineWidth, setContentSize(w, h) { this.width = w; this.height = h; },
            });
        }
    }
    getChildByName(name) { return this.children.find(c => c.name === name); }
    getComponent(ctor) { return this.components[ctor.name]; }
    getComponentsInChildren(ctor) { return [this.getComponent(ctor), ...this.children.flatMap(c => c.getComponentsInChildren(ctor))].filter(Boolean); }
    setPosition(x, y, z = 0) { this.position = { x, y, z }; }
    setScale(x, y, z = 1) { this.scale = { x, y, z }; }
    setSiblingIndex(index) {
        const list = this.parent.children;
        list.splice(list.indexOf(this), 1);
        list.splice(index < 0 ? list.length : index, 0, this);
    }
    setParent(to) {
        if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
        this.parent = to;
        to.children.push(this);
    }
}
const cc = { Node, Graphics, Color, Label: class Label {}, Sprite: class Sprite {}, SpriteFrame: class SpriteFrame {},
    UITransform: class UITransform {}, UIOpacity: class UIOpacity {}, Component: class Component {},
    _decorator: { ccclass: () => ctor => ctor, property: () => () => {} } };
cc.Label.CacheMode = { CHAR: 2 };
let actor;
class ComicRoleActor {
    constructor(host, unit, order) { actor = this; this.elapsed = 0; this.order = order; }
    update(seconds) { this.elapsed += seconds; }
    setSpeed(speed) { this.speed = speed; }
    setDamaged() { this.damaged = true; }
    setGrayscale(value) { this.gray = value; }
    play(name) { this.action = name; }
    dispose() { this.disposed = true; }
}
const mocks = { cc, ComicRoleActor: { ComicRoleActor },
    ProjectConfigStore: { ProjectConfigStore: { instance: {
        getConfig: (_, id) => ({ elem: 1, star: id === 2 ? 4 : 5 }), getFileByPath: () => ({ rows: [] }),
    } } }, GlobalConfig: { GlobalConfig: {} }, GlobalRes: { GlobalRes: { setSprite() {} } },
    BattleAttackUtils: { BattleAttackUtils: { buffIconPath: () => null } },
    BattlePresentationUtils: { BattlePresentationUtils: { overheadLevelText: n => "Lv." + n } } };
for (const name of ["ComicBattleCardSkin", "ComicBattleCardSlot"]) {
    const { code } = transformSync(fs.readFileSync(ui + name + ".ts", "utf8"), { loader: "ts", format: "cjs", target: "es2017",
        tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } });
    const module = { exports: {} };
    new Function("require", "module", code)(id => mocks[id.split("/").pop()], module);
    mocks[name] = module.exports;
}
const root = new Node(data[1]);
root.components.ComicBattleCardSkin = Object.assign(new mocks.ComicBattleCardSkin.ComicBattleCardSkin(), { node: root }, frames);
const slot = new mocks.ComicBattleCardSlot.ComicBattleCardSlot(root);
const find = (name, node = root) => node.name === name ? node : node.children.map(child => find(name, child)).find(Boolean);
const image = name => find(name).getComponent(cc.Sprite);
const label = name => find(name).getComponent(cc.Label).string;
const unit = { unitId: 1, faction: 2, level: 73, templateId: 1, maxHp: 100 };
const cell = { unit, row: "Row_1", id: "E_Front_C", x: 0, state: "Occupied" };
const state = { boss: true, pvp: false, hp: 46, maxHp: 100, ready: true, buffs: [] };
slot.render({ ...cell, unit: null, state: "Empty" }, state);
assert(!root.active);
slot.render(cell, state);
assert(root.active);
assert.equal(image("Frame").spriteFrame, "boss_rim");
assert.equal(label("Title"), "BOSS");
assert.equal(image("HP_Fill").fillRange, .46);
assert.equal(label("Label_Level"), "Lv.73");
assert.equal(find("Actor").scale.x, 1.2);
for (const n of [6, 8, 13, 2]) {
    slot.render(cell, { ...state, buffs: Array.from({ length: n }, (_, i) => i + 1) });
    for (let i = 1; i <= 8; i++) {
        assert.equal(find("Buff_" + i).active, i <= (n > 8 ? 7 : n));
    }
    assert.equal(find("Overflow").active, n > 8);
    if (n > 8) assert.equal(label("Overflow"), "+6");
}
slot.setSpeed(2);
slot.cast("skill1", 1);
slot.update(.25);
assert(Math.abs(find("Actor").scale.x - 1.35) < 1e-6);
slot.update(.70);
assert(Math.abs(find("Actor").scale.x - 1.38) < 1e-6);
slot.update(1.01);
assert.equal(find("Actor").scale.x, 1.2);
slot.hit();
assert.equal(actor.speed, 0);
slot.update(.06);
assert.equal(actor.speed, 2);
slot.update(.18);
assert.equal(find("Living_Card").position.x, 0);
slot.render(cell, { ...state, damaged: true });
assert(actor.damaged);
slot.render({ ...cell, state: "Defeated" }, state);
slot.update(.15);
assert(actor.gray);
slot.update(.35);
assert(find("Defeated_Frame").active && !find("Living_Card").active);
assert.equal(find("Defeated_Frame").getComponent(cc.UIOpacity).opacity, 64);
const old = actor;
slot.render({ ...cell, unit: { ...unit, unitId: 19 } }, { ...state, pvp: true });
assert(old.disposed && !actor.damaged && find("Living_Card").active);
assert.equal(image("Frame").spriteFrame, "g_center_rim");
assert.equal(image("Card_BG").spriteFrame, "a_center_fill");
assert.equal(image("Status_Bar_BG").spriteFrame, "boss_strip");
assert.equal(image("Faction_Icon").spriteFrame, "fire");
assert(!find("Badge_Boss_or_Elite").active);
slot.cast("skill3", 2);
slot.update(.25);
assert.equal(find("Actor").scale.x, 1.12);
assert(find("Card_Sweep_VFX").active);
slot.update(1.3);
assert.equal(find("Actor").scale.x, 1);
assert.equal(find("Actor").parent.name, "Role_Clipped_Layer");
// 逐列核对源图缺少对应斜率时的宝石与裁切，确认受击/阵亡不会污染下一位助战。
for (let row = 0; row < 4; row++) {
    for (const x of [-238, 0, 238]) {
        const boss = row === 0;
        const elite = row === 1;
        const next = { ...cell, row: "Row_" + row, x, unit: { ...unit, faction: row < 2 ? 2 : 1, unitId: 400 + row * 1000 + x } };
        const snapshot = { ...state, boss, elite, buffs: [1, 2, 3, 4, 5, 6] };
        slot.render(next, snapshot);
        const [a, b, c, d] = find("Defeated_Frame").getComponent(Graphics).points.map(p => p[0]);
        assert.equal((b - a + c - d) / 2, 226);
        assert.equal(Math.abs(b - a - c + d), x === 0 ? 48 : 24);
        for (const marker of ["Actor", "Jewel", "Label_Level", "Faction_Icon", "Buff_1", "HP_Fill"]) {
            for (let node = find(marker); node; node = node.parent) {
                assert(node.scale.x > 0 && node.scale.y > 0, marker);
            }
        }
        if (boss || elite) {
            assert.equal(label("Title"), boss ? "BOSS" : "ELITE");
            assert.equal(image("Card_BG").spriteFrame, boss ? "boss_fill" : "elite_fill");
            if ((x === 0) !== boss) {
                assert.equal(image("Frame").spriteFrame, x === 0 ? "g_center_rim" : "g_left_rim");
            }
        }
        slot.render({ ...next, state: "Defeated" }, snapshot, true);
        assert(find("Defeated_Frame").active && !find("Living_Card").active);
        slot.render(next, { ...snapshot, damaged: true });
        assert(find("Living_Card").active && actor.damaged && !actor.gray);
    }
}
// 真骨骼绕裁切底边破框，命中时保持固定倍率。立绘仍沿用原来的镜头缓推。
actor.usesSpine = true;
for (const [skill, scale, impact] of [["skill1", 1.35, .933], ["skill3", 1.12, .4]]) {
    slot.cast(skill, 2);
    slot.update(impact);
    const host = find("Actor");
    assert(Math.abs(host.scale.x - scale) < 1e-6);
    assert(Math.abs(host.position.y - 119 * scale) < 1e-6);
    slot.update(2);
    assert.equal(host.position.y, 0);
    assert.equal(host.scale.x, 1);
}
// 由各套边框实际不透明带得到的交集。以单卡本地坐标复核 12 格、双方普通框与金框、跨列特殊框。
const seen = new Set();
let unitId = 5000;
for (let row = 0; row < 4; row++) {
    for (const x of [-238, 0, 238]) {
        for (const kind of ["ally", "gold", "enemy", "boss", "elite"]) {
            const unit = { unitId: ++unitId, faction: kind === "ally" || kind === "gold" ? 1 : 2, templateId: kind === "gold" ? 1 : 2, level: 73 };
            slot.render({ ...cell, unit, row: "Row_" + row, x }, { ...state, boss: kind === "boss", elite: kind === "elite" });
            const tag = [kind, row, x].join("/");
            const frame = image("Frame");
            seen.add(frame.spriteFrame);
            const points = find("Slot_Mask_Group").getComponent(Graphics).points;
            const outer = find("Defeated_Frame").getComponent(Graphics).points;
            assert.equal(points.length, 4, tag);
            const wideTop = row === 1 || row === 3;
            const top = x === 0 ? wideTop : !wideTop;
            const side = x > 0 ? -1 : 1;
            for (const [i, [px, py]] of points.entries()) {
                assert.equal(py, i < 2 ? 119 : -119, tag);
                const wide = i < 2 ? top : !top;
                const left = i === 0 || i === 3;
                const radius = x === 0 ? (wide ? 121 : 93)
                    : left === (x < 0) ? 108 : wide ? 120 : 90;
                assert.equal(px, left ? -radius : radius, tag);
                assert(Math.abs(px) < Math.abs(outer[i][0]) && Math.abs(py) < Math.abs(outer[i][1]), tag);
            }
            // 金框、敌方普通框和精英框的宽端在下。精英素材的竖边在右，翻转时仍须契合。
            const inverted = ["g_center_rim", "g_left_rim", "enemy_back_rim", "enemy_left_rim", "elite_rim"].includes(frame.spriteFrame);
            assert.equal(frame.node.scale.y, (top === inverted ? -1 : 1), tag);
            assert.equal(frame.node.scale.x, frame.spriteFrame === "elite_rim" ? -side : side, tag);
            assert.equal(find("Role_Breakout_BottomClip").position.y, points[2][1], tag);
        }
    }
}
assert.equal(seen.size, 8);
slot.dispose();
assert(actor.disposed);

// 从生产卡槽验证普通层、提层、震动、死亡和换人，反复往返不得累积位移。
const grid = new Node("Grid");
const row = new Node("Row_1");
row.setParent(grid);
const bossRow = new Node("Boss");
bossRow.setParent(grid);
const Card = mocks.ComicBattleCardSlot.ComicBattleCardSlot;
const layers = Card.createLayers(grid);
assert.deepEqual(grid.children.map(n => n.name), ["CardBacks", "Row_1", "CardSurfaces", "CardLevels", "Boss"]);
root.setParent(row);
root.setPosition(238, 139);
const joined = new Card(root, layers, 1);
const regular = { ...state, boss: false, ready: false, pvp: true };
const right = { ...cell, x: 238, y: 139 };
const bg = find("Card_BG"), level = find("Label_Level"), overflow = find("Overflow");
const bottom = find("Bottom_UI_Layer"), rim = find("Slot_Frame_Layer");
const mask = find("Slot_Mask_Group"), breakout = find("Role_Breakout_BottomClip");
joined.render(right, regular);
assert.equal(actor.order, 0);
assert.equal(level.getComponent(cc.Label).cacheMode, 2);
assert.equal(overflow.getComponent(cc.Label).cacheMode, 2);
assert.equal(level.getComponent(cc.Label).spacingX, -3);
const original = { ...level.position };
function shared() {
    assert.equal(bg.parent, layers.backs);
    assert.deepEqual(layers.surfaces.children, [rim, bottom]);
    assert.equal(level.parent, layers.levels);
    assert.deepEqual(level.position, original);
    assert(!breakout.active && !find("Speed_Lines").active && !find("Card_Sweep_VFX").active);
    assert(!overflow.active && !find("Overflow_BG", bottom).active);
}
shared();
for (let i = 0; i < 3; i++) {
    joined.setRaised(true);
    assert.equal(bg.parent, find("Living_Card"));
    assert.equal(bottom.parent, rim.parent);
    assert.equal(level.parent, bottom);
    assert.equal(level.position.x, original.x - 238);
    assert.equal(level.position.y, original.y - 139);
    joined.cast("skill1", i);
    joined.update(.4);
    assert(breakout.active && find("Speed_Lines").active);
    joined.update(2);
    assert.equal(rim.parent, find("Living_Card"));
    joined.setRaised(false);
    shared();
}
joined.hit();
assert.equal(rim.parent, find("Living_Card"));
joined.update(.2);
shared();
joined.die();
assert.equal(bg.parent, find("Living_Card"));
joined.update(.51);
assert(!find("Living_Card").active && layers.levels.children.length === 0);
joined.render({ ...right, unit: { ...unit, unitId: 9 } }, regular);
assert.equal(actor.order, 1);
shared();
joined.render({ ...right, unit: { ...unit, unitId: 100 } }, state);
assert.equal(bg.parent, mask);
assert(breakout.active);
actor.usesSpine = true;
joined.update(.016);
assert.equal(find("Actor").position.y, 119 * 1.2);
joined.render({ ...right, row: "Row_0", unit: { ...unit, templateId: 2, unitId: 101 } }, regular);
assert.equal(actor.order, 2);
joined.cast("skill3", 7);
joined.update(.4);
assert(mask.active && breakout.active && find("Card_Sweep_VFX").active);
joined.update(.2);
assert(!mask.active && breakout.active);
joined.update(2);
assert(mask.active && !breakout.active);
joined.dispose();
assert(Object.values(layers).every(n => n.children.length === 0));
console.log("PASS comic card: static art, normal/boss/PVP, two buff rows, hit stop, breakout, death and reserve");
