/** 英雄推荐离线回归。延迟认证回包核对窗口与会话隔离，用真实配置验证四签和图鉴补表。 */
import { strict as assert } from "node:assert";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import type { AdviceHeroData, AdviceSourceData } from "../assets/scripts/features/advice/data/HeroAdviceData";
import { HeroAdviceController } from "../assets/scripts/features/advice/HeroAdviceController";
import { HeroAdviceModel } from "../assets/scripts/features/advice/HeroAdviceModel";
import { HeroAdviceEvent } from "../assets/scripts/features/advice/utils/HeroAdviceEvent";
import { HeroAdviceUtils } from "../assets/scripts/features/advice/utils/HeroAdviceUtils";
import { HeroIllustrationUtils } from "../assets/scripts/features/hero/utils/HeroIllustrationUtils";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const hero: AdviceHeroData = {
    heroId: "current", templateId: 10105007, level: 1, star: 5, hasServerPeak: false,
    currentScore: { totalScore: 700, levelScore: 100, equipScore: 0, starScore: 500, gradeScore: 100,
        goddessScore: 0, guildTechScore: 0, spiritScore: 0 },
};

/** 同角色重开也可能收到旧窗口的响应。旧成功不能清掉新请求，旧失败不能打扰新窗口。 */
function checkSession(): void {
    const controller = HeroAdviceController.instance;
    const model = HeroAdviceModel.instance;
    const requests: { reply: (heroes: AdviceHeroData[]) => void; fail: (error: unknown) => void }[] = [];
    const operations: Pick<AccountOperations, "deliver"> = {
        deliver(name, body, received, fail) {
            assert.equal(name, Protocol.HERO_ADVICE_STATUS);
            assert.deepEqual(body, {});
            requests.push({
                reply: heroes => received({ version: 1, kind: "response", name, ok: true, body: { roleId: "role", heroes } }),
                fail,
            });
            return Promise.resolve();
        },
    };
    const toasts: string[] = [];
    const toast = GlobalUI.instance.toast;
    const updates: (readonly AdviceHeroData[] | null)[] = [];
    const stop = GlobalEvent.instance.on(HeroAdviceEvent.Updated, () => updates.push(model.heroes));
    try {
        GlobalUI.instance.toast = text => { toasts.push(text); };
        controller.configure(operations);
        controller.initialize();
        controller.refreshVisible();
        assert.equal(requests.length, 0);
        controller.setVisible(true);
        controller.refreshVisible();
        assert.equal(requests.length, 1, "请求中不重复查询");
        const closed = requests.shift()!;
        controller.setVisible(false);
        controller.setVisible(true);
        const reopened = requests.shift()!;
        closed.reply([hero]);
        assert.equal(model.heroes, null);
        reopened.reply([]);
        assert.deepEqual(updates, [[]], "空主阵是有效回包");

        controller.refreshVisible();
        requests.shift()!.fail(new SocketFailure("DISCONNECTED", "offline"));
        assert.deepEqual(toasts, ["offline"]);
        controller.refreshVisible();
        requests.shift()!.reply([hero]);
        assert.deepEqual(updates, [[], [hero]], "重连可重新查询并在更新 Model 后发事件");

        controller.refreshVisible();
        controller.setVisible(false);
        requests.shift()!.fail(new Error("stale"));
        assert.deepEqual(toasts, ["offline"]);
        assert.equal(model.heroes, null);
        controller.setVisible(true);
        const previous = requests.shift()!;
        controller.resetSession();
        controller.refreshVisible();
        assert.equal(requests.length, 0);
        controller.setVisible(true);
        requests.shift()!.reply([hero]);
        previous.reply([]);
        assert.deepEqual(model.heroes, [hero], "换号后迟到的空阵不能覆盖当前角色");
        assert.equal(updates.length, 3);
        controller.resetSession();
        assert.equal(model.heroes, null);
    } finally {
        controller.dispose();
        stop();
        GlobalUI.instance.toast = toast;
    }
}

