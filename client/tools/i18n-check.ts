/** 验证语言判定、启动包键序与完整性、异步重载边界和声明式组件生命周期。 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { assetManager, Label, Node } from "cc";
import { strFromU8, strToU8, unzipSync } from "fflate";
import {
    GlobalI18n, type I18nBootData, type I18nManifest, type I18nOptions,
} from "../assets/scripts/kernel/config/GlobalI18n";
import { ConfigPackageUtils } from "../assets/scripts/kernel/config/ConfigPackageUtils";
import { ConfigTextUtils } from "../assets/scripts/kernel/config/ConfigTextUtils";
import { I18nText } from "../assets/scripts/kernel/framework/ui/I18nText";
import { I18nSprite } from "../assets/scripts/kernel/framework/ui/I18nSprite";
import { GlobalRes } from "../assets/scripts/kernel/framework/assets/GlobalRes";
const { resolveBundleFile } = require(process.cwd() + "/tools/bundle-paths.cjs") as {
    resolveBundleFile(path: string): string;
};

const manifest = JSON.parse(readFileSync(resolveBundleFile("config/lang-manifest.json"), "utf8")) as I18nManifest;

function deferred<T>(): { promise: Promise<T>; finish: (value: T) => void } {
    let finish!: (value: T) => void;
    const promise = new Promise<T>(resolve => { finish = resolve; });
    return { promise, finish };
}

function boot(assetPath: string): I18nBootData {
    return JSON.parse(readFileSync(resolveBundleFile(assetPath + ".json"), "utf8"));
}

function full(assetPath: string): Uint8Array {
    return readFileSync(resolveBundleFile(assetPath + ".bin"));
}

function fixture(i18n = new GlobalI18n()) {
    let preference = "";
    const loads: string[] = [];
    const options: I18nOptions = {
        manifest,
        regionalDefault: "zh-Hans",
        readPreference: () => preference,
        writePreference: value => { preference = value; },
        loadBoot: async assetPath => {
            loads.push(assetPath);
            return boot(assetPath);
        },
        loadFull: async assetPath => {
            loads.push(assetPath);
            return full(assetPath);
        },
        unzip: unzipSync,
        encodeUtf8: strToU8,
        decodeUtf8: strFromU8,
    };
    i18n.configure(options);
    return { i18n, options, loads, preference: () => preference };
}

function checkPriority(): void {
    assert.deepEqual(manifest.locales.map(spec => [spec.locale, spec.languageId]),
        [["zh-Hans", 1], ["zh-Hant", 2], ["en", 4], ["ja", 5]]);
    const pick = (startup: Parameters<typeof GlobalI18n.resolveLocale>[3], preference = "", region = "zh-Hans") =>
        GlobalI18n.resolveLocale(manifest, region, preference, startup).spec.locale;
    assert.equal(pick({ lockedLocale: "ja", urlLocale: "en", systemLocales: ["zh-TW"] }, "zh-Hans"), "ja");
    assert.equal(pick({ urlLocale: "ja-JP", systemLocales: ["zh-TW"] }, "en"), "ja");
    assert.equal(pick({ urlLocale: "de", systemLocales: ["zh-TW"] }, "ja-JP"), "ja");
    assert.equal(pick({ systemLocales: ["fr-CA", "zh_HK"] }), "zh-Hant");
    assert.equal(pick({ systemLocales: ["zh-Hant-TW", "zh-CN"] }), "zh-Hant");
    assert.equal(pick({ systemLocales: ["zh-SG"] }), "zh-Hans");
    assert.equal(pick({ systemLocales: ["en-AU"] }), "en");
    assert.equal(pick({ systemLocales: ["fr-CA"] }), "zh-Hans");
    assert.equal(pick({ systemLocales: ["fr-CA"] }, "", "en"), "en");
    assert.equal(pick({ systemLocales: ["fr-CA"] }, "", "invalid"), "en");
}

/** 用固定契约生成测试清单，再模拟引擎重排对象键。 */
async function checkBootKeyOrder(): Promise<void> {
    const { i18n, options } = fixture();
    const original: I18nBootData = {
        format: 1,
        locale: "zh-Hans",
        version: "fixture-v1",
        rows: [{ key: "fixture.start", value: "开始" }],
        loadingTips: [{ idx: 1, tips: 123 }],
    };
    const bytes = strToU8(JSON.stringify(original));
    const spec = manifest.locales.find(candidate => candidate.locale === original.locale)!;
    const bootSpec = {
        ...spec.boot,
        version: original.version,
        bytes: bytes.length,
        crc32: ConfigPackageUtils.checksum(bytes),
    };
    const reordered = {
        version: original.version,
        loadingTips: original.loadingTips.map(({ idx, tips }) => ({ tips, idx })),
        rows: original.rows.map(({ key, value }) => ({ value, key })),
        locale: original.locale,
        format: original.format,
    };
    let loadedBoot: I18nBootData = reordered;
    i18n.configure({
        ...options,
        manifest: { ...manifest, locales: [{ ...spec, boot: bootSpec }] },
        loadBoot: async () => loadedBoot,
    });

    assert(await i18n.initialize());
    assert.equal(i18n.text("fixture.start"), "开始");
    assert.deepEqual(i18n.loadingTips(), original.loadingTips);

    loadedBoot = { ...reordered, rows: [{ value: "结束", key: "fixture.start" }] };
    await assert.rejects(i18n.initialize(), { message: "语种内容校验失败：zh-Hans" });

    loadedBoot = { ...reordered, version: "fixture-v2" };
    await assert.rejects(i18n.initialize(), { message: "启动语种与清单不符：zh-Hans" });
}

