/** 界面参数与展示数据，供模块逻辑和装配入口共享。 */
import type { AccountState } from "../../account/data/AccountModelData";

/** 主城地图及底部导航共用的点击入口和页签显示状态。 */
export interface IHomeActions {
    openFeature(id: string): void;
    /** 已接通的功能页签，缺省时仅显示主城可用。 */
    availableFeatures?: readonly string[];
}

export interface IHomeView {
    bind(actions: IHomeActions): () => void;
    render(state: AccountState): void;
    showNotice(text: string): void;
}
