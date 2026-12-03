/** 按当前语种换带字图，加载和释放交给 GlobalRes 的节点资源作用域。 */
import { _decorator, Component } from "cc";
import { GlobalI18n } from "../../config/GlobalI18n";
import { GlobalRes } from "../assets/GlobalRes";

const { ccclass, property } = _decorator;

@ccclass("I18nSprite")
export class I18nSprite extends Component {
    @property
    pathTemplate = "";

    private stop?: () => void;

    /** 节点启用时立即取图，并随成功安装的语种刷新。 */
    protected onEnable(): void {
        this.stop = GlobalI18n.instance.subscribe(() => this.refresh());
        this.refresh();
    }

    /** 结束本轮监听和在途赋图。 */
    protected onDisable(): void { this.release(); }
    protected onDestroy(): void { this.release(); }

    private refresh(): void {
        const i18n = GlobalI18n.instance;
        if (this.pathTemplate && i18n.locale) {
            GlobalRes.setSprite(this.node, i18n.spritePaths(this.pathTemplate), () => this.enabledInHierarchy);
        }
    }

    private release(): void {
        this.stop?.();
        this.stop = undefined;
        if (this.pathTemplate) {
            GlobalRes.setSprite(this.node, null);
        }
    }
}
