/** 神装双端报价、继承降级提醒、断线重放和换号隔离回归。 */
import { strict as assert } from "node:assert";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { readFileSync } from "node:fs";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroGodEquipmentController } from "../assets/scripts/features/hero/HeroGodEquipmentController";
import { GodEquipmentImproveUtils as Rules } from "../assets/scripts/features/hero/utils/GodEquipmentImproveUtils";
import { HeroGodEquipmentUtils } from "../assets/scripts/features/hero/utils/HeroGodEquipmentUtils";
import { HeroGodEquipmentCatalogUtils } from "../assets/scripts/features/hero/utils/HeroGodEquipmentCatalogUtils";
import type { GodEquipmentItem } from "../assets/scripts/features/hero/data/HeroUtilityData";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";

const catalog = JSON.parse(readFileSync("client/assets/bundles/resources/config/hero-god-equipment-catalog.json", "utf8"));
HeroGodEquipmentCatalogUtils.read = () => catalog;
const id = "19321683-61bf-41b8-ba67-8def312dd59c";
const gear: GodEquipmentItem = {
    instanceId: id, templateId: 1082413, star: 5, quality: 4, slot: 1,
    attributes: [{type: 220, value: 10}], washNum: 3, candidateRevision: 3,
    modifiers: [{type: 220, level: 19, locked: true}, {type: 223, level: 1}],
    washModifiers: [{type: 220, level: 2, locked: true}, {type: 223, level: 20}],
};
const snapshot = HeroGodEquipmentUtils.read({requiredRoleLevel:70,requiredWorldLevel:1,requiredHeroStar:6,
    worldLevel:1,items:[gear],drawCount:0,freeDraw:true})!;
assert.equal(snapshot.items[0].washNum, 3);
assert.equal(snapshot.items[0].candidateRevision, 3);
assert.equal(snapshot.items[0].modifiers[0].locked, true);
assert.deepEqual(snapshot.items[0].washModifiers, gear.washModifiers);
assert.ok(Rules.downgrades(gear));
assert.ok(!Rules.downgrades({...gear, washModifiers: gear.modifiers}));
assert.ok(!Rules.washCapped(gear, 1));
assert.ok(Rules.washCapped(gear, 2));
assert.ok(Rules.washCapped({...gear, modifiers: gear.washModifiers!, washModifiers: []}, 2));
assert.ok(!Rules.washCapped({...gear, washModifiers: []}, 2));
assert.ok(Rules.modifierAttributes(gear,gear.modifiers[0]).length);
assert.deepEqual([0,1,2].map(n=>Rules.washCost(gear,n).map(i=>i.quantity)),
    [[4,100000],[4,100000,50],[4,100000,200]]);
assert.deepEqual(Object.fromEntries(Rules.recycleRewards([gear]).map(row=>[row.itemId,row.quantity])),
    {901814:78,901813:21,901816:200,900001:300000});
const free = {...gear, star: 4, instanceId: "2"};
assert.deepEqual(Rules.batch([gear, free, {...free,heroId:"x"}],4,4),[free]);
assert.deepEqual(Rules.batch([gear],5,4),[]);
assert.equal(Rules.recycleRewards([gear,gear]).find(item=>item.itemId===901814)?.quantity,156);

const controller = HeroGodEquipmentController.instance;
const sends: Parameters<AccountOperations["deliver"]>[] = [];
const rewards: RewardNotice[] = [];
const tips: string[] = [];
GlobalUI.instance.toast = message => { tips.push(message); };
controller.configure({send:()=>assert.fail(),deliver:async (...args)=>{sends.push(args);},refreshSnapshot:async()=>{}},
    HeroRosterModel.instance, new AccountModel(), ()=>7, notice=>{rewards.push(notice);});
controller.initialize();
function reply(i: number, revision: number, extra={}) {
    const [name,body,accept] = sends[i];
    accept({version:1,kind:"response",ok:true,name,body:{...body as object,roleId:"role",assetRevision:revision,...extra}});
}
const locks = [1];
controller.wash(id,locks);
locks.push(2);
controller.wash(id,[]);
assert.equal(sends.length,1);
assert.equal(sends[0][0],Protocol.HERO_GOD_EQUIPMENT_WASH);
assert.deepEqual((sends[0][1] as any).lockSorts,[1]);
sends[0][3](new SocketFailure("TIMEOUT"));
assert.ok(controller.busy);
controller.resume();
assert.equal(sends[1][1],sends[0][1]);
sends[1][3](new SocketFailure("BUSY"));
controller.resume();
assert.equal(sends[2][1],sends[0][1]);
reply(2,8);
controller.observeAssets(7);
controller.saveWash(id,3);
assert.equal(sends.length,3);
controller.observeAssets(8);
controller.saveWash(id,3);
assert.equal(sends[3][0],Protocol.HERO_GOD_EQUIPMENT_WASH_SAVE);
assert.equal((sends[3][1] as any).expectedCandidateRevision,3);
controller.resetSession();
controller.recycle([id]);
reply(3,9);
assert.ok(controller.busy);
assert.equal(sends[4][0],Protocol.HERO_GOD_EQUIPMENT_RECYCLE);
reply(4,10,{rewards:[{itemId:901814,quantity:123}]});
controller.observeAssets(10);
assert.deepEqual(rewards[0].items,[{itemId:901814,credited:123}]);
assert.equal(rewards[0].receiptId,(sends[4][1] as any).requestId);
assert.ok(!controller.busy);
controller.wash(id,[1,2]);
sends[5][3](new SocketFailure("GOD_EQUIPMENT_WASH_MAX_LEVEL"));
assert.ok(!controller.busy && tips.length);
for (const [code, key] of [
    ["BUSY", "login.failure.BUSY"],
    ["NOT_ENOUGH_GOLD", "socket.failure.INSUFFICIENT_GOLD"],
    ["NOT_ENOUGH_DIAMONDS", "socket.failure.SUMMON_DIAMONDS_INSUFFICIENT"],
]) {
    controller.wash(id, [1]);
    sends[sends.length - 1][3](new SocketFailure(code));
    assert.equal(tips[tips.length - 1], GlobalI18n.instance.t(key));
    assert.ok(!controller.busy);
}
controller.dispose();
console.log("神装洗炼、回收、快照、迟到与重连测试通过");
