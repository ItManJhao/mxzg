/** 按旧 HeroData 的具体规则验证基础技能，不启动服务或访问玩家数据库。 */
import { installUiLocale } from "./LocalizedUiFixture";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import {strict as assert} from "node:assert";

import { HeroSnapshotUtils } from "../assets/scripts/features/hero/utils/HeroSnapshotUtils";
import {ProjectConfigStore} from "../assets/scripts/game/config/ProjectConfigStore";
import {GlobalConfig} from "../assets/scripts/game/config/GlobalConfig";
import { HeroSkillUtils } from "../assets/scripts/features/hero/utils/HeroSkillUtils";
import { GlobalLog } from "../assets/scripts/kernel/core/GlobalLog";
/** 从仓库真实导出表验证阶段解锁、星级等级、同等级语言和无技能位置。 */
async function main(){
 await installUiLocale();
 const config = await ConfigFixtureUtils.installReal(new ProjectConfigStore());
 const hero={id:"00000000-0000-4000-8000-000000000001",templateId:10102002,level:1,star:2,stage:0};
 let skills=HeroSkillUtils.present(hero,config);assert.deepEqual(skills.map(s=>s.id),[101020021,101020022,0,0]);
 assert.deepEqual(skills.map(s=>s.level),[1,0,0,0]);assert.equal(skills[0].name,"痛苦收割");assert(skills[0].description.includes("65%"));assert(skills[0].icon);
 assert.equal(HeroSkillUtils.status(skills[1]),"强化1解锁");
 for (const [locale, expected] of [["zh-Hant", "強化1解鎖"], ["en", "Unlocks at Rank 1"], ["ja", "ランク1で解放"]]) {
     await installUiLocale(locale);
     assert.equal(HeroSkillUtils.status(skills[1]), expected);
 }
 await installUiLocale();
 skills=HeroSkillUtils.present({...hero,stage:1,level:30},config);assert.deepEqual(skills.slice(0,2).map(s=>s.level),[1,1]);
 const four=config.getConfig(GlobalConfig.HeroType).find(row=>row.kind===1 && row.skill_4)!;
 skills=HeroSkillUtils.present({...hero,templateId:four.type,star:5,stage:0},config);assert.deepEqual(skills.map(s=>s.level),[1,0,0,0]);assert.deepEqual(skills.map(s=>s.unlockStage),[0,1,3,5]);
 skills=HeroSkillUtils.present({...hero,templateId:four.type,star:6,stage:5},config);assert.deepEqual(skills.map(s=>s.level),[2,2,2,2]);
 skills=HeroSkillUtils.present({...hero,stage:undefined},config);assert.equal(skills[0].level,null);assert.equal(HeroSkillUtils.status(skills[0]),"待同步");
 assert.throws(()=>HeroSkillUtils.present({...hero,stage:99},config));assert.throws(()=>HeroSkillUtils.present({...hero,templateId:999999},config));
 assert(Object.isFrozen(skills)&&Object.isFrozen(skills[0]));
 const base={...hero,templateId:10105008,star:5};
 const evolution={type:1,level:2,skill:{skillId:101050081,level:5}};
 const evolved=HeroSnapshotUtils.readOwnedHero({...base,evolution});
 const face=HeroSkillUtils.present(evolved,config)[0];assert.equal(face.id,101050081);assert.equal(face.level,5);
 assert.notEqual(face.description,HeroSkillUtils.present(base,config)[0].description);
 assert(Object.isFrozen(evolved.evolution)&&Object.isFrozen(evolved.evolution!.skill));
 assert.equal(HeroSnapshotUtils.readOwnedHero(base).evolution,undefined);
 assert.equal(HeroSnapshotUtils.readOwnedHero({...base,evolution:{type:0,level:0}}).evolution!.type,0);
 for(const invalid of [{type:1,level:0},{type:0,level:1},{type:-1,level:1},{type:1,level:1},{type:0,level:0,skill:evolution.skill},{...evolution,skill:{skillId:101050081,level:0}}])assert.throws(()=>HeroSnapshotUtils.readOwnedHero({...base,evolution:invalid}));
 // 模拟导出表漏行，验证展示降级及重复刷新不会刷屏；基础身份错误仍由上面的断言拒绝。
 // 通过同一配置入口覆盖技能表，避免修改仓库资源。
 const original = config.getConfig.bind(config);
 const broken = Object.create(config);
 broken.getConfig = (name: string, key?: unknown) => name === GlobalConfig.HeroSkill ? [] : original(name as any, key as any);
 const log = GlobalLog.shared;
 log.clear();
 log.mirrorConsole = false;
 const unavailable = HeroSkillUtils.present(hero, broken);
 HeroSkillUtils.present(hero, broken);
 assert.equal(unavailable[0].available, false);
 assert.equal(HeroSkillUtils.status(unavailable[0]), "配置缺失");
 assert.equal(log.recent().length, 2);
 assert.equal(log.recent()[0].layer, "MODULE");
 const parts = GlobalLog.consoleParts(log.recent()[0], { window: {} })!;
 assert.equal(parts.css.length, 2);
 assert(parts.css[1].includes("#FFB74D"));
 assert.equal(GlobalLog.consoleParts(log.recent()[0], {}), null);
 log.openView("HeroInfoView", "HeroInfoView", { tag: "GlobalUI" });
 assert.equal(log.recent().slice(-1)[0].layer, "FRAMEWORK");
 log.subscribe(() => { throw new Error("测试日志订阅异常隔离"); });
 assert.doesNotThrow(() => log.classified("APP", "info", "Test", "继续业务"));
 log.mirrorConsole = true;
 console.log("PASS hero readonly skills: old unlock stages, star levels, language, placeholders, missing sync, immutable results");
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
