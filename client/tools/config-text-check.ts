/**
 * 校验旧策划文案的顺序替换、字面百分号和精灵图鉴的三种技能冷却说明。
 * 回合样本从同版英雄技能表取值，仅在独立夹具中应用到图鉴条目。
 */
import { strict as assert } from "node:assert";
import { ConfigTextUtils } from "../assets/scripts/kernel/config/ConfigTextUtils";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { SmithSpiritSkillUtils } from "../assets/scripts/features/smith/utils/SmithSpiritSkillUtils";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

/** 断言替换只扫描模板一次，保留参数中的格式符和 $&，以及模板里未支持的占位。 */
function checkPlaceholders(): void {
    assert.equal(ConfigTextUtils.format("%s/%d%%", "光环%s$&", 25), "光环%s$&/25%");
    assert.equal(ConfigTextUtils.format("%%s %%d %g小时", 1.5), "%s %d 1.5小时");
    assert.equal(ConfigTextUtils.format("%s %s %% %x", 0), "0 %s % %x");
    assert.equal(ConfigTextUtils.format("原文100%", 1), "原文100%");
}

/** 以正常图鉴入口读取真实无冷却技能，并把两种已知回合组合装入独立配置核对其余分支。 */
async function checkSkillCooldown(): Promise<void> {
    const source = await ConfigFixtureUtils.installReal(new ProjectConfigStore());
    const skills = source.getConfig(GlobalConfig.HeroSkill);
    const examples = new Map([
        [150010001, source.requireConfig(GlobalConfig.HeroSkill, 940)],
        [150020001, source.requireConfig(GlobalConfig.HeroSkill, 22)],
    ]);
    const fixture = new ProjectConfigStore(async path => {
        if (path !== "config/heroskill") {
            return source.getFileByPath(path);
        }
        const rows = skills.map(row => {
            const sample = row.level === 1 ? examples.get(row.type) : undefined;
            return sample ? { ...row, initial_round: sample.initial_round, cool_round: sample.cool_round } : row;
        });
        return { ...source.getFile(GlobalConfig.HeroSkill), rows };
    });
    await fixture.prepare([GlobalConfig.HeroSkill, GlobalConfig.Language]);
    const descriptions = SmithSpiritSkillUtils.list(1, fixture).slice(0, 3).map(skill => skill.cooldown);
    assert.deepEqual(descriptions, [
        "第 1 回合释放，无冷却时间",
        "第 1 回合释放，冷却 3 回合",
        "无冷却时间",
    ]);
}

/** 执行文案与图鉴检查，失败时由脚本的退出状态报告。 */
async function main(): Promise<void> {
    checkPlaceholders();
    await checkSkillCooldown();
    console.log("PASS 策划文案顺序参数、字面百分号和精灵技能三种冷却说明");
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
