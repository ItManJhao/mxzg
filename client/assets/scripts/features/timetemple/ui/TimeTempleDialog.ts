/** 共用时光神殿双窗的母版、适配和显示期订阅，选将草稿各自持有。 */
import { _decorator, Button, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { HeroRosterModel } from "../../hero/HeroRosterModel";
import { TimeTempleController } from "../TimeTempleController";
import { TimeTempleEvent } from "../utils/TimeTempleEvent";

const { ccclass, property } = _decorator;

@ccclass("TimeTempleDialog")
export abstract class TimeTempleDialog<T> extends BaseView<T> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    protected readonly controller = TimeTempleController.instance;
    protected visible = false;

    protected get heroes() { return HeroRosterModel.instance.snapshot.heroes; }

    /** 关窗时自动注销按钮、状态和语言监听。 */
    protected show(render: () => void): void {
        this.visible = true;
        this.bindPanelScale(this.panel, 0.96, 0.92);
        this.onClick(this.closeButton, this.close);
        this.onEvent(TimeTempleEvent.UPDATED, render);
        this.ownListener(GlobalI18n.instance.subscribe(render));
        this.ownListener(() => { this.visible = false; });
        render();
    }

    protected toast(key: string): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
