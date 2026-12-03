/**
 * MainScene.scene 的启动入口。创建账号、模块与根页面，按三段资源计划推进登录和主城。
 * 场景退出时释放这些对象；各模块通过统一连接接收数据并处理自己的玩法。
 */
import { _decorator, Component, director, Director, game, Game, Label, Node, Prefab } from "cc";
import { PrefabPlanUtils } from "../config/PrefabPlanUtils";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils } from "../../kernel/framework/assets/ResourceAssetsUtils";
import { RedDotBinding } from "../../kernel/framework/ui/RedDotBinding";
import { GlobalToast } from "../../kernel/framework/ui/GlobalToast";
import { DeviceInfoUtils } from "../../kernel/network/DeviceInfoUtils";
import { GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import { AccountComposition, type ApplicationAccount } from "./AccountComposition";
import { ApplicationPages } from "./ApplicationPages";
import { ApplicationResources } from "./ApplicationResources";
import { ApplicationModules } from "./ApplicationModules";
import { BootChrome } from "./BootChrome";
import { DevelopmentPreview } from "./DevelopmentPreview";
import { LoginEntry } from "./LoginEntry";
import { LogoSplashUtils, type LogoSplashHandle } from "./LogoSplashUtils";
import { StartupFlowUtils, StartupCancelled } from "./StartupFlowUtils";
import { MainConfigUtils } from "./MainConfigUtils";
import { RoleLanguageSync } from "./RoleLanguageSync";
import { AccountOperations } from "../../features/account/AccountOperations";
import { Protocol } from "../protocol/Protocol";
import { GameLocalizedLabels } from "../config/GameLocalizedLabels";
import { GamePreferences } from "../config/GamePreferences";
import { ButtonSoundBinding } from "./ButtonSoundBinding";

const {ccclass, property} = _decorator;

function startupText(key: string, earlyFallback: string): string {
    return GlobalI18n.instance.text(key) ?? earlyFallback;
}

/** 应用生命周期入口：协调会话、页面和启动流程，具体装配交给独立组件。 */
@ccclass("MainApp")
export class MainApp extends Component {
    /** 切语场景重建只恢复之前已明确进入的同一角色。 */
    private static resumeLanguageRole: string | null = null;

    /** 场景持有本地bootstrap加载画面；远程资源失败时保留进度及重试入口。 */
    @property(Prefab) loadingPrefab: Prefab | null = null;
    /** 正式页面的场景宿主。 */
    @property(Node) pageHost: Node | null = null;
    /** 加载画面与启动动画的场景宿主。 */
    @property(Node) startupHost: Node | null = null;
    /** 完整长连接地址，由场景保存；凭证不进入 URL。 */
    @property socketUrl = "ws://127.0.0.1:18080/api/v1/game/socket";
    /** 本场景的开发预览入口，启动时检查预览模式，退出时释放快捷键和临时窗口。 */
    private development: DevelopmentPreview | null = null;
    /** 应用提示独立于主城生命周期。 */
    private notices: GlobalToast | null = null;
    /** 独立提示与GlobalUI的绑定，销毁时只移除本应用句柄。 */
    private offNotice: (() => void) | null = null;
    /** 场景保存提示布局，启动失败也能显示。 */
    @property(Node) noticePanel: Node | null = null;
    /** 独立提示的文字节点，与提示面板静态绑定。 */
    @property(Label) noticeLabel: Label | null = null;
    /** 场景绑定的附加飘字槽，和首槽共用同一套动画排布。 */
    @property([Label]) noticeStackLabels: Label[] = [];
    /** 本次启动持有的账号与连接，退出场景时释放并保留持久凭证。 */
    private account: ApplicationAccount | null = null;
    private roleLanguage: RoleLanguageSync | null = null;
    /** 加载下一次场景期间不接受第二个语种选择。 */
    private reloadingLanguage = false;
    /** 本场景装配的模块，共用账号状态，随场景卸载。 */
    private modules: ApplicationModules | null = null;
    /** 当前场景的根页面和功能导航，角色变化时关闭原界面。 */
    private pages: ApplicationPages | null = null;
    /** 账号状态订阅解除函数，应用退出时调用。 */
    private offAccount: (() => void) | null = null;
    /** 最近请求的根路由，避免重复打开相同页面。 */
    private requestedRoute = "";
    /** 应用是否仍接受路由和异步回调。 */
    private alive = false;
    /** 启动任务是否完成，完成前不根据账号状态切页。 */
    private started = false;
    /** 当前启动进度画面及失败重试提示。 */
    private chrome: BootChrome | null = null;
    /** 启动动画句柄，负责取消动画及音乐。 */
    private logo: LogoSplashHandle | null = null;
    /** 路由切换代次，防止旧页面加载完成后隐藏新加载层。 */
    private routeEpoch = 0;
    /** 当前根路由是否仍在等待打开与首帧显示。 */
    private routePending = false;
    /** 等待引擎绘制的完成回调，销毁时统一结束。 */
    private paintWaiters = new Set<() => void>();
    /** 应用预热资源唯一所有者，与页面动态作用域分开。 */
    private readonly resources = new ApplicationResources();
    private stopButtonSound?: () => void;

    /** 编辑器启动应用时装配唯一会话服务和页面注册，并执行新链路启动流程。 */
    async start(): Promise<void> {
        GlobalLog.configureAppTag("mxzg");
        PrefabLoader.configureAccessGuard(PrefabPlanUtils.prefabInPlan);
        RedDotBinding.configurePrefab("bundles/module/common/prefabs/RedDot");
        this.stopButtonSound = ButtonSoundBinding.bind(this.node);
        this.notices = new GlobalToast(this.noticePanel, this.noticeLabel, this.noticeStackLabels);
        this.offNotice = GlobalUI.instance.bindNotice((text, duration) => this.notices?.show(text, duration));
        try {
            await this.initialize();
        } catch (error) {
            GlobalLog.shared.classified("APP", "error", "MainApp", "启动装配失败：" + String(error));
            if (this.isValid) this.notices.show(startupText("boot.startFailed", "启动失败，请重新打开预览"), 0);
        }
    }

    /** 启动唯一连接、业务模块和页面路由，再执行登录恢复及三段资源准备。 */
    private async initialize(): Promise<void> {
        this.development = new DevelopmentPreview(this.pageHost, this.startupHost, () => this.isValid);
        if (await this.development.start()) return;
        if (!this.loadingPrefab || !this.pageHost || !this.startupHost) throw new Error("Remake 场景未绑定本地加载 Prefab 或启动宿主，请重新打开已更新的 MainScene.scene");
        const account = await AccountComposition.create(this.socketUrl);
        const {model, controller, servers} = account;
        if (!this.isValid) {
            controller.dispose();
            return;
        }
        this.account = account;
        const operations = new AccountOperations(controller, account.socket);
        this.roleLanguage = new RoleLanguageSync(languageId => operations.request(Protocol.ROLE_SET_LANGUAGE, { languageId }));
        game.on(Game.EVENT_HIDE, this.onBackground, this);
        game.on(Game.EVENT_SHOW, this.onForeground, this);
        const entry = new LoginEntry();
        const inHome = () => this.alive && this.started && entry.route(true) === "remake-home";
        const syncRoute = () => this.syncRootRoute(model, entry);
        this.modules = new ApplicationModules(account, this.development, inHome,
            () => this.clearRolePages(), text => this.pages?.showNotice(text),
            () => this.pages?.showAchievements() ?? false);
        this.pages = new ApplicationPages({
            pageHost: this.pageHost,
            account,
            role: this.modules.role,
            entry,
            inHome,
            openGmFromProfile: owner => this.development?.openGmFromProfile(owner),
            syncRoute,
            changeLanguage: locale => this.reloadLanguage(locale),
            showToast: (text, duration) => this.notices?.show(text, duration),
        });
        this.alive = true;
        this.offAccount = model.subscribe(syncRoute);
        const resumeLanguageRole = MainApp.resumeLanguageRole;
        MainApp.resumeLanguageRole = null;
        void this.boot(async () => {
            await servers.load();
            if (await controller.restore() && resumeLanguageRole === controller.currentRole?.id) {
                entry.confirm();
            }
        }, async () => {
            const route = entry.route(!!model.snapshot.role);
            this.requestedRoute = route;
            GlobalUI.instance.keepOnly(route);
            await this.openRootPage(route, this.routeEpoch);
        }).then(() => {
            if (!this.alive) return;
            this.started = true;
            syncRoute();
        }).catch(error => {
            if (this.alive) GlobalLog.shared.classified("APP", "error", "MainApp", "启动失败：" + String(error));
        });
    }

    /** 账号状态变化后同步根页，首屏揭开后预载玩法资源；打开失败时记录设备环境并保留重试入口。 */
    private syncRootRoute(
        model: ApplicationAccount["model"],
        entry: LoginEntry,
    ): void {
        const ui = GlobalUI.instance;
        if (!this.alive || !this.started) return;
        if (model.snapshot.busy || !model.snapshot.role) {
            this.modules?.setHomeReady(false);
            this.resources.stopBackground();
        }
        if (!model.snapshot.role && !model.snapshot.busy) {
            this.roleLanguage?.observe(null, 0);
        }
        if (model.snapshot.busy) {
            if (this.routePending) {
                this.routeEpoch++;
                this.routePending = false;
                this.requestedRoute = "";
            }
            this.chrome?.show();
            this.chrome?.setStage(startupText("boot.syncRole", "同步角色资料"));
            this.chrome?.setRatio(0);
            return;
        }
        if (!model.snapshot.role) {
            entry.reset();
        }
        const route = entry.route(!!model.snapshot.role);
        if (route === this.requestedRoute) {
            if (!this.routePending) {
                this.chrome?.hide();
                this.modules?.setHomeReady(route === "remake-home");
                if (route === "remake-home") {
                    this.roleLanguage?.observe(model.snapshot.role, GlobalI18n.instance.localeId);
                }
            }
            return;
        }
        this.requestedRoute = route;
        this.modules?.setHomeReady(false);
        ui.keepOnly(route);
        const epoch = ++this.routeEpoch;
        this.routePending = true;
        this.chrome?.show();
        this.chrome?.setStage(route === "remake-home" ? startupText("boot.prepareHome", "准备主城")
            : startupText("boot.prepareLogin", "准备登录界面"));
        this.chrome?.setRatio(0);
        void this.openRootPage(route, epoch).then(async () => {
            if (!this.alive || epoch !== this.routeEpoch) return;
            this.chrome?.setRatio(1);
            await this.reveal(epoch, route === "remake-home");
            if (epoch === this.routeEpoch) this.routePending = false;
            if (route === "remake-home" && epoch === this.routeEpoch && this.alive && model.snapshot.role) {
                this.modules?.setHomeReady(true);
                void this.resources.prepareBackground(
                    () => this.afterPaint(),
                    () => this.alive && epoch === this.routeEpoch && !model.snapshot.busy && !!model.snapshot.role,
                    model.snapshot.role.level,
                ).catch(error => {
                    if (this.alive && epoch === this.routeEpoch) {
                        GlobalLog.shared.classified("APP", "warn", "MainApp", "后台资源准备失败，返回主城时可重试：" + String(error));
                    }
                });
            }
        }).catch(async error => {
            if (!this.alive || epoch !== this.routeEpoch) return;
            this.routePending = false;
            if (GlobalUI.isOpenCancelled(error) || error instanceof StartupCancelled) {
                // 快速退出又登录时，较早的同名页面加载可能已被取消。
                if (this.requestedRoute === route) {
                    this.requestedRoute = "";
                    this.syncRootRoute(model, entry);
                }
                return;
            }
            if (this.requestedRoute === route) this.requestedRoute = "";
            GlobalLog.shared.classified("APP", "error", "MainApp",
                route + " 打开失败：" + String(error) + " 设备环境 " + JSON.stringify(DeviceInfoUtils.snapshot()));
            if (await this.chrome?.prompt(startupText("boot.pageFailed", "界面加载失败，请重试"),
                startupText("boot.retry", "重试"))) this.syncRootRoute(model, entry);
        });
    }

    /** 第二段配置就绪后才开主城，公共红点并行预载，已取消路由不再打开旧页面。 */
    private async openRootPage(route: string, epoch: number): Promise<void> {
        const active = () => this.alive && epoch === this.routeEpoch;
        if (route === "remake-home") {
            if (active()) {
                RedDotBinding.preload();
            }
            await this.resources.prepareStage("enterGame", (label, ratio) => {
                if (!active()) return;
                this.chrome?.setStage(label);
                this.chrome?.setRatio(ratio * 0.9);
            }, active);
        }
        if (!active()) throw new StartupCancelled("页面准备已取消");
        this.chrome?.setStage(route === "remake-home" ? startupText("boot.showHome", "显示主城")
            : startupText("boot.showLogin", "显示登录界面"));
        await GlobalUI.instance.openById(route);
        if (active() && route === "remake-home") {
            this.roleLanguage?.observe(this.account?.controller.currentRole ?? null, GlobalI18n.instance.localeId);
        }
    }

    /** 保留会话凭证并重建 MainScene；引擎拒绝重载时恢复设备原选择。 */
    private reloadLanguage(locale: string): void {
        if (!this.alive || this.reloadingLanguage || this.account?.model.snapshot.busy) {
            return;
        }
        const i18n = GlobalI18n.instance;
        const previous = GamePreferences.language.read();
        if (!i18n.select(locale)) {
            this.notices?.show(i18n.t("ui.language.locked"));
            return;
        }
        this.reloadingLanguage = true;
        MainApp.resumeLanguageRole = this.requestedRoute === "remake-home" ? this.account?.controller.currentRole?.id ?? null : null;
        const failed = () => {
            GamePreferences.language.write(previous);
            MainApp.resumeLanguageRole = null;
            this.reloadingLanguage = false;
            this.notices?.show(i18n.t("ui.language.failed"));
        };
        if (!director.loadScene("MainScene", error => { if (error) failed(); })) {
            failed();
        }
    }

    /** 顺序执行配置、资源、会话恢复与根页准备，失败时保留可重试的加载画面。 */
    private async boot(restore: () => Promise<void>, openPage: () => Promise<void>): Promise<void> {
        const chrome = this.chrome = new BootChrome(this.startupHost!, async () => this.loadingPrefab!);
        const logo = this.logo = LogoSplashUtils.playLogoSplash(this.startupHost!, this.node);
        await logo.fadedIn;
        if (!this.alive) return;
        await chrome.open(logo.node);
        if (!this.alive) return;
        if (!chrome.isReady) throw new Error("已有 LoadingLayer 加载失败");
        await logo.held;
        if (!this.alive) return;
        logo.dismiss();
        await logo.done;
        while (this.alive) {
            try {
                chrome.show();
                const labels: Record<string, string> = {
                    "boot.prepareLogin": "准备登录资源", "boot.prepareAccount": "准备账号信息", "boot.prepareUI": "准备界面",
                };
                await StartupFlowUtils.runStartup([
                    {
                        label: "boot.prepareLogin", weight: 70, run: async progress => {
                            await this.resources.prepareStage("login", (_label, ratio) => progress(ratio, 1), () => this.alive);
                            if (this.alive) {
                                chrome.setTips(BootChrome.readLoadingTips());
                                for (const label of [this.noticeLabel, ...this.noticeStackLabels]) {
                                    GameLocalizedLabels.font(label);
                                }
                            }
                        }
                    },
                    {label: "boot.prepareAccount", weight: 10, run: async () => restore()},
                    {label: "boot.prepareUI", weight: 20, run: async () => openPage()},
                ], (label, ratio) => {
                    chrome.setStage(startupText(label, labels[label] ?? label));
                    chrome.setRatio(ratio);
                }, () => this.alive);
                await this.reveal(this.routeEpoch, this.requestedRoute === "remake-home");
                return;
            } catch (error) {
                if (!this.alive || error instanceof StartupCancelled) return;
                GlobalLog.shared.classified("APP", "error", "MainApp", "启动任务失败：" + String(error));
                if (!await chrome.prompt(startupText("boot.failed", "加载失败，请重试"),
                    startupText("boot.retry", "重试"))) return;
            }
        }
    }

    /** 当前主城先从已同步数据点亮提醒，再等待实际绘制并淡出加载层。旧路由不启动提醒。 */
    private async reveal(epoch: number, home: boolean): Promise<void> {
        if (!this.alive || epoch !== this.routeEpoch) return;
        if (home) {
            this.modules?.prepareHomeRedDots();
        }
        await this.afterPaint();
        await this.afterPaint();
        if (!this.alive || epoch !== this.routeEpoch) return;
        await this.chrome?.fadeOut(0.3);
        if (!this.alive || epoch !== this.routeEpoch) return;
        this.chrome?.hide();
        if (home) this.logo?.stopMusic();
    }

    /** 等待一次引擎绘制，应用退出时仍保证Promise结束。 */
    private afterPaint(): Promise<void> {
        if (!this.alive) return Promise.resolve();
        return new Promise(resolve => {
            const done = () => {
                director.off(Director.EVENT_AFTER_DRAW, done);
                this.paintWaiters.delete(done);
                resolve();
            };
            this.paintWaiters.add(done);
            director.once(Director.EVENT_AFTER_DRAW, done);
        });
    }

    /**
     * 统一状态入口确认身份改变后，先同步关闭旧角色界面，再允许它重置Model。
     * 取消页面意图与弹窗准备，不让页面通过旧账号键或清空事件触发返回导航。
     */
    private clearRolePages(): void {
        this.development?.resetSession();
        this.pages?.clearRolePages();
        this.notices?.clear();
    }

    /** 进入后台时暂停连接，连接层清除本次公共时钟的基准。 */
    private onBackground(): void {
        this.account?.socket.setBackground(true);
    }

    /** 返回前台只恢复已登录会话；新鉴权首包统一校准库存和服务器时间。 */
    private onForeground(): void {
        this.account?.socket.setBackground(false);
    }

    /** 结束预览、会话模块、连接与页面，再释放场景资源和监听。 */
    onDestroy(): void {
        this.stopButtonSound?.();
        this.stopButtonSound = undefined;
        this.development?.dispose();
        this.development = null;
        this.offNotice?.();
        this.offNotice = null;
        this.notices?.dispose();
        this.notices = null;
        this.alive = false;
        this.started = false;
        game.off(Game.EVENT_HIDE, this.onBackground, this);
        game.off(Game.EVENT_SHOW, this.onForeground, this);
        this.routeEpoch++;
        for (const done of this.paintWaiters) done();
        this.logo?.stop();
        this.logo?.stopMusic();
        this.logo = null;
        this.chrome?.destroy();
        this.chrome = null;
        this.offAccount?.();
        this.offAccount = null;
        this.modules?.dispose();
        this.modules = null;
        this.account?.controller.dispose();
        this.account = null;
        this.roleLanguage?.observe(null, 0);
        this.roleLanguage = null;
        this.pages?.dispose();
        this.pages = null;
        this.resources.dispose();
        MainConfigUtils.releaseLanguage();
        GlobalUI.instance.releaseUnusedModal();
        ResourceAssetsUtils.releaseResidents();
        PrefabLoader.clearPrefabCache();
        RedDotBinding.configurePrefab(null);
        PrefabLoader.configureAccessGuard(null);
    }

    /** 距离上次闲置预制体检查的秒数；只随当前应用update推进，销毁后不再运行。 */
    private prefabCollectionSeconds = 0;

    /** 推进飘字和公共时钟的帧计时，每 30 秒检查闲置预制体。 */
    update(dt: number): void {
        this.notices?.update(dt);
        GlobalClock.instance.advance(dt);
        this.prefabCollectionSeconds += dt;
        if (this.prefabCollectionSeconds >= 30) {
            this.prefabCollectionSeconds = 0;
            PrefabLoader.collectPrefabCache();
        }
    }

}
