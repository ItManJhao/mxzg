/** 皮肤三窗共享的母版适配、展示期监听和旧版待机预览。实例穿戴、权益与库存分开读取。 */
import { _decorator, assetManager, Button, Node, sp, UITransform } from "cc";
import { HeroPortraitDisplayUtils } from "../../hero/utils/HeroPortraitDisplayUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { ConfirmView } from "../../common/ui/ConfirmView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";
import { HeroRosterEvent } from "../../hero/utils/HeroRosterEvent";
import { HeroFashionController } from "../HeroFashionController";
import { HeroFashionEvent } from "../utils/HeroFashionEvent";
import { HeroFashionUtils } from "../utils/HeroFashionUtils";

const { ccclass, property } = _decorator;

@ccclass("HeroFashionDialog")
export abstract class HeroFashionDialog<T> extends BaseView<T> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    protected readonly controller = HeroFashionController.instance;
    private readonly actors = new Map<Node, { id: number; node?: Node }>();

    /** 关窗只释放当前查询与预览，不打断已发送的操作。 */
    protected show(render: () => void, shop = false): void {
        this.bindPanelScale(this.panel, 0.96, 0.93);
        this.onClick(this.closeButton, this.close);
        this.onEvent(HeroFashionEvent.UPDATED, render);
        this.onEvent(BagEvent.BagUpdate, render);
        this.onEvent(HeroRosterEvent.Updated, render);
        this.ownListener(GlobalI18n.instance.subscribe(render));
        this.ownListener(() => {
            this.actors.clear();
            this.controller.hide(shop);
        });
        this.controller.show(shop);
        render();
    }

    /** 每个舞台只保留一具待机骨骼。切换时作废旧回调，缺件顺序回退头像与模板图。 */
    protected preview(host: Node, face: Node, id: number, compact = false): void {
        const old = this.actors.get(host);
        if (old?.id === id) {
            return;
        }
        old?.node?.destroy();
        const entry: { id: number; node?: Node } = { id };
        this.actors.set(host, entry);
        face.active = false;
        const fallback = () => {
            if (this.actors.get(host) === entry) {
                const hero = HeroCatalog.find(HeroFashionUtils.definition(id)?.templateId ?? id);
                face.active = true;
                GlobalRes.setSprite(face, HeroPortraitDisplayUtils.faces(HeroFashionUtils.definition(id)?.fashionId, hero?.icon));
            }
        };
        const service = BattleSpineService.instance;
        const asset = ResourceAssetsUtils.address("spine/" + id, "SkeletonData");
        const bundle = assetManager.getBundle(asset.bundle);
        if (service.runtimeReady() && (!bundle || bundle.getInfoWithPath(asset.loadPath, sp.SkeletonData))) {
            // 根据骨骼原始尺寸约束翼展，窄货架与详情共用同一居中基线。
            const scale = compact ? (id === 30201211 ? 0.35 : 0.43) : (id === 30101001 ? 0.51 : 0.58);
            entry.node = service.mountBattleSpine(host, String(id), fallback, { seatY: compact ? -60 : -78, scale }).node;
        } else {
            fallback();
        }
    }

    /** 转永久和分解均先展示券种、消耗与结果。 */
    protected confirm(key: string, message: string, onConfirm: () => void): void {
        const title = GlobalI18n.instance.t(key);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title, message, confirmText: title, onConfirm,
        }).catch(() => {});
    }

    protected activate(itemId: number): void {
        const { fashion, ticket } = HeroFashionUtils.ticket(itemId)!;
        const trial = this.controller.model.find(fashion.fashionId)?.endTimeSeconds;
        if (trial && !ticket.seconds) {
            this.confirm("fashion.convert", GlobalI18n.instance.t("fashion.replace"),
                () => this.controller.activate(itemId));
        } else {
            this.controller.activate(itemId);
        }
    }
}
