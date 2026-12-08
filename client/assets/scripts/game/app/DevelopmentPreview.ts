/**
 * 开发验收入口：管理登录后的 GM 菜单、技能目录和只读试战。Creator 另提供生命周期和单图引用诊断。
 * 角色切换与应用销毁时统一回收开发浮窗和战报演示。
 */
import { GlobalI18n } from "../../kernel/config/GlobalI18n";
import type { BattlePreviewResult } from "../../features/battle/data/BattleModelData";
import type { SkillAuditEntry, SkillAuditEvidenceData } from "../../features/battle/data/BattleUtilityData";
import {Node} from "cc";
import {PREVIEW} from "cc/env";
import type { AccountController } from "../../features/account/AccountController";
import type { AccountModel } from "../../features/account/AccountModel";
import { GmPreviewMenu } from "../../features/gm/GmPreviewMenu";
import type { AccountOperations } from "../../features/account/AccountOperations";
import {BattleReplayPreview} from "../../features/battle/ui/BattleReplayPreview";
import {SkillAuditView} from "../../features/battle/ui/SkillAuditView";
import { SkillAuditUtils } from "../../features/battle/utils/SkillAuditUtils";
import type { BaseView } from "../../kernel/framework/ui/BaseView";
import { OpenCancelled, GlobalUI } from "../../kernel/framework/ui/GlobalUI";
import type { IdleClaimReceipt } from "../../features/battle/data/MainChapterIdleClaimData";
import { MainChapterView } from "../../features/battle/ui/MainChapterView";
import { ConfirmView } from "../../features/common/ui/ConfirmView";
import { RewardUtils } from "../../features/reward/utils/RewardUtils";
import type { RewardNotice } from "../../features/reward/data/RewardNoticeData";
import { DeviceInfoUtils } from "../../kernel/network/DeviceInfoUtils";
import { ProjectConfigStore } from "../config/ProjectConfigStore";
import { GlobalConfig } from "../config/GlobalConfig";
import { MainConfigUtils } from "./MainConfigUtils";

import {assetManager} from "cc";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { PrefabLoader } from "../../kernel/framework/assets/PrefabLoader";
import { ResourceAssetsUtils } from "../../kernel/framework/assets/ResourceAssetsUtils";
import { GlobalEvent } from "../../kernel/framework/GlobalEvent";
import {EventScope} from "../../kernel/framework/EventScope";
import {TrackedTimers} from "../../kernel/framework/TrackedTimers";

/** 本机只读二进制战报资源服务，不是游戏业务接口，不携带登录凭证。 */
const REPLAY_RESOURCE_ROOT = "http://127.0.0.1:19091/";
const PACKAGED_SKILL_REPLAYS = "./skill-audit/";

/** 静态目录记录构建预检通过的真实出手，PB 在选择演示后按需读取。 */
interface SkillReplayCatalog {
    schemaVersion: number;
    replays: Array<{ fixture: string; skills: Array<Omit<SkillAuditEvidenceData, "fixture">> }>;
}

