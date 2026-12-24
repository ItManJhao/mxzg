/** 漫画角色插槽回归。用可控的实时轨道替身驱动真实 Actor，覆盖事件竞争、延迟加载和静态立绘。 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { assetManager, Node, sp, Sprite, SpriteFrame, UITransform } from "cc";
import { ComicRoleActor } from "../assets/scripts/features/battle/ui/ComicRoleActor";
import type { BattleReplayUnitData } from "../assets/scripts/features/battle/data/BattleUtilityData";
import { HeroPortraitUtils } from "../assets/scripts/features/hero/utils/HeroPortraitUtils";

const unit: BattleReplayUnitData = {
    unitId: 1, faction: 1, templateId: 10105008, level: 70, position: 1, star: 5,
    initialHp: 100, maxHp: 100, finalHp: 22, portraitIconId: 20105008,
};
const flush = () => new Promise<void>(resolve => setImmediate(resolve));
const tracks: Array<{ name: string; loop: boolean; trackTime: number; emit?: Function; end?: Function }> = [];
const calls: string[] = [];
const skins = new Set(["normal", "damaged"]);
const slots = Array.from({ length: 18 }, () => ({ color: { a: 1 } }));
let available = true;
let late: (() => void) | null = null;
let waitForData = false;
const paths: string[] = [];

/** 仅本进程补齐 Creator 的实时轨道能力，记录换肤期间所有可能重置动作的操作。 */
function install(): void {
    Object.assign(sp.Skeleton, { AnimationCacheMode: { REALTIME: 0 } });
    Object.assign(sp.Skeleton.prototype, {
        setAnimationCacheMode(mode: number) { calls.push("cache:" + mode); },
        setSkin(name: string) { assert(skins.has(name)); calls.push(name); },
        setSlotsToSetupPose() {
            calls.push("setup");
            slots.forEach(slot => { slot.color.a = 1; });
        },
        findBone(name: string) {
            calls.push("bone:" + name);
            return name === "anchor_focus" ? { worldX: 35, worldY: 480 } : { worldX: 0, worldY: 0, skeleton: { slots } };
        },
        updateAnimation(dt: number) { calls.push("update:" + dt); },
        findAnimation(name: string) { return name === "attack" ? null : { name }; },
        setAnimation(track: number, name: string, loop: boolean) {
            assert.equal(track, 0);
            calls.push("play:" + name);
            const entry = { name, loop, trackTime: 0 };
            tracks.push(entry);
            return entry;
        },
        setTrackEventListener(track, callback) { track.emit = callback; },
        setTrackCompleteListener(track, callback) { track.end = callback; },
    });
    assetManager.getBundle = (name: string) => ({
        getInfoWithPath(path: string) {
            return name !== "spine" || (available && path === "comic/10105008/role") ? {} : null;
        },
        load(path: string, type: unknown, done: Function) {
            paths.push(name + "/" + path);
            if (type === sp.SkeletonData) {
                const data = Object.assign(new sp.SkeletonData(), {
                    getRuntimeData: () => ({ version: "3.8.99", findSkin: (key: string) => skins.has(key) ? { name: key } : null }),
                });
                if (waitForData) {
                    late = () => done(null, data);
                } else {
                    done(null, data);
                }
            } else {
                done(null, new SpriteFrame());
            }
        },
    });
}

