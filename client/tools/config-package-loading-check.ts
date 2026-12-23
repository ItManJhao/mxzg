/**
 * 配置压缩包与应用加载链专项：读取真实生成产物，核对ZIP目录、源CRC、两阶段安装和主城特效。
 * 引擎替身只提供实际源JSON/二进制包与引用计数，不伪造解码或配置安装结果。
 * 不启动服务、Creator或浏览器，不写配置源文件；纯解码反例不会修改应用唯一ProjectConfigStore。
 */
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import type { MainCityEffectFileData } from "../assets/scripts/features/city/data/CityViewData";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { Asset, BufferAsset, JsonAsset, Label, Node, Sprite, assetManager } from "cc";
import { ApplicationResources } from "../assets/scripts/game/app/ApplicationResources";
import { LOADING_PLAN } from "../assets/scripts/game/app/LoadingPlan";
import { RoleLanguageSync } from "../assets/scripts/game/app/RoleLanguageSync";
import type { RoleProfile } from "../assets/scripts/features/account/data/AccountModelData";
import { MailDisplayUtils } from "../assets/scripts/features/mail/utils/MailDisplayUtils";
import { RolePersonalChoiceUtils } from "../assets/scripts/features/account/utils/RolePersonalChoiceUtils";
import { RoleSettingsView } from "../assets/scripts/features/account/ui/RoleSettingsView";
import { MainConfigUtils } from "../assets/scripts/game/app/MainConfigUtils";
import { GamePreferences } from "../assets/scripts/game/config/GamePreferences";
import { GlobalI18n, type I18nManifest } from "../assets/scripts/kernel/config/GlobalI18n";
import { CONFIG_SCHEMA, GlobalConfig } from "../assets/scripts/game/config/GlobalConfig";
import { ProjectConfigStore, projectConfigPackage } from "../assets/scripts/game/config/ProjectConfigStore";
import { CityEffectPlayUtils } from "../assets/scripts/features/city/ui/CityEffectPlayUtils";
import { CITY_SPINE_FRAME_FALLBACK } from "../assets/scripts/features/city/data/CityViewData";
import { CityMapLayoutUtils } from "../assets/scripts/features/city/utils/CityMapLayoutUtils";
import { ResourceAssetsUtils } from "../assets/scripts/kernel/framework/assets/ResourceAssetsUtils";

/** 源文件及真实生成包按现有Bundle定位器读取，不新增配置文件清单。 */
const { bundleRoot, resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs") as {
    bundleRoot(name: string): string;
    resolveBundleFile(path: string): string;
};

/** 测试只读取或定向损坏manifest字段，完整格式校验仍由生产解码器执行。 */
interface TestManifest {
    /** 当前包的同源内容版本。 */
    version: string;
    /** 生成器登记的启动源，不能重复放入游戏包。 */
    startup: { path: string; crc32: string; bytes: number }[];
    /** 生成器登记的游戏文件，测试不手写表名清单。 */
    files: { path: string; file: string; crc32: string; bytes: number }[];
}

/** 从生成产物提取目录，仅供制造真实ZIP反例；不替代生产格式校验。 */
function manifestOf(bytes: Uint8Array): TestManifest {
    return JSON.parse(strFromU8(unzipSync(bytes)["manifest.json"])) as TestManifest;
}

/** 递归扫描真实源JSON路径，独立于ZIP目录派生期望集合，不能用小包清单自证完整。 */
function currentSourcePaths(): string[] {
    const directory = bundleRoot("config");
    const paths: string[] = [];
    const pending = [directory];
    while (pending.length) {
        const current = pending.pop()!;
        for (const entry of readdirSync(current, { withFileTypes: true })) {
            assert(!entry.isSymbolicLink(), "配置源目录不能由链接替代真实源：" + entry.name);
            const absolute = join(current, entry.name);
            if (entry.isDirectory()) {
                pending.push(absolute);
            } else if (entry.name.endsWith(".json")) {
                paths.push("config/" + relative(directory, absolute).replace(/\\/g, "/").slice(0, -5));
            }
        }
    }
    return paths.filter(path => !/^config\/(?:language$|loadingtips$|lang-)/.test(path)).sort();
}

/**
 * 解包后定向篡改，再生成ZIP自身CRC正确的新包，让生产解码器核对独立的源CRC与目录。
 * 删除manifest时不重新补回；其他情况重新写入修改后的目录。
 */
