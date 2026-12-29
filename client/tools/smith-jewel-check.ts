/** 使用真实宝石表验证铁匠铺素材槽、连锁净产物及预览版本的二进制往返。 */
import { readFileSync } from "node:fs";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { installUiLocale } from "./LocalizedUiFixture";
import { strict as assert } from "node:assert";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { HeroJewelUtils } from "../assets/scripts/features/hero/utils/HeroJewelUtils";
import { SmithJewelUtils } from "../assets/scripts/features/smith/utils/SmithJewelUtils";
import { GameProtocolCodecUtils, type GameFrame } from "../assets/scripts/game/protocol/GameProtocolCodecUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { SmithView } from "../assets/scripts/features/smith/ui/SmithView";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SmithController } from "../assets/scripts/features/smith/SmithController";
import { SmithEvent } from "../assets/scripts/features/smith/utils/SmithEvent";
import { MainSocketOptionsUtils } from "../assets/scripts/game/app/MainSocketOptionsUtils";

/** 核对铁匠铺点击区、可读的按钮和神装同名槽位。 */
async function checkWorkshopPrefab(): Promise<void> {
    const rows = JSON.parse(readFileSync("client/assets/bundles/module/smith/prefabs/SmithView.prefab", "utf8"));
    const owner = rows.find(row => row.godPick && row.godCells);
    const nodeOf = ref => rows[rows[ref.__id__].node.__id__];
    const picks = owner.godPick.map(nodeOf);
    const picked = owner.godCells.map(nodeOf);
    const board = rows[picks[0]._parent.__id__];
    const plus = board._children.map(ref => rows[ref.__id__]).filter(node => node._name === "Plus");
    assert.deepEqual(picks.map(node => node._name), ["ChooseGodEquipment1", "ChooseGodEquipment2", "ChooseGodEquipment3"]);
    assert.deepEqual(picked.map(node => node._name), ["SelectedGodEquipment1", "SelectedGodEquipment2", "SelectedGodEquipment3"]);
    assert.deepEqual(plus.map(node => node._lpos), picks.map(node => node._lpos));
    assert.deepEqual(plus.map(node => node._lpos), picked.map(node => node._lpos));
    const back = nodeOf(owner.backButton);
    const source = nodeOf(owner.jewelSource);
    const cases = [
        [back, "BackButton", "BackCaption", "shared-controls", "button_btn-blue-4", "shop.back", 132, 51],
        [source, "JewelSource", "SourceCaption", "chrome", "win-bg_title-bar-6", "smith.jewelSource", 81, 24],
    ] as const;
    for (const [node, buttonName, captionName, group, asset, key, width, height] of cases) {
        assert.equal(node._name, buttonName);
        const components = node._components.map(ref => rows[ref.__id__]);
        const size = components.find(component => component.__type__ === "cc.UITransform")._contentSize;
        assert.deepEqual([size.width, size.height], [width, height]);
        const meta = JSON.parse(readFileSync(`client/assets/bundles/module/common/ui/${group}/${asset}.png.meta`, "utf8"));
        const art = components.find(component => component.__type__ === "cc.Sprite");
        assert.equal(art._spriteFrame?.__uuid__, meta.uuid + "@f9941", "按钮使用现有无字底图");
        assert.equal(components.find(component => component.__type__ === "cc.Button").clickEvents.length, 0);
        assert.equal(components.filter(component => component.throttleMs !== undefined).length, 1);
        const caption = node._children.map(ref => rows[ref.__id__]).find(child => child._name === captionName);
        assert(caption?._active, "按钮不依赖烘焙文字");
        const text = caption._components.map(ref => rows[ref.__id__]);
        const i18n = text.find(component => component.langKey);
        const label = text.find(component => component.__type__ === "cc.Label");
        const box = text.find(component => component.__type__ === "cc.UITransform")._contentSize;
        assert.equal(i18n.langKey, key);
        assert.equal(i18n.shrink, true);
        assert.equal(label._enableWrapText, false);
        assert.equal(label._enableOutline, true);
        assert(label._outlineWidth >= 1 && label._outlineColor.r <= 60 && label._outlineColor.g <= 60);
        assert(label._color.r >= 235 && label._color.g >= 225 && label._color.b >= 195);
        assert.equal(caption._lpos.x, 0);
        assert.deepEqual([box.width, box.height], [width - 28, height - (width === 81 ? 2 : 12)]);
    }
    const sourceRing = rows[source._parent.__id__]._children.map(ref => rows[ref.__id__]).find(node => node._name === "JewelGlowRing");
    const ringHeight = sourceRing._components.map(ref => rows[ref.__id__])
        .find(component => component.__type__ === "cc.UITransform")._contentSize.height;
    assert(source._lpos.y - 12 > sourceRing._lpos.y + ringHeight / 2, "来源按钮在宝石圆盘上缘以外");
    for (const [locale, count, backText, sourceText] of [
        ["zh-Hans", "已选数量（2/3）", "返回", "获取宝石"],
        ["zh-Hant", "已選數量（2/3）", "返回", "取得寶石"],
        ["en", "Selected (2/3)", "Back", "Sources"],
        ["ja", "選択数（2/3）", "戻る", "入手先"],
    ]) {
        await installUiLocale(locale);
        assert.equal(GlobalI18n.instance.t("smith.selectedCount", 2, 3), count);
        assert.equal(GlobalI18n.instance.t("shop.back"), backText);
        assert.equal(GlobalI18n.instance.t("smith.jewelSource"), sourceText);
    }
}

