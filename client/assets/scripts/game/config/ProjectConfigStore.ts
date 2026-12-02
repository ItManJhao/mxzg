/** 项目配置的装配入口：把生成的 MXZG 表结构与 ZIP 实现交给内核。 */
import { ConfigPackageUtils } from "../../kernel/config/ConfigPackageUtils";
import { GlobalConfigStore } from "../../kernel/config/GlobalConfigStore";
import { CONFIG_SCHEMA, type ConfigFileMap, type ConfigKeyMap, type ConfigRowMap } from "./GlobalConfig";
import { strFromU8, strToU8, unzipSync } from "./ConfigZip.generated";

const projectSchema = { ...CONFIG_SCHEMA, CityButton: { ...CONFIG_SCHEMA.CityButton, dictionary: true } };

export const projectConfigPackage = new ConfigPackageUtils({ strFromU8, strToU8, unzipSync });

export class ProjectConfigStore extends GlobalConfigStore<ConfigRowMap, ConfigKeyMap, ConfigFileMap> {
    /** 应用共用的唯一配置仓库，导入时不读取配置。 */
    public static readonly instance = new ProjectConfigStore();

    /** 项目表结构固定，读取器可由应用或隔离校验注入。 */
    public constructor(fetch?: (path: string, version: string) => Promise<unknown>) {
        super(projectSchema,
            value => projectConfigPackage.sourceChecksum(value), fetch);
    }
}