function changedPackage(bytes: Uint8Array,
    change: (files: Record<string, Uint8Array>, manifest: TestManifest) => void): Uint8Array {
    const files = unzipSync(bytes);
    const manifest = JSON.parse(strFromU8(files["manifest.json"])) as TestManifest;
    change(files, manifest);
    if (files["manifest.json"]) {
        files["manifest.json"] = strToU8(JSON.stringify(manifest));
    }
    return zipSync(files, { level: 6 });
}

/** 从真实源集合及启动计划核对完整ZIP，再验证源CRC、缺目录、篡改及启动不同版等反例。 */
async function checkDecode(bytes: Uint8Array, manifest: TestManifest): Promise<Uint8Array> {
    const expectedPackagePaths = currentSourcePaths();
    assert(LOADING_PLAN.login.some(target => "languageBoot" in target), "登录计划仅准备命中的语种启动包");
    assert.deepEqual(manifest.startup, [], "通用配置包不再关联全语言启动原表");
    assert(expectedPackagePaths.length > 0, "真实源目录必须含有通用配置");
    assert.deepEqual(manifest.files.map(entry => entry.path).sort(), expectedPackagePaths,
        "实际ZIP覆盖真实通用配置源，排除语种资源与共享原表");
    const startup = new Map(manifest.startup.map(entry => [entry.path,
        projectConfigPackage.sourceChecksum(JSON.parse(readFileSync(resolveBundleFile(entry.path + ".json"), "utf8")))]));
    const readStartup = (path: string) => startup.get(path);
    const progress: { done: number; total: number }[] = [];
    const decoded = await projectConfigPackage.decode(bytes, readStartup, (done, total) => progress.push({ done, total }));
    assert.equal(decoded.version, manifest.version);
    assert.deepEqual(decoded.startupPaths, manifest.startup.map(entry => entry.path), "安装边界使用已校验目录中的启动路径");
    assert.deepEqual(Object.keys(decoded.files).sort(), expectedPackagePaths);
    assert.equal(Object.keys(decoded.files).length, manifest.files.length);
    assert.deepEqual(progress.map(value => value.done), Array.from({ length: manifest.files.length + 1 }, (_, index) => index));
    assert(progress.every(value => value.total === manifest.files.length), "逐张进度报告实际包内文件数");
    for (const path of expectedPackagePaths) {
        assert.deepEqual(decoded.files[path], JSON.parse(readFileSync(resolveBundleFile(path + ".json"), "utf8")),
            path + " 解码内容必须与真实源JSON一致");
    }

    const missingManifest = changedPackage(bytes, files => { delete files["manifest.json"]; });
    await assert.rejects(projectConfigPackage.decode(missingManifest, readStartup), /缺少manifest/);
    const badContent = changedPackage(bytes, (files, directory) => {
        // ZIP重新压缩会更新其自身CRC；保留源CRC，确保独立内容校验能发现损坏。
        const file = directory.files[0].file;
        files[file][0] ^= 1;
    });
    await assert.rejects(projectConfigPackage.decode(badContent, readStartup), /内容校验失败/);
    const duplicatePath = changedPackage(bytes, (_files, directory) => {
        directory.files[1].path = directory.files[0].path;
    });
    await assert.rejects(projectConfigPackage.decode(duplicatePath, readStartup), /源信息无效/);
    const undeclaredFile = changedPackage(bytes, files => {
        files["undeclared.json"] = strToU8('{"rows":[]}');
    });
    await assert.rejects(projectConfigPackage.decode(undeclaredFile, readStartup), /文件数量不一致|未声明文件/);
    const staleStartup = changedPackage(bytes, (_files, directory) => {
        directory.startup = [{ path: "config/language", crc32: "00000000", bytes: 1 }];
    });
    await assert.rejects(projectConfigPackage.decode(staleStartup, () => "ffffffff"), /启动配置与游戏配置包不同版/);
    return badContent;
}

/** 核对阶段进度单调且确实结束于1，不以下载次数或人工延时伪造解析进度。 */
function checkProgress(values: readonly { label: string; ratio: number }[]): void {
    assert(values.length > 1);
    assert.equal(values[0].ratio, 0);
    assert.equal(values[values.length - 1].ratio, 1);
    assert(values.every((value, index) => Number.isFinite(value.ratio) && value.ratio >= 0 && value.ratio <= 1
        && (index === 0 || value.ratio >= values[index - 1].ratio)), "实际阶段进度必须单调且位于0到1");
}

