/** 用真实成长配置和模拟权威快照检查英雄红点资格、汇总及同批次熄灭。 */
import type { RoleProfile } from "../assets/scripts/features/account/data/AccountModelData";
import type { HeroRosterState } from "../assets/scripts/features/hero/data/HeroModelData";
import type { GodEquipmentItem, HeroGodEquipmentState } from "../assets/scripts/features/hero/data/HeroUtilityData";
import { strict as assert } from "node:assert";
import { ApplicationRedDots } from "../assets/scripts/game/app/ApplicationRedDots";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { OwnedHeroData } from "../assets/scripts/features/hero/data/HeroSnapshotData";
import { HeroRedDotUtils } from "../assets/scripts/features/hero/utils/HeroRedDotUtils";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { HeroStarController } from "../assets/scripts/features/hero/HeroStarController";
import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import { HeroAwakenUtils } from "../assets/scripts/features/hero/utils/HeroAwakenUtils";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { HeroAwakenRules } from "../assets/scripts/game/config/HeroAwakenRules.generated";
import { HeroGrowthDisplayUtils } from "../assets/scripts/features/hero/utils/HeroGrowthDisplayUtils";
import { HeroStarUtils } from "../assets/scripts/features/hero/utils/HeroStarUtils";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

/** 构造一个已同步锁定、上阵和宝石状态的英雄。 */
function hero(id: string, templateId = 10105007, star = 5): OwnedHeroData {
    return { id, templateId, star, level: 1, deployed: false, locked: false, gems: { items: [] } };
}

/** 测试实际配方的严格素材条件，额外覆盖材料重叠和替代币共用固定费用。 */
function checkStarMaterials(): void {
    const target = hero("target");
    const replica = hero("replica");
    const specific = hero("specific", 10104004);
    const generic = ["one", "two", "three"].map(id => hero(id, 10105011));
    const recipe = HeroStarUtils.recipe(target)!;
    const available = [target, replica, specific, ...generic];
    const canPrepare = (heroes: readonly OwnedHeroData[]) => HeroStarUtils.canPrepareMaterials(target, recipe, heroes, () => 0);
    assert(canPrepare(available));
    assert(!canPrepare(available.filter(material => material.id !== replica.id)), "目标不能当作指定本体素材");
    for (const invalid of [{ ...specific, star: 4 }, { ...specific, locked: true }, { ...specific, deployed: true },
        { ...specific, deployed: undefined }]) {
        assert(!canPrepare([target, replica, invalid, ...generic]), "素材须满足真实星级、未上阵及未锁定");
    }

    const broad = { ...recipe.rows[2], count: 1, row: 0 };
    const narrow = { ...recipe.rows[0], row: 1 };
    assert(HeroStarUtils.canPrepareMaterials(target, { ...recipe, rows: [broad, narrow] }, [replica, generic[0]], () => 0),
        "任意候选与指定素材重叠时仍能找到有效组合");
    assert(!HeroStarUtils.canPrepareMaterials(target, { ...recipe, rows: [broad, narrow] }, [replica], () => 0),
        "同一持久实例不能满足两行");

    const replacement = { ...narrow, replacementItemId: 900102 };
    const costs = [{ itemId: 900102, quantity: 1000 }];
    const shared = { ...recipe, costs, rows: [{ ...replacement, row: 0 }, replacement] };
    assert(!HeroStarUtils.canPrepareMaterials(target, shared, [], () => 1001), "同一库存不能重复抵扣");
    assert(HeroStarUtils.canPrepareMaterials(target, shared, [], () => 1002), "满额后可逐行使用一件替代品");
    assert(!HeroStarUtils.canPrepareMaterials(target, { ...shared, rows: [{ ...replacement, count: 2 }] }, [], () => 1002),
        "一行不能使用多件替代品");

    const highest = hero("highest", target.templateId, 13);
    const last = HeroStarUtils.recipe(highest)!;
    assert.deepEqual([last.minimumOwnedStar, last.minimumOwnedHeroes], [13, 3]);
    const highRoster = [highest, hero("high-a", target.templateId, 13), hero("high-b", target.templateId, 13)];
    assert(!HeroStarUtils.eligible(last, highRoster.slice(0, 2), last.roleLevel, last.worldLevel), "最后一段需要达成持有数量");
    assert(!HeroStarUtils.eligible(last, highRoster, last.roleLevel - 1, last.worldLevel - 1));
    assert(HeroStarUtils.eligible(last, highRoster, last.roleLevel, last.worldLevel - 1));
    assert(HeroStarUtils.eligible(last, highRoster, last.roleLevel - 1, last.worldLevel));
}

