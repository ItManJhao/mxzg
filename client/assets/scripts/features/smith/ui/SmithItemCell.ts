/** 铁匠铺配方、筛选器和预览共用的物品格。格子只绑定当前列表数据，不持有库存。 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { SmithItemFaceData } from "../data/SmithViewData";
import { _decorator, Component, Node } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { HeroGrowthDisplayUtils } from "../../hero/utils/HeroGrowthDisplayUtils";
import { HeroJewelUtils } from "../../hero/utils/HeroJewelUtils";
import { BagItemView } from "../../bag/ui/BagItemView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";

const { ccclass, property } = _decorator;

@ccclass("SmithItemCell")
export class SmithItemCell extends Component {
    /** 绑定通用物品格的预制体根，由其显示图标与品质。 */
    @property(Node) private itemNode: Node | null = null;
    /** 显示当前格的选中高亮及原可合成红点。 */
    @property(UIStateSwitch) private selectionState!: UIStateSwitch;
    private stopClick?: () => void;
    /** 当前虚拟行的点击处理，重复绑定替换旧闭包。 */
    private clicked: (() => void) | null = null;

    /** 绑定实际物品和星级。法阵使用独立底座，只有传入回调时才允许点击。 */
    public show(face: SmithItemFaceData | null, clicked?: () => void): void {
        const item = this.itemNode?.getComponent(BagItemView);
        if (!item?.button || !this.selectionState) {
            throw new Error("SmithItemCell.prefab 缺少铁匠铺物品格绑定");
        }
        this.clicked = clicked ?? null;
        const ready = face?.ready ? "ready" : "normal";
        this.selectionState.setState(face?.selected ? (face.ready ? "selectedReady" : "selected") : ready);
        if (!face) {
            item.show(null, false);
            return;
        }
        const jewel = HeroJewelUtils.definition(face.itemId);
        const jewelStars = jewel ? HeroGrowthDisplayUtils.starAppearance(jewel.star) : null;
        const stars = jewelStars?.count ?? face.stars
            ?? ProjectConfigStore.instance.getConfig(GlobalConfig.EquipmentType, face.itemId)?.star ?? 0;
        item.show(face, false, BagItemCatalog.face(face.itemId, face.quantity), !!clicked, false, false, stars);
        item.frame!.active = face.plainIcon !== true;
        for (const star of item.shardStars) {
            if (star.active) {
                GlobalRes.setSprite(star, jewelStars?.frame ?? GameAssetPathUtils.chrome("other_star-0"));
            }
        }
    }

    /** 开始使用前只绑定一次点击，虚拟列表刷新直接更换当前处理。 */
    protected onLoad(): void {
        const item = this.itemNode?.getComponent(BagItemView);
        if (item?.button) {
            this.stopClick = UIButton.bind(item.button.node, this.select, this);
        }
    }

    /** 触发当前行；复用、滚出或关闭时不存在独立业务状态。 */
    private select(): void {
        this.clicked?.();
    }

    /** 子物品先销毁时跳过解绑，不再查找它的组件列表。 */
    protected onDestroy(): void {
        this.stopClick?.();
        this.stopClick = undefined;
        this.clicked = null;
    }
}