/** 对照实际使用的特效配置和源图，核对完整连续帧、骨骼与回退素材均已列入准备。 */
function cityEffectPaths(): string[] {
    const sourcePath = CONFIG_SCHEMA[GlobalConfig.CityEffect].path;
    const config = JSON.parse(readFileSync(resolveBundleFile(sourcePath + ".json"), "utf8")) as MainCityEffectFileData;
    const paths: string[] = [];
    const appendFrames = (stem: string) => {
        const match = /^effects\/ui\/city\/([a-z0-9-]+)\/main-city-effect_\1$/.exec(stem);
        assert(match, "主城帧前缀必须与特效目录一致：" + stem);
        const group = match[1];
        const prefix = "main-city-effect_" + group + "-";
        const sourceFrames = readdirSync(join(bundleRoot("effects"), "ui", "city", group));
        const indices = sourceFrames.filter(file => file.startsWith(prefix) && file.endsWith(".png"))
            .map(file => Number(file.slice(prefix.length, -4))).sort((a, b) => a - b);
        assert(indices.length > 0, "主城帧组缺失：" + stem);
        assert.deepEqual(indices, indices.map((_, index) => index), "主城帧组必须连续：" + stem);
        paths.push(...indices.map(index => `${stem}-${index}/spriteFrame`));
    };
    for (const spot of CityMapLayoutUtils.buildCityMapLayout(null, null, config).effects) {
        if (spot.kind === "spine" && spot.spine) {
            paths.push("spine/" + spot.spine);
            resolveBundleFile(`spine/${spot.spine}.json`);
            resolveBundleFile(`spine/${spot.spine}.atlas`);
            const fallback = CITY_SPINE_FRAME_FALLBACK[spot.spine];
            if (fallback) {
                appendFrames(fallback);
            }
        } else {
            const stem = CityMapLayoutUtils.effectFrameStem(spot.name);
            assert(stem, "配置动画缺少帧组：" + spot.name);
            appendFrames(stem);
        }
    }
    assert(paths.length > 0, "主城特效测试不能以空计划通过");
    assert.equal(new Set(paths).size, paths.length);
    const planned = CityEffectPlayUtils.preloadAssets().map(asset => `${asset.bundle}/${asset.loadPath}`).sort();
    assert.deepEqual(planned, paths.sort(), "登录后的特效准备须覆盖真实帧组和回退资源");
    return paths;
}

/** 使用真实主城播放器挂载首帧，验证登录阶段的缓存能直接供显示复用。 */
async function checkCityEffectPlayback(): Promise<void> {
    const effects = CityMapLayoutUtils.buildCityMapLayout(null, null, ProjectConfigStore.instance.getFile(GlobalConfig.CityEffect)).effects;
    const parent = new Node("CityEffectCheck");
    const views = new Map(effects.map(spot => [spot.parent, parent]));
    const handle = CityEffectPlayUtils.startCityEffects(views, effects, () => {});
    try {
        await new Promise<void>(resolve => setImmediate(resolve));
        for (const spot of effects.filter(spot => spot.kind === "anim")) {
            const frame = views.get("fx-" + spot.name)?.getComponent(Sprite)?.spriteFrame;
            assert(frame, "预载的主城动画应可从缓存开始播放：" + spot.name);
        }
    } finally {
        handle.stop();
        parent.destroy();
    }
}

/**
 * 保持同一应用和ProjectConfigStore单例，依次取消、接收坏包、重试完整两阶段，再核对重登复用与引用释放。
 * 观察生产decode计数和真实首表完成点以触发取消，所有字节校验、解析和安装仍执行真实实现。
 */
