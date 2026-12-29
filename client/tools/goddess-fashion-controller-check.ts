/** 羁绊幻化专项。模拟认证通道，使用实际模型、背包配置及事件，覆盖原单恢复和同版外观交错。 */
import { strict as assert } from "node:assert";
import { webcrypto } from "node:crypto";
import { Node } from "cc";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { RulesView } from "../assets/scripts/features/common/ui/RulesView";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import type { GoddessFashionState } from "../assets/scripts/features/goddess/data/GoddessFashionData";
import { GoddessController } from "../assets/scripts/features/goddess/GoddessController";
import { GoddessModel } from "../assets/scripts/features/goddess/GoddessModel";
import { GoddessFashionController } from "../assets/scripts/features/goddess/GoddessFashionController";
import { GoddessFashionEvent } from "../assets/scripts/features/goddess/utils/GoddessFashionEvent";
import { GoddessFashionUtils } from "../assets/scripts/features/goddess/utils/GoddessFashionUtils";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroEvent } from "../assets/scripts/features/hero/utils/HeroEvent";
import { ProphetModel } from "../assets/scripts/features/prophet/ProphetModel";
import { ProphetEvent } from "../assets/scripts/features/prophet/utils/ProphetEvent";
import { TowerModel } from "../assets/scripts/features/tower/TowerModel";
import { TowerEvent } from "../assets/scripts/features/tower/utils/TowerEvent";
import { VipModel } from "../assets/scripts/features/vip/VipModel";
import { ApplicationModules } from "../assets/scripts/game/app/ApplicationModules";
import { ApplicationPages } from "../assets/scripts/game/app/ApplicationPages";
import { PageLayers } from "../assets/scripts/game/app/PageLayers";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { GoddessFashionSmeltView } from "../assets/scripts/features/goddess/ui/GoddessFashionSmeltView";
import { GoddessFashionView } from "../assets/scripts/features/goddess/ui/GoddessFashionView";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { GODDESS_FASHION_RULES as rules } from "../assets/scripts/game/config/GoddessFashionRules.generated";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";

const { GODDESS_FASHION_STATE: read, GODDESS_FASHION_EQUIP: equip, GODDESS_FASHION_CLAIM_TASK: claim,
    GODDESS_FASHION_ACTIVATE: activate, GODDESS_FASHION_SMELT: smelt, GODDESS_INFO: info } = Protocol;
const role = { id: "goddess-1", level: 59 };
const tasks = rules.tasks.map(({ taskId, target }) => ({ taskId, target, progress: target, claimed: false }));
const initial: GoddessFashionState = {
    roleId: role.id, assetRevision: 1, activeTypes: [], equippedType: 0, tasks, allGoddessesUnlocked: true,
};

function eligibility(): void {
    const { hasReminder, canActivate, smeltLimit, bonus } = GoddessFashionUtils;
    const unfinished = tasks.map(task => ({ ...task, progress: task.target - 1 }));
    const complete = { ...initial, tasks: tasks.map(task => ({ ...task, claimed: true })) };
    assert(!hasReminder({ ...initial, allGoddessesUnlocked: false }, 16000), "五位女神未全解不亮");
    assert(!hasReminder({ ...initial, tasks: unfinished }, 5999));
    assert(hasReminder(initial, 0));
    assert(!canActivate(initial, 1, 0));
    assert(hasReminder(complete, 0));
    assert(canActivate(complete, 1, 0));
    assert(!canActivate({ ...complete, tasks: [] }, 1, 0));
    const first = { ...complete, activeTypes: [1] };
    const second = { ...complete, activeTypes: [1, 2] };
    assert(!hasReminder(first, 5999) && hasReminder(first, 6000));
    assert(!hasReminder(second, 9999) && hasReminder(second, 10000));
    assert(!hasReminder({ ...complete, activeTypes: [1, 2, 3] }, 16000), "未穿戴不亮");
    assert.deepEqual([bonus(first), bonus(second), bonus({ ...complete, activeTypes: [1, 2, 3] })], [1, 4, 9]);
    assert.deepEqual([0, 1, 160, 21474836, 21474837].map(smeltLimit), [0, 1, 160, 21474836, 21474836]);
    const dots = GlobalRedDot.instance;
    dots.set(GameRedDotKey.GODDESS_FASHION, true);
    assert(dots.isVisible(GameRedDotKey.VIP));
    dots.set(GameRedDotKey.GODDESS_FASHION, false);
    assert(!dots.isVisible(GameRedDotKey.VIP));
}