/** 遍历全部觉醒模板，校验末段材料池、替代物、双门槛和同槽页签。 */
function checkAwakenRules(): void {
    assert.equal(HeroAwakenRules.templates.length, 58);
    for (const template of HeroAwakenRules.templates) {
        const target = hero("main", template, 12);
        const before = HeroStarUtils.recipe(target)!;
        const after = HeroStarUtils.recipe({ ...target, star: 13 })!;
        assert.equal(HeroStarUtils.highestStar(target), 14);
        assert.deepEqual(before.costs, [{ itemId: 900102, quantity: 25000 }, { itemId: 901903, quantity: 40 }]);
        assert.deepEqual(after.costs, [{ itemId: 900102, quantity: 30000 }, { itemId: 902054, quantity: 10 }]);
        assert.deepEqual(before.rows.map(r => [r.templateId, r.element, r.star, r.replacementItemId]),
            [[-1, -1, 6, null], [0, -1, 9, 901809]]);
        assert.deepEqual(after.rows.map(r => [r.templateId, r.element, r.star, r.replacementItemId]),
            [[-1, -1, 6, null], [0, 0, 10, null]]);
        for (const recipe of [before, after]) {
            assert.deepEqual([recipe.roleLevel, recipe.worldLevel], [130, 110]);
        }
        const copy = hero("copy", template, 6);
        const same = hero("same", template, 9);
        const foreign = hero("foreign", template < 10200000 ? 10205008 : 10105007, 9);
        assert(!HeroStarUtils.canPrepareMaterials(target, before, [copy, foreign], id => id === 901809 ? 0 : 30000));
        assert(HeroStarUtils.canPrepareMaterials(target, before, [copy, same], id => id === 901809 ? 0 : 30000));
        assert(HeroStarUtils.canPrepareMaterials(target, before, [copy], id => id === 901809 ? 1 : 30000));
        assert(!HeroStarUtils.canPrepareMaterials(target, after, [copy, same], () => 30000));
        assert(HeroStarUtils.canPrepareMaterials(target, after, [copy, { ...foreign, star: 10 }], () => 30000));
        const awakened = { ...target, star: 14 };
        assert.equal(HeroStarUtils.recipe(awakened), null);
        assert(!HeroGrowthDisplayUtils.forHero(target).awaken);
        const display = HeroGrowthDisplayUtils.forHero(awakened);
        assert(display.awaken && display.tabs[1] && display.tabs.length === 5);
    }
    assert.equal(HeroStarUtils.recipe(hero("other", 10101001, 12)), null);
    assert(!HeroGrowthDisplayUtils.forHero(hero("other", 10101001, 14)).awaken);
}

/** 构造独立神装，heroId 缺失表示尚未穿戴。 */
function godEquipment(instanceId: string, slot: number, heroId?: string): GodEquipmentItem {
    return { instanceId, templateId: 20000001, slot, heroId, modifiers: [], attributes: [], star: 1, quality: 2 };
}

