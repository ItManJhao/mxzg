/** 圣龙鉴定室升级。按服务端保护状态筛选材料，提交稳定的英雄实例 ID。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { DRAGON_RULES as rules } from "../../../game/config/DragonRules.generated";
import { DragonDialog } from "./DragonDialog";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { AltarController } from "../../altar/AltarController";
import { AltarEvent } from "../../altar/utils/AltarEvent";
import { ConfirmView } from "../../common/ui/ConfirmView";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import { DragonHeroCell } from "./DragonHeroCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dragon-room",
    prefab: "bundles/module/dragon/prefabs/DragonRoomView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DragonRoomView")
export class DragonRoomView extends DragonDialog<void> {
    @property(Button) private submit!: Button;
    @property(Node) private empty!: Node;
    @property(SuperScroll) private board!: SuperScroll;
    @property(I18nText) private room!: I18nText;
    @property(I18nText) private charge!: I18nText;
    @property(I18nText) private chosen!: I18nText;

    private readonly ids = new Set<string>();

    /** 使用祭坛同一份占用保护清单，未同步前不开放选择。 */
    public onOpen(): void {
        this.bindScroll<OwnedHeroData>(this.board, (node, hero) =>
            node.getComponent(DragonHeroCell)!.show(hero, this.ids.has(hero.id)), hero => this.select(hero));
        this.onClick(this.submit, () => this.confirm());
        this.onEvent(AltarEvent.Updated, this.refresh);
        AltarController.instance.setVisible(true);
        this.ownListener(() => AltarController.instance.setVisible(false));
        this.show(() => this.refresh());
    }

    private select(hero: OwnedHeroData): void {
        if (hero.resonance !== undefined) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("magicCube.inSlot"));
            return;
        }
        const id = hero.id;
        if (!this.ids.delete(id) && this.ids.size < rules.rooms[this.controller.state!.roomLevel].heroes) {
            this.ids.add(id);
        }
        this.refresh();
    }

    private refresh(): void {
        const state = this.controller.state;
        if (!state?.open || !this.visible) {
            return;
        }
        const room = rules.rooms[state.roomLevel];
        const altar = AltarController.instance;
        const rows = altar.protectionReady ? altar.candidates().filter(row => row.hero.star === 5
            && (!row.blocked || row.hero.resonance !== undefined)).map(row => row.hero) : [];
        this.ids.forEach(id => {
            if (!rows.some(row => row.id === id && row.resonance === undefined)) {
                this.ids.delete(id);
            }
        });
        this.room.setKey("dragon.nextRoom", room.speed, rules.rooms[state.roomLevel + 1]?.speed ?? room.speed);
        this.charge.setKey("dragon.recharge", (state.totalRecharge / 100).toFixed(2), (room.recharge / 100).toFixed(2));
        this.empty.active = rows.length === 0;
        this.chosen.setKey("dragon.selected", this.ids.size, room.heroes);
        this.board.list.setData(rows);
    }

    /** 先确认消耗具体英雄再提交，避免误触。 */
    private confirm(): void {
        const i18n = GlobalI18n.instance;
        const state = this.controller.state!;
        const room = rules.rooms[state.roomLevel];
        if (this.ids.size !== room.heroes || state.totalRecharge < room.recharge) {
            GlobalUI.instance.toast(i18n.t("dragon.requirement"));
            return;
        }
        const ids = Array.from(this.ids);
        void GlobalUI.instance.openChild(this, ConfirmView, {
            title: i18n.t("dragon.upgradeRoom"),
            message: i18n.t("dragon.consume", ids.length),
            confirmText: i18n.t("dragon.upgradeRoom"),
            onConfirm: () => {
                if (this.visible && this.controller.state?.roomLevel === state.roomLevel) {
                    void this.controller.room(ids).then(ok => {
                        if (ok && this.visible) {
                            this.close();
                        }
                    });
                }
            },
        }).catch(() => {});
    }
}
