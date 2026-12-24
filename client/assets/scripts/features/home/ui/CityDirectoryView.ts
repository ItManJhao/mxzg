/** 主城玩法目录。HomeView 的目录按钮打开本窗，点击已解锁格子先关窗再交给主城原有导航。 */
import { _decorator, Button, Node, SpriteFrame, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { CITY_DIRECTORY, type CityDirectoryArgs, type CityDirectoryEntry } from "../data/CityDirectoryData";
import { CityDirectoryEvent } from "../utils/CityDirectoryEvent";
import { CityDirectoryUtils } from "../utils/CityDirectoryUtils";
import { CityDirectoryCell } from "./CityDirectoryCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "city-directory",
    prefab: "bundles/module/home/prefabs/CityDirectoryView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("CityDirectoryView")
export class CityDirectoryView extends BaseView<CityDirectoryArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(SuperScroll) private entriesScroll!: SuperScroll;
    @property([SpriteFrame]) private icons: SpriteFrame[] = [];

    /** 目录不缓存，单实例被再次打开时只换参数，不重复绑定显示期监听。 */
    public onBind(): void {
        this.bindPanelScale(this.panel, 0.97, 0.92);
        this.onClick(this.closeButton, this.close);
        this.bindScroll(this.entriesScroll, this.renderEntry, this.selectEntry);
        const list = this.entriesScroll.list;
        this.onEvent(CityDirectoryEvent.LevelChanged, () => list.refresh());
        this.ownListener(GlobalI18n.instance.subscribe(() => list.refresh()));
    }

    /** 首次显示和再次接管都使用最新角色等级，静态布局与图标从 Prefab 读取。 */
    public onOpen(): void {
        this.entriesScroll.list.setData(CITY_DIRECTORY);
    }

    private renderEntry(node: Node, entry: CityDirectoryEntry): void {
        const access = CityDirectoryUtils.access(entry, this.args!.level());
        node.getComponent(CityDirectoryCell)!.show(this.icons[entry.icon], access, entry.redDot);
    }

    /** 点击时重读账号等级。未达门槛保留目录，不能继续触发导航的二次提示。 */
    private selectEntry(entry: CityDirectoryEntry): void {
        const args = this.args!;
        const access = CityDirectoryUtils.access(entry, args.level());
        if (!access.open) {
            GlobalUI.instance.toast(access.hint);
            return;
        }
        this.close();
        args.openFeature(entry.id);
    }
}