async function checkApplication(bytes: Uint8Array, badContent: Uint8Array, manifest: TestManifest): Promise<void> {
    const plannedCityEffects = cityEffectPaths();
    const cityEffectSet = new Set(plannedCityEffects);
    const originalBundle = assetManager.getBundle;
    const originalDecode = projectConfigPackage.decode;
    const requests: { bundle: string; path: string; type: unknown }[] = [];
    const binaryAssets: BufferAsset[] = [];
    const languageAssets: BufferAsset[] = [];
    const loadedAssets: { refCount: number }[] = [];
    const cityRequests = () => requests.map(request => `${request.bundle}/${request.path}`).filter(path => cityEffectSet.has(path));
    let badPackage = false;
    let decodeCount = 0;
    let cancelAfterFirstParsed = false;
    let active = true;
    assetManager.getBundle = (name: string) => ({
        load: (path: string, type: any, done: (error: Error | null, asset: unknown) => void) => {
            requests.push({ bundle: name, path, type });
            if (type === JsonAsset) {
                assert.equal(name, "config");
                const asset = new JsonAsset();
                asset.json = JSON.parse(readFileSync(resolveBundleFile(name + "/" + path + ".json"), "utf8"));
                loadedAssets.push(asset);
                done(null, asset);
            } else if (type === BufferAsset) {
                assert.equal(name, "config");
                const asset = new BufferAsset();
                if (path === "game-config") {
                    asset.data = Uint8Array.from(badPackage ? badContent : bytes).buffer;
                    binaryAssets.push(asset);
                } else {
                    assert.equal(path, "lang-zh-Hans");
                    asset.data = Uint8Array.from(readFileSync(resolveBundleFile(name + "/" + path + ".bin"))).buffer;
                    languageAssets.push(asset);
                }
                loadedAssets.push(asset);
                done(null, asset);
            } else {
                const asset = new type() as Asset;
                loadedAssets.push(asset);
                done(null, asset);
            }
        },
    });
    projectConfigPackage.decode = async (...args: Parameters<typeof originalDecode>) => {
        decodeCount++;
        const originalProgress = args[2];
        return originalDecode.call(projectConfigPackage, args[0], args[1], (done, total) => {
            originalProgress?.(done, total);
            if (cancelAfterFirstParsed && done === 1) {
                active = false;
            }
        }, args[3]);
    };
    const app = new ApplicationResources();
    const config = ProjectConfigStore.instance;
    try {
        GamePreferences.language.write("zh-Hans");
        const loginProgress: { label: string; ratio: number }[] = [];
        await app.prepareStage("login", (label, ratio) => loginProgress.push({ label, ratio }), () => true);
        checkProgress(loginProgress);
        assert.deepEqual(cityRequests(), [], "登录前不读取主城特效");
        assert.deepEqual(requests.filter(request => request.type === JsonAsset).map(request => "config/" + request.path),
            ["config/lang-manifest", "config/lang-boot-zh-Hans"], "登录只请求该语种启动表");
        assert.equal(GlobalI18n.instance.locale, "zh-Hans");
        assert.equal(languageAssets.length, 0, "入场前不请求完整语种包");
        assert.equal(config.getPackageVersion(), null);
        assert.equal(config.status(GlobalConfig.HeroType).state, "unloaded");

        cancelAfterFirstParsed = true;
        await assert.rejects(app.prepareStage("enterGame", () => {}, () => active), /取消/);
        cancelAfterFirstParsed = false;
        assert.equal(binaryAssets.length, 1, "取消发生在真实包下载并开始解析后");
        assert.equal(binaryAssets[0].refCount, 0, "取消撤回短期二进制持有");
        assert.equal(config.getPackageVersion(), null);
        assert.throws(() => config.getFileByPath("config/buff"), /尚未加载/);

        badPackage = true;
        await assert.rejects(app.prepareStage("enterGame", () => {}, () => true), /内容校验失败/);
        assert.equal(binaryAssets.length, 2, "失败没有被登记成已完成，重新加载坏包");
        assert.equal(binaryAssets[1].refCount, 0, "坏包失败撤回短期二进制持有");
        assert.equal(config.getPackageVersion(), null);
        assert.equal(config.status(GlobalConfig.Item).state, "unloaded");
        assert.deepEqual(cityRequests(), [], "配置安装失败时不开始准备主城特效");

        badPackage = false;
        await app.prepareStage("login", () => {}, () => true);
        const enterProgress: { label: string; ratio: number }[] = [];
        await app.prepareStage("enterGame", (label, ratio) => enterProgress.push({ label, ratio }), () => true);
        checkProgress(enterProgress);
        assert.equal(config.getPackageVersion(), manifest.version);
        assert.equal(binaryAssets.length, 3);
        assert.equal(decodeCount, 3, "取消、坏包及成功各执行真实解码一次");
        assert(binaryAssets.every(asset => asset.refCount === 0), "安装后也不常驻压缩包资产");
        assert(enterProgress.some(value => value.label === "整理游戏数据"));
        assert(enterProgress.some(value => value.label === "准备游戏数据"));
        assert(enterProgress.some(value => value.label === "准备主城特效"));
        assert.deepEqual(cityRequests().sort(), plannedCityEffects, "登录后阶段结束前每项主城特效实际加载一次");
        assert(!enterProgress.some(value => value.label.includes("/" + manifest.files.length)),
            "玩家文案不将包内表数显示成资源下载数量，进度仍按真实任务推进");

        const beforeRead = requests.length;
        await checkCityEffectPlayback();
        assert.equal(requests.length, beforeRead, "主城播放复用已准备的帧和骨骼，无新增缺帧探测或资源加载");
        assert(config.getConfig(GlobalConfig.HeroType).length > 0);
        assert(config.getConfig(GlobalConfig.Item).length > 0);
        assert((config.getFileByPath("config/buff") as { rows: unknown[] }).rows.length > 0);
        assert((config.getFileByPath("config/chapterreward") as { rows: unknown[] }).rows.length > 0);
        assert.strictEqual(config.getFileByPath("config/herotype"), config.getFile(GlobalConfig.HeroType));
        const imageTabs = [0, 1, 2, 3].map(tab => RolePersonalChoiceUtils.images(tab, 0));
        for (const images of imageTabs) {
            assert(images.length > 0);
            for (const image of images) {
                for (const icon of image.icon) {
                    resolveBundleFile(icon + ".png");
                }
            }
        }
        const evolved = imageTabs[0].find(row => row.modelId === 10506008);
        assert.equal(evolved?.icon[0], "icons/hero/hero-icon_20506008");
        const titleStatus = (endTimeSeconds: number, now: number) =>
            RolePersonalChoiceUtils.titles([{ idx: 1, endTimeSeconds }], now).find(row => row.id === 1)!.status;
        assert.equal(titleStatus(100, 100), "active", "称号到期当秒仍有效");
        assert.equal(titleStatus(100, 101), "expired", "称号到期下一秒失效");
        assert.equal(titleStatus(-1, 100), "permanent");
        assert.equal(titleStatus(0, 100), "expired", "回收记录不等于未持有");
        const rows = (name: string) => (config.getFileByPath("config/" + name) as { rows: unknown[] }).rows;
        assert.equal(rows("getstrong").length, 7);
        assert.equal(rows("getstrongsource").length, 8);
        assert.equal(rows("herorecommendation").length, 60);
        const prayer = rows("heroprayer") as {
            element: number; groupId: number; totalWeight: number;
            entries: { itemId: number; quantity: number; weight: number }[];
        }[];
        assert.deepEqual(prayer.map(pool => [pool.element, pool.groupId, pool.totalWeight]),
            [[1, 1051, 355], [2, 1052, 321], [3, 1053, 375]]);
        for (const pool of prayer) {
            assert.equal(pool.entries.reduce((sum, entry) => sum + entry.weight, 0), pool.totalWeight);
            assert(pool.entries.every(entry => entry.quantity === 50));
        }
        const fragments = prayer.flatMap(pool => pool.entries.map(entry => entry.itemId));
        assert.equal(fragments.length, 25);
        assert.equal(new Set(fragments).size, 25);
        const water = prayer[1].entries;
        assert.equal(water.find(entry => entry.itemId === 20205010)?.weight, 51);
        assert.equal(water.find(entry => entry.itemId === 20205014)?.weight, 0);
        assert.equal(water.find(entry => entry.itemId === 20204013)?.weight, 50);
        const onlineRewards = rows("promotiononlinereward") as { idx: number; time: number; once_again: number }[];
        assert.equal(onlineRewards.length, 12);
        assert.equal(onlineRewards.reduce((total, tier) => total + tier.time, 0), 14240);
        assert.deepEqual(onlineRewards.filter(tier => tier.once_again).map(tier => tier.idx), [100100, 100500, 100900]);
        const title = RolePersonalChoiceUtils.titles([], 0).find(row => row.id === 16)!;
        assert.equal(title.status, "locked", "图鉴元数据不赋予称号资格");
        assert.equal(title.icon, "role/ui/role-title_title16");
        assert.equal(title.condition, GlobalI18n.instance.text(4516));
        assert.equal(title.name, "斩魔王者");
        assert.equal(requests.length, beforeRead, "英雄、背包、战斗与关卡查询直接读取同一已安装快照");
        const jsonRequests = requests.filter(request => request.type === JsonAsset);
        assert.equal(jsonRequests.length, 2, "游戏包安装不补发逐表JSON请求");
        assert.equal(languageAssets.length, 1, "只读取当前完整语种包，并可与通用包的失败重试独立复用");
        assert.equal(config.requireConfig(GlobalConfig.Language, 11).value, GlobalI18n.instance.text(11));
        const stableHero = config.getFile(GlobalConfig.HeroType);
        await app.prepareStage("login", () => {}, () => true);
        await app.prepareStage("enterGame", () => {}, () => true);
        assert.equal(requests.length, beforeRead, "重登复用应用已完成的资源目标");
        assert.equal(decodeCount, 3, "重登不重新解压已安装版本");
        assert.strictEqual(config.getFile(GlobalConfig.HeroType), stableHero);
    } finally {
        app.dispose();
        MainConfigUtils.releaseLanguage();
        assert.equal(GamePreferences.language.read(), "zh-Hans", "重载清理运行时数据但保留本机选项");
        assert.equal(GlobalI18n.instance.locale, "");
        assert.equal(config.getPackageVersion(), null);
        projectConfigPackage.decode = originalDecode;
        assetManager.getBundle = originalBundle;
    }
    assert(loadedAssets.every(asset => asset.refCount === 0), "应用结束后启动源、压缩包和计划美术持有全部释放");
    assert.equal(ResourceAssetsUtils.snapshot().owners, 0);
    assert.equal(ResourceAssetsUtils.snapshot().pending, 0);
}