/** 验证真快照刷新贯通培养页签、星级名册汇总和底栏，并清除上一角色分支。 */
function checkSnapshot(): void {
    const bag = BagModel.instance;
    const roster = HeroRosterModel.instance;
    const account = new AccountModel();
    const application = new ApplicationRedDots(account);
    const manager = GlobalRedDot.instance;
    const role: RoleProfile = { id: "role", nickname: "玩家", level: 70, gold: 0, diamonds: 0 };
    const base = { ...hero("star-target"), deployed: true };
    const jewel = { ...hero("jewel-target", 10105007, 8), gems: { items: [
        { instanceId: "worn-jewel", templateId: 1021002, slot: 2 },
    ] } };
    const inventory = [{ itemId: 1011001, quantity: 1 }, { itemId: 1021002, quantity: 1 }, { itemId: 1031001, quantity: 1 }];
    const heroes = [base, jewel, hero("copy"), hero("specific", 10104004), ...["1", "2", "3"].map(id => hero(id, 10105011))];
    const state: HeroGodEquipmentState = {
        requiredRoleLevel: 70, requiredWorldLevel: 1, requiredHeroStar: 6, worldLevel: 1, freeDraw: false, drawCount: 0,
        items: [godEquipment("free", 1), godEquipment("occupied", 2, jewel.id),
            godEquipment("free-same-slot", 2), godEquipment("other-hero", 3, base.id)],
    };
    const ready: HeroRosterState = {
        heroes, godEquipment: state, status: "ready", error: "",
        mainFormation: { formationId: 1, unlockedIds: [1], assistanceUnlocked: false, version: 1,
            slots: [{ position: 1, heroId: base.id }] },
    };
    try {
        account.replace({ busy: false, role, error: "" });
        roster.replace(ready);
        application.setReady(true);
        assert(!manager.isVisible(GameRedDotKey.HERO), "库存尚未同步时不显示旧提示");
        bag.replaceAll(inventory);
        application.refreshSnapshot();
        assert(manager.isVisible(GameRedDotKey.heroStar(base.id)));
        assert(manager.isVisible(GameRedDotKey.heroDetail(base.id)));
        const fresh = hero("awaken", 10105007, 14);
        const project = (target: OwnedHeroData) => HeroRedDotUtils.project({ ...ready, heroes: [target] }, bag, role);
        assert(project(fresh).details[GameRedDotKey.heroStar(fresh.id)], "觉醒页签和列表复用升星红点");
        assert(!project({ ...fresh, awaken: { baseIndex: 0, specialIndices: [2, 5] } }).details[GameRedDotKey.heroStar(fresh.id)],
            "首个基础下标为零仍视作已保存");
        assert(!project({ ...fresh, templateId: 10101001 }).details[GameRedDotKey.heroStar(fresh.id)]);
        assert(manager.isVisible(GameRedDotKey.HERO));
        assert(manager.isVisible(GameRedDotKey.heroJewel(jewel.id)));
        assert(manager.isVisible(GameRedDotKey.heroJewel(jewel.id, 1)), "已解锁空槽有库存时亮点");
        assert(!manager.isVisible(GameRedDotKey.heroJewel(jewel.id, 2)), "同星宝石不提示更换");
        assert(!manager.isVisible(GameRedDotKey.heroJewel(jewel.id, 3)), "达到 9 星前不提示速度槽");
        assert(manager.isVisible(GameRedDotKey.heroGodEquipment(jewel.id, 1)), "空槽有未穿实例时亮点");
        assert(!manager.isVisible(GameRedDotKey.heroGodEquipment(jewel.id, 2)), "已有神装的槽不提示替换");
        assert(!manager.isVisible(GameRedDotKey.heroGodEquipment(jewel.id, 3)), "其他英雄的神装不计入未穿余额");
        assert(!manager.isVisible(GameRedDotKey.heroGodEquipment(base.id)), "五星英雄尚未达到神装门槛");
        assert.equal(HeroRedDotUtils.project({ ...ready, mainFormation: undefined }, bag, role).lineupReady, false,
            "仅名册可升星不点亮主线阵容入口");
        const closed = HeroRedDotUtils.project(ready, bag, { ...role, level: 69 });
        assert(!closed.growth[GameRedDotKey.heroGodEquipment(jewel.id, 1)]);
        const worldLocked = HeroRedDotUtils.project({ ...ready, godEquipment: { ...state, requiredWorldLevel: 2 } }, bag, role);
        assert(!worldLocked.growth[GameRedDotKey.heroGodEquipment(jewel.id, 1)]);

        const betterJewel = { itemId: 1021003, quantity: 1 };
        bag.replaceAll([betterJewel]);
        application.refreshSnapshot();
        assert(manager.isVisible(GameRedDotKey.heroJewel(jewel.id, 2)), "比现有星级高时提示宝石槽");

        bag.replaceAll([]);
        roster.replace({ ...ready, heroes: [jewel], godEquipment: { ...state, items: [godEquipment("new-worn", 1, jewel.id)] } });
        application.refreshSnapshot();
        assert(!manager.isVisible(GameRedDotKey.HERO));
        assert(!manager.isVisible(GameRedDotKey.heroStar(base.id)));
        assert(!manager.isVisible(GameRedDotKey.heroJewel(jewel.id)));
        assert(!manager.isVisible(GameRedDotKey.heroGodEquipment(jewel.id)));
    } finally {
        application.dispose();
        bag.reset();
        roster.reset();
    }
}

