/** 七日目标 UI 离线回归。用正式语言包遍历全部活动轮，复用任务格核对报价、红点与跳转。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { SevenDayTargetTaskData } from "../assets/scripts/features/commerce/data/SevenDayTargetData";
import { SevenDayTargetCell } from "../assets/scripts/features/commerce/ui/SevenDayTargetCell";
import { SevenDayTargetUtils } from "../assets/scripts/features/commerce/utils/SevenDayTargetUtils";
import { HomeFeatureNavigation } from "../assets/scripts/game/app/HomeFeatureNavigation";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { installUiLocale } from "./LocalizedUiFixture";

const rules = JSON.parse(readFileSync("backend/src/main/resources/gameplay/commerce-seven-day-target-rules.json", "utf8"));
const tasks: SevenDayTargetTaskData[] = rules.rounds.flatMap(round => round.tasks.map(task =>
    ({ ...task, taskId: task.id, progress: 0, state: "LOCKED" })));

function checkMessages(): void {
    const i18n = GlobalI18n.instance;
    const keys = new Set<string | number>([
        "socket.failure.SEVEN_DAY_TARGET_LEVEL_REQUIRED",
        "socket.failure.SEVEN_DAY_TARGET_INACTIVE",
        "socket.failure.SEVEN_DAY_TARGET_ROUND_CHANGED",
        "socket.failure.SEVEN_DAY_TARGET_RULES_CHANGED",
        "socket.failure.SEVEN_DAY_TARGET_DAY_LOCKED",
        "socket.failure.SEVEN_DAY_TARGET_DIAMONDS_INSUFFICIENT",
        "socket.failure.SEVEN_DAY_TARGET_CAPACITY_FULL",
        "socket.failure.SEVEN_DAY_TARGET_ALREADY_CLAIMED",
        "socket.failure.SEVEN_DAY_TARGET_NOT_CLAIMABLE",
        "socket.failure.SEVEN_DAY_TARGET_PRICE_CHANGED",
    ]);
    for (const task of tasks) {
        keys.add(task.descKey);
        keys.add(task.tabTitleKey);
        const title = SevenDayTargetUtils.title(task);
        const detail = SevenDayTargetUtils.description(task);
        assert.doesNotMatch(title + " " + detail, /<[^>]+>|\[\d+\]/);
        assert.notEqual(title, String(task.tabTitleKey));
        assert.notEqual(detail, String(task.descKey));
    }
    for (const key of keys) {
        const text = i18n.text(key);
        assert.ok(text?.trim() && !/^\d+$/.test(text), i18n.locale + " missing " + key);
    }
    const offer = { ...tasks.find(t => t.metric === "TOTAL_RECHARGE")!, progress: 600, target: 1500 };
    assert.match(SevenDayTargetUtils.progress(offer), /^[¥￥]6\/[¥￥]15$/);
    assert.match(SevenDayTargetUtils.description(offer), /^[^¥￥]+[¥￥]15$/);
}

function checkCell(): void {
    const paid: SevenDayTargetTaskData = { ...tasks.find(t => t.kind === 2 && t.diamondCost > 0)!, state: "CLAIMABLE" };
    const free = { ...paid, diamondCost: 0 };
    assert.equal(SevenDayTargetUtils.tabRed([paid]), false);
    assert.equal(SevenDayTargetUtils.tabRed([paid, free]), true);
    assert.equal(SevenDayTargetUtils.tabRed([{ ...tasks[0], state: "CLAIMABLE" }]), true);
    const cell = new SevenDayTargetCell();
    let caption = "", disabled = false, clicks = 0, releaseCount = 0;
    let tap: () => void;
    const parts = {
        taskSkin: {}, dealSkin: {}, description: {}, progress: {}, amount: {}, fill: {}, face: {},
        button: {
            setDisabled: (value: boolean) => { disabled = value; },
            onClick: (cb: () => void) => { tap = cb; return () => { releaseCount++; }; },
        },
        caption: { node: {}, setKey: (key: string) => { caption = key; } },
        rewards: { configure() {} }, dot: { active: false }, cost: { string: "" }, price: { active: false },
        lockedCost: { string: "" }, offerPreview: { active: false },
    };
    Object.assign(cell, parts);
    cell["onEnable"]();
    const show = (task: SevenDayTargetTaskData) => cell.show(task, false, () => { clicks++; }, () => {});
    show(paid);
    assert.equal(parts.price.active, true);
    assert.equal(parts.dot.active, false);
    assert.equal(parts.cost.string, String(paid.diamondCost));
    show(free);
    assert.equal(parts.price.active, false);
    assert.equal(parts.dot.active, true);
    assert.equal(caption, "commerce.sevenTarget.free");
    tap!();
    assert.equal(clicks, 1);
    show({ ...paid, state: "LOCKED" });
    assert.equal(caption, "commerce.sevenTarget.goRecharge");
    assert.equal(parts.lockedCost.string, String(paid.diamondCost));
    show({ ...paid, state: "CLAIMED" });
    assert.equal(disabled, true);
    assert.equal(parts.dot.active, false);
    show(tasks[2]);
    assert.equal(disabled, false);
    assert.equal(caption, "commerce.sevenTarget.go");
    cell["onDisable"]();
    assert.equal(releaseCount, 1);
}

function checkRoutes(): void {
    const opened: string[] = [];
    const notices: string[] = [];
    const nav = Object.assign(Object.create(HomeFeatureNavigation.prototype), {
        open: (route: string, options: { smithTab?: string }) => {
            opened.push(options.smithTab ?? route);
            return true;
        },
        host: { notice: (message: string) => notices.push(message) },
    });
    for (const task of tasks) {
        if (task.jumpType === 1 && task.jumpArg !== "act_recharge") {
            assert.ok(nav.openConfiguredDestination(task.jumpArg), task.jumpArg);
        }
    }
    assert.ok(opened.includes("tower") && opened.includes("spirit") && opened.includes("main_prophet_tree"));
    assert.equal(nav.openConfiguredDestination("unavailable"), false);
    assert.deepEqual(notices, [GlobalI18n.instance.t("city.unavailable")]);
}

export async function checkSevenDayTargetView(): Promise<void> {
    assert.equal(rules.rounds.length, 8);
    assert.equal(tasks.length, 952);
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        checkMessages();
        checkCell();
        checkRoutes();
    }
}
