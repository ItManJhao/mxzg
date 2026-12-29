/** 主城入口在 HomeView 显示期间持有目录按钮及聚合红点，关城时解除所有绑定。 */
import { Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { RedDotBinding } from "../../../kernel/framework/ui/RedDotBinding";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { CITY_DIRECTORY, type CityDirectoryArgs } from "../data/CityDirectoryData";
import { CityDirectoryEvent } from "../utils/CityDirectoryEvent";
import { CityDirectoryUtils } from "../utils/CityDirectoryUtils";
import { CityDirectoryView } from "./CityDirectoryView";

export class CityDirectoryBinding {
    private readonly stops: Array<() => void> = [];
    private readonly dot: RedDotBinding;
    private level: number;
    private worldLevel = CityDirectoryUtils.worldLevel();

    /** 由主城注入实时角色等级和原有功能导航，子窗随本次主城显示期关闭。 */
    public constructor(owner: BaseView, button: Node, private readonly args: CityDirectoryArgs) {
        const title = button.getChildByName("Title")!.getComponent(Label)!;
        const translate = () => { title.string = GlobalI18n.instance.t("city.directory"); };
        translate();
        this.stops.push(GlobalI18n.instance.subscribe(translate));
        this.stops.push(UIButton.bind(button, () => {
            void GlobalUI.instance.openChild(owner, CityDirectoryView, args).catch(() => { /* 框架统一处理开窗失败。 */ });
        }));
        this.level = args.level();
        this.dot = RedDotBinding.atAnchor(button.getChildByName("RedDotAnchor")!);
        for (const entry of CITY_DIRECTORY) {
            if (entry.redDot) {
                this.stops.push(GlobalRedDot.instance.watch(entry.redDot, () => this.refreshDot()));
            }
        }
    }

    /** 角色或世界等级改变时同步目录准入，余额等普通资产刷新不重绘。 */
    public refresh(): void {
        const level = this.args.level();
        const worldLevel = CityDirectoryUtils.worldLevel();
        if (this.level !== level || this.worldLevel !== worldLevel) {
            this.worldLevel = worldLevel;
            this.level = level;
            this.refreshDot();
            GlobalEvent.instance.emit(CityDirectoryEvent.LevelChanged, undefined);
        }
    }

    private refreshDot(): void {
        this.dot.setVisible(CityDirectoryUtils.hasReminder(this.level));
    }

    /** 取消图标订阅及未完成的红点挂载。 */
    public dispose(): void {
        for (const stop of this.stops.splice(0)) {
            stop();
        }
        this.dot.dispose();
    }
}
