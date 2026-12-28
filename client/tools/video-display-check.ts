/** 录像列表和聊天卡片专项。使用真实配置与双语资源，隔离列表请求和按钮渲染。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import type { ChatMessage, ChatShareCard } from "../assets/scripts/features/chat/data/ChatData";
import { ChatShareUtils } from "../assets/scripts/features/chat/utils/ChatShareUtils";
import { Node } from "cc";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
import { HeroShareDetailView } from "../assets/scripts/features/video/ui/HeroShareDetailView";
import { HeroCatalog } from "../assets/scripts/features/hero/utils/HeroCatalog";
import { VideoController } from "../assets/scripts/features/video/VideoController";
import { VideoHallView } from "../assets/scripts/features/video/ui/VideoHallView";
import { VideoPersonalView } from "../assets/scripts/features/video/ui/VideoPersonalView";
import { VideoDisplayUtils as Display } from "../assets/scripts/features/video/utils/VideoDisplayUtils";
import { VideoEvent } from "../assets/scripts/features/video/utils/VideoEvent";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const messages = read("config/i18n/ui-strings.json");
const condition = read("client/assets/bundles/resources/config/opencondition.json").rows
    .find(row => row.id === "main_video_studio");
const arena: ChatShareCard = { shareId: "1001", shareType: "VIDEO", videoType: 1,
    attacker: { name: "A" }, defender: { name: "B" } };
const plunder = { ...arena, videoType: 2 };
const hero: ChatShareCard = { shareId: "1002", shareType: "HERO", templateId: 10105007,
    level: 150, star: 11, power: 4_294_967_296 };

/** 发卡人等级不替代查看者等级，普通文本即使长得像分享也不能点开。 */
function chat(): void {
    assert.equal(condition.level, 18);
    const message: ChatMessage = {
        id: "9007199254740993", roleId: "user", name: "测试", avatarId: 1, borderId: 1,
        level: 88, text: "分享了战报", channel: "world", sentAtSeconds: 1_800_028_800,
    };
    const card = (row: ChatMessage, level = 18) => ChatShareUtils.card(row, level, condition.level);
    assert.equal(card(message), undefined);
    for (const share of [arena, plunder, hero]) {
        for (const channel of ["world", "guild"] as const) {
            assert.equal(card({ ...message, share, channel }, 17), undefined);
            assert.equal(card({ ...message, share, channel }), share);
        }
        for (const channel of ["system", "cross", "global", "private", undefined] as const) {
            assert.equal(card({ ...message, share, channel }), undefined);
        }
    }
}

/** 真实列表生命周期只替换滚动和点击挂点，覆盖服务器只开一签、双签、重连和关窗退订。 */
function lists(): void {
    const controller = VideoController.instance;
    const model = controller.model;
    const calls: string[] = [];
    const original = { refreshHall: controller.refreshHall, refreshPersonal: controller.refreshPersonal };
    controller.refreshHall = type => { calls.push("hall" + type); };
    controller.refreshPersonal = kind => { calls.push("personal" + kind); };
    const tabs = [0, 1].map(() => ({ node: { active: false } }));
    const selected = [0, 1].map(() => ({ active: false }));
    const actions = new Map<object, () => void>();
    const empty = { active: false };
    const hall = new VideoHallView();
    const personal = new VideoPersonalView();
    let limit: unknown[] = [];
    const stub = {
        tabs, selected, empty, personal: {}, closeButton: {},
        board: { list: { setData() {} }, scrollToTop() {} },
        limit: { setKey: (...values: unknown[]) => { limit = values; } },
        bindPanelScale() {},
        onClick(target: object, fn: () => void) { actions.set(target, fn); },
    };
    try {
        Object.assign(hall, stub);
        model.commitHall({ enabledTypes: [1], videoType: 1, entries: [] });
        hall.runOpen();
        assert.deepEqual(calls.splice(0), ["hall1", "personal2"]);
        assert.deepEqual(tabs.map(tab => tab.node.active), [true, false]);
        assert.equal(empty.active, true);
        model.commitHall({ enabledTypes: [1, 2], videoType: 1, entries: [] });
        GlobalEvent.instance.emit(VideoEvent.CHANGED, undefined);
        assert.deepEqual(tabs.map(tab => tab.node.active), [true, true]);
        actions.get(tabs[1])!();
        assert.deepEqual(selected.map(item => item.active), [false, true]);
        assert.deepEqual(calls.splice(0), ["hall2"]);
        GlobalEvent.instance.emit(VideoEvent.RECONNECTED, undefined);
        assert.deepEqual(calls.splice(0), ["hall2", "personal2"]);
        hall.runClose();
        Object.assign(personal, stub);
        personal.runOpen();
        assert.deepEqual(calls.splice(0), ["personal1", "personal2"]);
        actions.get(tabs[1])!();
        assert.deepEqual(calls.splice(0), ["personal2"]);
        assert.deepEqual(limit, ["video.limit", 0]);
        GlobalEvent.instance.emit(VideoEvent.RECONNECTED, undefined);
        assert.deepEqual(calls.splice(0), ["personal2"]);
        personal.runClose();
        GlobalEvent.instance.emit(VideoEvent.RECONNECTED, undefined);
        assert.deepEqual(calls, []);
    } finally {
        hall.runDispose();
        personal.runDispose();
        Object.assign(controller, original);
        model.reset();
    }
}