/** 真实启动包模拟切语，验证重新加载只访问命中语种及原始邮件无需重写。 */
async function checkLanguageReload(): Promise<void> {
    const storage = GamePreferences.language;
    const original = assetManager.getBundle;
    const manifest = JSON.parse(readFileSync(resolveBundleFile("config/lang-manifest.json"), "utf8")) as I18nManifest;
    const responses = new Map([
        ["en", ["First Pass Reward (Stage 7)", "Rewards for clearing stage 7"]],
        ["ja", ["初クリア報酬（第7ステージ）", "第7ステージクリア報酬"]],
        ["zh-Hant", ["首通獎勵（第7關）", "第7關通過獎勵"]],
        ["zh-Hans", ["首通奖励（第7关）", "第7关通过奖励"]],
    ]);
    const startProgress = new Map([
        ["en", "Preparing city effects"], ["ja", "街のエフェクトを準備中"],
        ["zh-Hant", "準備主城特效"], ["zh-Hans", "准备主城特效"],
    ]);
    const settingTitles = new Map([
        ["en", ["Audio", "Notice", "Redeem"]], ["ja", ["サウンド設定", "お知らせ", "ギフトコード"]],
        ["zh-Hant", ["音效設定", "公告", "禮包兌換"]], ["zh-Hans", ["声音设置", "公告", "礼包兑换"]],
    ]);
    const entry = { id: "id", title: "原文标题", createdAt: 1, read: false, claimed: false, hasAttachments: false };
    const detail = { id: "id", content: "原文正文", attachments: [] };
    const requests: string[] = [];
    const i18n = GlobalI18n.instance;
    assetManager.getBundle = (name: string) => ({
        load: (path: string, type: any, done: (error: Error | null, asset: unknown) => void) => {
            const namePath = name + "/" + path;
            requests.push(namePath);
            if (type === JsonAsset) {
                const asset = new JsonAsset();
                asset.json = JSON.parse(readFileSync(resolveBundleFile(namePath + ".json"), "utf8"));
                done(null, asset);
            } else {
                const asset = new BufferAsset();
                asset.data = Uint8Array.from(readFileSync(resolveBundleFile(namePath + ".bin"))).buffer;
                done(null, asset);
            }
        },
    });
    try {
        for (const { locale, languageId, boot, full } of manifest.locales) {
            storage.write(locale);
            await MainConfigUtils.prepareLanguage(() => true);
            assert.equal(i18n.locale, locale);
            assert.equal(i18n.localeId, languageId);
            assert.deepEqual(requests, ["config/lang-manifest", boot.path]);
            assert(i18n.text("login.failure.connection"), "启动包提供连接错误反馈");
            assert.equal(i18n.t("boot.cityEffects"), startProgress.get(locale), "登录后进度标题来自启动语种包");
            assert.equal(await i18n.loadFull(), true);
            assert.deepEqual(requests, ["config/lang-manifest", boot.path, full.path]);
            if (locale === "ja") {
                assert.equal(i18n.text("account.decor.titleName.16"), "斬魔の王者");
                assert.equal(i18n.text(4516), "幻魔の塔-斬魔ロードで獲得可能");
            }
            const root = new Node("LocalizedSettings");
            const settings = root.addComponent(RoleSettingsView);
            const node = (name: string) => {
                const child = new Node(name);
                child.parent = root;
                return child;
            };
            settings.serverName = node("ServerName").addComponent(Label);
            settings.musicCheck = node("MusicCheck");
            settings.effectsCheck = node("EffectsCheck");
            settings.audioTitle = node("AudioSectionTitle").addComponent(Label);
            settings.noticeLabel = node("NoticeCaption").addComponent(Label);
            settings.redeemCodeLabel = node("RedeemCodeCaption").addComponent(Label);
            const prefab = JSON.parse(readFileSync(resolveBundleFile("role/prefabs/RoleSettingsView.prefab"), "utf8"));
            const copies = [settings.audioTitle, settings.noticeLabel, settings.redeemCodeLabel].map(label => {
                const host = prefab.find((row: any) => row._name === label.node.name);
                const binding = host._components.map((ref: any) => prefab[ref.__id__]).find((row: any) => row.langKey);
                const copy = label.node.addComponent(I18nText);
                copy.langKey = binding.langKey;
                (copy as any).onEnable();
                return copy;
            });
            settings.onOpen({ serverName: "Server 1", logout: () => {} });
            assert.deepEqual([settings.audioTitle.string, settings.noticeLabel.string, settings.redeemCodeLabel.string],
                settingTitles.get(locale), "设置页真实绑定标签随当前语种绘制");
            copies.forEach(copy => (copy as any).onDisable());
            root.destroy();
            const params = ["7"];
            assert.deepEqual([
                MailDisplayUtils.title({ ...entry, titleLangId: 72014, templateParams: params }),
                MailDisplayUtils.content({ ...detail, contentLangId: 75618, templateParams: params }),
            ], responses.get(locale), "验收样例使用同一封邮件 ID 和参数随语种绘制");
            assert.equal(MailDisplayUtils.title(entry), entry.title);
            assert.equal(MailDisplayUtils.content(detail), detail.content);
            MainConfigUtils.releaseLanguage();
            requests.length = 0;
        }
    } finally {
        MainConfigUtils.releaseLanguage();
        assetManager.getBundle = original;
    }
}

