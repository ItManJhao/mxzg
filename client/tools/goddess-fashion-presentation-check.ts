/** 女神幻化展示回归。活页跟随当前穿戴，历史页及漫画施法只依赖报名或战报冻结值。 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Button, Graphics, Node, sp, Sprite, UIOpacity } from "cc";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GoddessModel } from "../assets/scripts/features/goddess/GoddessModel";
import { GoddessPresentationUtils as display } from "../assets/scripts/features/goddess/utils/GoddessPresentationUtils";
import { FormationView } from "../assets/scripts/features/hero/ui/FormationView";
import { GuildWarMemberDetailView } from "../assets/scripts/features/guild/ui/GuildWarMemberDetailView";
import { GuildWarModel } from "../assets/scripts/features/guild/GuildWarModel";
import { RolePortraitUtils } from "../assets/scripts/features/account/utils/RolePortraitUtils";
import { ComicBattleStage } from "../assets/scripts/features/battle/ui/ComicBattleStage";
import { ComicBattleEffects } from "../assets/scripts/features/battle/ui/ComicBattleEffects";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { ComicBattleTimelineUtils } from "../assets/scripts/features/battle/utils/ComicBattleTimelineUtils";
import { BattleReplayUtils } from "../assets/scripts/features/battle/utils/BattleReplayUtils";
import type { ParsedBattleReplayData } from "../assets/scripts/features/battle/data/BattleUtilityData";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";

const sprite = (name: string) => new Node(name).addComponent(Sprite);
const goddess = { type: 10201, skin: 3, level: 1, skillLevel: 1, skillId: 200020001, breakLevel: 2 };
const unit = (faction: number, fashionId?: number) => ({
    unitId: 18 + faction, faction, goddess: { ...goddess, fashionId }, initialEnergy: 0, finalEnergy: 0,
});
const images = new Map<Node, { path: unknown; valid: () => boolean }>();

/** 同一女神换装、卸下与阵位清空，旧头像异步回调均须失效。 */
function formation(): void {
    const view = new FormationView() as any;
    const button = new Node("Slot").addComponent(Button);
    Object.assign(view, { closed: false, goddessButton: button, goddessPlus: new Node("Plus"),
        goddessBacking: new Node("Underlay"), args: { formation: { readGoddessId: () => goddess.type } },
        editable: () => true, selectedGoddess: goddess.type });
    const wear = (equippedFashionId?: number) => {
        GoddessModel.instance.update({ goddesses: [goddess], equippedFashionId, version: 1, vipLevel: 13 } as any);
        view.paintGoddess();
        return images.get(button.node)!;
    };
    const first = wear(10601);
    assert.equal(first.path, "goddess/ui/fashion-10601");
    const second = wear(10701);
    assert(!first.valid());
    assert.equal(second.path, "goddess/ui/fashion-10701");
    assert.equal(wear().path, "icons/hero/hero-icon_10203");
    assert(!second.valid());
    view.selectedGoddess = 0;
    assert.equal(wear(10801).path, "hero/ui/hero-info_btn-add");
    assert(view.goddessPlus.active);
}

/** 当前穿着 10801 不应改变旧报名的 10601 或没有幻化字段时的突破档。 */
function member(): void {
    const portrait = sprite("Goddess");
    const view = new GuildWarMemberDetailView() as any;
    Object.assign(view, { opened: true, args: { roleId: "1" }, details: new Node(), status: { node: new Node() },
        road: {}, power: {}, guild: {}, nickname: {}, level: {}, slots: [], matrix: sprite("Matrix"),
        goddessSlot: new Node(), goddessCaption: {}, goddessPortrait: portrait });
    const previous = GuildWarModel.instance.memberDetail;
    const face = RolePortraitUtils.paint;
    const name = display.displayName;
    try {
        RolePortraitUtils.paint = () => {};
        display.displayName = () => "G";
        for (const frozen of [{ ...goddess, fashionId: 10601 }, goddess]) {
            GuildWarModel.instance.memberDetail = () => ({ goddess: frozen, heroes: [], road: 1, power: 1 } as any);
            view.render();
            assert.equal(images.get(portrait.node)?.path,
                frozen === goddess ? "icons/hero/hero-icon_10203" : "goddess/ui/fashion-10601");
        }
    } finally {
        GuildWarModel.instance.memberDetail = previous;
        RolePortraitUtils.paint = face;
        display.displayName = name;
    }
}

