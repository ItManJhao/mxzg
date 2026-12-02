/** 请求、回执与操作契约，供模块逻辑和装配入口共享。 */
import type { Protocol } from "../../../game/protocol/Protocol";

/** 挑战、结算及战报的命令类型。 */
export type ChapterCommand = typeof Protocol.CHAPTER_CHALLENGE | typeof Protocol.CHAPTER_CLAIM | typeof Protocol.CHAPTER_REPLAY | typeof Protocol.CHAPTER_IDLE_ENCOUNTER;