export class DevelopmentPreview {
    /** 开发按键监听；F8 打印总量，URL 指定图片时另查该图的持有情况，销毁时解除。 */
    private readonly diagnosticKey = (event: KeyboardEvent) => {
        if (event.code === "F8") {
            this.reportLifecycle();
            const path = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("inspectSprite");
            if (path !== null) {
                this.reportSpriteOwnership(path);
            }
        }
        if (event.code === "F7" && !event.repeat && this.idleChestPreviewEnabled()) {
            event.preventDefault();
            if (event.shiftKey) {
                void this.previewIdleReward();
            } else {
                const view = this.idleChestView();
                if (view?.previewIdleChest(this.idleChestStage)) {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("preview.idleChest", this.idleChestStage));
                    this.idleChestStage = this.idleChestStage % 4 + 1;
                } else {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("preview.idleChestWait"));
                }
            }
        }
    };
    /** 显式预览按键下一次播放1至4档；不写页面当前档位或挂机状态。 */
    private idleChestStage = 1;
    /** 奖励演示准备期间互斥，关闭/换号后解除，不允许迟到窗口打开。 */
    private idleRewardPreparing = false;
    /** 演示装配代次由应用身份清理递增，只取消本地加载，不承担业务会话隔离。 */
    private idleRewardEpoch = 0;
    /** 应用提供通用奖励反馈队列；独立演示不另开一套奖励窗口，也不触碰资产。 */
    private showReward: ((notice: RewardNotice) => void) | null = null;
    /** 当前战报窗口加载序号，关闭或切换时阻止迟到加载重新出现。 */
    private replayEpoch = 0;
    /** 演示资源的在途读取；完成即移除，换身份或销毁时统一中止。 */
    private readonly replayRequests = new Set<AbortController>();
    /** 本实例拥有的开发页面注册解除函数。 */
    private readonly unregister: Array<() => void> = [];
    /** 当前演示的取消函数，重复播放前先清理旧画面。 */
    private replayCleanup: (() => void) | null = null;
    /** 登录应用共用的 GM 窗口入口。独立演示、装配前和销毁后均为 null。 */
    private gm: GmPreviewMenu | null = null;

    /**
     * 保存应用提供的开发宿主和存活判断，不在构造时打开页面。
     * @param pageHost 场景已有页面宿主，null表示本场景不支持开发演示。
     * @param startupHost 独立演示时隐藏的启动画面宿主，null表示无启动画面。
     * @param valid 判断所属应用是否仍存活，防止迟到演示覆盖新页面。
     */
    constructor(private readonly pageHost: Node | null, private readonly startupHost: Node | null,
                private readonly valid: () => boolean) {
    }

    /** 正常应用装配后复用同一反馈队列；独立战报页不需要该能力。 */
    public configureRewards(show: (notice: RewardNotice) => void): void {
        this.showReward = show;
    }

    /** 为正常登录装配 F9、个人资料入口和全部 GM 子窗。 */
    public configureGm(
        service: Pick<AccountController, "currentRole">,
        operations: Pick<AccountOperations, "request" | "deliver">,
        inHome: () => boolean,
        account: AccountModel,
    ): void {
        if (!this.gm) {
            this.gm = new GmPreviewMenu(
                service,
                operations,
                inHome,
                (result, stillOpen) => this.openLineupBattle(result, stillOpen),
                () => this.openSkillAudit(),
                true,
                account,
            );
        }
    }

    /** 个人资料标题触发后复用认证 GM 窗口，资料页销毁时取消本次开窗。 */
    public openGmFromProfile(owner: BaseView<unknown>): void {
        this.gm?.openFromProfile(owner);
    }

    /** 清理该轮角色页面挂起的开发演示、技能目录、GM 窗口及未确认的开发请求。 */
    public resetSession(): void {
        this.gm?.reset();
        this.cancelReplay();
        GlobalUI.instance.closeById("skill-audit");
    }

    /** 独立预览先安装同版配置，再注册只读展示；true表示正常会话装配必须停止。 */
    public async start(): Promise<boolean> {
        if (this.pageHost) {
            this.unregister.push(GlobalUI.instance.setResidentHost("skill-audit-host", () => this.pageHost));
        }
        if (!PREVIEW) {
            return false;
        }
        if (typeof window !== "undefined") {
            window.addEventListener("keydown", this.diagnosticKey, true);
        }
        const query = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
        if (this.pageHost && (query?.get("skillAudit") === "1" || query?.get("battleReplay") === "1")) {
            if (!/^http:\/\/(localhost|127\.0\.0\.1):7456\//.test(location.href)) {
                throw new Error("独立战报仅允许本机Creator预览");
            }
            // 独立入口不经过登录资源阶段，仍复用唯一计划和配置包，不恢复页面配置准备清单。
            MainConfigUtils.initialize();
            await MainConfigUtils.prepareLanguage(() => this.valid());
            await MainConfigUtils.prepareGameConfig(() => {}, () => this.valid());
            if (!this.valid()) {
                return true;
            }
            this.unregister.push(GlobalUI.instance.setResidentHost("remake-modal", () => this.pageHost));
        }
        if (this.pageHost && query?.get("skillAudit") === "1") {
            if (this.startupHost) {
                this.startupHost.active = false;
            }
            await this.openSkillAudit();
            return true;
        }

        if (query?.get("battleReplay") === "1") {
            if (!/^http:\/\/(localhost|127\.0\.0\.1):7456\//.test(location.href) || !this.pageHost) {
                throw new Error("独立战报仅允许本机Creator预览");
            }
            // 固定只读二进制资源服务，不建立游戏连接，不读取登录凭证。
            if (this.startupHost) {
                this.startupHost.active = false;
            }
            const mission = query.get("mission") || "1";
            if (!/^[1-9]\d*$/.test(mission) || !Number.isSafeInteger(Number(mission)) || Number(mission) > 0xffffffff) {
                throw new Error("独立预览关卡必须是规范的正整数全局idx");
            }
            const control = mission === "3" && query.get("control") === "1" ? "-control" : "";
            const fixtureType = query.get("fixture");
            // 全局idx只定位只读文件；不修改服务器challengeLimit或申请挑战/奖励。
            let fixture = "chapter-1-1-" + mission + control + "-replay.pb";
            switch (fixtureType) {
                case "configured": {
                    const source = ProjectConfigStore.instance.getFileByPath("config/chapterreward") as {
                        rows?: Array<{ idx: number }>;
                    };
                    if (!source.rows?.some(row => row.idx === Number(mission))) {
                        throw new Error("主线配置中不存在该全局关卡");
                    }
                    fixture = "chapter-config-stage-" + mission + ".pb";
                    break;
                }
                case "mixed":
                    fixture = "lineup-mixed-" + mission + "-replay.pb";
                    break;
                case "charm":
                    fixture = "independent-charm-star-5-replay.pb";
                    break;
                case "nanako":
                    fixture = "independent-nanako-replay.pb";
                    break;
                case "frozen":
                    fixture = "independent-frozen-replay.pb";
                    break;
                case "control-teams":
                    fixture = "independent-control-teams-replay.pb";
                    break;
                case "shield-survival":
                    fixture = "shield-depleted-survival.pb";
                    break;
                case "shield-death":
                    fixture = "shield-depleted-death.pb";
                    break;
            }
            const response = await fetch(REPLAY_RESOURCE_ROOT + fixture);
            if (!response.ok) {
                throw new Error("独立战报文件读取失败");
            }
            this.replayCleanup = await BattleReplayPreview.open(this.pageHost, new Uint8Array(await response.arrayBuffer()),
                query.get("chapterEnd") === "defeat",
                undefined, undefined, fixtureType === "configured" ? GlobalI18n.instance.t("preview.configuredChapter", mission)
                    : fixtureType === "mixed" ? GlobalI18n.instance.t("preview.mixedChapter", mission) : undefined);
            if (!this.valid()) {
                this.replayCleanup();
            }
            return true;
        }
        return false;
    }

    /** 打开技能配置目录。Creator 读取实时战报，独立 H5 读取随包发布的只读目录。 */
    public async openSkillAudit(): Promise<void> {
        if (!this.pageHost) {
            return;
        }
        const packaged = !PREVIEW;
        const root = packaged ? PACKAGED_SKILL_REPLAYS : REPLAY_RESOURCE_ROOT;
        const epoch = this.replayEpoch;
        const replays = new Map<string, Uint8Array>();
        const requests = new Set<AbortController>();
        let active = true;
        let replaySerial = 0;
        let ownedCleanup: (() => void) | null = null;
        const current = () => active && epoch === this.replayEpoch && this.valid();
        await GlobalUI.instance.open(SkillAuditView, {
            load: () => this.loadSkillReplays(root, packaged, current, replays, requests),
            cancel: () => {
                active = false;
                replaySerial++;
                for (const request of requests) {
                    request.abort();
                }
                requests.clear();
                replays.clear();
                if (ownedCleanup) {
                    if (this.replayCleanup === ownedCleanup) {
                        this.replayCleanup = null;
                    }
                    ownedCleanup();
                    ownedCleanup = null;
                }
            },
            play: async (skill: SkillAuditEntry, returned: () => void) => {
                const fixture = skill.fixture || "";
                if (!/^[a-z0-9][a-z0-9-]*\.pb$/.test(fixture)) {
                    throw new Error("技能演示战报文件名无效");
                }
                if (!current()) {
                    throw new OpenCancelled();
                }
                let bytes = replays.get(fixture);
                if (!bytes && packaged) {
                    const loaded = await this.fetchReplayResource(root, fixture, requests);
                    if (!current()) {
                        throw new OpenCancelled();
                    }
                    if (!SkillAuditUtils.inspectReplay(fixture, loaded).some(entry =>
                        entry.skillId === skill.id && entry.level === skill.level)) {
                        throw new Error("演示战报中没有对应技能出手");
                    }
                    replays.set(fixture, loaded);
                    bytes = loaded;
                }
                if (!bytes) {
                    throw new Error("本次检测没有对应战报，请重新打开技能目录");
                }
                const replayBytes = bytes;
                const show = async () => {
                    if (!current() || !this.pageHost?.isValid) {
                        throw new OpenCancelled();
                    }
                    const serial = ++replaySerial;
                    this.replayCleanup?.();
                    const cleanup = await BattleReplayPreview.open(this.pageHost, replayBytes, false, () => {
                        if (current() && serial === replaySerial) {
                            returned();
                        }
                    }, {
                        skillId: skill.id, level: skill.level, name: skill.name,
                        passive: skill.activeType !== 1 && skill.activeType !== 2,
                        replay: () => {
                            void show().catch(error => {
                                if (current() && !GlobalUI.isOpenCancelled(error)
                                    && !GlobalUI.isFailureReported(error)) {
                                    returned();
                                    GlobalLog.shared.classified("APP", "warn", "DevelopmentPreview", String(error));
                                    GlobalUI.instance.toast(GlobalI18n.instance.t("preview.replayFailed"));
                                }
                            });
                        }
                    }, undefined, false, undefined, false,
                        () => !current() || serial !== replaySerial).catch(error => {
                        // 旧准备失败只算取消，不能向较新的重播或身份弹出失败提示。
                        if (!current() || serial !== replaySerial) {
                            throw new OpenCancelled();
                        }
                        throw error;
                    });
                    if (!current() || serial !== replaySerial) {
                        cleanup();
                        throw new OpenCancelled();
                    }
                    ownedCleanup = cleanup;
                    this.replayCleanup = cleanup;
                };
                await show();
            }
        });
    }

    /** 独立 H5 直接读取构建预检目录；Creator 每次重新扫描本机战报并预检动作。 */
    private async loadSkillReplays(root: string, packaged: boolean, current: () => boolean, replays: Map<string, Uint8Array>,
        requests: Set<AbortController>): Promise<readonly SkillAuditEvidenceData[]> {
        if (!current()) {
            throw new OpenCancelled();
        }
        const response = await this.fetchReplayResource(root, "skill-audit.json", requests);
        if (!current()) {
            throw new OpenCancelled();
        }
        const index = JSON.parse(new TextDecoder().decode(response)) as SkillReplayCatalog;
        if (!index || index.schemaVersion !== 1 || !Array.isArray(index.replays) || index.replays.length > 2048) {
            throw new Error("技能演示目录格式无效");
        }
        const files = index.replays.map(entry => entry?.fixture);
        if (!files.every(file => typeof file === "string" && /^[a-z0-9][a-z0-9-]*\.pb$/.test(file))
            || new Set(files).size !== files.length) {
            throw new Error("技能演示目录含非法或重复文件名");
        }
        const evidence: SkillAuditEvidenceData[] = [];
        if (packaged) {
            for (const { fixture, skills } of index.replays) {
                evidence.push(...skills.map(skill => ({ ...skill, fixture })));
            }
            return evidence;
        }
        replays.clear();
        // 每批只读八份，避免积累目录后同时下载大量二进制；不保存第二份配置或玩法状态。
        for (let offset = 0; offset < files.length; offset += 8) {
            if (!current()) {
                throw new OpenCancelled();
            }
            await Promise.all(files.slice(offset, offset + 8).map(async fixture => {
                try {
                    const bytes = await this.fetchReplayResource(root, fixture, requests);
                    const found = SkillAuditUtils.inspectReplay(fixture, bytes);
                    if (!current()) {
                        throw new OpenCancelled();
                    }
                    replays.set(fixture, bytes);
                    evidence.push(...found);
                } catch (error) {
                    if (GlobalUI.isOpenCancelled(error) || !current()) {
                        throw new OpenCancelled();
                    }
                    const reason = error instanceof Error ? error.message : String(error);
                    GlobalLog.shared.warnOnce("DEV", "SkillAudit", fixture + ":" + reason,
                        "跳过不能播放的战报 " + fixture + "：" + reason);
                }
            }));
        }
        if (!current()) {
            throw new OpenCancelled();
        }
        return evidence.sort((a, b) => a.fixture.localeCompare(b.fixture));
    }

    /** 开发资源读取不携带凭证、不跟随重定向；中止和超时均释放在途记录。 */
    private async fetchReplayResource(root: string, file: string, requests: Set<AbortController>): Promise<Uint8Array> {
        const controller = new AbortController();
        this.replayRequests.add(controller);
        requests.add(controller);
        const timeout = setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(root + file, {
                credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal,
            });
            if (!response.ok) {
                throw new Error("资源状态 " + response.status);
            }
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes.byteLength > 2 * 1024 * 1024) {
                throw new Error("演示资源超过2MB上限");
            }
            return bytes;
        } catch (error) {
            if (!this.valid()) {
                throw new OpenCancelled();
            }
            throw new Error("技能演示资源未就绪（"
                + file + "：" + (error instanceof Error ? error.message : String(error)) + "）");
        } finally {
            clearTimeout(timeout);
            this.replayRequests.delete(controller);
            requests.delete(controller);
        }
    }


    /** 播放已校验的阵容试战。准备时关窗会恢复主城，开播后由战场负责关闭。 */
    public async openLineupBattle(result: BattlePreviewResult, stillOpen: () => boolean = () => true): Promise<void> {
        if (!this.pageHost || !this.valid() || !stillOpen()) {
            throw new OpenCancelled();
        }
        this.cancelReplay();
        const epoch = this.replayEpoch;
        let opened = false;
        const cancelled = () => epoch !== this.replayEpoch || !this.valid() || (!opened && !stillOpen());
        const hidden = this.pageHost.children.filter(node => node.active);
        hidden.forEach(node => {
            node.active = false;
        });
        let restored = false;
        const restore = () => {
            if (restored) return;
            restored = true;
            hidden.forEach(node => {
                if (node.isValid) node.active = true;
            });
        };
        // 新演示接替旧演示前先恢复主城，各次清理只恢复自己隐藏过的节点。
        this.replayCleanup = restore;
        try {
            const cleanup = await BattleReplayPreview.open(this.pageHost, result.bytes, false, restore, undefined,
                GlobalI18n.instance.t("preview.chapterReadOnly", result.mission), false, undefined, false, cancelled);
            if (cancelled()) {
                cleanup();
                throw new OpenCancelled();
            }
            opened = true;
            this.replayCleanup = () => {
                cleanup();
                restore();
            };
        } catch (error) {
            restore();
            throw error;
        }
        GlobalLog.shared.classified("DEV", "info", "LineupBattle", JSON.stringify({
            mission: result.mission, assetRevision: result.assetRevision, lineupVersion: result.lineupVersion,
            formationId: result.formationId, pending: result.pending,
        }));
    }

    /** 宝箱演示须显式参数且只在Creator本机预览中注册，不随正式包或普通F7生效。 */
    private idleChestPreviewEnabled(): boolean {
        return PREVIEW && typeof location !== "undefined"
            && /^http:\/\/(localhost|127\.0\.0\.1):7456\//.test(location.href)
            && new URLSearchParams(location.search).get("idleChestPreview") === "1";
    }

    /** 只选取当前仍显示的主线页面，不重新打开页面或创建测试资产。 */
    private idleChestView(): MainChapterView | null {
        if (!this.pageHost?.isValid) {
            return null;
        }
        return this.pageHost.getComponentsInChildren(MainChapterView)
            .find(view => view.isValid && view.node.activeInHierarchy) || null;
    }

    /** 读取独立测试导出的真实历史回执演示旧确认/奖励窗，始终不发送领取或提交其中的资产。 */
    private async previewIdleReward(): Promise<void> {
        if (!this.idleChestPreviewEnabled() || !this.valid() || !this.idleChestView() || this.idleRewardPreparing
            || !this.showReward || GlobalUI.instance.isOpen("confirm") || GlobalUI.instance.isOpen("reward")) {
            return;
        }
        this.idleRewardPreparing = true;
        const epoch = this.idleRewardEpoch;
        try {
            const response = await fetch(REPLAY_RESOURCE_ROOT + "idle-chest-receipt.json", {credentials: "omit", redirect: "error"});
            if (!response.ok) {
                throw new Error("独立宝箱演示回执不可用");
            }
            const receipt = await response.json() as Pick<IdleClaimReceipt, "receiptId" | "assetRevision" | "actual">;
            const notice = RewardUtils.fromActual(receipt.receiptId, receipt.assetRevision, receipt.actual);
            if (!notice) {
                throw new Error("宝箱演示回执没有实际到账");
            }
            if (epoch !== this.idleRewardEpoch || !this.valid() || !this.idleChestView()) {
                return;
            }
            GlobalUI.instance.toast(GlobalI18n.instance.t("preview.adventurePoints"));
            const language = (id: number): string => {
                const value = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, id)?.value;
                if (!value) {
                    throw new Error("宝箱演示缺少语言配置：" + id);
                }
                return value;
            };
            await GlobalUI.instance.open(ConfirmView, {
                title: language(3500),
                message: language(2220),
                confirmText: language(47589),
                cancelText: language(47703),
                onConfirm: () => {
                    if (epoch !== this.idleRewardEpoch || !this.valid()) {
                        return;
                    }
                    this.idleChestView()?.previewIdleChest(this.idleChestStage);
                    try {
                        this.showReward?.(notice);
                    } catch (error) {
                        this.reportIdleRewardFailure(error);
                    }
                },
            });
        } catch (error) {
            if (epoch === this.idleRewardEpoch && this.valid()) {
                this.reportIdleRewardFailure(error);
            }
        } finally {
            if (epoch === this.idleRewardEpoch) {
                this.idleRewardPreparing = false;
            }
        }
    }

    /** 演示失败沿用统一飘字，框架已经报告的异常不重复反馈。 */
    private reportIdleRewardFailure(error: unknown): void {
        if (!GlobalUI.isOpenCancelled(error) && !GlobalUI.isFailureReported(error)) {
            GlobalLog.shared.classified("APP", "warn", "DevelopmentPreview", String(error));
            GlobalUI.instance.toast(GlobalI18n.instance.t("preview.chestFailed"));
        }
    }

    /** 应用统一在身份变化或退出时关闭演示，模块不检查角色键。 */
    public cancelReplay(): void {
        this.idleRewardEpoch++;
        this.idleRewardPreparing = false;
        GlobalUI.instance.closeById("confirm");
        GlobalUI.instance.closeById("reward");
        this.replayEpoch++;
        for (const request of this.replayRequests) {
            request.abort();
        }
        this.replayRequests.clear();
        this.replayCleanup?.();
        this.replayCleanup = null;
    }

    /** 在 F8 日志中记录当前显示环境及应用缓存、引擎资产、受管监听和计时器的实时计数。 */
    public reportLifecycle(): void {
        GlobalLog.shared.classified("DEV", "info", "Lifecycle", JSON.stringify({
            device: DeviceInfoUtils.snapshot(),
            assets: ResourceAssetsUtils.snapshot(), prefabs: PrefabLoader.prefabCacheSnapshot(),
            ui: GlobalUI.instance.snapshot(), events: GlobalEvent.instance.snapshot(),
            scopedSubscriptions: EventScope.snapshot(), nativeTimers: TrackedTimers.snapshot(),
            engineAssets: assetManager.assets.count,
        }));
    }

    /** 从预览 URL 取得的单图地址只用于查询现有资源池，地址格式错误时在开发日志中提示。 */
    private reportSpriteOwnership(path: string): void {
        try {
            const ownership = ResourceAssetsUtils.inspectSprite(path);
            GlobalLog.shared.classified("DEV", "info", "SpriteOwnership", JSON.stringify({ path, ...ownership }));
        } catch (error) {
            GlobalLog.shared.classified("DEV", "warn", "SpriteOwnership", String(error));
        }
    }

    /** 先取消演示，再关闭目录、撤销注册，避免迟到窗口污染下一应用。 */
    public dispose(): void {
        if (typeof window !== "undefined") window.removeEventListener("keydown", this.diagnosticKey, true);
        this.gm?.dispose();
        this.gm = null;
        this.cancelReplay();
        this.showReward = null;
        GlobalUI.instance.closeById("skill-audit");
        for (const stop of this.unregister.splice(0)) stop();
    }
}
