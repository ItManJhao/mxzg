/** 圣龙母版公共交互。显示期订阅权威状态，只有前台可见的计时窗使用本地秒表。 */
import { _decorator, Button, Game, game, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { DragonController } from "../DragonController";
import { DragonEvent } from "../utils/DragonEvent";

const { ccclass, property } = _decorator;

@ccclass("DragonDialog")
export abstract class DragonDialog<T> extends BaseView<T> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    protected readonly controller = DragonController.instance;
    protected visible = false;
    protected foreground = false;

    /** 倒计时不在后台补帧。回到前台按服务端的当前进度重新计算。 */
    protected show(render: () => void, tick?: () => void): void {
        this.bindPanelScale(this.panel, 0.96, 0.9);
        this.onClick(this.closeButton, this.close);
        this.visible = this.foreground = true;
        this.onEvent(DragonEvent.UPDATED, render);
        this.ownListener(GlobalI18n.instance.subscribe(render));
        this.ownListener(() => { this.visible = this.foreground = false; });
        if (tick) {
            const pause = () => {
                this.foreground = false;
                this.unschedule(tick);
            };
            const resume = () => {
                this.foreground = true;
                this.schedule(tick, 1);
                void this.controller.refresh();
            };
            game.on(Game.EVENT_HIDE, pause);
            game.on(Game.EVENT_SHOW, resume);
            this.ownListener(() => {
                pause();
                game.off(Game.EVENT_HIDE, pause);
                game.off(Game.EVENT_SHOW, resume);
            });
            this.schedule(tick, 1);
        }
        render();
    }
}
