/**
 * 登录前仅准备已判定语种的启动表，登录后并行加载通用配置与当前语种。
 * 将本语种行移交给 ProjectConfigStore，既有业务维持 GlobalConfig.Language 查询。
 * 下载使用现有资源池的短期作用域，安装完成后撤回压缩资源持有。
 */
import { sys } from "cc";
import { ConfigPackageCancelled } from "../../kernel/config/ConfigPackageUtils";
import { GlobalI18n, type I18nBootData, type I18nManifest } from "../../kernel/config/GlobalI18n";
import { ProjectConfigStore, projectConfigPackage } from "../config/ProjectConfigStore";
import { ResourceAssetsUtils } from "../../kernel/framework/assets/ResourceAssetsUtils";
import { GamePreferences } from "../config/GamePreferences";
import { strFromU8, strToU8, unzipSync } from "../config/ConfigZip.generated";

/** 各发行构建可设置地区默认语种和可选强制锁语。 */
export const GAME_LANGUAGE_RELEASE: { readonly regionalDefault: string; readonly lockedLocale?: string } = {
    regionalDefault: "zh-Hans",
};

export class MainConfigUtils {
    /** 固定格式生成产物的唯一运行时地址，包中目录由manifest自动生成。 */
    private static readonly PACKAGE = ResourceAssetsUtils.describe("config", "game-config", "BufferAsset");

    /** 装配工具只通过静态入口使用。 */
    private constructor() {}

    /** 应用启动时注入唯一读取器；重复装配同一函数安全，不在import时自动发起资源请求。 */
    public static initialize(): void {
        ProjectConfigStore.instance.initialize(MainConfigUtils.loadStartupConfig);
    }

    /** 应用只读取一次语种清单，以及优先级判定选中的启动资产。 */
    public static async prepareLanguage(active: () => boolean): Promise<void> {
        const i18n = GlobalI18n.instance;
        if (i18n.locale) {
            return;
        }
        const manifest = await ResourceAssetsUtils.loadConfig("config/lang-manifest") as I18nManifest;
        if (!active()) {
            throw new ConfigPackageCancelled("启动语种准备已取消");
        }
        i18n.configure({
            manifest,
            regionalDefault: GAME_LANGUAGE_RELEASE.regionalDefault,
            readPreference: GamePreferences.language.read,
            writePreference: GamePreferences.language.write,
            loadBoot: async path => await ResourceAssetsUtils.loadConfig(path) as I18nBootData,
            loadFull: MainConfigUtils.loadLanguageBytes,
            unzip: unzipSync,
            encodeUtf8: strToU8,
            decodeUtf8: strFromU8,
        });
        const search = globalThis.location?.search;
        const browserLocales = globalThis.navigator?.languages ?? [];
        const selected = await i18n.initialize({
            urlLocale: search ? new URLSearchParams(search).get("lang") ?? undefined : undefined,
            lockedLocale: GAME_LANGUAGE_RELEASE.lockedLocale,
            systemLocales: [...browserLocales, sys.languageCode || sys.language || ""],
        });
        if (!selected || !active()) {
            throw new ConfigPackageCancelled("启动语种准备已取消");
        }
    }

    /**
     * 登录后校验启动同版、逐表解析建索引，再允许主城打开；取消或失败不记成功。
     * 重登复用已安装版本，下载去重复用资源池，不在工具中保留第二份配置或压缩包缓存。
     * 玩家文案只区分单包下载、包内解析和配置初始化；表数只用于计算真实任务进度。
     */
    public static async prepareGameConfig(update: (label: string, ratio: number) => void,
        active: () => boolean): Promise<void> {
        if (!active()) {
            throw new ConfigPackageCancelled("游戏配置准备已取消");
        }
        const i18n = GlobalI18n.instance;
        if (ProjectConfigStore.instance.getPackageVersion()) {
            update(i18n.text("boot.configReady") ?? "游戏数据已准备", 1);
            return;
        }
        const scope = ResourceAssetsUtils.createAssetScope();
        try {
            const organize = i18n.text("boot.configOrganize") ?? "整理游戏数据";
            update(i18n.text("boot.configDownload") ?? "加载游戏数据", 0);
            const common = scope.load(this.PACKAGE).then(asset => {
                if (!active()) {
                    throw new ConfigPackageCancelled("游戏配置准备已取消");
                }
                update(organize, 0.2);
                return projectConfigPackage.decode(new Uint8Array(asset.buffer()),
                    path => ProjectConfigStore.instance.getSourceChecksum(path), (done, total) => {
                        if (active()) {
                            update(organize, 0.2 + 0.35 * done / Math.max(total, 1));
                        }
                    }, active);
            });
            const [decoded, languageReady] = await Promise.all([common, i18n.loadFull()]);
            if (!languageReady || !active()) {
                throw new ConfigPackageCancelled("游戏配置准备已取消");
            }
            const files = {
                ...decoded.files,
                "config/language": { rows: i18n.rows() },
                "config/loadingtips": { rows: i18n.loadingTips() },
            };
            await ProjectConfigStore.instance.installPackage(decoded.version, files, decoded.startupPaths, (done, total) => {
                if (active()) {
                    update(i18n.text("boot.configPrepare") ?? "准备游戏数据", 0.55 + 0.45 * done / Math.max(total, 1));
                }
            }, active);
            if (!active()) {
                throw new ConfigPackageCancelled("游戏配置准备已取消");
            }
            update(i18n.text("boot.configReady") ?? "游戏数据已准备", 1);
        } finally {
            scope.dispose();
        }
    }

    /** 场景重载前失效旧包及其加载结果，保留设备语种偏好。 */
    public static releaseLanguage(): void {
        GlobalI18n.instance.reset();
        ProjectConfigStore.instance.clear();
    }

    /** 只取当前语种的二进制资源，交付字节后释放下载对象。 */
    private static async loadLanguageBytes(path: string): Promise<Uint8Array> {
        const scope = ResourceAssetsUtils.createAssetScope();
        try {
            const asset = await scope.loadPath(path, "BufferAsset");
            return new Uint8Array(asset.buffer());
        } finally {
            scope.dispose();
        }
    }

    /** 只负责启动源读取，游戏配置就绪后直接查询缓存；不接受未实现的外部资源版本。 */
    private static loadStartupConfig(path: string, version: string): Promise<unknown> {
        if (version !== "initial") {
            return Promise.reject(new Error("启动配置未提供资源版本：" + version));
        }
        return ResourceAssetsUtils.loadConfig(path);
    }
}
