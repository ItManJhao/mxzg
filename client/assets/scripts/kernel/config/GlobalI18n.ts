/**
 * 按项目注入的清单选择启动语种，持有当前表并校验完整语言包。
 * 读取设备偏好、传输与解压由应用装配，内核只处理语种状态和文本查询。
 */
import { ConfigPackageUtils, type IConfigZipCodec } from "./ConfigPackageUtils";
import { ConfigTextUtils } from "./ConfigTextUtils";

export type I18nKey = string | number;

export interface I18nRow {
    readonly key: I18nKey;
    readonly value: string;
}

export interface I18nTipData {
    readonly idx: number;
    readonly tips: number;
}

export interface I18nFontData {
    readonly useSystemFont: boolean;
    readonly family?: string;
}

export interface I18nAssetSpec {
    readonly path: string;
    readonly version: string;
    readonly crc32: string;
    readonly bytes: number;
}

export interface I18nLocaleSpec {
    readonly locale: string;
    readonly languageId: number;
    readonly label: string;
    readonly aliases: readonly string[];
    readonly font: I18nFontData;
    readonly boot: I18nAssetSpec;
    readonly full: I18nAssetSpec;
}

export interface I18nManifest {
    readonly format: 1;
    readonly locales: readonly I18nLocaleSpec[];
    readonly fallback: readonly string[];
}

export interface I18nBootData {
    readonly format: 1;
    readonly locale: string;
    readonly version: string;
    readonly rows: readonly I18nRow[];
    readonly loadingTips: readonly I18nTipData[];
}

export interface I18nOptions {
    readonly manifest: I18nManifest;
    readonly regionalDefault: string;
    readonly readPreference: () => string;
    readonly writePreference: (locale: string) => void;
    readonly loadBoot: (path: string) => Promise<I18nBootData>;
    readonly loadFull: (path: string) => Promise<Uint8Array>;
    readonly unzip: IConfigZipCodec["unzipSync"];
    readonly encodeUtf8: IConfigZipCodec["strToU8"];
    readonly decodeUtf8: IConfigZipCodec["strFromU8"];
}

export interface I18nStartupOptions {
    readonly urlLocale?: string;
    readonly lockedLocale?: string;
    readonly systemLocales?: readonly string[];
}

interface I18nArchiveManifest {
    readonly format: 1;
    readonly locale: string;
    readonly version: string;
    readonly file: { readonly name: string; readonly crc32: string; readonly bytes: number };
}

export class GlobalI18n {
    public static readonly instance = new GlobalI18n();

    private options?: I18nOptions;
    private current?: I18nLocaleSpec;
    private words = new Map<string, string>();
    private entries: readonly I18nRow[] = [];
    private tips: readonly I18nTipData[] = [];
    private fullRequest?: Promise<boolean>;
    private fullReady = false;
    private epoch = 0;
    private forced = false;
    private listeners = new Set<() => void>();

    /** 清单的别名支持完整标签及前缀，例如 en 匹配 en-GB。 */
    public static matchLocale(specs: readonly I18nLocaleSpec[], input?: string): I18nLocaleSpec | undefined {
        const parts = input?.trim().replace(/_/g, "-").toLowerCase().split("-") ?? [];
        while (parts.length) {
            const tag = parts.join("-");
            const spec = specs.find(candidate => candidate.locale.toLowerCase() === tag
                || candidate.aliases.some(alias => alias.toLowerCase() === tag));
            if (spec) {
                return spec;
            }
            parts.pop();
        }
        return undefined;
    }

    /** 依次评估强制值、本机、系统、发行区域及首个显式兜底。 */
    public static resolveLocale(manifest: I18nManifest, regionalDefault: string, preference: string,
        startup: I18nStartupOptions): { spec: I18nLocaleSpec; locked: boolean } {
        const match = (tag?: string) => GlobalI18n.matchLocale(manifest.locales, tag);
        const locked = match(startup.lockedLocale) ?? match(startup.urlLocale);
        if (locked) {
            return { spec: locked, locked: true };
        }
        const spec = match(preference)
            ?? startup.systemLocales?.map(match).find(candidate => candidate !== undefined)
            ?? match(regionalDefault)
            ?? manifest.fallback.map(match).find(candidate => candidate !== undefined);
        if (!spec) {
            throw new Error("语种清单没有可用的兜底语种");
        }
        return { spec, locked: false };
    }

    /** 配置一套项目加载器，弃用上一套加载结果。 */
    public configure(options: I18nOptions): void {
        this.reset();
        this.options = options;
    }

    public get locale(): string { return this.current?.locale ?? ""; }
    public get localeId(): number { return this.current?.languageId ?? 0; }
    public get font(): I18nFontData | undefined { return this.current?.font; }
    public get locked(): boolean { return this.forced; }
    public get locales(): readonly I18nLocaleSpec[] { return this.options?.manifest.locales ?? []; }

    /** 只请求选中的最小启动表。场景重载后拒绝迟到的旧表。 */
    public async initialize(startup: I18nStartupOptions = {}): Promise<boolean> {
        const options = this.requireOptions();
        this.reset();
        const epoch = this.epoch;
        const { spec, locked } = GlobalI18n.resolveLocale(options.manifest, options.regionalDefault,
            options.readPreference(), startup);
        const boot = await options.loadBoot(spec.boot.path);
        if (epoch !== this.epoch) {
            return false;
        }
        if (boot.format !== 1 || boot.locale !== spec.locale || boot.version !== spec.boot.version) {
            throw new Error("启动语种与清单不符：" + spec.locale);
        }
        this.requireBytes(spec.boot, options.encodeUtf8(GlobalI18n.canonicalBootJson(boot)), spec.locale);
        this.current = spec;
        this.forced = locked;
        this.tips = boot.loadingTips;
        this.install(boot.rows);
        return true;
    }

