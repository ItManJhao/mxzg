/** 自选箱面板参数、候选英雄展示数据与兑换命令、回执的共享契约。 */
import type { RewardNotice } from "../../reward/data/RewardNoticeData";

export interface BagChoiceArgs {
    readonly itemId: number;
}

export interface BagChoiceOptionData {
    readonly optionIndex: number;
    readonly name: string;
    readonly icon: string;
    readonly element: number;
}

export interface BagChoiceCommand {
    readonly itemId: number;
    readonly quantity: number;
    readonly optionIndex: number;
    readonly requestId: string;
}

export interface BagChoiceReceipt {
    readonly itemId: number;
    readonly quantity: number;
    readonly optionIndex: number;
    readonly assetRevision: number;
    readonly rewards: RewardNotice;
}