/** 真实漫画框架的战报绑定和退场，替换底层画笔与 Spine 轨道。 */
function battle(): void {
    const field = new Node("Field");
    for (const part of ["Active_Caster_Breakout", "Skill_Name_Banner", "VFX_&_Damage_Top", "Dim_Overlay", "Center_Divider"]) {
        new Node(part).parent = field;
    }
    Object.assign(Graphics.prototype, { moveTo() {}, lineTo() {}, close() {} });
    const dim = field.getChildByName("Dim_Overlay")!;
    Object.assign(dim.addComponent(UIOpacity), { getComponent: dim.getComponent.bind(dim) });
    field.getChildByName("Dim_Overlay")!.addComponent(Graphics);
    field.getChildByName("Center_Divider")!.addComponent(Graphics);
    const stage = new ComicBattleStage() as any;
    stage.field = field;
    stage.effects = new ComicBattleEffects(field, true);
    const show = (scenario: string, goddesses: ReturnType<typeof unit>[]) => {
        const header = new Node("HUD_Top");
        stage.report = { scenario, goddesses, steps: [], units: [] };
        stage.goddessBadges(header);
        return header;
    };
    const arena = show("arena:1", [unit(1, 10601), unit(2, 10801)]);
    const path = (header: Node, side: string) => images.get(header.getChildByPath(side + "GoddessBadge/Portrait")!)?.path;
    assert.equal(path(arena, "Ally"), "goddess/ui/fashion-10601");
    assert.equal(path(arena, "Enemy"), "goddess/ui/fashion-10801");
    assert.equal(show("chapter:lineup:1", []).children.length, 0);
    assert.equal(show("arena:2", [unit(1)]).children.length, 0);
    assert.equal(path(show("chapter:lineup:1", [unit(1, 10701)]), "Ally"), "goddess/ui/fashion-10701");
    assert.equal(path(arena, "Ally"), "goddess/ui/fashion-10601");
    assert.equal(ComicBattleTimelineUtils.plan(stage.report).casts.size, 0);
    const mounts: string[] = [];
    const previous = BattleSpineService.instance.mountNamedSpine;
    const ready = BattleSpineService.instance.runtimeReady;
    const load = ResourceAssetsUtils.loadForNode;
    const prefetched: string[] = [];
    try {
        BattleSpineService.instance.runtimeReady = () => true;
        ResourceAssetsUtils.loadForNode = (_node, path) => { prefetched.push(path); };
        BattleSpineService.instance.mountNamedSpine = (host, stem, clip, play) => {
            mounts.push(stem + "/" + clip);
            host.addComponent(sp.Skeleton).updateAnimation = () => {};
            play?.onReady?.();
        };
        for (const id of [10701, undefined]) {
            assert.equal(show("guild-war:1", [unit(1, id)]).children.length, 0);
            stage.report.steps = ["goddess-energy", "skill.begin", "skill.end"].map(kind =>
                ({ kind, goddessEnergy: 0, sourceId: 19, targetId: 19, configId: goddess.skillId }));
            const plan = ComicBattleTimelineUtils.plan(stage.report);
            assert.deepEqual(plan.times, [0, 0, 1400]);
            assert.equal(plan.casts.get(1)?.action, "goddess");
            stage.plan = plan;
            stage.warmGoddessCasts();
            assert.deepEqual(prefetched.splice(0), ["spine/jiban", "spine/" + (id ?? 10203)]);
            stage.cast(plan.casts.get(1), true);
            stage.effects.update(800, 200);
            const node = field.getChildByPath("Active_Caster_Breakout/GoddessCastEffect/GoddessCastActor")!;
            assert(node?.isValid);
            assert.deepEqual(mounts.splice(0), ["jiban/stand", (id ?? 10203) + "/stand"]);
            stage.effects.update(1400, 600);
            assert(!node.isValid);
        }
    } finally {
        BattleSpineService.instance.runtimeReady = () => true;
        ResourceAssetsUtils.loadForNode = (_node, path) => { prefetched.push(path); };
        BattleSpineService.instance.mountNamedSpine = previous;
        BattleSpineService.instance.runtimeReady = ready;
        ResourceAssetsUtils.loadForNode = load;
    }
}