/** 两种升级共享请求轨，断线保持原参数，换号后忽略迟到回执。 */
function checkUpgradeRequests(): void {
    type Delivery = Parameters<AccountOperations["deliver"]>;
    const deliveries: Delivery[] = [];
    const controller = new SmithController();
    const spiritEvents: unknown[] = [];
    const godEvents: unknown[] = [];
    const unsubscribeSpirit = GlobalEvent.instance.on(SmithEvent.SpiritCombined, value => spiritEvents.push(value));
    const unsubscribeGod = GlobalEvent.instance.on(SmithEvent.GodEquipmentUpgraded, value => godEvents.push(value));
    const reply = ([name, command, receive]: Delivery, body: object) => receive({ version: 1, kind: "response", name,
        ok: true, id: "test", body: { requestId: (command as { requestId: string }).requestId, ...body } });
    controller.initialize();
    controller.configure({ deliver: async (...delivery) => { deliveries.push(delivery); } }, () => 12);
    try {
        const materials = ["a", "b"];
        assert(controller.combineSpirit("base", materials, 2000003));
        materials[0] = "changed";
        assert.equal(controller.upgradeGodEquipment(["x", "y", "z"], []), false);
        const original = deliveries[0];
        original[3](new SocketFailure("DISCONNECTED"));
        controller.resume();
        assert.equal(deliveries.length, 2);
        assert.equal(deliveries[1][1], original[1]);
        assert.deepEqual(original[1], { requestId: (original[1] as {requestId: string}).requestId,
            baseInstanceId: "base", materialInstanceIds: ["a", "b"], expectedBaseItemId: 2000003 });
        assert.throws(() => reply(deliveries[1], { requestId: "other" }), SocketFailure);
        reply(deliveries[1], { roleId: "role", assetRevision: 13, result: { instanceId: "next", itemId: 2000004, abilityId: 1,
            skills: [] }, spent: [], refunded: [{ itemId: 901401, quantity: 2 }] });
        assert.equal(spiritEvents.length, 1);
        assert.equal(controller.busy, false);

        assert(controller.upgradeGodEquipment(["x", "y", "z"], [{ sourceInstanceId: "y", position: 2 }]));
        assert.equal(deliveries[2][0], Protocol.SMITH_GOD_EQUIPMENT_UPGRADE);
        assert.deepEqual((deliveries[2][1] as { inheritances: unknown }).inheritances, [{ sourceInstanceId: "y", position: 2 }]);
        const result = { roleId: "role", assetRevision: 14, result: { instanceId: "new-god" }, spent: [] };
        reply(deliveries[2], result);
        assert.equal(godEvents.length, 1);
        assert(controller.upgradeGodEquipment(["m", "n", "p"], []));
        controller.resetSession();
        reply(deliveries[3], result);
        assert.equal(godEvents.length, 1);
        assert.equal(controller.busy, false);
    } finally {
        unsubscribeSpirit();
        unsubscribeGod();
        controller.dispose();
    }
}

