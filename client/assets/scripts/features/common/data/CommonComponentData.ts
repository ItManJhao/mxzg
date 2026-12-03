/** 通用组件的调用参数，由玩法页面配置，组件只处理展示与交互。 */
import type { I18nKey } from "../../../kernel/config/GlobalI18n";

export interface CommonDialogArgs {
    readonly titleKey?: I18nKey;
    readonly titleText?: string;
    readonly ruleKey?: I18nKey;
    readonly onClose: () => void;
}

export interface CurrencyBarItemData {
    readonly itemId: number;
    readonly showAdd?: boolean;
    readonly onAdd?: () => void;
}

export type PriceButtonData = (
    | { readonly kind: "realMoney"; readonly price: string; readonly originalPrice?: string; readonly discount?: string }
    | { readonly kind: "currency"; readonly itemId: number; readonly amount: number; readonly affordable: boolean; readonly amountText?: string }
    | { readonly kind: "free"; readonly textKey?: I18nKey; readonly redDotPath?: string }
    | { readonly kind: "done"; readonly textKey?: I18nKey }
) & { readonly disabled?: boolean };

export interface RewardStripItemData {
    readonly itemId: number;
    readonly quantity: number;
    readonly badgeKey?: I18nKey;
    readonly muted?: boolean;
}