/** 同一套可选 Java 样本验证各场景是否真实出手，静态快照不可伪造施法。 */
function samples(dir: string): void {
    for (const file of readdirSync(dir).filter(name => name.endsWith(".pb"))) {
        const report: ParsedBattleReplayData = BattleReplayUtils.parse(readFileSync(join(dir, file)));
        const plan = ComicBattleTimelineUtils.plan(report);
        const casts = Array.from(plan.casts.values()).filter(cast => cast.action === "goddess");
        assert.equal(casts.length, report.steps.filter(step => step.kind === "goddess-energy" && step.goddessEnergy === 0).length);
        if (!report.scenario.startsWith("guild-war:")) {
            assert.equal(casts.length, 0);
        }
        console.log(file, "goddess casts", casts.map(cast => cast.start));
    }
}

/** 旧兼容预览器的预取与挂载也必须走同一冻结解析，不能读玩家现况。 */
function preview(): void {
    const source = readFileSync("client/assets/scripts/features/battle/ui/BattleReplayPreview.ts", "utf8");
    assert(source.includes("goddessStems.add(GoddessPresentationUtils.frozenStem(source.goddess))"));
    assert(source.includes("const stem = GoddessPresentationUtils.frozenStem(unit.goddess)"));
    assert.doesNotMatch(source, /GoddessModel|equippedFashionId/);
}

/** 实机回归。当前路线须与保存键、幻化头像错开，双侧可同时看全六名常规出战者。 */
function checkLayout(): void {
    const prefab = (key: string) => JSON.parse(readFileSync("client/assets/bundles/module/" + key + ".prefab", "utf8"));
    const bounds = (rows: any[], name: string) => {
        const node = rows.find(row => row.__type__ === "cc.Node" && row._name === name);
        const size = rows[node._components[0].__id__]._contentSize;
        return { x: node._lpos.x, y: node._lpos.y, w: size.width, h: size.height };
    };
    const form = prefab("hero/prefabs/FormationView");
    const caption = bounds(form, "SelectedRoadCaption");
    for (const name of ["GoddessSlotButton", "ChangeRoadButton", "ConfirmButton"]) {
        const key = bounds(form, name);
        assert(Math.abs(caption.x - key.x) * 2 >= caption.w + key.w
            || Math.abs(caption.y - key.y) * 2 >= caption.h + key.h, "路线文字与 " + name + " 重叠");
    }
    const cell = bounds(prefab("guild/prefabs/GuildWarBattleHeroCell"), "GuildWarBattleHeroCell");
    const duel = prefab("guild/prefabs/GuildWarBattleInfoView");
    for (const team of ["Own", "Opponent"]) {
        const list = duel.find((row: any) => {
            if (!row.cellPrefab) {
                return false;
            }
            const view = duel[duel[row.node.__id__]._parent.__id__];
            return duel[view._parent.__id__]._name === team + "HeroesScroll";
        });
        const needed = cell.w * 6 + list.spacingX * 5 + list.paddingLeft + list.paddingRight;
        assert(needed <= bounds(duel, team + "HeroesScroll").w, "第六名英雄被裁切");
    }
}

function verify(): void {
    const previous = GlobalRes.setSprite;
    GlobalRes.setSprite = (node, path, valid = () => true) => { images.set(node!, { path, valid }); };
    try {
        assert.equal(display.skinType(10201, 3), 10203);
        assert.equal(display.skinType(10201, 3, 10701), 10701);
        checkLayout();
        formation();
        member();
        battle();
        preview();
        const dir = process.env.MXZG_GODDESS_FASHION_BATTLES;
        if (dir) {
            samples(dir);
        }
        console.log("PASS goddess fashion live, frozen and comic presentation");
    } finally {
        GlobalRes.setSprite = previous;
    }
}

verify();