/** 峰值是同一历史时刻的整行，单维可能小于当前值。空基准与真实的零分分开。 */
function checkScoresAndRoutes(): void {
    assert.deepEqual(HeroAdviceUtils.score(hero, "totalScore"), { text: "700 / --", ratio: 0 });
    assert.deepEqual(HeroAdviceUtils.score(hero, "spiritScore"), { text: "0 / --", ratio: 0 });
    const ranked = { ...hero, hasServerPeak: true,
        serverPeakScore: { ...hero.currentScore, totalScore: 1400, starScore: 400, equipScore: 800 } };
    assert.deepEqual(HeroAdviceUtils.score(ranked, "totalScore"), { text: "700 / 1400", ratio: 0.5 });
    assert.deepEqual(HeroAdviceUtils.score(ranked, "starScore"), { text: "500 / 400", ratio: 1 });
    const dimensions = HeroAdviceUtils.strength(ranked);
    assert.deepEqual(dimensions.map(d => d.score.text), [
        "100 / 100", "0 / 800", "500 / 400", "100 / 100", "0 / 0", "0 / 0", "0 / 0",
    ]);
    assert.deepEqual(dimensions.map(d => d.row.jump_info.event_arg), [
        "main_hero", "main_hero", "main_hero", "main_hero", "main_fetter", "main_clan", "main_hero",
    ]);
    const table = ProjectConfigStore.instance.getFileByPath("config/getstrongsource") as AdviceSourceData;
    assert.equal(table.rows.length, 8);
    for (const [index, resource] of table.rows.entries()) {
        const expanded = HeroAdviceUtils.resources(new Set([resource]));
        const sources = resource.source.map(id => ({ ...table.itemsource[id], item: resource.item }));
        assert.deepEqual(sources.map(s => s.jump_info.event_arg), Array(4).fill("main_battle"));
        assert.equal(expanded.length, 12);
        assert.deepEqual(expanded.slice(index, index + 5), [resource, ...sources]);
    }
    const both = new Set(table.rows.slice(0, 2));
    assert.equal(HeroAdviceUtils.resources(both).length, 16);
    both.delete(table.rows[0]);
    assert.equal(HeroAdviceUtils.resources(both)[2].item, table.rows[1].item);
    both.clear();
    assert.deepEqual(HeroAdviceUtils.resources(both), table.rows);
}

/** 检查每一张卡片和每个非空阵位，确保只读十星预览有头像、成长属性与技能。 */
function checkRecommendations(): void {
    const ids = new Set<number>();
    for (const element of [1, 2, 3, 4, 5]) {
        const rows = HeroAdviceUtils.cards(element);
        assert.deepEqual(rows.filter(row => row.heading).map(row => row.heading),
            ["advice.early", "advice.middle", "advice.late"]);
        assert.deepEqual(rows.map(row => row.cards.length), element < 4 ? [1, 3, 3, 3] : [1, 3, 3, 3, 3, 2]);
        rows.forEach((row, index) => {
            for (const card of row.cards) {
                assert.equal(card.level, Math.min(index, 2));
                assert.equal(HeroIllustrationUtils.recommended(card.hero_type).elem, element);
                ids.add(card.hero_type);
            }
        });
    }
    assert.equal(ids.size, 40);
    const last = HeroAdviceUtils.cards(4).at(-1)!.cards.at(-1)!.hero_type;
    assert.equal(last, 10405021);
    assert(!ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType, last), "欧娅只读补表不开放实装");
    const lineups = HeroAdviceUtils.lineups();
    assert.equal(lineups.length, 8);
    assert.deepEqual(lineups[0].heroes, [10105007, 0, 10105008, 10205011, 10305008, 0]);
    for (const lineup of lineups) {
        assert.equal(lineup.heroes.length, 6);
        lineup.heroes.filter(Boolean).forEach(id => ids.add(id));
    }
    for (const id of ids) {
        const entry = HeroIllustrationUtils.recommended(id);
        assert.equal(entry.templateId, id);
        assert.equal(entry.stars, 10);
        assert(entry.face);
        const preview = HeroIllustrationUtils.preview(entry);
        assert(preview && preview.hp > 0 && preview.skills.length === 4, String(id));
    }
}

async function main(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    checkSession();
    checkScoresAndRoutes();
    checkRecommendations();
    console.log("英雄推荐通过：会话、迟到、重连、7 维、8 类来源、60 张卡、8 组阵容和欧娅补表。");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
