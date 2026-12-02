/** 配置生成契约与运行时验证：原子分组、失败恢复、版本隔离、只读与实际显示。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { JsonAsset, resources } from "cc";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { ConfigUnavailable, ConfigRowMissing, ConfigVersionSuperseded } from "../assets/scripts/kernel/config/GlobalConfigStore";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { CityNavigationUtils } from "../assets/scripts/game/config/CityNavigationUtils";
import { MainConfigUtils } from "../assets/scripts/game/app/MainConfigUtils";
import { LOADING_PLAN } from "../assets/scripts/game/app/LoadingPlan";
import { BootChrome } from "../assets/scripts/game/app/BootChrome";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

/** 离线加载实际配置文件，schema仍保留config开头的Bundle逻辑键。 */
const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");

/** 验证所有异常与成功边界，不借助旧配置仓库或放宽实际数据校验。 */
async function main(): Promise<void> {
  const calls: string[] = []; let fail = true;
  const isolated = new ProjectConfigStore(async path => {
    calls.push(path); if (path === "config/loadingtips" && fail) throw new Error("broken config"); return { rows: [] };
  });
  assert.equal(isolated.status(GlobalConfig.Language).state, "unloaded");
  assert.throws(() => isolated.getConfig(GlobalConfig.Language), ConfigUnavailable);
  await assert.rejects(isolated.prepare([GlobalConfig.Language, GlobalConfig.LoadingTips]), /broken config/);
  assert.throws(() => isolated.getConfig(GlobalConfig.Language), ConfigUnavailable, "失败组不能部分提交");
  assert.equal(isolated.status(GlobalConfig.LoadingTips).state, "failed");
  fail = false;
  await Promise.all([isolated.prepare([GlobalConfig.Language, GlobalConfig.LoadingTips]), isolated.prepare([GlobalConfig.Language])]);
  assert.deepEqual(calls.sort(), ["config/language", "config/loadingtips", "config/loadingtips"], "成功请求复用，失败请求重试");
  assert.equal(isolated.status(GlobalConfig.Language).state, "ready");
  assert.equal(isolated.getConfig(GlobalConfig.Language).length, 0, "空表明确为已加载");
  assert.equal(isolated.getConfig(GlobalConfig.Language, 1), undefined);
  assert.throws(() => isolated.requireConfig(GlobalConfig.Language, 1), ConfigRowMissing);
  assert.equal(isolated.getConfig(GlobalConfig.Language), isolated.getConfig(GlobalConfig.Language), "整表不重复复制");
  let bad = true;
  const checked = new ProjectConfigStore(async () => ({ rows: [{ idx: 1, tips: bad ? {} : 3701 }] }));
  await assert.rejects(checked.prepare([GlobalConfig.LoadingTips]), /LoadingTips.rows\[0\].tips/);
  bad = false; await checked.prepare([GlobalConfig.LoadingTips]);
  const old = checked.getConfig(GlobalConfig.LoadingTips);
  assert(Object.isFrozen(old) && Object.isFrozen(old[0]));
  bad = true; await assert.rejects(checked.prepare([GlobalConfig.LoadingTips], undefined, "v2"));
  assert.equal(checked.getConfig(GlobalConfig.LoadingTips), old, "版本加载失败保留原有效配置");
  bad = false; await checked.prepare([GlobalConfig.LoadingTips], undefined, "v2");
  assert.equal(checked.status(GlobalConfig.LoadingTips).version, "v2");
  let resolveLate!: (value: unknown) => void;
  const late = new Promise<unknown>(resolve => { resolveLate = resolve; });
  const racing = new ProjectConfigStore((_path, version) => version === "old" ? late : Promise.resolve({ rows: [{ idx: 2, tips: 2 }] }));
  const oldRequest = racing.prepare([GlobalConfig.LoadingTips], undefined, "old");
  const rejected = assert.rejects(oldRequest, ConfigVersionSuperseded);
  await racing.prepare([GlobalConfig.LoadingTips], undefined, "new");
  resolveLate({ rows: [{ idx: 1, tips: 1 }] }); await rejected;
  assert.equal(racing.getConfig(GlobalConfig.LoadingTips, 1), undefined);
  assert.equal(racing.requireConfig(GlobalConfig.LoadingTips, 2).tips, 2);
  let reports = 0, finish!: (value: unknown) => void;
  const pending = new Promise<unknown>(resolve => { finish = resolve; });
  const failedGroup = new ProjectConfigStore(path => path.endsWith("language") ? Promise.reject(new Error("fail")) : pending);
  await assert.rejects(failedGroup.prepare([GlobalConfig.Language, GlobalConfig.LoadingTips], () => reports++));
  const stopped = reports; finish({ rows: [] }); await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(reports, stopped, "失败后迟到进度停止");
  const requested: string[] = [];
  resources.load = (path: string, _type: unknown, done: Function) => {
    requested.push(path); const asset = new JsonAsset();
    asset.json = JSON.parse(readFileSync(resolveBundleFile(path + ".json"), "utf8")); done(null, asset);
  };
  const loginConfigs = LOADING_PLAN.login.flatMap(target => "config" in target ? [target.config] : []);
  MainConfigUtils.initialize();
  await ProjectConfigStore.instance.prepare(loginConfigs);
  assert.deepEqual(requested.sort(), ["config/language", "config/loadingtips"]);
  assert((await BootChrome.readLoadingTips()).length > 0); assert.equal(requested.length, 2);
  assert.equal(CityNavigationUtils.readCityGates(), null);
  await ConfigFixtureUtils.installReal();
  assert.equal(requested.length, loginConfigs.length, "游戏配置统一安装，不恢复模块级逐张JSON加载");
  assert(CityNavigationUtils.readCityGates()!.opencondition.length > 0);
  const welfare = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, "act_recharge_day_reward");
  const accumulated = ProjectConfigStore.instance.requireConfig(GlobalConfig.OpenCondition, "act_recharge_accumulated_days");
  assert.equal(welfare.level, 6); assert.equal(accumulated.level, 13);
  const duplicate = new ProjectConfigStore(async () => ({ rows: [welfare, welfare] }));
  await assert.rejects(duplicate.prepare([GlobalConfig.OpenCondition]), /重复主键/);
  assert.throws(() => duplicate.getConfig(GlobalConfig.OpenCondition), ConfigUnavailable, "重复键整组不能提交");
  assert(ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType).length > 0);
  assert.equal(ProjectConfigStore.instance.requireConfig(GlobalConfig.Language, 11).value, "确 定", "数字文本主键统一索引");
  assert.equal(ProjectConfigStore.instance.requireConfig(GlobalConfig.TimeLimitItem,902025).valid_time,7);
  assert.equal(ProjectConfigStore.instance.getConfig(GlobalConfig.TimeLimitItem).length,3);
  const spirit=ProjectConfigStore.instance.requireConfig(GlobalConfig.SpiritDisplay,2000002);
  assert(spirit.abilities.length>0&&spirit.skills.length>0,"精灵文案来自统一安装后的唯一配置仓库");
  assert(Object.isFrozen(spirit.abilities)&&Object.isFrozen(spirit.skills[0]),"精灵嵌套显示配置同样冻结");
  const brokenSpirit=new ProjectConfigStore(async()=>({schema:1,rows:[{...spirit,skills:[{skillId:1,level:1,name:"缺少说明"}]}]}));
  await assert.rejects(brokenSpirit.prepare([GlobalConfig.SpiritDisplay]),/SpiritDisplay.rows\[0\].skills\[0\]/);
  assert.equal(brokenSpirit.status(GlobalConfig.SpiritDisplay).state,"failed");
  console.log("config-groups-check passed");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
