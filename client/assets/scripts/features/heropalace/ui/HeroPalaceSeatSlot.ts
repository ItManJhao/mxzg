/** 殿堂席位只持有本次展示的形象。换榜、换服和关页先取消旧骨骼，再允许新回调显示。 */
import { _decorator, Button, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { RolePersonalChoiceUtils } from "../../account/utils/RolePersonalChoiceUtils";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { HeroPalaceSeat } from "../data/HeroPalaceData";

const { ccclass, property } = _decorator;

@ccclass("HeroPalaceSeatSlot")
export class HeroPalaceSeatSlot extends Component {
    @property(Button) private card!: Button;
    @property(Node) private stage!: Node;
    @property(Node) private face!: Node;
    @property(Node) private border!: Node;
    @property(Label) private nickname!: Label;
    @property(Label) private stats!: Label;
    @property private actorScale = 1;

    public seat?: HeroPalaceSeat;
    private actor: Node | null = null;
    private generation = 0;

    /** 同一形象的资料更新只刷新名牌，避免操作中反复加载骨骼。 */
    public show(seat?: HeroPalaceSeat): void {
        this.card.interactable = !!seat;
        this.nickname.string = seat?.name ?? GlobalI18n.instance.t("heroPalace.empty");
        this.stats.string = seat ? GlobalI18n.instance.t("heroPalace.stats", seat.rankNo, seat.level,
            LocalizedNumberUtils.formatCompact(seat.power)) : "";
        if (!seat) {
            this.clear();
            return;
        }
        if (this.actor && this.seat?.roleId === seat.roleId && this.seat.imageId === seat.imageId) {
            if (this.face.active && (this.seat.headId !== seat.headId || this.seat.borderId !== seat.borderId)) {
                RolePortraitUtils.paint(this.face, this.border, seat.headId, seat.borderId);
            }
            this.seat = seat;
            return;
        }
        this.clear();
        this.seat = seat;
        const tab = RolePersonalChoiceUtils.imageTab(seat.imageId);
        const choice = RolePersonalChoiceUtils.images(tab, seat.imageId).find(row => row.id === seat.imageId);
        if (!choice) {
            RolePortraitUtils.paint(this.face, this.border, seat.headId, seat.borderId);
            return;
        }
        const generation = this.generation;
        const mounted = BattleSpineService.instance.mountBattleSpine(this.stage, String(choice.modelId), () => {
            if (this.generation === generation && this.seat && this.face?.isValid) {
                RolePortraitUtils.paint(this.face, this.border, this.seat.headId, this.seat.borderId);
            }
        }, { scale: this.actorScale, seatY: 0 });
        this.actor = mounted.node;
    }

    public clear(): void {
        this.generation++;
        this.seat = undefined;
        if (this.actor?.isValid) {
            this.actor.destroy();
        }
        this.actor = null;
        if (this.face?.isValid) {
            this.face.active = this.border.active = false;
        }
    }
}