/** 首帧无 default 时仍按 normal 建立基准。战损不重建、不重播，段号与兜底共用一次消费。 */
async function checkRealtime(): Promise<void> {
    const host = new Node("Role");
    const actor = new ComicRoleActor(host, unit);
    await flush();
    const view = host.getChildByName("Role_Spine")!;
    const skeleton = view.getComponent(sp.Skeleton)!;
    assert.equal(skeleton.premultipliedAlpha, false);
    assert.deepEqual(calls, ["cache:0", "normal", "setup", "play:idle", "bone:anchor_focus", "bone:root"]);
    assert.equal(actor.usesSpine, true);
    assert.equal(view.scale.x, 261 / 480);
    assert.equal(tracks[0].loop, true);
    assert.equal(view.position.x, -35 * view.scale.x);
    assert.equal(view.position.y, -480 * view.scale.y);
    const hits: number[] = [];
    const hit = (segment: number) => hits.push(segment);
    actor.play("skill1", "A", hit);
    const entry = tracks.at(-1)!;
    entry.trackTime = 0.91;
    const emit = (name: string, n: number) => entry.emit!(entry, { data: { name }, intValue: n, time: 0.91 });
    emit("start", 1);
    assert.equal(hits.length, 0);
    emit("hit", 1);
    const position = { ...view.position };
    const before = calls.length;
    slots[13].color.a = 0.25;
    slots[16].color.a = 0;
    const opacity = slots.map(slot => slot.color.a);
    actor.setDamaged();
    actor.setDamaged();
    assert.deepEqual(calls.slice(before), ["damaged", "setup"]);
    assert.deepEqual(slots.map(slot => slot.color.a), opacity);
    assert.deepEqual(view.position, position);
    assert.equal(entry.trackTime, 0.91);
    emit("hit", 1);
    actor.update(0.96);
    emit("hit", 2);
    emit("hit", 2);
    assert.deepEqual(hits, [1, 2]);
    entry.end!(entry, 1);
    assert.equal(tracks.at(-1)!.name, "idle");
    actor.play("skill3", "B", hit);
    actor.setSpeed(2);
    actor.update(0.199);
    assert.deepEqual(hits, [1, 2]);
    actor.update(0.001);
    assert.deepEqual(hits, [1, 2], "组件 update 不可抢先消费后续 Spine postUpdate 的 hit");
    const light = tracks.at(-1)!;
    light.trackTime = 0.4;
    light.emit!(light, { data: { name: "hit" }, intValue: 0, time: 0.4 });
    actor.update(0.01);
    emit("hit", 3);
    assert.deepEqual(hits, [1, 2, 1]);
    actor.play("hit", "received");
    const interrupted = tracks.at(-1)!;
    actor.play("hit", "received");
    interrupted.end!(interrupted, 1);
    assert.equal(tracks.at(-1)!.name, "hit");
    assert.equal(tracks.at(-1)!.loop, false);
    actor.play("attack", "optional", hit);
    actor.update(0.16);
    assert.deepEqual(hits, [1, 2, 1, 1]);
    actor.play("skill1", "C", hit);
    actor.dispose();
    actor.update(1);
    assert.equal(hits.length, 4);
    assert.equal(calls.filter(call => call === "bone:anchor_focus").length, 1);
}

/** 同模板 12 格只载入一份骨架。各格分开计时，敌方待机降频不干涉己方和主动动作。 */
async function checkTwelve(): Promise<void> {
    const hosts = Array.from({ length: 12 }, (_, index) => new Node("Slot" + index));
    const before = paths.length;
    const actors = hosts.map((host, index) => new ComicRoleActor(host, {
        ...unit, unitId: index + 1, position: index % 6 + 1, faction: index < 6 ? 1 : 2,
    }));
    actors[9].setDamaged();
    const callStart = calls.length;
    await flush();
    assert.equal(paths.length, before + 1);
    assert.equal(calls.slice(callStart).filter(v => v === "damaged").length, 1);
    const views = hosts.map(host => host.getChildByName("Role_Spine")!.getComponent(sp.Skeleton)!);
    assert.equal(new Set(views).size, 12);
    assert.equal(new Set(views.map(view => view.skeletonData)).size, 1);
    assert(views.slice(0, 6).every(view => !view.paused));
    assert(views.slice(6).every(view => view.paused));
    const baseline = calls.length;
    actors.forEach(actor => actor.update(1 / 60));
    assert.equal(calls.length, baseline);
    actors.forEach(actor => actor.update(1 / 60));
    assert.deepEqual(calls.slice(baseline), Array(6).fill("update:" + 1 / 30));
    const start = calls.length;
    for (let frame = 0; frame < 50; frame++) {
        actors[6].update(1 / 50);
    }
    const updates = calls.slice(start).map(value => Number(value.split(":")[1]));
    assert.equal(updates.length, 30, "50 FPS 下远端仍按 30 Hz 求值");
    assert(Math.abs(updates.reduce((sum, value) => sum + value, 0) - 1) < 1e-6);
    const hits = Array(12).fill(0);
    actors.forEach((actor, index) => {
        actor.play("skill3", "shared-id", () => { hits[index]++; });
        assert.equal(views[index].paused, false);
        actor.setSpeed(2);
        assert.equal(views[index].timeScale, 2);
        actor.update(0.2);
        assert.equal(hits[index], 0);
        tracks.at(-1)!.trackTime = 0.4;
        actor.update(0.01);
    });
    assert.deepEqual(hits, Array(12).fill(1));
    const primary = tracks.at(-1)!;
    actors[11].play("passive", "buff", () => { hits[11]++; });
    assert.equal(tracks.at(-1), primary);
    actors[11].play("passive", "buff", () => { hits[11]++; });
    assert.equal(hits[11], 2);
    actors.forEach(actor => actor.dispose());
    primary.emit!(primary, { data: { name: "hit" }, intValue: 2, time: 0.5 });
    primary.end!(primary, 1);
    assert.equal(tracks.at(-1), primary);
    assert.equal(hits[11], 2);
}

