/** 主城、角色详情与选服回归：验证资料入口、区服列表交互、全局反馈和关闭清理。 */
import { ConfigFixtureUtils } from "./ConfigFixtureUtils";
import { installUiLocale } from "./LocalizedUiFixture";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import { Button, EditBox, Label, Mask, Node, Prefab, Sprite, UITransform, Vec3 } from "cc";
import { CityChatDrag } from "../assets/scripts/features/city/ui/CityChatDrag";
import { HomeView } from "../assets/scripts/features/home/ui/HomeView";
import { GlobalEvent } from "../assets/scripts/kernel/framework/GlobalEvent";
import { HeroFashionEvent } from "../assets/scripts/features/fashion/utils/HeroFashionEvent";
import { RoleProfileEvent } from "../assets/scripts/features/account/utils/RoleEvent";
import { RolePersonalChoiceView } from "../assets/scripts/features/account/ui/RolePersonalChoiceView";
import { RoleProfileView } from "../assets/scripts/features/account/ui/RoleProfileView";
import { RoleSettingsView } from "../assets/scripts/features/account/ui/RoleSettingsView";
import { ServerPickerView } from "../assets/scripts/features/account/ui/ServerPickerView";
import { ServerCellView } from "../assets/scripts/features/account/ui/ServerCellView";
import { ServerSelectionController } from "../assets/scripts/features/account/ServerSelectionController";
import { AccountModel } from "../assets/scripts/features/account/AccountModel";
import { RoleController } from "../assets/scripts/features/account/RoleController";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../assets/scripts/kernel/framework/ui/UIRegistry";
import { UILayer } from "../assets/scripts/kernel/framework/ui/UILayer";
import { SuperContent, SuperLayout } from "../assets/scripts/kernel/framework/ui/SuperContent";
import { SuperScroll } from "../assets/scripts/kernel/framework/ui/SuperScroll";
import { CityChromeView } from "../assets/scripts/features/city/ui/CityChromeView";
import { GameRedDotKey } from "../assets/scripts/features/common/utils/GameRedDotKey";
import { PrefabLoader } from "../assets/scripts/kernel/framework/assets/PrefabLoader";
import { RedDotBinding } from "../assets/scripts/kernel/framework/ui/RedDotBinding";
import { GlobalRedDot } from "../assets/scripts/kernel/framework/ui/GlobalRedDot";
import { SkillAuditView } from "../assets/scripts/features/battle/ui/SkillAuditView";
import { SkillAuditUtils } from "../assets/scripts/features/battle/utils/SkillAuditUtils";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { ConfigUnavailable } from "../assets/scripts/kernel/config/GlobalConfigStore";
import { GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";

class ChromeFixture extends CityChromeView {
  closedCount = 0; disposedCount = 0;
  identity = ""; currencies: string[] = []; level = ""; power = ""; tabs: any[] = [];
  onOpen(): void { this.beginOpen(); }
  completeLoading(): void { this.finishOpen(); }
  setIdentity(name: string): void { this.identity = name; }
  setCurrencies(gold: string, diamonds: string): void { this.currencies = [gold, diamonds]; }
  setLevelBadge(level: string): void { this.level = level; }
  setPower(power: string): void { this.power = power; }
  setAvatar(): void {}
  setCityExtras(): void {}
  setTabs(tabs: any[]): void { this.tabs = tabs; }
  onClose(): void { this.closedCount++; }
  dispose(): void { this.disposedCount++; }
}
/** 装配主城及当前个人空间与独立设置窗的序列化控件替身。 */
function fixture() {
  const home = new Node("Home").addComponent(HomeView);
  const cityNode = home.contentRoot = new Node("SafeContent");
  cityNode.parent = home.node;
  home.backgroundRoot = new Node("LongBackground");
  home.backgroundRoot.parent = home.node;
  home.btnMainline = new Node("BtnMainline");
  home.btnMainline.parent = cityNode;
  home.btnMainline.addComponent(Button);
  home.btnDirectory = new Node("BtnDirectory");
  home.btnDirectory.parent = cityNode;
  home.btnDirectory.addComponent(Button);
  const title = new Node("Title");
  title.parent = home.btnDirectory;
  title.addComponent(Label);
  const anchor = new Node("RedDotAnchor");
  anchor.parent = home.btnDirectory;
  const chromeNode = new Node("CityChromeView"); const chrome = chromeNode.addComponent(ChromeFixture);
  home.chromePrefab = { _instantiate: () => chromeNode } as unknown as Prefab;
  home.chromeHost = new Node("ChromeLayer");
  const profileNode=new Node("RoleProfileView"),profile=profileNode.addComponent(RoleProfileView);
  profile.gmBadgeButton = new Node("PersonalSpaceBadge").addComponent(Button);
  profile.nickname=new Node("Name").addComponent(Label);profile.roleId=new Node("Id").addComponent(Label);profile.level=new Node("Level").addComponent(Label);
  profile.guildLabel = new Node("GuildName").addComponent(Label);
  profile.closeButton=new Node("Close").addComponent(Button);profile.settingsButton=new Node("Settings").addComponent(Button);
  profile.portraitButton = new Node("PortraitButton").addComponent(Button);
  profile.renameButton = new Node("RenameButton").addComponent(Button);
  profile.imageButton = new Node("ImageButton").addComponent(Button);
  profile.titleButton = new Node("TitleButton").addComponent(Button);
  profile.honorButton = new Node("HonorButton").addComponent(Button);
  profile.emptyShowcase = new Node("NoDeployedHeroes").addComponent(Label);
  for (let index = 0; index < 8; index++) {
    profile.showcaseButtons.push(new Node(`ShowcaseButton${index}`).addComponent(Button));
    profile.showcaseFaces.push(new Node(`ShowcaseFace${index}`));
    profile.showcaseFrames.push(new Node(`ShowcaseFrame${index}`));
    profile.showcaseLevels.push(new Node(`ShowcaseLevel${index}`).addComponent(Label));
    profile.showcaseHighStars.push(new Node(`ShowcaseHighStars${index}`).addComponent(Label));
    for (let star = 0; star < 5; star++) {
      profile.showcaseStars.push(new Node(`ShowcaseStar${index}-${star}`));
    }
  }
  const settings = new Node("RoleSettingsView").addComponent(RoleSettingsView);
  settings.serverName = new Node("ServerName").addComponent(Label);
  settings.closeButton = new Node("SettingsCloseButton").addComponent(Button);
  settings.musicButton = new Node("MusicButton").addComponent(Button);
  settings.musicCheck = new Node("MusicCheck");
  settings.effectsButton = new Node("EffectsButton").addComponent(Button);
  settings.effectsCheck = new Node("EffectsCheck");
  settings.logoutButton = new Node("LogoutButton").addComponent(Button);
  chrome.experienceFill = new Node("ExperienceFill").addComponent(Sprite);
  chrome.avatar=new Node("Avatar");chrome.avatar.addComponent(Button);
  return { home, cityNode, chrome, profile, settings };
}

/** 使用实际列表和区服格子，在引擎替身中验证重绘与复用后的点击。 */
function makeServerPickerScroll(): SuperScroll {
  const host = new Node("Scroll");
  const port = new Node("view");
  const content = new Node("content");
  port.parent = host;
  content.parent = port;
  for (const node of [host, port, content]) {
    const transform = node.addComponent(UITransform);
    transform.setContentSize(360, 216);
    transform.setAnchorPoint(0, 1);
  }
  port.addComponent(Mask);
  const makeCell = () => {
    const cell = new Node("ServerCellView");
    cell.addComponent(UITransform).setContentSize(360, 72);
    const view = cell.addComponent(ServerCellView);
    view.button = cell.addComponent(Button);
    const caption = new Node("Caption");
    caption.parent = cell;
    view.caption = caption.addComponent(Label);
    return cell;
  };
  const list = content.addComponent(SuperContent);
  list.layoutType = SuperLayout.Vertical;
  list.cellPrefab = Object.assign(new Prefab(), { data: makeCell(), _instantiate: makeCell });
  const scroll = host.addComponent(SuperScroll);
  scroll.content = content;
  scroll.onEnable();
  return scroll;
}

/** 在两列真实控件上点击，覆盖维护服、同格换绑、关窗后输入和再次打开的投递次数。 */
async function checkServerPicker(): Promise<void> {
  const servers = [
    { id: "a1", regionId: "a", regionName: "一区", name: "一服", enabled: true },
    { id: "b1", regionId: "b", regionName: "二区", name: "二服", enabled: false },
  ];
  const saved: string[] = [];
  const selection = new ServerSelectionController({
    catalog: async () => servers,
    probePersonalServer: async () => { throw new Error("同实例区服不需要个人服探测"); },
  }, id => saved.push(id));
  await selection.load();
  const picker = new Node("Picker").addComponent(ServerPickerView);
  picker.closeButton = new Node("Close").addComponent(Button);
  const regions = picker.regionScroll = makeServerPickerScroll();
  const entries = picker.serverScroll = makeServerPickerScroll();
  let closeRequests = 0;
  picker.close = () => { closeRequests++; };
  picker.runOpen(selection);
  const region = regions.list.node.children.find(node => node.getComponent(ServerCellView)!.caption!.string === "二区")!;
  const entry = entries.list.node.children[0];
  const cell = entry.getComponent(ServerCellView)!;
  assert.equal(cell.caption!.string, "一服");
  region.emit(Button.EventType.CLICK);
  assert.equal(entries.list.node.children[0], entry, "切换区域后复用同一节点");
  assert.equal(cell.caption!.string, "二服（维护）");
  assert.equal(cell.button!.interactable, false);
  entry.emit(Button.EventType.CLICK);
  assert.deepEqual(saved, [], "维护服不能提交选择");
  assert.equal(closeRequests, 0);
  servers[1] = { ...servers[1], id: "b2", name: "新二服", enabled: true };
  await selection.load();
  assert.equal(cell.caption!.string, "新二服");
  entry.emit(Button.EventType.CLICK);
  assert.deepEqual(saved, ["b2"], "格子换绑后只提交一次当前区服");
  assert.equal(closeRequests, 1);
  picker.runClose();
  entry.emit(Button.EventType.CLICK);
  assert.deepEqual(saved, ["b2"], "关闭后保留下来的格子不再提交选择");
  servers[1] = { ...servers[1], name: "重开二区" };
  await selection.load();
  assert.equal(cell.caption!.string, "新二服", "关闭后停止订阅目录");
  picker.runOpen(selection);
  picker.runOpen(selection);
  assert.equal(cell.caption!.string, "重开二区");
  entry.emit(Button.EventType.CLICK);
  assert.deepEqual(saved, ["b2", "b2"], "同一实例再次打开只提交一次选择");
  assert.equal(closeRequests, 2);
  picker.runClose();
}

/** 回归个人空间整块徽章的点击次数、关窗重置和真实挂点。 */
function checkRoleProfileGmGesture(): void {
  const { profile } = fixture();
  const model = new AccountModel();
  model.replace({ busy: false, error: "", role: { id: "role-id", nickname: "玩家甲", level: 7, gold: 0, diamonds: 123 } });
  const controller = new RoleController(model);
  const badge = profile.gmBadgeButton!;
  let opens = 0;
  const baseArgs = { model, controller, serverName: "测试一服", logout: () => {}, openRechargeShop: () => {} };
  const args = { ...baseArgs, onOpenGm: (owner: RoleProfileView) => {
    assert.equal(owner, profile, "把当前资料页作为菜单归属");
    opens += 1;
  } };
  const tapBadge = (count: number) => {
    for (let index = 0; index < count; index++) {
      badge.node.emit(Button.EventType.CLICK);
    }
  };
  try {
    profile.runOpen(baseArgs);
    assert.equal(badge.interactable, false, "未注入调试入口时禁用徽章按钮");
    tapBadge(10);
    assert.equal(opens, 0);
    profile.runClose();

    profile.runOpen(args);
    assert.equal(badge.interactable, true);
    tapBadge(9);
    assert.equal(opens, 0, "九次点击不打开调试菜单");
    profile.runClose();
    tapBadge(1);
    assert.equal(opens, 0, "关闭后已经移除徽章监听");

    profile.runOpen(args);
    tapBadge(9);
    assert.equal(opens, 0, "重新打开时从零计数");
    tapBadge(1);
    assert.equal(opens, 1, "第十次点击打开一次调试菜单");
    tapBadge(1);
    assert.equal(opens, 1, "触发后重新计数");

    const prefab = JSON.parse(readFileSync("client/assets/bundles/module/role/prefabs/RoleProfileView.prefab", "utf8"));
    const binding = prefab.find((row: { gmBadgeButton?: unknown }) => row.gmBadgeButton);
    const button = prefab[binding.gmBadgeButton.__id__];
    const badgeNode = prefab[button.node.__id__];
    assert.equal(button.__type__, "cc.Button");
    assert.equal(button._transition, 0, "徽章保持原美术，无额外按钮演出");
    assert.equal(badgeNode._name, "PersonalSpaceBadge");
    assert.equal(badgeNode._active, true, "使用可接收点击的整块徽章挂点");
    const transform = badgeNode._components.map((entry: { __id__: number }) => prefab[entry.__id__])
      .find((entry: { __type__: string }) => entry.__type__ === "cc.UITransform");
    assert.deepEqual(transform._contentSize, { __type__: "cc.Size", width: 175, height: 64 });
  } finally {
    profile.runDispose();
    controller.dispose();
  }
}

/** 核对设置按钮内边距及资料页文字与原图上框线的可用区。 */
async function checkProfileCaptions(): Promise<void> {
  const read = (name: string) => JSON.parse(readFileSync("client/assets/bundles/module/role/prefabs/" + name + ".prefab", "utf8"));
  const node = (rows: any[], name: string) => rows.find(row => row.__type__ === "cc.Node" && row._name === name);
  const parts = (rows: any[], owner: any) => owner._components.map(({ __id__ }: { __id__: number }) => rows[__id__]);
  const label = (rows: any[], name: string, wrap = false) => {
    const owner = node(rows, name);
    const components = parts(rows, owner);
    const transform = components.find(c => c.__type__ === "cc.UITransform");
    const text = components.find(c => c.__type__ === "cc.Label");
    const localized = components.find(c => c.langKey);
    assert.equal(text._overflow, 2, name + " 保持超长缩字");
    assert.equal(text._enableWrapText, wrap);
    if (wrap) {
      assert(transform._contentSize.height >= 2 * text._lineHeight, name + " 可容纳两行");
    }
    assert.equal(localized?.shrink, true, name + " 绑定会继续沿用超长缩字");
    return { owner, width: transform._contentSize.width, key: localized.langKey as string };
  };

  const profile = read("RoleProfileView");
  const honor = label(profile, "HonorCaption");
  const honorButton = profile[profile.find((entry: any) => entry.honorButton).honorButton.__id__];
  assert.equal(honorButton.__type__, "cc.Button");
  assert.equal(honorButton.node.__id__, honor.owner._parent.__id__);
  const honorSize = parts(profile, profile[honorButton.node.__id__]).find(c => c.__type__ === "cc.UITransform")._contentSize;
  assert(honorSize.width - honor.width >= 28);
  assert.equal(honor.key, "account.decor.honor");
  assert(node(read("RoleTitleChoiceCell"), "Name")._active, "保留称号原图并显示当前语言的名称");
  for (const name of ["lbl_image", "lbl_title", "lbl_setting"]) {
    assert(label(profile, name).width <= 64, name + " 预留丝带两端的斜边");
  }
  const featured = label(profile, "lbl_hero_list_title", true);
  assert(featured.owner._lpos.x === 0 && featured.width <= 86, "英雄展示标题留在两侧装饰线之间");
  const level = label(profile, "lbl_role_level_title");
  const levelNumber = node(profile, "lbl_role_level");
  assert(level.owner._lpos.x - level.width / 2 >= -198, "等级标题离开数值框左线");
  assert(level.owner._lpos.x + level.width / 2 <= levelNumber._lpos.x - 27, "等级标题与数字使用独立文字区");

  const settings = read("RoleSettingsView");
  const redeem = label(settings, "RedeemCodeCaption");
  const logout = label(settings, "LogoutTitle");
  for (const caption of [redeem, logout]) {
    const parent = settings[caption.owner._parent.__id__];
    const width = parts(settings, parent).find(c => c.__type__ === "cc.UITransform")._contentSize.width;
    assert((width - caption.width) / 2 - Math.abs(caption.owner._lpos.x) >= 14, parent._name + " 两侧文字留白");
  }
  for (const [locale, expected] of [["zh-Hans", "礼包兑换"], ["zh-Hant", "禮包兌換"], ["en", "Redeem"], ["ja", "ギフトコード"]]) {
    await installUiLocale(locale);
    assert.equal(GlobalI18n.instance.t(redeem.key), expected);
    for (const key of [level.key, featured.key, logout.key]) {
      assert(GlobalI18n.instance.text(key), locale + " 缺少 " + key);
    }
  }
  await installUiLocale();
}

/** 两种入口共用全局反馈；技能条目由真实配置和精确等级证据生成，迟到失败不能覆盖其他窗口。 */
async function checkGlobalFeedback(): Promise<void> {
    const notices: string[] = [];
    const releaseNotice = GlobalUI.instance.bindNotice(text => notices.push(text));
    const home = new Node("FeedbackHome").addComponent(HomeView);
    const audit = new Node("FeedbackAudit").addComponent(SkillAuditView);
    try {
        home.showNotice("该模块暂未开放");
        home.showNotice("");
        assert.deepEqual(notices, ["该模块暂未开放"], "主城提示转入全局，空串不清全局队列");
        home.onClose();
        home.showNotice("已关闭页面的迟到提示");
        assert.equal(notices.length, 1, "关闭后的主城不再追加操作反馈");

        audit.owner = new Node("Owner").addComponent(Label);
        audit.selection = new Node("Selection").addComponent(Label);
        audit.message = new Node("Status").addComponent(Label);
        // 离线替身只补此窗口需要的引擎事件，不改实际 Creator 组件行为。
        (EditBox as any).EventType ||= { TEXT_CHANGED: "text-changed" };
        audit.search = new Node("Search").addComponent(EditBox);
        audit.kindButtons = [new Node("HeroTab").addComponent(Button), new Node("SkillTab").addComponent(Button)];
        for (const button of audit.kindButtons) {
            (button as any).getComponent = (type: any) => button.node.getComponent(type);
        }
        audit.playButton = new Node("Play").addComponent(Button);
        audit.closeButton = new Node("Close").addComponent(Button);
        let rows: Array<{ caption: string; tap: () => void }> = [];
        audit.options = {
            list: { setData: (values: typeof rows) => { rows = values; } },
            toStart: () => {},
        } as any;
        const hero = ProjectConfigStore.instance.requireConfig(GlobalConfig.HeroType, 10101001);
        const skill = SkillAuditUtils.skills(hero.type).find(value => value.id === hero.skill_1 && value.level === 1)!;
        assert(skill, "反馈回归使用实际存在的一级主动技能");
        const evidence = [{ heroId: hero.type, skillId: skill.id, level: skill.level, fixture: "feedback-fixture-replay.pb" }];
        let calls = 0;
        let rejectLate!: (error: Error) => void;
        audit.runOpen({
            load: async () => evidence,
            play: async () => {
                calls++;
                if (calls === 1) {
                    throw new Error("演示资源测试失败");
                }
                await new Promise<void>((_resolve, reject) => { rejectLate = reject; });
            },
            cancel: () => {},
        });
        await Promise.resolve();
        await (audit as any).play();
        assert.equal(notices[notices.length - 1], "请先选择英雄和技能等级");
        assert.equal(calls, 0, "未选择时只提示，不发起播放");
        rows.find(row => row.caption.includes("[" + hero.type + "]"))!.tap();
        rows.find(row => row.caption.includes("[" + skill.id + "]") && row.caption.includes(" Lv.2 ·"))!.tap();
        const unavailable = SkillAuditUtils.skills(hero.type, evidence).find(value => value.id === skill.id && value.level === 2)!;
        await (audit as any).play();
        assert.equal(notices[notices.length - 1], unavailable.reason);
        assert.equal(calls, 0, "一级演示证据不能用于二级技能");
        rows.find(row => row.caption.includes("[" + skill.id + "]") && row.caption.includes(" Lv.1 ·"))!.tap();
        const description = audit.message.string;
        await (audit as any).play();
        assert.equal(notices[notices.length - 1], "演示打开失败：演示资源测试失败");
        assert.equal(audit.message.string, description, "失败反馈不占用技能状态区域");
        const late = (audit as any).play();
        await (audit as any).play();
        assert.equal(calls, 2, "播放在途时不重复发起或追加提示");
        const noticeCount = notices.length;
        audit.runClose();
        rejectLate(new Error("关闭后的迟到失败"));
        await late;
        assert.equal(notices.length, noticeCount, "关闭不清全局队列，迟到失败不追加提示");

        for (const file of ["module/home/prefabs/HomeView", "module/battle/prefabs/SkillAuditView"]) {
            const prefab = JSON.parse(readFileSync("client/assets/bundles/" + file + ".prefab", "utf8"));
            assert(!prefab.some((row: any) => row.noticeLabel || row.noticePanel), "页面不残留旧提示属性绑定");
            assert(!prefab.some((row: any) => ["Notice", "NoticePanel", "NoticeLabel"].includes(row._name)), "页面不另存旧提示节点");
        }
    } finally {
        audit.runDispose();
        home.runDispose();
        releaseNotice();
    }
}

/** 未安装配置包时不应展示缺少准入配置的主城或残留公共栏。 */
async function checkCityConfigGate(): Promise<void> {
  const { home, chrome } = fixture();
  home.runOpen();
  chrome.completeLoading();
  await assert.rejects(home.whenReady(), ConfigUnavailable);
  home.runDispose();
  assert.equal(home.chromeHost!.children.length, 0);
  home.node.destroy();
}

/** 用缩放、位移均不同的节点验证自由拖放、点击隔离、边界和关闭清理。 */
function checkChatDrag(): void {
    const root = new Node("ChatViewport");
    const viewport = root.addComponent(UITransform);
    viewport.setContentSize(640, 1280);
    viewport.convertToWorldSpaceAR = point => new Vec3(point.x + 320, point.y + 640, point.z);
    viewport.convertToNodeSpaceAR = point => new Vec3(point.x - 320, point.y - 640, point.z);

    const dockNode = new Node("FloatingDock");
    dockNode.parent = root;
    dockNode.setPosition(0, -640, 0);
    dockNode.setScale(0.8, 0.8, 1);
    const dock = dockNode.addComponent(UITransform);
    dock.convertToWorldSpaceAR = point => viewport.convertToWorldSpaceAR(new Vec3(
        dockNode.position.x + dockNode.scale.x * point.x,
        dockNode.position.y + dockNode.scale.y * point.y, point.z,
    ));
    dock.convertToNodeSpaceAR = point => {
        const local = viewport.convertToNodeSpaceAR(point);
        return new Vec3(
            (local.x - dockNode.position.x) / dockNode.scale.x,
            (local.y - dockNode.position.y) / dockNode.scale.y, local.z,
        );
    };

    const chat = new Node("BtnChat");
    chat.parent = dockNode;
    chat.setPosition(250, 700, 0);
    const icon = chat.addComponent(UITransform);
    icon.setContentSize(75, 75);
    const button = chat.addComponent(Button);
    let taps = 0;
    const stop = new CityChatDrag(viewport, dock, button, icon, () => taps++).bind();
    const { TOUCH_START, TOUCH_MOVE, TOUCH_END, TOUCH_CANCEL } = Node.EventType;
    const touch = (type: string, x: number, y: number, id = 1) => chat.emit(type, {
        getID: () => id, getUILocation: () => ({ x: x + 320, y: y + 640 }),
    });
    const point = () => viewport.convertToNodeSpaceAR(dock.convertToWorldSpaceAR(chat.position));
    const at = (x: number, y: number, message: string) => {
        const current = point();
        assert(Math.abs(current.x - x) < 0.001 && Math.abs(current.y - y) < 0.001, message);
    };

    touch(TOUCH_START, 210, -85);
    touch(TOUCH_END, 215, -85);
    assert.equal(taps, 1, "阈值内仍可点击");
    at(200, -80, "短按保留预制坐标");

    touch(TOUCH_START, 210, -85);
    touch(TOUCH_MOVE, 0, 0, 2);
    touch(TOUCH_END, 0, 0, 2);
    at(200, -80, "另一根手指不能接管手势");
    touch(TOUCH_MOVE, 25, 65);
    touch(TOUCH_END, 30, 90);
    chat.emit(Button.EventType.CLICK);
    assert.equal(taps, 1, "拖放和系统按钮回调都不触发短按操作");
    at(20, 95, "松手停在任意位置并保留手指偏移，不吸边");

    touch(TOUCH_START, 20, 95);
    touch(TOUCH_MOVE, 500, 900);
    touch(TOUCH_CANCEL, 500, 900);
    assert.equal(taps, 1, "取消不产生点击");
    at(290, 610, "拖至边界仍保留完整图标");
    viewport.setContentSize(240, 400);
    dockNode.setPosition(0, -200, 0);
    at(90, 170, "窗口缩小时保证图标留在视口且不受贴底位置调整影响");

    stop();
    touch(TOUCH_START, 0, 0);
    touch(TOUCH_MOVE, 0, 100);
    touch(TOUCH_END, 0, 100);
    assert.equal(taps, 1, "关闭解绑后不再响应聊天手势");
    assert.equal(chat.position.x, 250, "关闭时恢复预制坐标");
    assert.equal(chat.position.y, 700);
    root.destroy();
}

/** 通过真实底栏组件检查 VIP 两套预制红点锚点、锁定优先与关闭清理。 */
async function checkBottomRedDots(): Promise<void> {
    const root = new Node("ChromeFixture");
    root.addComponent(UITransform);
    const chrome = root.addComponent(CityChromeView);
    const fixtureNode = (name: string, parent = root): Node => {
        const node = new Node(name);
        node.parent = parent;
        return node;
    };
    for (const field of ["lblName", "lblSub", "lblLevel", "levelBg", "avatar", "avatarFace", "avatarBorder",
        "goldValue", "gemValue", "powerValue", "actGroup", "utilityRow", "bottomBg"] as const) {
        chrome[field] = fixtureNode(field);
    }
    const dock = fixtureNode("FloatingDock");
    dock.addComponent(UITransform);
    chrome.btnChat = fixtureNode("BtnChat", dock);
    chrome.btnChat.addComponent(Button);
    chrome.btnChat.addComponent(UITransform);
    chrome.experienceFill = fixtureNode("ExperienceFill").addComponent(Sprite);
    for (const field of ["btnReplay", "btnFriend", "btnMail", "btnRank", "btnMore"] as const) {
        const button = fixtureNode(field);
        button.addComponent(Button);
        chrome[field] = button;
    }
    for (const field of ["tabCity", "tabHero", "tabBag", "tabBattle", "tabDungeon", "tabClan", "tabFetter"] as const) {
        const button = fixtureNode(field);
        button.addComponent(Button);
        const normal = fixtureNode("Default", button);
        fixtureNode("RedDotAnchor", normal);
        const lock = fixtureNode("Lock", button);
        fixtureNode("Lv", lock).addComponent(Label);
        lock.active = field === "tabFetter";
        const selected = fixtureNode(`${field}Selected`);
        fixtureNode("RedDotAnchor", selected);
        selected.active = false;
        chrome[field] = button;
        chrome.selectedTabs.push(selected);
    }
    const vip = chrome.tabFetter!;
    const vipDefault = vip.getChildByName("Default")!;
    const vipSelected = chrome.selectedTabs[6];
    const normalAnchor = vipDefault.getChildByName("RedDotAnchor")!;
    const selectedAnchor = vipSelected.getChildByName("RedDotAnchor")!;
    const clicks: string[] = [];
    const args = {
        onTab: (id: string) => clicks.push(id),
        actions: { openActivity() {}, openMore() {}, openMail() {} },
    };
    const prefab = Object.assign(new Prefab(), {
        _instantiate: () => {
            const dot = new Node("RedDot");
            dot.setPosition(28, 28, 0);
            dot.active = false;
            return dot;
        },
    });
    const loads: Array<{ resolve: (asset: Prefab) => void; reject: (error: Error) => void }> = [];
    RedDotBinding.configurePrefab("bundles/module/common/prefabs/RedDot");
    const loadPrefab = PrefabLoader.loadPrefab;
    PrefabLoader.loadPrefab = path => {
        assert.equal(path, "bundles/module/common/prefabs/RedDot");
        return new Promise((resolve, reject) => { loads.push({ resolve, reject }); });
    };
    const manager = GlobalRedDot.instance;
    const openTab = { id: "fetter", text: "", state: "open" } as const;
    const lockedTab = { ...openTab, state: "locked" } as const;
    try {
        manager.set(GameRedDotKey.VIP_TASKS, true);
        chrome.runOpen(args);
        await chrome.whenReady();
        vip.emit(Button.EventType.CLICK);
        assert.deepEqual(clicks, ["fetter"], "锁定按钮仍转发点击，由主城统一处理资格提示");
        assert.equal(loads.length, 0, "VIP 锁定期间不为亮起的条件加载预制体");

        chrome.setTabs([openTab]);
        chrome.setTabs([openTab]);
        assert.equal(loads.length, 1, "同一个宿主重复刷新只发起一次加载");
        chrome.setTabs([lockedTab]);
        loads[0].resolve(prefab);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.equal(normalAnchor.getChildByName("RedDot"), null, "加载期间重新锁定则取消本次挂载");

        chrome.setTabs([openTab]);
        assert.equal(loads.length, 2, "解锁后可以重新请求公共预制体");
        loads[1].resolve(prefab);
        await new Promise<void>(resolve => setImmediate(resolve));
        const dot = normalAnchor.getChildByName("RedDot");
        assert(dot?.active, "VIP 开放后显示已有任务红点");
        assert.equal(dot.position.x, 0, "位置交给预制体锚点");
        assert.equal(dot.position.y, 0);
        chrome.setTabs([{ ...openTab, state: "selected" }]);
        assert(!vipDefault.active && vipSelected.active && !dot.active, "选中时只绘制选中立绘");
        assert.equal(loads.length, 3);
        loads[2].resolve(prefab);
        await new Promise<void>(resolve => setImmediate(resolve));
        const selectedDot = selectedAnchor.getChildByName("RedDot");
        assert(selectedDot?.active, "选中时只在对应立绘的锚点显示红点");
        chrome.setTabs([lockedTab]);
        assert(!dot.active && !selectedDot.active, "切为锁定时立即隐藏两套立绘的红点");
        chrome.setTabs([openTab]);
        assert.equal(dot.active, true, "解除锁定时复用实例和当前聚合值");
        manager.reset();
        assert.equal(dot.active, false, "清空角色条件后隐藏红点");
        manager.set(GameRedDotKey.VIP_TASKS, true);
        assert.equal(normalAnchor.getChildByName("RedDot"), dot, "重新点亮时复用原实例");
        assert.equal(dot.active, true);
        assert.equal(loads.length, 3);

        chrome.runClose();
        assert.equal(normalAnchor.getChildByName("RedDot"), null, "关闭底栏释放普通红点实例");
        assert.equal(selectedAnchor.getChildByName("RedDot"), null, "关闭底栏释放选中红点实例");
        vip.emit(Button.EventType.CLICK);
        assert.deepEqual(clicks, ["fetter"], "关页后不再转发点击");
        manager.set(GameRedDotKey.VIP_TASKS, false);
        manager.set(GameRedDotKey.VIP_TASKS, true);
        assert.equal(loads.length, 3, "关闭的底栏不再响应红点树变化");

        chrome.runOpen(args);
        assert.equal(loads.length, 4, "重开底栏读取当前红点条件");
        chrome.runClose();
        chrome.runOpen(args);
        vip.emit(Button.EventType.CLICK);
        assert.deepEqual(clicks, ["fetter", "fetter"], "重开底栏没有重复监听");
        assert.equal(loads.length, 5);
        loads[3].resolve(prefab);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert.equal(normalAnchor.getChildByName("RedDot"), null, "前一次打开的迟到资源不能挂到重新打开的底栏");

        loads[4].reject(new Error("测试红点资源加载失败"));
        await new Promise<void>(resolve => setImmediate(resolve));
        await chrome.whenReady();
        assert.equal(normalAnchor.getChildByName("RedDot"), null, "提示资源失败时仍可打开底栏");
        assert.equal(loads.length, 6, "首个加载失败后自动补读，无需切页或重新提交业务数据");
        loads[5].resolve(prefab);
        await new Promise<void>(resolve => setImmediate(resolve));
        assert(normalAnchor.getChildByName("RedDot")?.active, "留在主城也能恢复真实红点");
    } finally {
        chrome.runDispose();
        manager.set(GameRedDotKey.VIP_TASKS, false);
        root.destroy();
        PrefabLoader.loadPrefab = loadPrefab;
        RedDotBinding.configurePrefab(null);
    }
}

/** 检查主城、资料、登录窗口与真实静态绑定。 */
/** 已开装饰窗遇到激活或到期后重读资格，较早发起的旧响应不能解锁已过期皮肤。 */
function checkFashionChoices(): void {
    const choice = new Node("Choice").addComponent(RolePersonalChoiceView);
    const group = { onChange: () => () => {}, select() {} };
    const list = { list: { setData() {} }, toStart() {} };
    const profile = new AccountModel();
    const id = 30101001;
    profile.replace({ role: { id: "owner", basics: { imageId: id } } } as any);
    const action = { node: { active: false }, interactable: false };
    let reads = 0;
    Object.assign(choice, {
        onBind() {}, onClick() {}, bindPanelScale() {}, bindList() {}, showPreview() {}, unschedule() {},
        decorationGroup: group, imageGroup: group, sections: { setState() {} },
        imageList: list, stateLabel: {}, actionButton: action, actionLabel: {},
        decorationTabScroll: { scrollToLeft() {} },
    });
    const events = GlobalEvent.instance;
    try {
        choice.runOpen({ account: profile, mode: "image", role: { requestImages: () => reads++ } } as any);
        events.emit(RoleProfileEvent.Images, [id]);
        assert.equal(reads, 1);
        assert(!action.interactable, "当前已佩戴");
        profile.replace({ role: { id: "owner", basics: { imageId: 0 } } } as any);
        assert(action.interactable, "可重新佩戴");
        events.emit(HeroFashionEvent.ENTITLEMENTS, undefined);
        assert(!action.interactable);
        events.emit(HeroFashionEvent.ENTITLEMENTS, undefined);
        assert.equal(reads, 2, "资格读取串行");
        events.emit(RoleProfileEvent.Images, [id]);
        assert.equal(reads, 3, "失效的在途结果仅触发一次补读");
        assert(!action.interactable);
        events.emit(RoleProfileEvent.Images, []);
        assert(!action.interactable, "到期变灰");
        choice.runClose();
        events.emit(HeroFashionEvent.ENTITLEMENTS, undefined);
        assert.equal(reads, 3, "关窗撤销监听");
    } finally {
        choice.runDispose();
    }
}

async function main() {
  await checkCityConfigGate();
  await ConfigFixtureUtils.installReal();
  checkFashionChoices();
  await checkGlobalFeedback();
  checkRoleProfileGmGesture();
  await checkProfileCaptions();
  const { home, cityNode, chrome, profile, settings } = fixture();
  // 验证正常经验、升级清零、满级及缺失数据，避免沿用上一角色比例。
  chrome.setExperience(66,120); assert.equal(chrome.experienceFill!.fillRange,0.55);
  chrome.setExperience(0,150); assert.equal(chrome.experienceFill!.fillRange,0);
  chrome.setExperience(99,0); assert.equal(chrome.experienceFill!.fillRange,0);
  chrome.setExperience(150,120); assert.equal(chrome.experienceFill!.fillRange,1);
  chrome.setExperience(-1,120); assert.equal(chrome.experienceFill!.fillRange,0);
  chrome.setExperience(undefined,undefined); assert.equal(chrome.experienceFill!.fillRange,0);
  let logouts = 0;
  const clicked: string[] = [];
  const unbind = home.bind({ openFeature: id => clicked.push(id) });
  home.runOpen();
  home.runOpen();
  assert.equal(home.chromeHost!.children.length, 1, "主城重复打开只挂载一套顶底栏");
  home.btnMainline!.emit(Button.EventType.CLICK);
  assert.deepEqual(clicked, ["mainline"], "主线按钮不重复绑定");
  home.render({ busy: false, error: "", role: { id: "role-id", nickname: "玩家甲", level: 7, gold: 0, diamonds: 123 } });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(chrome.identity, "玩家甲");
  assert.deepEqual(chrome.currencies, ["0", "123"], "zero is real data, not an unavailable placeholder");
  assert.equal(chrome.level, "7"); assert.equal(chrome.power, "", "do not invent power");
  const role = { id: "role-id", nickname: "玩家甲", level: 7, gold: 0, diamonds: 123 };
  home.render({ busy: false, error: "", role: { ...role, power: 0 } });
  assert.equal(chrome.power, "0", "空阵容的 0 是真实战力");
  home.render({ busy: false, error: "", role: { ...role, power: 2294226 } });
  assert.equal(chrome.power, "2294226", "后续快照刷新顶栏战力");
  home.render({ busy: false, error: "", role });
  assert.equal(chrome.power, "", "未同步的旧快照不能沿用之前的战力");
  assert(chrome.tabs.every(tab => tab.state === (tab.id === "city" ? "selected" : "locked")));
  chrome.completeLoading(); await home.whenReady();
  const featureUnbind = home.bind({ openFeature: () => {}, availableFeatures: ["hero"] });
  assert.equal(chrome.tabs.find(tab => tab.id === "hero").state, "open");
  home.showFeature("hero");
  assert.equal(chrome.node.parent, home.chromeHost);
  assert.equal(cityNode.active, false, "feature hides only the city, preserving shared chrome");
  assert.equal(chrome.tabs.find(tab => tab.id === "hero").state, "selected");
  assert.equal(chrome.tabs.find(tab => tab.id === "city").state, "open");
  home.showFeature("summon");
  assert.equal(cityNode.active, false, "召唤法阵占用主城内容区");
  assert.equal(chrome.tabs.find(tab => tab.id === "city").state, "selected", "召唤页保留底栏主城选中");
  home.showFeature("city"); assert.equal(cityNode.active, true);
  chrome.guildWarButton = new Node("ActivityClanWar");
  assert.doesNotThrow(() => home.render({ busy: false, error: "", role: { ...role, level: 18 } }),
    "达到公会战等级的未入会角色仍能进入主城");
  assert.equal(chrome.guildWarButton.active, false, "未入会时隐藏主城公会战入口");
  featureUnbind();
  const model = new AccountModel();
  model.replace({busy:false,error:"",role:{id:"role-id",nickname:"玩家甲",level:7,gold:0,diamonds:123}});
  const ui = GlobalUI.instance;
  const releaseHost = ui.setResidentHost("test-role-modal",()=>new Node("ModalHost"));
  let activeProfile = profile;
  const unregister = UIRegistry.registerView(RoleProfileView, {
    ...UIRegistry.viewSpecOf(RoleProfileView)!, hostId: "test-role-modal", modal: undefined,
    load: async () => Object.assign(new Prefab(), { _instantiate: () => activeProfile.node }),
  });
  const unregisterSettings = UIRegistry.registerView(RoleSettingsView, {
    id: "role-settings", prefab: "bundles/module/role/prefabs/RoleSettingsView", layer: UILayer.Dialog,
    cache: false, allowMultiple: false, hostId: "test-role-modal", load: async () => Object.assign(new Prefab(), {_instantiate: () => settings.node})
  });
  const controller = new RoleController(model);
  let rechargeOpens = 0;
  const roleArgs = { model, controller, serverName: "测试一服", logout: () => { logouts++; }, openRechargeShop: () => {
    assert(!ui.isOpen(RoleProfileView) && !ui.isOpen(RolePersonalChoiceView), "切换充值前先关闭整个个人空间");
    rechargeOpens++;
  } };
  let opening: Promise<unknown> | undefined;
  const rebound=home.bind({openFeature:id=>{assert.equal(id,"role-profile");opening=ui.openById(id,roleArgs);}});
  chrome.avatar!.emit(Button.EventType.CLICK); await opening;
  assert.equal(profile.nickname!.string,"玩家甲");
  const same=await ui.openById("role-profile",roleArgs);
  assert.equal(same,profile,"重复点击只保留一个资料窗口");
  model.replace({busy:false,error:"",role:{id:"role-new",nickname:"玩家乙",level:9,gold:5,diamonds:8,guildName:"星火公会"}});
  assert.equal(profile.nickname!.string,"玩家乙");
  assert.equal(profile.guildLabel!.string,"星火公会");
  profile.settingsButton!.node.emit(Button.EventType.CLICK);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(ui.ownsChild(profile, settings) && settings.serverName!.string === roleArgs.serverName,
    "个人空间的设置作为独立子窗展示区服");
  settings.logoutButton!.node.emit(Button.EventType.CLICK);
  assert.equal(logouts, 1);
  assert(!ui.isOpen(RoleSettingsView));
  profile.closeButton!.node.emit(Button.EventType.CLICK);
  assert(!ui.isOpen(RoleProfileView));

  // 新建资料窗口，装饰资格不依赖网络，仍走父子窗口生命周期和前往按钮的真实分派。
  activeProfile = fixture().profile;
  await ui.openById("role-profile", roleArgs);
  const choice = new Node("Choice").addComponent(RolePersonalChoiceView);
  choice.onBind = () => {};
  choice.unschedule = () => {};
  choice.onOpen = args => {
    choice["mode"] = args!.mode;
    choice["selected"] = 1;
  };
  const releaseChoice = UIRegistry.registerView(RolePersonalChoiceView, {
    ...UIRegistry.viewSpecOf(RolePersonalChoiceView)!, hostId: "test-role-modal", modal: undefined,
    load: async () => Object.assign(new Prefab(), { _instantiate: () => choice.node }),
  });
  activeProfile.honorButton!.node.emit(Button.EventType.CLICK);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(choice["mode"], "honor");
  assert(ui.ownsChild(activeProfile, choice));
  choice["apply"]();
  assert.equal(rechargeOpens, 1);
  releaseChoice();
  model.replace({busy:false,error:"",role:{id:"late",nickname:"迟到",level:1,gold:0,diamonds:0}});
  assert.equal(profile.nickname!.string,"玩家乙","关闭后已退订，不能继续刷新销毁的页面");
  rebound();unbind();unregisterSettings();unregister();releaseHost();
  home.runDispose(); home.onDestroy();
  assert.equal(home.chromeHost!.children.length, 0);
  assert.equal(chrome.closedCount, 1); assert.equal(chrome.disposedCount, 1);

  // 配置已在进入页面前安装；关闭时释放已创建但尚未就绪的子View，并忽略其迟到完成。
  const slow = fixture(); slow.home.runOpen();
  const cancelled = assert.rejects(slow.home.whenReady(), /页面已关/);
  slow.home.runDispose(); await cancelled;
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(slow.chrome.disposedCount, 1, "关闭同时释放顶栏子View");
  slow.chrome.completeLoading();
  await Promise.resolve();
  assert.equal(slow.home.chromeHost!.children.length, 0);

  // 父节点直接销毁时，顶栏入口节点可能已被引擎销毁，主城仍必须清理外部托管的公共栏。
  const detached = fixture();
  detached.home.runOpen();
  const detachedOpen = assert.rejects(detached.home.whenReady(), /页面已关/);
  const avatar = detached.chrome.avatar!;
  avatar.destroy();
  avatar.off = () => {
    throw new Error("已销毁的入口无法退订节点事件");
  };
  assert.doesNotThrow(() => detached.home.onDestroy());
  await detachedOpen;
  assert.equal(detached.home.chromeHost!.children.length, 0);
  assert.equal(detached.chrome.disposedCount, 1);

  // 引擎先销毁按钮组件时其 node 会被清空，资料页稍后释放也不应抛错。
  const teardown = fixture();
  teardown.profile.runOpen(roleArgs);
  const beforeDestroy = teardown.profile.nickname!.string;
  (teardown.profile.closeButton as any).node = null;
  assert.doesNotThrow(()=>teardown.profile.onDestroy());
  model.replace({busy:false,error:"",role:{id:"after-destroy",nickname:"已销毁",level:1,gold:0,diamonds:0}});
  assert.equal(teardown.profile.nickname!.string, beforeDestroy, "直接销毁时也必须退订角色更新");
  controller.dispose();
  await checkServerPicker();
  const serverPrefab=JSON.parse(readFileSync("client/assets/bundles/module/login/prefabs/ServerPickerView.prefab","utf8"));
  assert(!serverPrefab.some((r:any)=>r.__type__==="cc.ScrollView"),"选服不再使用原生 ScrollView");
  const pickerBinding=serverPrefab.find((r:any)=>r.serverScroll&&r.regionScroll);
  for(const field of ["serverScroll","regionScroll"]){
    const scroll=serverPrefab[pickerBinding[field].__id__],content=serverPrefab[scroll._content.__id__];
    const port=serverPrefab[content._parent.__id__];
    assert.equal(port._parent.__id__,scroll.node.__id__,"Scroll → view → content 层级");
    assert(port._components.some((r:any)=>serverPrefab[r.__id__].__type__==="cc.Mask"));
    assert(content._components.some((r:any)=>serverPrefab[r.__id__].cellPrefab));
  }
  const hud = JSON.parse(readFileSync("client/assets/bundles/module/home/prefabs/CityChromeView.prefab","utf8"));
  checkChatDrag();
  await checkBottomRedDots();
  const top = hud.find((row:any)=>row._name==="TopBar");
  const order = top._children.map((ref:any)=>hud[ref.__id__]._name);
  assert(order.indexOf("ExperienceBg")>order.indexOf("Bg"),"经验条不能被背景盖住");
  assert(order.indexOf("ExperienceFill")>order.indexOf("ExperienceBg"),"填充绘制在经验底图之上");
  const prefab = JSON.parse(readFileSync("client/assets/bundles/module/home/prefabs/HomeView.prefab", "utf8"));
  const binding = prefab.find((row: any) => row.contentRoot && row.chromePrefab);
  const meta = JSON.parse(readFileSync("client/assets/bundles/module/home/prefabs/CityChromeView.prefab.meta", "utf8"));
  assert.equal(binding.chromePrefab.__uuid__, meta.uuid);
  for (const [key, name] of [["contentRoot", "SafeContent"], ["backgroundRoot", "LongBackground"],
      ["btnDirectory", "BtnDirectory"], ["btnMainline", "BtnMainline"]]) {
    assert.equal(prefab[binding[key].__id__]._name, name);
  }
  assert(!binding.cityHost && !binding.chromeHost && !binding.cityPrefab, "主城不再持有嵌套宿主或旧地图");
  assert(!prefab.some((row:any)=>row._name==="AccountButton"||row._name==="AccountPanel"),"临时账号框已从预制移除");
  const profileMeta=JSON.parse(readFileSync("client/assets/bundles/module/role/prefabs/RoleProfileView.prefab.meta","utf8"));
  assert.equal(profileMeta.uuid,"1aedb5a3-4e33-552f-843c-c419fd8174a4");
  assert.equal(binding.profilePrefab,undefined,"主城不能再私自持有资料预制体");
  const config = JSON.parse(readFileSync("client/settings/v2/packages/project.json", "utf8"));
  assert.deepEqual(config.general.designResolution, { width: 640, height: 1280, fitWidth: false, fitHeight: true });
  const citySource = readFileSync("client/assets/scripts/features/home/ui/HomeView.ts", "utf8");
  assert(!/\b(?:async\s+)?start\s*\(/.test(citySource), "view initialization must not collide with engine start");
  console.log("home-presentation-check passed: canonical city/HUD assets, live role values, unavailable entries, close/cancel cleanup, resolution baseline and no duplicate engine start");
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