/** 页签与确认回调共用当前身份，旧页的预览不得借新号的资产发送。 */
async function checkJewelAccess(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const ui = GlobalUI.instance;
    const before = ui.toast;
    const close = ui.closeChildren;
    let closed = 0;
    const notices: string[] = [];
    const view = new SmithView() as any;
    const role = { id: "smith", level: 4 };
    const equipment = { worldLevel: 1 };
    HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: equipment } as any);
    Object.assign(view, {
        args: { account: { snapshot: { role } } }, roleId: role.id, tab: 0,
        workshopTabs: { select() {} }, workshopState: { setState() {} },
        paintEquipment() {}, paintJewels() {},
    });
    ui.toast = value => { notices.push(value); };
    ui.closeChildren = owner => { assert.equal(owner, view); closed++; return true; };
    try {
        for (const level of [4, 5, 19]) {
            role.level = level;
            view.showTab(2);
            assert.equal(view.tab, 0);
            assert.match(notices.pop()!, /20/);
        }
        role.level = 20;
        view.showTab(2);
        assert.equal(view.tab, 2);
        assert(view.canCombine(role.id));
        assert(!view.canCombine("old"), "过期预览不能提交");
        role.level = 19;
        assert(!view.canCombine(role.id), "确认时降级需重新校验");
        view.refresh();
        assert.equal(view.tab, 0, "降级时退出宝石签");
        role.level = 20;
        view.showTab(2);
        role.level = 19;
        view.refresh();
        assert.equal(closed, 2, "快照先到达时也关闭所属的旧一键预览");
        assert.equal(view.tab, 0);
        assert(!view.canCombine(role.id));
        role.level = 20;
        view.showTab(2);
        role.id = "another";
        view.refresh();
        assert.equal(view.tab, 0, "换号回退");
        view.roleId = role.id;
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 0 } } as any);
        view.showTab(2);
        assert.equal(view.tab, 0);
        assert.equal(notices.pop(), MainSocketOptionsUtils.formatFailure("HERO_JEWEL_COMBINE_WORLD"));
    } finally {
        ui.toast = before;
        ui.closeChildren = close;
        HeroRosterModel.instance.replace({ status: "idle", heroes: [], error: "" });
    }
}

/** 校验一键预览与 Java 的同槽递增顺序，并核对旧客户端仍能省略预览版本。 */
async function main(): Promise<void> {
    await checkWorkshopPrefab();
    await checkJewelAccess();
    assert.equal(MainSocketOptionsUtils.formatFailure("SMITH_SPIRIT_STALE_BASE"), "ベースのランクが変わりました。選び直してください。");
    assert.equal(MainSocketOptionsUtils.formatFailure("GOD_EQUIPMENT_UPGRADE_AFFIX_DUPLICATE"), "同じ種類の追加効果は継承できません。");
    assert.equal(MainSocketOptionsUtils.formatFailure("SMITH_REQUEST_CONFLICT"), "前回の操作と内容が一致しません。素材を選び直してください。");
    checkUpgradeRequests();
    const config = await ConfigFixtureUtils.installReal(new ProjectConfigStore());
    const recipes = SmithJewelUtils.recipes(2, config);
    assert.equal(recipes.length, 8);
    assert.equal(recipes[0].itemId, 1021002);
    assert.equal(recipes[recipes.length - 1].itemId, 1021009);
    const items = [{ itemId: 1021001, quantity: 17 }, { itemId: 1011001, quantity: 30 }];
    assert.equal(HeroJewelUtils.combineLimit(recipes[0].itemId, items, config), 5);
    assert.deepEqual(SmithJewelUtils.materials(recipes[0], [{ itemId: 1021001, quantity: 2 }]), [
        { itemId: 1021001, quantity: 1, available: 1 },
        { itemId: 1021001, quantity: 1, available: 1 },
        { itemId: 1021001, quantity: 1, available: 0 },
    ]);
    assert.deepEqual(SmithJewelUtils.preview(2, items, config), [
        { itemId: 1021002, quantity: 2 }, { itemId: 1021003, quantity: 1 },
    ]);
    assert.deepEqual(SmithJewelUtils.preview(3, items, config), []);
    assert.equal(items[0].quantity, 17);
    // 两个有效的库存量相加可超过安全整数；确认窗仍应显示准确的中间档和最终档产物。
    const largeStock = [1021001, 1021002].map(itemId => ({ itemId, quantity: Number.MAX_SAFE_INTEGER }));
    assert.deepEqual(SmithJewelUtils.preview(2, largeStock, config), [
        { itemId: 1021003, quantity: 2 }, { itemId: 1021004, quantity: 2 },
        { itemId: 1021005, quantity: 1 }, { itemId: 1021006, quantity: 1 },
        { itemId: 1021008, quantity: 1 }, { itemId: 1021009, quantity: 5_491_357_570_334 },
    ]);

    const requestId = "00000000-0000-4000-8000-000000000001";
    const roleId = "00000000-0000-4000-8000-000000000002";
    const body = { requestId, action: "COMBINE_ALL", slot: 2 };
    const request: GameFrame = { version: 1, kind: "request", name: Protocol.HERO_JEWEL_CHANGE, id: requestId, body };
    const response: GameFrame = { ...request, kind: "response", ok: true, body: {
        ...body, expectedRevision: 0, roleId, assetRevision: 1, changed: true, rewards: [{ itemId: 1021003, quantity: 1 }],
    } };
    for (const frame of [request, { ...request, body: { ...body, expectedRevision: 0 } }, response]) {
        assert.deepEqual(GameProtocolCodecUtils.decodeGameFrame(GameProtocolCodecUtils.encodeGameFrame(frame)), frame);
    }
    console.log("PASS 铁匠铺宝石配方、升阶与升星共用请求轨、断线重放、迟到回执、Plus 绑定与四语素材计数");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
