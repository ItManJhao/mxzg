/** 庇护所子窗只持有显示期选择。换层、换轮时丢弃旧目标，避免误操作新地图。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ShelterController } from "../ShelterController";
import { ShelterEvent } from "../utils/ShelterEvent";
import { ShelterModel } from "../ShelterModel";
import type { ShelterState } from "../data/ShelterData";

const { ccclass } = _decorator;

@ccclass("ShelterDialog")
export abstract class ShelterDialog<T = unknown> extends BaseView<T> {
    protected readonly controller = ShelterController.instance;

    protected get state(): ShelterState {
        return ShelterModel.instance.state!;
    }

    /** 同一层的推送、回执与语种变更统一刷新，关窗由 BaseView 解除监听。 */
    protected showPanel(panel: UITransform, close: Button, render: () => void): void {
        const { roundId, currentFloor } = this.state;
        this.bindPanelScale(panel, 0.96, 0.90);
        this.onClick(close, this.close);
        const refresh = () => {
            const state = ShelterModel.instance.state;
            if (!state || roundId !== state.roundId || currentFloor !== state.currentFloor) {
                this.close();
                return;
            }
            render();
        };
        this.onEvent(ShelterEvent.Updated, refresh);
        this.ownListener(GlobalI18n.instance.subscribe(refresh));
        render();
    }
}