/** 同一模板的两份历史镜像可有不同穿戴，旧卡片不得读到另一条分享的皮肤。 */
function frozenPortrait(): void {
    const model = VideoController.instance.model;
    const root = new Node("mirror");
    const page = root.addComponent(HeroShareDetailView);
    const face = new Node("face");
    const label = { setKey() {} };
    Object.assign(page, {
        face, sender: label, identity: label, growth: label, power: label,
        stats: [label, label, label, label], rows: { list: { setData() {} } },
    });
    const paint = GlobalRes.setSprite;
    const images: unknown[] = [];
    GlobalRes.setSprite = (node, source) => {
        if (node === face && Array.isArray(source)) {
            images.push(source[0]);
        }
    };
    try {
        const hero = { id: "1", templateId: 10105008, star: 5, level: 1 };
        for (const frozen of [{ ...hero, fashionId: 30101001 }, hero]) {
            model.setDetail({ roleId: "viewer", senderRoleId: "sender", senderName: "a", shareId: "1",
                hero: frozen, skills: [], artifacts: [], artifactSlots: [], attributes: [], godEquipment: [] });
            page["render"]();
        }
        assert.deepEqual(images, ["icons/hero/hero-icon_30101001", "icons/hero/hero-icon_20105008"]);
    } finally {
        GlobalRes.setSprite = paint;
        root.destroy();
        model.setDetail(null);
    }
}

/** 对照实际语言包和 UI 词条，整表核对战报名、胜负、英雄名与错误反馈。 */
async function localized(): Promise<void> {
    await ConfigFixtureUtils.installReal();
    const i18n = GlobalI18n.instance;
    for (const locale of ["zh-Hans", "ja"]) {
        await installUiLocale(locale);
        frozenPortrait();
        const ja = locale === "ja";
        for (const [key, texts] of Object.entries(messages)) {
            if (key.startsWith("video.") || key.startsWith("chat.share")) {
                assert.equal(i18n.text(key), texts[locale], key + "/" + locale);
            }
        }
        assert.equal(i18n.t("video.title"), ja ? "映像館" : "录像馆");
        assert.equal(ChatShareUtils.caption(arena), ja ? "競技場" : "竞技场");
        assert.equal(ChatShareUtils.caption(plunder), ja ? "世界ボス略奪" : "世界首领掠夺");
        for (const row of [arena, plunder]) {
            assert.equal(ChatShareUtils.caption(row), i18n.t(Display.typeKey(row.videoType)));
        }
        assert.equal(ChatShareUtils.caption(hero), HeroCatalog.find(hero.templateId)!.name);
        assert.equal(ChatShareUtils.verdict(true), ja ? "攻撃側の勝利" : "进攻方胜利");
        assert.equal(ChatShareUtils.verdict(false), ja ? "攻撃側の敗北" : "进攻方战败");
        assert.equal(i18n.t(Display.resultKey(true)), ja ? "勝利" : "胜利");
        assert.equal(i18n.t(Display.resultKey(false)), ja ? "敗北" : "失败");
        assert.equal(i18n.t(Display.actionKey(false, false)), ja ? "お気に入り" : "收藏");
        assert.equal(i18n.t(Display.actionKey(false, true)), ja ? "登録済み" : "已收藏");
        assert.equal(i18n.t(Display.actionKey(true, true)), ja ? "登録解除" : "取消收藏");
        assert.ok(i18n.t("video.limit", 7).includes("7 / 30"));
        assert.match(Display.time(Date.UTC(2026, 11, 22, 12, 7) / 1000, locale), /12\D22\D+20:07/);
    }
}

chat();
lists();
void localized().then(() => console.log("录像馆显示通过双语列表、开放签、收藏、聊天分享、17/18 级及频道门禁"))
    .catch(error => { console.error(error); process.exitCode = 1; });
