/** 离线界面测试按真实启动顺序装载本地语种包，测试读取同一份翻译和占位符。 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { strFromU8, strToU8, unzipSync } from "fflate";
import { GlobalI18n } from "../assets/scripts/kernel/config/GlobalI18n";

/** 可用同一套界面夹具重复切换本机打包的四个语种。 */
export async function installUiLocale(locale = "zh-Hans"): Promise<void> {
    const root = "client/assets/bundles/resources/config";
    const readJson = (file: string) => JSON.parse(readFileSync(join(root, file), "utf8"));
    const i18n = GlobalI18n.instance;
    i18n.configure({
        manifest: readJson("lang-manifest.json"), regionalDefault: locale,
        readPreference: () => "", writePreference: () => {},
        loadBoot: async path => readJson(basename(path) + ".json"),
        loadFull: async path => readFileSync(join(root, basename(path) + ".bin")),
        unzip: unzipSync, encodeUtf8: strToU8, decodeUtf8: strFromU8,
    });
    await i18n.initialize();
    await i18n.loadFull();
}