async function checkRealPackages(): Promise<void> {
    const { i18n, loads, preference } = fixture();
    let changes = 0;
    const unsub = i18n.subscribe(() => { changes++; });
    assert(await i18n.initialize({ urlLocale: "ja-JP", systemLocales: ["en"] }));
    assert.equal(i18n.locale, "ja");
    assert.equal(i18n.localeId, 5);
    assert.equal(i18n.locked, true);
    assert.equal(i18n.select("en"), false);
    assert.equal(preference(), "");
    assert.deepEqual(loads, ["config/lang-boot-ja"]);
    assert(i18n.rows().length < 100);
    assert(i18n.loadingTips().length > 0);
    assert.notEqual(i18n.t("ui.language"), "ui.language");
    const initialWord = i18n.t("ui.language");
    const request = i18n.loadFull();
    assert.equal(i18n.loadFull(), request);
    assert(await request);
    assert(await i18n.loadFull());
    assert.deepEqual(loads, ["config/lang-boot-ja", "config/lang-ja"]);
    assert(i18n.rows().length > 21_000);
    assert.equal(i18n.t("ui.language"), initialWord);
    assert.equal(i18n.t("missing.unregistered"), "missing.unregistered");
    assert.equal(changes, 2);
    unsub();
    await i18n.initialize({ systemLocales: ["zh-Hans"] });
    assert(i18n.select("en-CA"));
    assert.equal(preference(), "en");
    assert(await i18n.initialize({ systemLocales: ["ja-JP"] }));
    assert.equal(i18n.locale, "en");
    assert(await i18n.loadFull());
    assert.deepEqual(loads.slice(-2), ["config/lang-boot-en", "config/lang-en"]);
    assert.notEqual(i18n.t("ui.language"), initialWord);
    assert(i18n.select(""));
    assert.equal(preference(), "");
    assert.equal(changes, 2, "退订后的组件不能再收到安装事件");
    assert.equal(ConfigTextUtils.format("[2] then [1] / %s %d %g %% [4]", "X%$&", 3, 4), "3 then X%$& / X%$& 3 4 % [4]");
}

async function checkHashAndLateLoads(): Promise<void> {
    const { i18n, options } = fixture();
    const ja = manifest.locales.find(spec => spec.locale === "ja")!;
    const pending = deferred<Uint8Array>();
    i18n.configure({ ...options, loadFull: () => pending.promise });
    await i18n.initialize({ urlLocale: "ja" });
    const previous = i18n.loadFull();
    i18n.configure(options);
    await i18n.initialize({ urlLocale: "en" });
    pending.finish(full(ja.full.path));
    assert.equal(await previous, false);
    assert.equal(i18n.locale, "en");
    assert(i18n.rows().length < 100);
    let corrupt = true;
    i18n.configure({
        ...options,
        loadFull: async assetPath => {
            const bytes = Uint8Array.from(full(assetPath));
            if (corrupt) bytes[0] ^= 0xff;
            return bytes;
        },
    });
    await i18n.initialize({ urlLocale: "ja" });
    await assert.rejects(i18n.loadFull(), /内容校验失败/);
    assert(i18n.rows().length < 100, "CRC 失败时不得替换已安装首屏表");
    corrupt = false;
    assert(await i18n.loadFull(), "失败后可重新加载真实语言包");
    i18n.configure({ ...options, loadBoot: async assetPath => ({ ...boot(assetPath), rows: [] }) });
    await assert.rejects(i18n.initialize({ urlLocale: "ja" }), /内容校验失败/);
    assert.equal(i18n.locale, "", "损坏的启动包不得宣布语种已就绪");

    const pendingBoot = deferred<I18nBootData>();
    let firstBoot = true;
    i18n.configure({
        ...options,
        loadBoot: async assetPath => {
            if (!firstBoot) return boot(assetPath);
            firstBoot = false;
            return pendingBoot.promise;
        },
    });
    const oldBoot = i18n.initialize({ urlLocale: "ja" });
    await i18n.initialize({ urlLocale: "zh-Hant" });
    pendingBoot.finish(boot(ja.boot.path));
    assert.equal(await oldBoot, false);
    assert.equal(i18n.locale, "zh-Hant");
}

