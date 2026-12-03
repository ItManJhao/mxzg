/**
 * 前端离线专项的真实配置夹具：扫描当前配置Bundle源目录，经ProjectConfigStore完成启动表与游戏包安装。
 * 测试只在此处准备共享配置，不依赖页面prepare，也不维护另一份游戏配置文件清单。
 * 不调用Creator资源加载器，不启动服务或写入配置源文件。
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";

/** 按资源包身份定位真实源目录，物理父目录不参与客户端配置键。 */
const { bundleRoot } = require(process.cwd() + "/tools/bundle-paths.cjs");

export class ConfigFixtureUtils {
    /** 所有入口均为静态方法，夹具不保存玩家或页面状态。 */
    private constructor() {
    }

    /** 从真实业务源及简中原表一次安装配置，不引入生成的独立语种资源。 */
    public static async installReal(config = ProjectConfigStore.instance): Promise<ProjectConfigStore> {
        const directory = bundleRoot("config") as string;
        const files: Record<string, unknown> = {};
        for (const file of ConfigFixtureUtils.sourceFiles(directory)) {
            const path = "config/" + relative(directory, file).replaceAll("\\", "/").replace(/\.json$/, "");
            if (!path.startsWith("config/lang-")) {
                files[path] = JSON.parse(readFileSync(file, "utf8"));
            }
        }
        await config.installPackage("offline-source", files, []);
        return config;
    }

    /** 递归扫描当前Bundle的JSON源文件，跳过meta及其他资源，不维护手写表名清单。 */
    private static sourceFiles(directory: string): string[] {
        return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
            const file = join(directory, entry.name);
            return entry.isDirectory() ? ConfigFixtureUtils.sourceFiles(file) : entry.name.endsWith(".json") ? [file] : [];
        });
    }
}
