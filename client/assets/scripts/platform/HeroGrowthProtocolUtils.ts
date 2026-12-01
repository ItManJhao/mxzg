/**
 * 英雄升级与进阶的报文结构和字段校验。编解码器收发时检查指令、回执和历史查询。
 * 控制器另行核对本次操作的英雄与起始等级，角色成长和余额仍由统一快照提交。
 */
import { Protocol } from "./Protocol";
import type { GameFrame } from "./GameProtocolCodecUtils";

/** 服务器绑定同一原编号的实例、原等级和升级级数。 */
export interface HeroLevelRequest {
    readonly requestId: string;
    readonly heroId: string;
    readonly expectedLevel: number;
    readonly levels: number;
}

/** 冻结的成功回执，assetRevision 对应事务提交后的统一版本。 */
export interface HeroLevelReceipt {
    readonly requestId: string;
    readonly heroId: string;
    readonly roleId: string;
    readonly fromLevel: number;
    readonly toLevel: number;
    readonly configVersion: string;
    readonly assetRevision: number;
}

/** 冻结的进阶成功回执，提交版本用于和统一快照对应。 */
export interface HeroStageReceipt {
    readonly requestId: string;
    readonly heroId: string;
    readonly roleId: string;
    readonly fromStage: number;
    readonly toStage: number;
    readonly configVersion: string;
    readonly assetRevision: number;
}

/** 使用统一格式校验英雄成长消息。 */
export class HeroGrowthProtocolUtils {
    /** 仅通过静态方法校验，不保存连接或角色状态。 */
    private constructor() {}

    /** 校验升级 oneof 投影、原键以及历史回执允许的 revision=0。 */
    public static validateLevelFrame(frame: GameFrame): void {
        const status = frame.name === Protocol.HERO_LEVEL_UPGRADE_STATUS;
        if ((!status && frame.name !== Protocol.HERO_LEVEL_UPGRADE) || (frame.kind === "response" && frame.ok === false)) {
            return;
        }
        const body = this.readObject(frame.body);
        if (frame.kind === "request" && !status) {
            if (Object.keys(body).length !== 4 || !this.isId(body.requestId) || !this.isId(body.heroId)
                || !this.isPositive(body.expectedLevel) || !this.isPositive(body.levels)) {
                throw new Error("普通升级原参数无效");
            }
            return;
        }
        if (!this.isId(body.requestId)) {
            throw new Error("普通升级请求编号无效");
        }
        if (status && frame.kind === "request") {
            if (Object.keys(body).length !== 1) {
                throw new Error("普通升级状态查询仅接受原编号");
            }
            return;
        }
        if (status && (typeof body.found !== "boolean" || body.found !== (body.receipt !== undefined))) {
            throw new Error("普通升级状态与回执不一致");
        }
        if (status && !body.found) {
            return;
        }
        const receipt = status ? this.readObject(body.receipt) : body;
        if (receipt.requestId !== body.requestId || !this.isId(receipt.heroId)
            || !this.isId(receipt.roleId) || !this.isPositive(receipt.fromLevel)
            || !this.isPositive(receipt.toLevel) || receipt.toLevel <= receipt.fromLevel
            || typeof receipt.configVersion !== "string" || receipt.configVersion.length === 0
            || receipt.configVersion.length > 128
            || typeof receipt.assetRevision !== "number" || !Number.isSafeInteger(receipt.assetRevision)
            || receipt.assetRevision < 0) {
            throw new Error("普通升级回执无效");
        }
    }

    /** 校验进阶请求、成功回执和按原编号查询的结果。 */
    public static validateStageFrame(frame: GameFrame): void {
        const status = frame.name === Protocol.HERO_STAGE_ADVANCE_STATUS;
        if ((!status && frame.name !== Protocol.HERO_STAGE_ADVANCE)
            || (frame.kind === "response" && frame.ok === false)) {
            return;
        }
        const body = this.readObject(frame.body);
        if (!this.isId(body.requestId)) {
            throw new Error("进阶请求编号无效");
        }
        if (frame.kind === "request") {
            if (status && Object.keys(body).length !== 1) {
                throw new Error("进阶查询只接受原请求编号");
            }
            if (!status && (Object.keys(body).length !== 3 || !this.isId(body.heroId)
                || !this.isStage(body.expectedStage))) {
                throw new Error("进阶请求字段无效");
            }
            return;
        }
        if (status && (typeof body.found !== "boolean" || body.found !== (body.receipt !== undefined))) {
            throw new Error("进阶查询状态与回执不一致");
        }
        if (status && !body.found) {
            return;
        }
        const receipt = status ? this.readObject(body.receipt) : body;
        if (receipt.requestId !== body.requestId || !this.isId(receipt.heroId)
            || !this.isId(receipt.roleId) || !this.isStage(receipt.fromStage)
            || !this.isStage(receipt.toStage) || receipt.toStage !== receipt.fromStage + 1
            || typeof receipt.configVersion !== "string" || receipt.configVersion.length === 0
            || receipt.configVersion.length > 128 || !Number.isSafeInteger(receipt.assetRevision)
            || (receipt.assetRevision as number) <= 0) {
            throw new Error("进阶回执无效");
        }
    }

    /** 载荷必须是普通消息对象；空载荷不能代表没有原收据。 */
    private static readObject(value: unknown): Record<string, unknown> {
        if (typeof value !== "object" || value === null || Array.isArray(value)) {
            throw new Error("英雄成长载荷无效");
        }
        return value as Record<string, unknown>;
    }

    /** 允许初始阶 0，服务端使用有符号整数存储阶级。 */
    private static isStage(value: unknown): value is number {
        return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0x7fffffff;
    }

    /** 协议的正 uint32 字段，包括等级与本笔升级级数。 */
    private static isPositive(value: unknown): value is number {
        return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0xffffffff;
    }

    /** UUID 以原字符串比较，沿用服务端持久 ID 形态。 */
    private static isId(value: unknown): value is string {
        return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
    }
}
