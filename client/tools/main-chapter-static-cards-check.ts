/** 在真实主线页生命周期下核对静态挂机卡片、权威阵容刷新、战斗切换与资源释放。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Button, Label, Node, Sprite, SpriteFrame, Tween, UIOpacity, UITransform, view } from "cc";
import { MainChapterView } from "../assets/scripts/features/battle/ui/MainChapterView";
import { MainChapterController } from "../assets/scripts/features/battle/MainChapterController";
import { MainChapterModel } from "../assets/scripts/features/battle/MainChapterModel";
import { BattleSpineService } from "../assets/scripts/features/battle/ui/BattleSpineService";
import { HeroRosterModel } from "../assets/scripts/features/hero/HeroRosterModel";
import { HeroRosterEvent } from "../assets/scripts/features/hero/utils/HeroRosterEvent";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";

const prefab = JSON.parse(readFileSync("client/assets/bundles/module/battle/prefabs/MainChapterView.prefab", "utf8"));
const binding = prefab.find((item: any) => item.battleHost);
assert(binding.idleCards, "主线预制体应绑定六个静态卡位");
const rows = JSON.parse(readFileSync("client/assets/bundles/resources/config/herotype.json", "utf8")).rows.slice(0, 7);
const heroes = rows.map((row: any, i: number) =>
    ({ id: "hero-" + i, templateId: row.type, level: 100 + i, star: i === 5 ? 10 : i + 1 }));

/** 解析实际卡片节点树和主页面板引用，只实例化测试用到的引擎组件。 */
function loadPage(): any {
    const root = new Node("Chapter");
    root.addComponent(UITransform);
    const page = root.addComponent(MainChapterView) as any;
    const attach = (id: number, parent: Node): Node => {
        const row = prefab[id];
        const node = new Node(row._name);
        node.active = row._active;
        node.parent = parent;
        node.setPosition(row._lpos.x, row._lpos.y, 0);
        for (const ref of row._components) {
            const data = prefab[ref.__id__];
            switch (data.__type__) {
                case "cc.UITransform":
                    node.addComponent(UITransform).setContentSize(data._contentSize.width, data._contentSize.height);
                    break;
                case "cc.Sprite": node.addComponent(Sprite); break;
                case "cc.Label": node.addComponent(Label); break;
                default: assert.fail("静态卡位包含额外组件 " + data.__type__);
            }
        }
        for (const child of row._children) {
            attach(child.__id__, node);
        }
        return node;
    };
    page.idleCards = attach(binding.idleCards.__id__, root);
    page.idleQualityFrames = binding.idleQualityFrames.map((frame: any, index: number) => {
        const meta = JSON.parse(readFileSync("client/assets/bundles/module/common/ui/chrome/other_rare-" + index + ".png.meta", "utf8"));
        assert.equal(frame.__uuid__, meta.uuid + "@f9941");
        return new SpriteFrame();
    });
    for (const key of ["panel", "battleHost", "idleChestHost", "idleBubble"]) {
        page[key] = new Node(prefab[binding[key].__id__]._name);
        page[key].parent = root;
    }
    const component = (ref: any) => {
        const row = prefab[ref.__id__];
        const node = new Node(prefab[row.node.__id__]._name);
        node.parent = root;
        const type = { "cc.Label": Label, "cc.Button": Button, "cc.UIOpacity": UIOpacity, "cc.Sprite": Sprite }[row.__type__];
        return node.addComponent(type as any);
    };
    for (const key of ["stageLabel", "statusLabel", "challengeLabel", "idleTimeLabel", "goldRateLabel",
        "roleExpRateLabel", "heroExpRateLabel", "idleBubbleLabel", "challengeButton", "quickBattleButton", "powerButton",
        "idleClaimButton", "idleChestHitButton", "rewardInfoButton", "clearRewardButton", "idleProgress", "idleIncomeOpacity"]) {
        page[key] = component(binding[key]);
    }
    for (const key of ["previousIncomeLabels", "currentIncomeLabels"]) {
        page[key] = binding[key].map(component);
    }
    page.refreshChapterBackground = () => {};
    return page;
}

/** 名册事件与实际布阵保存走同一个通知，旧挂机快照刻意保留不同的英雄。 */
function deploy(positions: number[]): void {
    const roster = HeroRosterModel.instance;
    roster.replace({ status: "ready", heroes, error: "", mainFormation: {
        formationId: 1, version: 1, unlockedIds: [1], assistanceUnlocked: true,
        slots: positions.map((position, i) => ({ position, heroId: heroes[i].id })),
    } });
    GlobalEvent.instance.emit(HeroRosterEvent.Updated, { revision: roster.snapshot.revision });
}