/** 旧连接回包不能覆盖新命令，资产推送先后顺序不影响一次性报价。 */
function checkAwakenCommand(): void {
    const saved = { baseIndex: 0, specialIndices: [2, 5] };
    const row = hero("ab908317-01ee-414b-bdc0-fd976506739d", 10105007, 14);
    assert.equal(HeroSnapshotUtils.readOwnedHero(row).awaken, undefined);
    const owned = HeroSnapshotUtils.readOwnedHero({ ...row, awaken: saved });
    assert.deepEqual(owned.awaken, saved);
    const empty = HeroAwakenUtils.draft();
    const half = HeroAwakenUtils.toggle(empty, 5);
    const pair = HeroAwakenUtils.toggle(half, 2);
    assert(!HeroAwakenUtils.changed(half));
    assert(!HeroAwakenUtils.changed(pair), "未选择基础属性");
    assert.equal(HeroAwakenUtils.toggle(pair, 4), pair, "不能同时勾选三个特殊属性");
    assert.deepEqual(pair.specialIndices, [2, 5]);
    assert(HeroAwakenUtils.changed({ ...pair, baseIndex: 0 }));
    assert(!HeroAwakenUtils.changed({ baseIndex: 0, specialIndices: [5, 2] }, saved));
    const alternate = HeroAwakenUtils.toggle(HeroAwakenUtils.toggle(saved, 2), 9);
    assert(HeroAwakenUtils.changed(alternate, saved));
    assert.deepEqual(saved.specialIndices, [2, 5], "反选不修改权威快照");
    const controller = HeroStarController.instance;
    const calls: Parameters<AccountOperations["deliver"]>[] = [];
    let revision = 10;
    const reply = (index: number, assetRevision: number) => {
        const [name, body, accept] = calls[index];
        accept({ version: 1, name, kind: "response", ok: true, body: { ...body as object, assetRevision } });
    };
    const original = GlobalUI.instance.toast;
    let toasts = 0;
    GlobalUI.instance.toast = () => { toasts++; };
    controller.configure({ deliver: async (...args) => { calls.push(args); }, refreshSnapshot: async () => {}, send: () => {} },
        new AccountModel(), { restoreItems: () => {} }, () => revision);
    controller.initialize();
    try {
        controller.selectAwaken(row.id, saved, 0);
        controller.selectAwaken(row.id, alternate, 1000);
        assert.equal(calls.length, 1);
        assert.equal(calls[0][0], Protocol.HERO_AWAKEN_SELECT);
        assert.equal((calls[0][1] as { expectedCostDiamonds: number }).expectedCostDiamonds, 0);
        calls[0][3](new SocketFailure("TIMEOUT"));
        controller.resume();
        assert.equal(calls[0][1], calls[1][1]);
        calls[1][3](new SocketFailure("BUSY"));
        controller.resume();
        assert.equal(calls[0][1], calls[2][1]);
        reply(2, 11);
        assert(controller.busy);
        controller.observeAssets(10);
        assert(controller.busy);
        controller.observeAssets(11);
        assert(!controller.busy);
        controller.selectAwaken(row.id, alternate, HeroAwakenRules.cost.quantity);
        assert.equal((calls[3][1] as { expectedCostDiamonds: number }).expectedCostDiamonds, 1000);
        controller.resetSession();
        assert(!controller.busy);
        controller.selectAwaken(row.id, alternate, 1000);
        revision = 12;
        reply(3, 12);
        assert(controller.busy, "换号前回包不结束新操作");
        reply(4, 12);
        assert(!controller.busy);
        assert.equal(toasts, 2);
    } finally {
        controller.dispose();
        GlobalUI.instance.toast = original;
    }
}

/** 装载当前配置后运行素材、快照和觉醒写请求专项。 */
async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    checkStarMaterials();
    checkAwakenRules();
    checkAwakenCommand();
    checkSnapshot();
    console.log("hero red dots passed: 58 awakening recipes, selections, costs, replay, session isolation, gems and god-equipment");
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