/** 断线后可重试同一角色，旧角色的迟到失败不能撤销新角色的上报。 */
async function checkRoleLanguage(): Promise<void> {
    const requests: { language: number; reject: (error: Error) => void }[] = [];
    const sync = new RoleLanguageSync(language => new Promise((_resolve, reject) => {
        requests.push({ language, reject });
    }));
    const role: RoleProfile = {
        id: "role-a", nickname: "A", level: 1, gold: 0, diamonds: 0,
        basics: { language: 1, experience: 0, cup: 0, headId: 0, imageId: 0, borderId: 0,
            createdAtSeconds: 0, lastLoginAtSeconds: 0, experienceToNextLevel: 0 },
    };
    const nextRole = { ...role, id: "role-b" };
    sync.observe(role, 1);
    sync.observe(role, 3);
    sync.observe(role, 3);
    sync.observe(null, 0);
    sync.observe(nextRole, 3);
    requests[0].reject(new Error("old session"));
    await Promise.resolve();
    sync.observe(nextRole, 3);
    assert.deepEqual(requests.map(item => item.language), [3, 3]);
    requests[1].reject(new Error("connection interrupted"));
    await Promise.resolve();
    sync.observe(nextRole, 3);
    assert.deepEqual(requests.map(item => item.language), [3, 3, 3]);
}

/** 读取当前生成包，依次验证解码反例、实际启动路径和语种切换。 */
async function main(): Promise<void> {
    const bytes = Uint8Array.from(readFileSync(resolveBundleFile("config/game-config.bin")));
    const manifest = manifestOf(bytes);
    const badContent = await checkDecode(bytes, manifest);
    await checkApplication(bytes, badContent, manifest);
    await checkLanguageReload();
    await checkRoleLanguage();
    console.log(`PASS config package loading: real ${manifest.files.length}-file archive, manifest/CRC failures, selected boot/full only, cancellation, retry, city effect preload and playback reuse, shared queries, four languages, mail rendering and session-scoped reporting`);
}

void main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