    /** 登录后只加载当前语种；同一在途请求复用，失败后可以重试。 */
    public loadFull(): Promise<boolean> {
        if (this.fullReady) {
            return Promise.resolve(true);
        }
        if (!this.fullRequest) {
            const spec = this.current;
            const options = this.requireOptions();
            if (!spec) {
                throw new Error("完整语种加载前须先准备启动表");
            }
            const epoch = this.epoch;
            this.fullRequest = this.readFull(options, spec, epoch);
        }
        return this.fullRequest;
    }

    private async readFull(options: I18nOptions, spec: I18nLocaleSpec, epoch: number): Promise<boolean> {
        try {
            const bytes = await Promise.resolve().then(() => options.loadFull(spec.full.path));
            if (epoch !== this.epoch) {
                return false;
            }
            this.requireBytes(spec.full, bytes, spec.locale);
            const rows = this.decodeRows(options, spec, bytes);
            this.fullReady = true;
            this.install(rows);
            return true;
        } finally {
            if (epoch === this.epoch) {
                this.fullRequest = undefined;
            }
        }
    }

    /** 接受本机选项，空字符串恢复自动判语；强制语种下不改已有偏好。 */
    public select(locale: string): boolean {
        const options = this.requireOptions();
        const spec = GlobalI18n.matchLocale(options.manifest.locales, locale);
        if (this.forced || (locale && !spec)) {
            return false;
        }
        options.writePreference(spec?.locale ?? "");
        return true;
    }

    /** 释放当前语种表，并使旧场景的异步请求失效。 */
    public reset(): void {
        this.epoch++;
        this.current = undefined;
        this.words.clear();
        this.entries = [];
        this.tips = [];
        this.forced = false;
        this.fullReady = false;
        this.fullRequest = undefined;
    }

    public rows(): readonly I18nRow[] { return this.entries; }
    public loadingTips(): readonly I18nTipData[] { return this.tips; }

    /** 包内文本已经投影本语种与兜底链，不读取其他语种的网络资产。 */
    public text(key: I18nKey): string | undefined { return this.words.get(String(key)); }

    public t(key: I18nKey, ...args: (string | number)[]): string {
        return ConfigTextUtils.format(this.text(key) ?? String(key), ...args);
    }

    /** 仅在组件显示期订阅，返回可安全重复调用的解除函数。 */
    public subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    }

    /** 资源路径由组件模板指定，按项目清单顺序补齐图片回退。 */
    public spritePaths(template: string): string[] {
        const paths = [this.locale, ...(this.options?.manifest.fallback ?? [])]
            .filter(Boolean).map(locale => template.split("{locale}").join(locale));
        return Array.from(new Set(paths));
    }

    private requireOptions(): I18nOptions {
        if (!this.options) {
            throw new Error("多语言加载器未装配");
        }
        return this.options;
    }

    /** 按语言包契约序列化，保证引擎重排对象键后仍能校验启动内容。 */
    private static canonicalBootJson(boot: I18nBootData): string {
        return JSON.stringify({
            format: boot.format,
            locale: boot.locale,
            version: boot.version,
            rows: boot.rows.map(row => ({ key: row.key, value: row.value })),
            loadingTips: boot.loadingTips.map(tip => ({ idx: tip.idx, tips: tip.tips })),
        });
    }

    private requireBytes(asset: Pick<I18nAssetSpec, "bytes" | "crc32">, bytes: Uint8Array, locale: string): void {
        if (bytes.length !== asset.bytes || ConfigPackageUtils.checksum(bytes) !== asset.crc32) {
            throw new Error("语种内容校验失败：" + locale);
        }
    }

    private decodeRows(options: I18nOptions, spec: I18nLocaleSpec, bytes: Uint8Array): readonly I18nRow[] {
        const seen = new Set<string>();
        const archive = options.unzip(bytes, { filter: file => {
            if (!["manifest.json", "messages.json"].includes(file.name) || seen.has(file.name)
                || file.originalSize < 0 || file.originalSize > 16 * 1024 * 1024) {
                throw new Error("语言 ZIP 文件目录无效：" + file.name);
            }
            seen.add(file.name);
            return true;
        } });
        if (!archive["manifest.json"] || !archive["messages.json"]) {
            throw new Error("语言 ZIP 缺少清单或文本");
        }
        const manifest = JSON.parse(options.decodeUtf8(archive["manifest.json"])) as I18nArchiveManifest;
        if (manifest.format !== 1 || manifest.locale !== spec.locale || manifest.version !== spec.full.version
            || manifest.file.name !== "messages.json") {
            throw new Error("完整语种与清单不符：" + spec.locale);
        }
        this.requireBytes(manifest.file, archive["messages.json"], spec.locale);
        return (JSON.parse(options.decodeUtf8(archive["messages.json"])) as { rows: readonly I18nRow[] }).rows;
    }

    private install(rows: readonly I18nRow[]): void {
        this.entries = rows;
        this.words = new Map(rows.map(row => [String(row.key), row.value]));
        for (const listener of this.listeners) {
            listener();
        }
    }
}
