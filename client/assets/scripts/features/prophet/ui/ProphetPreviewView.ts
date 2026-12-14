/** 先知召唤放大镜。每次打开按当前池和服务器进度展示下一抽，不提交抽取请求。 */
import { _decorator, Button, UITransform } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { ProphetPreviewArgs } from "../data/ProphetPreviewArgs";
import { ProphetPreviewUtils } from "../utils/ProphetPreviewUtils";
import { ProphetPreviewCell } from "./ProphetPreviewCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "prophet-preview",
    prefab: "bundles/module/prophet/prefabs/ProphetPreviewView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("ProphetPreviewView")
export class ProphetPreviewView extends BaseView<ProphetPreviewArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(I18nText) private title!: I18nText;
    @property(I18nText) private hint!: I18nText;
    @property(SuperScroll) private rewards!: SuperScroll;

    /** 按权重表原顺序分行，同种碎片的不同数量各自保留概率。 */
    public onOpen(): void {
        const { pool, firstDrawAvailable, miss } = this.args!;
        const stage = ProphetPreviewUtils.stage(pool, firstDrawAvailable, miss);
        this.onClick(this.closeButton, () => this.close());
        this.bindPanelScale(this.panel);
        this.title.setKey(stage.title);
        this.hint.setKey("prophet.preview.hint", stage.guarantee);
        this.rewards.list.setData(stage.entries, (node, entry) => {
            node.getComponent(ProphetPreviewCell)!.render(entry, stage.totalWeight, () => {
                void GlobalUI.instance.openChild(this, BagInfoView, {
                    source: "description", face: BagItemCatalog.face(entry.itemId, entry.quantity),
                }).catch(() => { /* GlobalUI 已提示加载失败。 */ });
            });
        });
    }
}
