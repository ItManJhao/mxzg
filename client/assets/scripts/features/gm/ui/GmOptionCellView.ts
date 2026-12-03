/** GM 下拉选项格子：SuperContent 管理位置与复用，只显示名称/ID 并转交点击。 */
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { _decorator, Component, Button, Label } from "cc";
const { ccclass, property } = _decorator;
@ccclass("GmOptionCellView")
export class GmOptionCellView extends Component {
    /** 预制体按钮。 */
    @property(Button) button: Button | null = null;
    /** 配置名称和 ID。 */
    @property(Label) caption: Label | null = null;
    /** 只持有当前行的退订，每次复用前先解绑。 */
    private stop?: () => void;

    /** 更新内容并把点击交给新的配置项。 */
    public show(text: string, action: () => void): void {
        this.stop?.();
        this.caption!.string = text;
        this.stop = UIButton.bind(this.button!.node, action);
    }

    /** 节点销毁时释放最后一份选项回调。 */
    protected onDestroy(): void {
        this.stop?.();
    }
}