async function checkComponents(): Promise<void> {
    const { i18n } = fixture(GlobalI18n.instance);
    const node = new Node();
    const label = node.addComponent(Label);
    label.useSystemFont = false;
    const text = node.addComponent(I18nText);
    text.langKey = "ui.language";
    text["onEnable"]();
    await i18n.initialize({ urlLocale: "ja" });
    assert.equal(label.string, i18n.t("ui.language"));
    assert.equal(label.useSystemFont, true);
    const japanese = label.string;
    text["onDisable"]();
    await i18n.initialize({ urlLocale: "en" });
    assert.equal(label.string, japanese);
    text["onEnable"]();
    assert.equal(label.string, i18n.t("ui.language"));
    await i18n.initialize({ urlLocale: "zh-Hans" });
    assert.equal(label.useSystemFont, false, "切回原策略要恢复预制体字体");
    await i18n.loadFull();
    text.setKey("commerce.adventureDiary.remainingClock", "01:23:45");
    assert.equal(label.string, "剩余 01:23:45");
    await i18n.initialize({ urlLocale: "ja" });
    await i18n.loadFull();
    assert.equal(label.string, "残り時間: 01:23:45", "动态文本保留数值参数并跟随语言更新");
    text["onDestroy"]();
    await i18n.initialize({ urlLocale: "zh-Hans" });

    const calls: unknown[] = [];
    const setSprite = GlobalRes.setSprite;
    GlobalRes.setSprite = (_node, source) => { calls.push(source); };
    try {
        const sprite = node.addComponent(I18nSprite);
        sprite.pathTemplate = "panel/{locale}/banner";
        sprite["onEnable"]();
        assert.deepEqual(calls[0], ["panel/zh-Hans/banner", "panel/en/banner"]);
        await i18n.initialize({ urlLocale: "zh-Hant" });
        assert.deepEqual(calls[1], ["panel/zh-Hant/banner", "panel/en/banner", "panel/zh-Hans/banner"]);
        sprite["onDestroy"]();
        assert.equal(calls[2], null, "销毁时释放节点赋图与在途资源");
        await i18n.initialize({ urlLocale: "ja" });
        assert.equal(calls.length, 3, "销毁后不再为旧节点加载");
        const getBundle = assetManager.getBundle;
        const banner = node.addComponent(I18nSprite);
        try {
            assetManager.getBundle = () => ({
                getInfoWithPath: (path: string) => path === "ui/title-en/spriteFrame" ? {} : null,
            });
            banner.pathTemplate = "panel/ui/title-{locale}";
            banner.fallbackPath = "panel/ui/title";
            banner["onEnable"]();
            assert.deepEqual(calls[3], ["panel/ui/title-en", "panel/ui/title"], "图集只尝试存在的语种帧，保留原图回退");
            banner.pathTemplate = "panel/ui/missing-{locale}";
            banner.fallbackPath = "panel/ui/original";
            banner["refresh"]();
            assert.deepEqual(calls[4], ["panel/ui/original"], "所有变体均无索引时直接加载原帧");
        } finally {
            banner["onDestroy"]();
            assetManager.getBundle = getBundle;
        }
    } finally {
        GlobalRes.setSprite = setSprite;
        i18n.reset();
    }
}

async function main(): Promise<void> {
    checkPriority();
    await checkBootKeyOrder();
    await checkRealPackages();
    await checkHashAndLateLoads();
    await checkComponents();
    console.log("多语言运行时 5 组检查通过：五级判语、启动包键序和篡改、真实语种包、损坏和迟到加载、文字和图片组件。");
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