/** 静态卡按秒呼吸，冻结、加速与中途切页遵守同一个战斗时钟。 */
async function checkFallback(): Promise<void> {
    available = false;
    const host = new Node("Role");
    const actor = new ComicRoleActor(host, unit);
    await flush();
    assert(paths.includes("hero/portraits/10105008_01/spriteFrame"));
    assert.equal(actor.usesSpine, false);
    const node = host.getChildByName("Role_Portrait")!;
    const image = node.getComponent(Sprite)!;
    assert(image.spriteFrame);
    assert(node.getComponent(UITransform)!.width > 0);
    actor.update(1.1);
    assert.equal(node.scale.y, 1.02);
    actor.update(1.1);
    assert.equal(node.scale.y, 1);
    const oldColor = image.color;
    actor.setDamaged();
    assert.notDeepEqual(image.color, oldColor);
    actor.setGrayscale(true);
    assert(image.grayscale);
    let hits = 0;
    actor.play("skill1", 1, () => hits++);
    actor.setSpeed(0);
    actor.update(5);
    actor.setSpeed(1);
    actor.update(0.949);
    assert.equal(hits, 0);
    actor.update(0.002);
    actor.update(1);
    assert.equal(hits, 1);
    actor.dispose();
    const monster = new ComicRoleActor(host, { ...unit, templateId: 10101, portraitIconId: 10101 });
    await flush();
    assert(paths.includes("icons/hero/hero-icon_10101/spriteFrame"));
    monster.dispose();
    available = true;
    waitForData = true;
    const pending = new ComicRoleActor(host, unit);
    await flush();
    pending.dispose();
    const before = calls.length;
    late!();
    await flush();
    assert.equal(calls.length, before);
}

/** 逐项验证当前英雄和怪物可从模板命中立绘或真实头像。 */
function checkPictures(): void {
    const root = "client/assets/bundles/";
    const heroes = JSON.parse(readFileSync(root + "resources/config/herotype.json", "utf8")).rows;
    assert.equal(heroes.filter(row => row.item_id).length, 109);
    for (const row of heroes) {
        const art = HeroPortraitUtils.find(row.type, row.star);
        const ok = art && existsSync(root + "module/" + art.path + ".webp");
        assert(ok || existsSync(root + "resources/icons/hero/hero-icon_" + row.item_id + ".png"), String(row.type));
    }
}

async function main(): Promise<void> {
    checkPictures();
    install();
    await checkRealtime();
    await checkTwelve();
    await checkFallback();
    console.log("ComicRoleActor passed: 109 heroes, monsters, 12 concurrent slots, REALTIME, focus, skins, segment gate, fallback, speed, lifecycle");
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