/** 调用道具详情真实来源按钮，换场前先退出弹窗。 */
async function sources(): Promise<void> {
    const config = await ConfigFixtureUtils.installReal();
    const model = new AccountModel();
    model.replace({ busy: false, role: { ...role, level: 59, nickname: "玩家", gold: 0, diamonds: 0 }, error: "" });
    const ui = GlobalUI.instance;
    const { open, openById, toast } = ui;
    const ctl = GoddessFashionController.instance;
    const host = new Node("Host");
    const pages = new ApplicationPages({
        layers: new PageLayers(host), account: { model }, inHome: () => true,
    } as ConstructorParameters<typeof ApplicationPages>[0]);
    const events: unknown[] = [];
    const view = new BagInfoView() as any;
    view.closeAction = () => events.push("close");
    const click = (id: number) => {
        const row = config.getConfig(GlobalConfig.Item, id)!;
        const detail = ItemDetailUtils.read(row, { inventory: true, timed: false });
        assert.equal(detail?.bottomAction, "source");
        view.detail = detail;
        view.showSourceNotice();
    };
    ui.open = (async (ctor: Function) => {
        events.push(ctor);
        return view;
    }) as typeof open;
    ui.openById = (async (id: string, args: any) => {
        events.push([id, args.shopType, args.productId]);
        return view;
    }) as typeof openById;
    ui.toast = () => { events.push("locked"); };
    HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: { worldLevel: 1 } } as any);
    ctl.configure({ deliver: async () => {}, refreshSnapshot: async () => {} }, model);
    ctl.initialize();
    try {
        ctl.sync(true);
        GlobalEvent.instance.emit(GoddessFashionEvent.OPEN, undefined);
        click(902037);
        assert.deepEqual(events, [RulesView, "close", RulesView], "规则窗单独显示门槛，避开殿堂中央培养数值");
        events.length = 0;
        model.replace({ busy: false, role: { ...model.snapshot.role!, level: 60 }, error: "" });
        GlobalEvent.instance.emit(GoddessFashionEvent.OPEN, undefined);
        click(902037);
        click(902036);
        assert.deepEqual(events, [GoddessFashionView, "close", GoddessFashionSmeltView, "close", ["black-market", 100800, 21]]);
        await Promise.resolve();
    } finally {
        ctl.dispose();
        ui.open = open;
        ui.openById = openById;
        ui.toast = toast;
        pages.dispose();
        HeroRosterModel.instance.reset();
        host.destroy();
    }
}

