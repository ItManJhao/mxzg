/** 圣龙主界面。分离鉴定定时器与养成待机演员，重开以服务端状态为准。 */
import { _decorator, Button, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { DRAGON_RULES as rules } from "../../../game/config/DragonRules.generated";
import { DragonDialog } from "./DragonDialog";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import type { DragonArgs, DragonState } from "../data/DragonData";
import { DragonEvent } from "../utils/DragonEvent";
import { DragonRelicUtils } from "../utils/DragonRelicUtils";
import { DragonRulesUtils as Rules } from "../utils/DragonRulesUtils";
import { DragonSupplyView } from "./DragonSupplyView";
import { DragonRoomView } from "./DragonRoomView";
import { DragonRelicView } from "./DragonRelicView";
import { DragonRelicDetailView } from "./DragonRelicDetailView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dragon",
    prefab: "bundles/module/dragon/prefabs/DragonView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("DragonView")
export class DragonView extends DragonDialog<DragonArgs> {
    @property([Button]) private tabs: Button[] = [];
    @property([Button]) private actions: Button[] = [];
    @property([Button]) private slots: Button[] = [];
    @property([I18nText]) private timers: I18nText[] = [];
    @property([I18nText]) private stages: I18nText[] = [];
    @property([I18nText]) private stats: I18nText[] = [];
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private actionTexts: I18nText[] = [];
    @property([Node]) private tabMarks: Node[] = [];
    @property([Node]) private dots: Node[] = [];
    @property([Node]) private locks: Node[] = [];
    @property([Node]) private items: Node[] = [];
    @property([Node]) private relics: Node[] = [];
    @property([Node]) private points: Node[] = [];
    @property(Node) private actor!: Node;
    @property(Node) private workshop!: Node;
    @property(Node) private growth!: Node;
    @property(Node) private upDot!: Node;
    @property(Button) private improve!: Button;
    @property(Button) private shop!: Button;
    @property(Button) private sort!: Button;
    @property(Button) private gallery!: Button;
    @property(Button) private up!: Button;
    @property(I18nText) private room!: I18nText;
    @property(I18nText) private speed!: I18nText;
    @property(I18nText) private privilege!: I18nText;
    @property(I18nText) private level!: I18nText;
    @property(I18nText) private power!: I18nText;
    @property(I18nText) private requirements!: I18nText;
    @property(I18nText) private upText!: I18nText;

    private info = false;
    private actorTier = 0;
    private finished = "";

    /** 入口可指定养成或直接打开日商。重查后再尝试领取。 */
    public onOpen(): void {
        this.info = this.args?.tab === "info";
        this.tabs.forEach((button, index) => this.onClick(button, () => {
            this.info = index === 1;
            this.render();
        }));
        this.actions.forEach((button, index) => this.onClick(button, () => this.useSlot(index + 1)));
        this.slots.forEach((button, index) => this.onClick(button, () => this.choose(index + 1)));
        this.onClick(this.shop, () => this.supply(0, false));
        this.onClick(this.improve, () => {
            void GlobalUI.instance.openChild(this, DragonRoomView, undefined).catch(() => {});
        });
        this.onClick(this.sort, () => this.list(-1));
        this.onClick(this.gallery, () => this.list(0));
        this.onClick(this.up, () => {
            const state = this.controller.state;
            if (state && rules.levels[state.levelIndex + 1]) {
                if (Rules.enough(rules.levels[state.levelIndex].costs, this.controller.count)) {
                    void this.controller.level();
                } else {
                    GlobalUI.instance.toast(GlobalI18n.instance.t("dragon.insufficient"));
                }
            }
        });
        void this.controller.refresh();
        this.show(() => this.render(), () => this.tick());
        if (this.args?.tab === "shop") {
            this.supply(0, false);
        }
    }

    /** 只在打开圣龙页时自动合并一次。失败后仍可手动补领。 */
    private tick(): void {
        const state = this.controller.state;
        if (!state?.open || !this.foreground) {
            return;
        }
        const now = this.controller.now;
        const active = state.secondSlotActive && state.privilegeEndsAtSeconds > now;
        this.privilege.setKey(active ? "dragon.valid" : "dragon.locked", Rules.duration(state.privilegeEndsAtSeconds - now));
        this.actions.forEach((_, index) => {
            const slot = state.slots.find(row => row.slot === index + 1);
            const locked = !slot && index === 1 && !active;
            const seconds = slot ? Rules.remaining(slot, state.roomSpeed, now) : 0;
            this.locks[index].active = locked;
            this.stages[index].setKey(slot ? "dragon.value" : locked ? "dragon.restricted" : "dragon.idle",
                slot ? BagItemCatalog.face(slot.remainsId, 1).title : "");
            this.timers[index].setKey(slot ? "dragon.value" : locked ? "dragon.privilege" : "dragon.emptySlot",
                Rules.duration(seconds));
            this.actionTexts[index].setKey(slot ? seconds ? "dragon.speedUp" : "dragon.finish"
                : locked ? "dragon.unlock" : "dragon.start");
        });
        const due = Rules.ready(state, now);
        this.dots[0].active = due;
        if (!due) {
            this.finished = "";
        } else if (!this.controller.busy) {
            const batch = state.slots.map(slot => slot.slot + "-" + slot.startedAtSeconds).join(",");
            if (batch !== this.finished) {
                this.finished = batch;
                void this.controller.finish();
            }
        }
    }

    private render(): void {
        const state = this.controller.state;
        if (!state?.open) {
            return;
        }
        this.growth.active = this.info;
        this.workshop.active = !this.info;
        this.tabs.forEach((button, index) => {
            this.tabMarks[index].active = index === +this.info;
            button.interactable = index !== +this.info;
        });
        this.room.setKey("dragon.room", state.roomLevel);
        this.speed.setKey("dragon.rate", state.roomSpeed);
        this.improve.interactable = !!rules.rooms[state.roomLevel + 1];
        this.items.forEach((item, index) => {
            const slot = state.slots.find(row => row.slot === index + 1);
            item.active = !!slot;
            if (slot) {
                GlobalRes.setSprite(item, GameAssetPathUtils.item(slot.remainsId));
            }
        });
        this.tick();
        const dots = Rules.reminders(state, this.controller.count);
        this.dots[1].active = dots.equip || dots.upgrade || dots.level;
        if (this.info) {
            this.showGrowth(state, dots.equip, dots.level);
        }
    }

    /** 等级表是基础四维，穿戴数值按已保存的四槽相加。 */
    private showGrowth(state: DragonState, equip: boolean, enough: boolean): void {
        const row = rules.levels[state.levelIndex];
        const next = rules.levels[state.levelIndex + 1];
        if (this.actorTier !== state.relicUnlock) {
            this.actorTier = state.relicUnlock;
            const scale = this.actorTier === 4 ? 0.41 : 0.47;
            this.actor.setScale(scale, scale, 1);
            BattleSpineService.instance.mountNamedSpine(this.actor, "Dragon-" + this.actorTier, "stand");
        }
        this.level.setKey("dragon.level", GlobalI18n.instance.text(row.nameKey) ?? "", row.level, row.stage);
        this.power.setKey("dragon.power", state.power);
        [220, 224, 223, 101].forEach((key, index) => {
            const sum = state.relicIds.reduce((n, id) => n + (rules.relics[id]?.ability[key] ?? 0), row.ability[key]);
            this.stats[index].setKey(["dragon.atk", "dragon.def", "dragon.hp", "dragon.spd"][index], sum);
        });
        this.slots.forEach((button, index) => {
            const id = state.relicIds[index];
            const unlocked = index < state.relicUnlock;
            button.interactable = unlocked;
            this.relics[index].active = !!id;
            if (id) {
                GlobalRes.setSprite(this.relics[index], DragonRelicUtils.icon(id));
            }
            const unlock = Object.values(rules.levels).find(value => value.relicUnlock > index)!;
            this.names[index].setKey(id ? "dragon.stars" : unlocked ? "dragon.slot" : "dragon.unlockLevel",
                id ? rules.relics[id].star : unlocked ? index + 1 : unlock.level);
            this.points[index].active = unlocked && (id ? Rules.canUpgrade(id, true, this.controller.count) : equip);
        });
        this.requirements.setKey(next ? "dragon.value" : "dragon.max", Object.keys(row.costs)
            .map(id => BagItemCatalog.face(+id, 1).title + " " + this.controller.count(+id) + "/" + row.costs[+id]).join("   "));
        this.upDot.active = enough;
        this.up.interactable = !!next;
        this.upText.setKey(!next ? "dragon.max" : next.stage > row.stage ? "dragon.evolve" : "dragon.levelUp");
    }

    private useSlot(slot: number): void {
        const state = this.controller.state!;
        const running = state.slots.find(row => row.slot === slot);
        if (running && !Rules.remaining(running, state.roomSpeed, this.controller.now)) {
            void this.controller.finish();
        } else if (!running && slot === 2 && state.privilegeEndsAtSeconds <= this.controller.now) {
            this.close();
            GlobalEvent.instance.emit(DragonEvent.PRIVILEGE, undefined);
        } else {
            this.supply(slot, !!running);
        }
    }

    private supply(slot: number, speed: boolean): void {
        void GlobalUI.instance.openChild(this, DragonSupplyView, { slot, speed }).catch(() => {});
    }

    private list(slot: number): void {
        void GlobalUI.instance.openChild(this, DragonRelicView, { slot }).catch(() => {});
    }

    private choose(slot: number): void {
        const relicId = this.controller.state!.relicIds[slot - 1];
        if (relicId) {
            void GlobalUI.instance.openChild(this, DragonRelicDetailView, { relicId, slot }).catch(() => {});
        } else {
            this.list(slot);
        }
    }
}
