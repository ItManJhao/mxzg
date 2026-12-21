/** 离线验证基金与礼包自选箱候选、Prefab 与前端兑换，包括满员、重连及换号。 */
import { strict as assert } from "node:assert";
import { existsSync } from "node:fs";
import { readFixture as read } from "./CommonPanelFixture";
import { Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { Protocol } from "../assets/scripts/game/protocol/Protocol";
import { BagController } from "../assets/scripts/features/bag/BagController";
import { BagModel } from "../assets/scripts/features/bag/BagModel";
import { BAG_CHOICE_OPTIONS } from "../assets/scripts/features/bag/data/BagChoiceOptionTable";
import type { BagChoiceCommand, BagChoiceOptionData, BagChoiceReceipt } from "../assets/scripts/features/bag/data/BagChoiceData";
import type { AccountOperations } from "../assets/scripts/features/account/AccountOperations";
import { BagChoiceCellView } from "../assets/scripts/features/bag/ui/BagChoiceCellView";
import { BagChoiceView } from "../assets/scripts/features/bag/ui/BagChoiceView";
import { BagInfoView } from "../assets/scripts/features/bag/ui/BagInfoView";
import { BagItemCatalog } from "../assets/scripts/features/bag/utils/BagItemCatalog";
import { BagChoiceUtils } from "../assets/scripts/features/bag/utils/BagChoiceUtils";
import { ItemDetailUtils } from "../assets/scripts/features/bag/utils/ItemDetailUtils";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { SuperContent } from "../assets/scripts/kernel/framework/ui/SuperContent";
import type { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { SocketFailure } from "../assets/scripts/kernel/network/GlobalSocket";
import { HeroRosterController } from "../assets/scripts/features/hero/HeroRosterController";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import type { RewardNotice } from "../assets/scripts/features/reward/data/RewardNoticeData";
import { installUiLocale } from "./LocalizedUiFixture";

const BAG = "client/assets/bundles/module/bag/";
const BOXES = [905301, 905302] as const;
const FIXED_HERO_BOXES = [[905303, 3, 15], [905304, 4, 8]] as const;
const PACK_BOXES = [[905215, 5, 9], [905311, 11, 5], [905312, 13, 2], [905323, 21, 2], [908407, 25, 3]] as const;
const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs");
const config = ProjectConfigStore.instance;
const i18n = GlobalI18n.instance;

/** 登录后的额外配置组，与应用一致使用当前语种消息行。 */
async function setLocale(locale: string): Promise<void> {
    await installUiLocale(locale);
    await config.prepare([GlobalConfig.Item, GlobalConfig.HeroType, GlobalConfig.Language], undefined, locale);
    assert.equal(i18n.locale, locale);
}

/** 以服务端同源规则核对结构、数量、顺序、真实配置和两语头像。 */
function checkOptions(locale: string): string[][] {
    const rules = read("backend/src/main/resources/gameplay/bag-choice-rules.json");
    const cards: Array<{ key: number; templateId: number; star: number }> =
        read("backend/src/main/resources/gameplay/fixed-hero-cards.json").cards;
    for (const group of [1, 2, ...FIXED_HERO_BOXES.map(([, group]) => group), ...PACK_BOXES.map(([, group]) => group)]) {
        const projected = rules.options.filter((entry: { group: number }) => entry.group === group)
            .map((entry: { optionIndex: number; rewards: Array<{ itemId: number; quantity: number }> }) => {
                assert.equal(entry.rewards.length, 1);
                const reward = { optionIndex: entry.optionIndex, ...entry.rewards[0] };
                const item = config.requireConfig(GlobalConfig.Item, reward.itemId);
                if (item.type !== 9) {
                    return reward;
                }
                const card = cards.find(candidate => candidate.key === item.use_value);
                assert(card);
                return { ...reward, hero: { templateId: card.templateId, star: card.star } };
            });
        assert.deepEqual(BAG_CHOICE_OPTIONS[group], projected);
    }
    assert.deepEqual(BOXES.map(id => BagChoiceUtils.options(id).length), [21, 19]);
    const materialNames = PACK_BOXES.map(([itemId, group, count]) => {
        assert(BagChoiceUtils.supports(itemId));
        assert.equal(config.requireConfig(GlobalConfig.Item, itemId).use_value, group);
        const options = BagChoiceUtils.options(itemId);
        assert.equal(options.length, count);
        return options.map((option, index) => {
            const reward = BAG_CHOICE_OPTIONS[group]![index];
            const item = config.requireConfig(GlobalConfig.Item, reward.itemId);
            assert.equal(option.optionIndex, reward.optionIndex);
            assert.equal(option.quantity, reward.quantity);
            assert.equal(option.name, i18n.text(item.name!));
            assert.equal(option.element, undefined);
            assert.equal(option.star, undefined);
            assert(existsSync(resolveBundleFile(option.icon + ".png")), option.icon);
            assert(existsSync(resolveBundleFile(option.frame + ".png")), option.frame);
            return option.name;
        });
    });
    const heroNames = [...BOXES, ...FIXED_HERO_BOXES.map(([itemId]) => itemId)].map((itemId, index) => {
        const choices = BagChoiceUtils.options(itemId);
        const group = index + 1;
        assert(BagChoiceUtils.supports(itemId));
        assert.equal(config.requireConfig(GlobalConfig.Item, itemId).use_value, group);
        const expectedElements = group % 2 === 1 ? [1, 2, 3] : [4, 5];
        assert.deepEqual(Array.from(new Set(choices.map(option => option.element))), expectedElements);
        const configured = BAG_CHOICE_OPTIONS[group]!;
        assert.equal(choices.length, configured.length);
        return choices.map((option, slot) => {
            const reward = configured[slot];
            const templateId = reward.hero?.templateId ?? reward.itemId;
            const hero = config.requireConfig(GlobalConfig.HeroType, templateId);
            assert.equal(option.optionIndex, reward.optionIndex);
            assert.equal(option.quantity, reward.quantity);
            assert.equal(hero.star, reward.hero ? 4 : 5);
            assert.equal(option.star, 5);
            assert.equal(hero.elem, option.element);
            const word = i18n.text(String(templateId));
            assert(word, locale + "语种包缺少英雄名称：" + templateId);
            assert.equal(option.name, word.trim());
            assert(existsSync(resolveBundleFile(option.frame + ".png")), option.frame);
            assert(existsSync("client/assets/bundles/module/" + option.icon + ".png"), option.icon);
            return option.name;
        });
    });
    return heroNames.concat(materialNames);
}

/** 预制体保存九宫背景、原皮确认按钮、网格裁剪和实际 Cell 绑定。 */
function checkPrefabs(): void {
    const viewPath = BAG + "prefabs/BagChoiceView.prefab";
    const cellPath = BAG + "prefabs/BagChoiceCellView.prefab";
    const view = read(viewPath);
    const cell = read(cellPath);
    const binding = view.find((data: any) => data.heroScroll && data.selectedName);
    assert(binding);
    for (const [field, type] of Object.entries({
        panel: "cc.UITransform", btnConfirm: "cc.Button", btnClose: "cc.Button",
        titleLabel: "cc.Label", itemName: "cc.Label", selectedName: "cc.Label",
    })) {
        assert.equal(view[binding[field].__id__].__type__, type);
    }
    assert.deepEqual(UIRegistry.viewSpecOf(BagChoiceView)?.modal, { mask: true, closeOnOutside: true });
    const scroll = view[binding.heroScroll.__id__];
    const content = view[scroll._content.__id__];
    const port = view[content._parent.__id__];
    assert.equal(port._parent.__id__, scroll.node.__id__);
    assert(port._components.some((field: any) => view[field.__id__].__type__ === "cc.Mask"));
    const grid = content._components.map((field: any) => view[field.__id__]).find((data: any) => data.cellPrefab);
    assert.equal(grid.columns, 4);
    assert.equal(grid.cellPrefab.__uuid__, read(cellPath + ".meta").uuid);
    const cellBinding = cell.find((data: any) => data.elementFrames && data.selectMark);
    assert.equal(cellBinding.elementFrames.length, 5);
    assert.equal(cell[cellBinding.button.__id__].__type__, "cc.Button");
    assert.equal(cell[cellBinding.selectMark.__id__]._active, false);
    assert.equal(cell[cellBinding.frame.__id__]._name, "QualityFrame");
    assert.equal(cell[cellBinding.quantityLabel.__id__].__type__, "cc.Label");
    assert.equal(cellBinding.stars.length, 5);
    assert.equal(cell.filter((data: any) => /^Star[1-5]$/.test(data._name)).length, 5);
}

/** 用真实控制器和视图生命周期，列表替身仅提供生产事件与展示入口。 */
function choiceView(itemId: number) {
    const node = new Node("BagChoice");
    node.addComponent(UITransform).setContentSize(640, 1280);
    const view = node.addComponent(BagChoiceView);
    view.panel = new Node("Panel").addComponent(UITransform);
    view.panel.setContentSize(584, 754);
    view.panel.node.parent = node;
    view.btnConfirm = new Node("Confirm").addComponent(Button);
    view.btnClose = new Node("Close").addComponent(Button);
    view.titleLabel = new Node("Title").addComponent(Label);
    view.itemName = new Node("ItemName").addComponent(Label);
    view.selectedName = new Node("SelectedName").addComponent(Label);
    const cell = new Node("ChoiceCell").addComponent(BagChoiceCellView);
    cell.portrait = new Node("Portrait");
    cell.portrait.addComponent(Sprite);
    cell.element = new Node("Element").addComponent(Sprite);
    cell.elementFrames = Array.from({ length: 5 }, () => new SpriteFrame());
    cell.stars = Array.from({ length: 5 }, () => new Node("Star"));
    cell.quantityLabel = new Node("Quantity").addComponent(Label);
    cell.nameLabel = new Node("HeroName").addComponent(Label);
    cell.selectMark = new Node("Selected");
    let options: readonly BagChoiceOptionData[] = [];
    let testedIndex = 0;
    let closes = 0;
    const list = new Node("Content");
    const refresh = () => {
        const option = options[testedIndex];
        if (option) {
            list.emit(SuperContent.RENDER_ITEM, cell.node, option, testedIndex);
        }
    };
    view.heroScroll = {
        list: { node: list, setData: (rows: readonly BagChoiceOptionData[]) => { options = rows; refresh(); }, refresh,
            clear: () => { options = []; } },
        toStart: () => {},
    } as unknown as SuperScroll;
    view.close = () => { closes++; view.runClose(); };
    view.runOpen({ itemId });
    return { view, cell, closes: () => closes, select(index: number) {
        testedIndex = index;
        list.emit(SuperContent.SELECT_ITEM, options[index], index);
    } };
}

/** 真实详情按钮只传当前持有的物品配置 ID。 */
function checkEntry(): void {
    const node = new Node("BagInfo");
    const view = node.addComponent(BagInfoView);
    view.btnEnter = new Node("UseButton").addComponent(Button);
    view.rare = new Node("QualityFrame");
    view.rare.addComponent(Sprite);
    const selected: number[] = [];
    const itemId = BOXES[0];
    const row = config.requireConfig(GlobalConfig.Item, itemId);
    const detail = ItemDetailUtils.read(row, { inventory: true });
    assert(detail?.showUse);
    assert(detail.useLabel.length > 0);
    Object.assign(view, { args: { source: "inventory", key: "stack:" + itemId, tab: "item",
        onUseItem: (id: number, action: string) => {
            assert.equal(action, "choice");
            selected.push(id);
        } } });
    view.show(BagItemCatalog.face(itemId, 1), () => {}, () => {}, detail);
    view.btnEnter.node.emit(Button.EventType.CLICK);
    assert.deepEqual(selected, [itemId]);
    view.onClose();
    node.destroy();
}

/** 选择、满员提示、单次成功、断线复用原编号和换号丢弃迟到回包。 */
function checkRedeem(): void {
    type Delivery = Parameters<AccountOperations["deliver"]>;
    const bag = BagController.instance;
    const roster = new HeroRosterController(HeroRosterModel.instance);
    const sent: Array<{ command: BagChoiceCommand; received: Delivery[2]; failed: Delivery[3] }> = [];
    const rewards: RewardNotice[] = [];
    const toasts: string[] = [];
    const oldToast = GlobalUI.instance.toast;
    const oldSprite = GlobalRes.setSprite;
    GlobalUI.instance.toast = text => { toasts.push(text); };
    GlobalRes.setSprite = () => {};
    bag.configure({
        send: () => { throw new Error("自选兑换需要保留调用方的请求编号"); },
        deliver: async (name, body, received, failed) => {
            assert.equal(name, Protocol.BAG_CHOICE_USE);
            sent.push({ command: body as BagChoiceCommand, received, failed });
        },
    }, { restoreActual: () => "queued", restore: reward => { rewards.push(reward); } });
    bag.initialize();
    roster.initialize();
    const hero = { id: "01000000-1111-4111-8111-111111111111", templateId: 10105023, level: 1, star: 5 };
    const stock = [...BOXES, ...PACK_BOXES.map(([itemId]) => itemId)].map(itemId => ({ itemId, quantity: 2 }));
    const snapshot = { initial: { revision: 3, inventory: stock, heroes: [] } };
    const makeReceipt = (command: BagChoiceCommand): BagChoiceReceipt => ({
        itemId: command.itemId, optionIndex: command.optionIndex, quantity: command.quantity, assetRevision: 4,
        rewards: {
            roleId: "test-role", requestId: command.requestId, schemaVersion: 1, mode: "POPUP", assetRevision: 4,
            receiptId: "02000000-1111-4111-8111-111111111111", items: [],
            heroes: [{ instanceId: hero.id, templateId: hero.templateId, star: hero.star }],
        },
    });
    const answer = (index: number, body = makeReceipt(sent[index].command)) => {
        const received = sent[index].received;
        received({ version: 1, name: Protocol.BAG_CHOICE_USE, kind: "response", ok: true, body } as Parameters<typeof received>[0]);
    };
    const clickConfirm = (view: BagChoiceView) => view.btnConfirm!.node.emit(Button.EventType.CLICK);
    try {
        bag.onNotify(Protocol.SESSION_LOGIN, snapshot);
        checkEntry();
        const first = choiceView(BOXES[0]);
        assert.equal(first.view.btnConfirm!.interactable, false);
        first.select(0);
        assert.equal(first.view.btnConfirm!.interactable, true);
        assert.equal(first.cell.selectMark!.active, true);
        assert.equal(first.view.selectedName!.string, first.cell.nameLabel!.string);
        clickConfirm(first.view);
        clickConfirm(first.view);
        assert.equal(sent.length, 1);
        assert.deepEqual([sent[0].command.itemId, sent[0].command.quantity, sent[0].command.optionIndex], [905301, 1, 1]);
        assert.match(sent[0].command.requestId, /^[a-f0-9-]{36}$/);
        assert.equal(first.view.btnConfirm!.interactable, false);
        sent[0].failed(new SocketFailure("BAG_CHOICE_CAPACITY_FULL", "英雄名册剩余容量不足"));
        assert.deepEqual(toasts, ["英雄名册剩余容量不足"]);
        assert.equal(first.closes(), 0);
        assert.equal(first.view.btnConfirm!.interactable, true);
        clickConfirm(first.view);
        assert.notEqual(sent[1].command.requestId, sent[0].command.requestId);
        answer(1);
        answer(1);
        assert.equal(first.closes(), 1);
        assert.equal(rewards.length, 1, "重复交付不会重复递交反馈");
        assert.equal(rewards[0].heroes?.[0].instanceId, hero.id);
        assert.equal(BagModel.instance.quantity(905301), 2, "回执不在本地扣仓");
        assert.equal(HeroRosterModel.instance.snapshot.heroes.length, 0, "回执不在本地创建英雄");
        const committed = { initial: { revision: 4, inventory: [{ itemId: 905301, quantity: 1 }, ...stock.slice(1)], heroes: [hero] } };
        bag.onNotify(Protocol.SESSION_AUTHENTICATE, committed);
        roster.onNotify(Protocol.SESSION_AUTHENTICATE, committed);
        assert.equal(BagModel.instance.quantity(905301), 1);
        assert.equal(HeroRosterModel.instance.snapshot.heroes[0].id, hero.id);

        const next = choiceView(BOXES[1]);
        next.select(18);
        clickConfirm(next.view);
        assert.equal(sent[2].command.optionIndex, 40);
        next.view.close();
        sent[2].failed(new SocketFailure("DISCONNECTED"));
        const reopened = choiceView(BOXES[1]);
        assert.equal(reopened.view.btnConfirm!.interactable, false);
        bag.onNotify(Protocol.SESSION_AUTHENTICATE, committed);
        assert.deepEqual(sent[3].command, sent[2].command, "重连重放同一个命令");
        answer(3);
        assert.equal(reopened.closes(), 0, "旧窗口的结果不关闭新选择窗口");

        reopened.select(0);
        clickConfirm(reopened.view);
        const invalid = makeReceipt(sent[4].command);
        answer(4, { ...invalid, optionIndex: 24 });
        assert.equal(rewards.length, 2, "错配回执不触发奖励");
        assert(reopened.view.btnConfirm!.interactable);
        clickConfirm(reopened.view);
        bag.resetSession();
        assert.equal(reopened.closes(), 1, "角色变化关闭旧自选窗口");
        answer(5);
        assert.equal(rewards.length, 2, "旧会话迟到回执不能补弹奖");
        assert.equal(bag.boxBusy, false);

        bag.onNotify(Protocol.SESSION_LOGIN, snapshot);
        for (const [itemId, group] of PACK_BOXES) {
            const pack = choiceView(itemId);
            assert.equal(pack.view.titleLabel!.string, i18n.t("bag.choiceRewardTitle"));
            assert.equal(pack.view.selectedName!.string, i18n.t("bag.choiceSelectReward"));
            const [option] = BAG_CHOICE_OPTIONS[group]!;
            pack.select(0);
            assert.equal(pack.cell.element!.node.active, false);
            assert(pack.cell.stars.every(star => !star.active));
            assert.equal(pack.cell.quantityLabel!.node.active, true);
            assert.equal(pack.cell.quantityLabel!.string, "×" + option.quantity);
            assert(pack.view.selectedName!.string.endsWith(" ×" + option.quantity));
            clickConfirm(pack.view);
            const index = sent.length - 1;
            const command = sent[index].command;
            assert.deepEqual([command.itemId, command.quantity, command.optionIndex], [itemId, 1, option.optionIndex]);
            const receipt = makeReceipt(command);
            const items = [{ itemId: option.itemId, credited: option.quantity }];
            answer(index, { ...receipt, rewards: { ...receipt.rewards, heroes: [], items } });
            assert.deepEqual(rewards.at(-1)?.items, items);
            assert.equal(pack.closes(), 1);
            pack.view.node.destroy();
        }
    } finally {
        bag.dispose();
        roster.dispose();
        GlobalUI.instance.toast = oldToast;
        GlobalRes.setSprite = oldSprite;
    }
}

async function main(): Promise<void> {
    config.initialize(async file => file === "config/language" ? { rows: i18n.rows() }
        : read("client/assets/bundles/resources/" + file + ".json"));
    await setLocale("ja");
    const japanese = checkOptions("ja");
    await setLocale("zh-Hans");
    const chinese = checkOptions("zh-Hans");
    assert.notDeepEqual(japanese, chinese);
    checkPrefabs();
    checkRedeem();
    console.log("自选箱：21/19/9/5/3 候选、双语名称、道具与头像、真实回执、重连及换号通过。");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