/** 保留出站帧和回调，依次制造断线、过期响应与资产迟到。 */
async function session(): Promise<void> {
    if (!globalThis.crypto) {
        Object.defineProperty(globalThis, "crypto", { value: webcrypto });
    }
    const sent: Array<{ name: string; body: any; answer: (payload: object) => void; fail: (e: Error) => void }> = [];
    const deliver: AccountOperations["deliver"] = async (name, body, accept, fail) => {
        sent.push({ name, body, answer: payload => accept({ name, body: payload, kind: "response", ok: true, version: 1 }), fail });
    };
    const take = (name: string) => {
        const next = sent.shift();
        assert.equal(next?.name, name);
        assert(next);
        return next;
    };
    const receipt = (request: typeof sent[number], state: GoddessFashionState) => ({
        requestId: request.body.requestId, operation: request.name, state,
        roleId: state.roleId, assetRevision: state.assetRevision,
    });
    const ctl = GoddessFashionController.instance;
    const goddess = GoddessController.instance;
    const world = { worldLevel: 1 };
    const inventory = (hearts: number, spirit: number) => {
        BagModel.instance.replaceAll([{ itemId: 902036, quantity: hearts }, { itemId: 902037, quantity: spirit }]
            .filter(row => row.quantity > 0));
    };
    const operators = { deliver, refreshSnapshot: async () => {} };
    ctl.configure(operators, { snapshot: { role } } as AccountModel);
    goddess.configure(operators as AccountOperations);
    ctl.initialize();
    goddess.initialize();
    const moduleHost = {};
    Reflect.get(ApplicationModules.prototype, "watchGoddessFashion").call(moduleHost);
    const ids = new Set<string>();
    let state = initial;
    const settle = (name: string, patch: Partial<GoddessFashionState>) => {
        const request = take(name);
        assert.match(request.body.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert(!ids.has(request.body.requestId));
        ids.add(request.body.requestId);
        state = { ...state, assetRevision: state.assetRevision + 1, ...patch };
        request.answer(receipt(request, state));
        ctl.observeAssets(state.assetRevision);
        assert.deepEqual(ctl.model.state, state);
        return request.body;
    };
    try {
        HeroRosterModel.instance.replace({ status: "ready", heroes: [], godEquipment: world } as any);
        VipModel.instance.update({ level: 12, tasks: [] });
        ctl.observeAssets(1);
        ctl.sync(true);
        ctl.refresh();
        assert(!ctl.open);
        world.worldLevel = 0;
        role.level = 60;
        ctl.refresh();
        assert(!ctl.open && !sent.length);
        world.worldLevel = 1;
        ctl.refresh();
        assert(ctl.open);
        take(read).answer({ ...state, allGoddessesUnlocked: false });
        ctl.claimTask(100100);
        ctl.activate(1);
        ctl.equip(1);
        assert(!sent.length && !ctl.reminder);

        role.level = 70;
        VipModel.instance.update({ level: 13, tasks: [] });
        ctl.observeAssets(2);
        TowerModel.instance.state = { highestCleared: 100 } as any;
        GlobalEvent.instance.emit(TowerEvent.Updated, undefined);
        ProphetModel.instance.replace({ roleId: role.id, revision: 1, totalDraws: 20 } as any, role.id);
        GlobalEvent.instance.emit(ProphetEvent.Updated, undefined);
        GlobalEvent.instance.emit(HeroEvent.StarUpdated, { toStar: 10 } as any);
        await new Promise(resolve => setTimeout(resolve, 750));
        state = { ...state, assetRevision: 2 };
        take(read).answer(state);
        assert(!sent.length && ctl.reminder);
        inventory(160, 0);
        ctl.observeAssets(3);
        state = { ...state, assetRevision: 3 };
        ctl.activate(1);
        assert.equal(sent.length, 0);
        for (const task of tasks) {
            ctl.claimTask(task.taskId);
            ctl.claimTask(task.taskId);
            const next = state.tasks.map(row => row.taskId === task.taskId ? { ...row, claimed: true } : row);
            assert.equal(settle(claim, { tasks: next }).taskId, task.taskId);
            ctl.claimTask(task.taskId);
            assert(!sent.length);
        }
        assert(ctl.reminder);
        ctl.activate(1);
        settle(activate, { activeTypes: [1] });
        assert(!ctl.reminder);
        ctl.activate(1);
        ctl.activate(2);
        ctl.smelt(0);
        ctl.smelt(161);
        assert(!sent.length);
        ctl.smelt(160);
        inventory(0, 16000);
        const recipe = settle(smelt, {});
        assert.equal(recipe.recipeId, 1);
        assert.equal(recipe.quantity, 160);
        assert(ctl.reminder);
        for (const type of [2, 3]) {
            ctl.activate(type);
            inventory(0, type === 2 ? 10000 : 0);
            settle(activate, { activeTypes: state.activeTypes.concat(type) });
            ctl.activate(type);
            assert(!sent.length);
        }
        assert(!ctl.reminder);
        const old = { version: 7, vipLevel: 13 };
        GoddessModel.instance.update(old as any);
        goddess.read();
        const late = take(info);
        ctl.equip(1);
        settle(equip, { equippedType: 1 });
        assert.equal(GoddessModel.instance.snapshot?.equippedFashionId, 10601);
        late.answer(old);
        assert.equal(GoddessModel.instance.snapshot?.equippedFashionId, 10601, "培养同版本旧读不能撤销穿戴");
        take(info).answer({ ...old, equippedFashionId: 10601 });
        ctl.equip(1);
        assert(!sent.length);
        ctl.equip(2);
        settle(equip, { equippedType: 2 });
        assert.equal(GoddessModel.instance.snapshot?.equippedFashionId, 10701);
        ctl.equip(0);
        settle(equip, { equippedType: 0 });
        assert.equal(GoddessModel.instance.snapshot?.equippedFashionId, undefined);
        ctl.equip(0);
        assert(!sent.length);
        // 补单成功必须通知最初的请求方一次。旧连接的迟到包和补读都不能让新窗误关。
        const confirmed: string[] = [];
        GlobalEvent.instance.on(GoddessFashionEvent.SETTLED, moduleHost, id => confirmed.push(id));
        let revision = state.assetRevision;
        for (const [operation, act] of [[equip, () => ctl.equip(1)], [smelt, () => ctl.smelt(1)],
            [activate, () => ctl.activate(2)], [claim, () => ctl.claimTask(100100)]] as const) {
            inventory(1, 6000);
            ctl.observeAssets(++revision);
            ctl.refresh();
            take(read).answer({ ...initial, assetRevision: revision, activeTypes: [1] });
            act();
            const original = take(operation);
            ctl.pause();
            ctl.observeAssets(++revision);
            ctl.sync(true, true);
            const retry = take(operation);
            assert.deepEqual(retry.body, original.body);
            original.answer(receipt(original, initial));
            assert.equal(confirmed.length, 0);
            retry.answer(receipt(retry, initial));
            assert.notEqual(ctl.model.state?.assetRevision, initial.assetRevision);
            state = { ...state, assetRevision: revision };
            take(read).answer(state);
            assert.equal(ctl.model.state, state);
            assert.deepEqual(confirmed.splice(0), [original.body.requestId]);
        }
        ctl.refresh();
        take(read).fail(new SocketFailure("BUSY", "busy"));
        ctl.refresh();
        const stale = take(read);
        ctl.resetSession();
        goddess.resetSession();
        stale.answer(state);
        assert(!ctl.open && !ctl.model.state && !ctl.busy && !ctl.reminder && !GoddessModel.instance.snapshot);
        await new Promise(resolve => setTimeout(resolve, 450));
        assert.equal(sent.length, 0);
    } finally {
        ctl.dispose();
        GlobalEvent.instance.offTarget(moduleHost);
        goddess.dispose();
        HeroRosterModel.instance.reset();
        BagModel.instance.reset();
        VipModel.instance.reset();
        ProphetModel.instance.reset();
        TowerModel.instance.state = null;
    }
}

async function main(): Promise<void> {
    eligibility();
    await session();
    await sources();
    console.log("羁绊幻化 59/60、VIP、四任务、三款激活、原单重试、并发穿脱、红点和背包来源通过。");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