/** 用实际生命周期跑完等待、换阵、播放和关闭后的异步交付。 */
async function main(): Promise<void> {
    const page = loadPage();
    const cards = page.idleCards as Node;
    const initial = GlobalEvent.instance.listenerCount(HeroRosterEvent.Updated);
    const requests: Array<() => void> = [];
    const portrait = (cell: Node) => cell.getChildByName("Portrait")!.getComponent(Sprite)!.spriteFrame;
    const countImages = () => cards.children.filter(portrait).length;
    const flush = async () => {
        for (const deliver of requests.splice(0)) {
            deliver();
        }
        await Promise.resolve();
    };
    const mounts: string[] = [];
    const original = {
        scope: ResourceAssetsUtils.createAssetScope, recover: MainChapterController.instance.recoverPendingOnEntry,
        host: GlobalUI.instance.setResidentHost, mount: BattleSpineService.instance.mountNamedSpine,
        stop: Tween.stopAllByTarget, size: view.getVisibleSize, config: ProjectConfigStore.instance.getConfig,
    };
    try {
        // 只阻塞底层加载，让真实 GlobalRes 在换位和关窗时处理图片所有权及迟到交付。
        ResourceAssetsUtils.createAssetScope = () => ({
            load: (target: { assetPath: string }) => new Promise(resolve => {
                requests.push(() => resolve(Object.assign(new SpriteFrame(), { name: target.assetPath })));
            }),
            dispose: () => {},
        }) as any;
        MainChapterController.instance.recoverPendingOnEntry = async () => {};
        GlobalUI.instance.setResidentHost = () => () => {};
        BattleSpineService.instance.mountNamedSpine = (_node, stem) => { mounts.push(stem); };
        Tween.stopAllByTarget = () => {};
        ProjectConfigStore.instance.getConfig = ((table: string, id: number) =>
            table === GlobalConfig.HeroType ? rows.find((row: any) => row.type === id) : null) as typeof original.config;
        MainChapterModel.instance.state = { maxCleared: 2, challengeLimit: 8, pendingBattleId: null, assetRevision: 2 };
        MainChapterModel.instance.idle = { rewardStage: 2, serverTime: 100, startedAt: 20, frequency: 60, maxSeconds: 3600,
            rates: [{ itemId: 900001, quantity: 10 }], slots: [{ position: 7, heroId: heroes[6].id }] };
        deploy([]);
        page.runOpen();
        const levels = () => cards.children.map(child => child.getChildByName("Level")!.getComponent(Label)!.string);
        assert.equal(cards.active, true);
        assert.deepEqual(levels(), ["", "", "", "", "", ""]);
        assert.equal(countImages(), 0);
        assert.equal(page.challengeButton.interactable, true);
        assert.equal(page.quickBattleButton.interactable, true);
        assert.equal(page.powerButton.interactable, true);
        assert.equal(page.stageLabel.string, "3");
        deploy([2, 3, 5, 6, 7, 8, 9]);
        assert.deepEqual(levels(), ["101", "100", "105", "103", "102", "104"]);
        await flush();
        assert.equal(countImages(), 6);
        assert.equal(portrait(cards.getChildByName("P_Front_C")!)?.name, "icons/hero/hero-icon_20101001");
        assert.equal(cards.getChildByName("P_Front_R")!.getComponent(Sprite)!.spriteFrame, page.idleQualityFrames[5]);
        for (const [width, height] of [[360, 1280], [640, 1280], [720, 1500], [960, 1280]]) {
            view.getVisibleSize = () => ({ width, height });
            page.fitViewport();
            const frame = cards.getComponent(UITransform)!.contentSize;
            assert(frame.width * cards.scale.x < width);
            assert(cards.position.y - frame.height * cards.scale.y / 2 > page.panel.position.y + 234 * page.panel.scale.y);
            assert(cards.position.y + frame.height * cards.scale.y / 2 < 190);
        }
        for (let i = 0; i < 120; i++) {
            page.update(1);
        }
        assert.deepEqual(mounts, ["res-block"]);
        assert.equal(page.battleHost.children.length, 0);
        page.playing = true;
        page.render();
        assert.equal(cards.active, false);
        deploy([5]);
        assert.equal(cards.active, false);
        page.playing = false;
        page.render();
        assert.equal(cards.active, true);
        assert.deepEqual(levels(), ["", "", "", "", "100", ""]);
        assert.equal(countImages(), 0, "换阵后新头像到达前不能继续展示旧英雄");
        const delayed = requests.splice(0);
        assert.equal(delayed.length, 1);
        deploy([2]);
        await flush();
        delayed[0]();
        await Promise.resolve();
        assert.equal(countImages(), 1);
        assert.equal(portrait(cards.getChildByName("P_Back_C")!), null, "旧阵容迟到的头像不得回填");
        deploy([5]);
        assert.equal(requests.length, 1);
        page.runClose();
        await flush();
        assert.equal(countImages(), 0);
        assert.equal(GlobalEvent.instance.listenerCount(HeroRosterEvent.Updated), initial);
        deploy([2]);
        assert.equal(requests.length, 0);
        assert.equal(countImages(), 0);
    } finally {
        page.runClose();
        page.node.destroy();
        ResourceAssetsUtils.createAssetScope = original.scope;
        MainChapterController.instance.recoverPendingOnEntry = original.recover;
        GlobalUI.instance.setResidentHost = original.host;
        BattleSpineService.instance.mountNamedSpine = original.mount;
        Tween.stopAllByTarget = original.stop;
        view.getVisibleSize = original.size;
        ProjectConfigStore.instance.getConfig = original.config;
    }
    console.log("PASS static idle: serialized 6 slots, roster refresh, responsive layout, combat toggle, listener and sprite cleanup");
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
