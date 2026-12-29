/** 羁绊幻化预览。女神殿堂打开，任务、加成与穿戴均只读幻化快照，领奖展示由通用弹窗负责。 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GODDESS_FASHION_RULES as rules } from "../../../game/config/GoddessFashionRules.generated";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { BattleSpineService } from "../../battle/ui/BattleSpineService";
import type { GoddessFashionTask } from "../data/GoddessFashionData";
import { GoddessFashionController } from "../GoddessFashionController";
import { GoddessFashionEvent } from "../utils/GoddessFashionEvent";
import { GoddessFashionUtils } from "../utils/GoddessFashionUtils";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";
import { GoddessFashionTaskCell } from "./GoddessFashionTaskCell";

const { ccclass, property } = _decorator;

/** 原幻化表顺序对应的三条语言表名称，第三款原表跳过 76223。 */
const names = ["76221", "76222", "76224"];

@UIRegistry.view({
    id: "goddess-fashion",
    prefab: "bundles/module/goddess/prefabs/GoddessFashionView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessFashionView")
export class GoddessFashionView extends BaseView<void> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Button) private previousButton!: Button;
    @property(Button) private nextButton!: Button;
    @property(Node) private loading!: Node;
    @property([Node]) private slots: Node[] = [];
    @property(I18nText) private fashionName!: I18nText;
    @property(I18nText) private bonus!: I18nText;
    @property(I18nText) private total!: I18nText;
    @property(I18nText) private requirement!: I18nText;
    @property(SuperScroll) private tasks!: SuperScroll;
    @property(Node) private taskProgress!: Node;
    @property(Sprite) private taskFill!: Sprite;
    @property(Node) private spirit!: Node;
    @property(Sprite) private spiritFill!: Sprite;
    @property(Label) private balance!: Label;
    @property(Button) private smeltButton!: Button;
    @property(Node) private activePanel!: Node;
    @property(Sprite) private portrait!: Sprite;
    @property(UIButton) private actionButton!: UIButton;
    @property(I18nText) private actionText!: I18nText;

    private readonly controller = GoddessFashionController.instance;
    private readonly mounted = new Set<number>();
    private index = 0;

    /** 展示期订阅状态和任务格选择；仓库直达黑市时收起仍留在上层的幻化窗。 */
    public onOpen(): void {
        this.bindPanelScale(this.panel, 0.97, 0.91);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.previousButton, () => this.move(-1));
        this.onClick(this.nextButton, () => this.move(1));
        this.onClick(this.smeltButton, this.openSmelt);
        this.onClick(this.actionButton.node, this.act);
        this.bindScroll<GoddessFashionTask>(this.tasks, (node, task) => {
            node.getComponent(GoddessFashionTaskCell)!.show(task, !!this.controller.model.state?.allGoddessesUnlocked);
        }, task => this.controller.claimTask(task.taskId));
        this.onEvent(GoddessFashionEvent.UPDATED, this.render);
        this.onEvent(GoddessFashionEvent.STALL, this.close);
        this.controller.refresh();
        this.showAppearance();
    }

    /** 左右切换仅改变预览，不提交穿戴。 */
    private move(offset: number): void {
        this.index += offset;
        this.showAppearance();
    }

    /** 每款独占预制挂点，只显示当前款。晚到骨架只会挂到自己的隐藏节点，非缓存关窗统一释放。 */
    private showAppearance(): void {
        const row = rules.fashions[this.index];
        this.previousButton.node.active = this.index > 0;
        this.nextButton.node.active = this.index < rules.fashions.length - 1;
        this.fashionName.setKey(names[this.index]);
        this.bonus.setKey("goddess.fashion.bonus", row.attributes[201] / 100, row.attributes[102] / 100);
        this.slots.forEach((host, i) => { host.active = i === this.index; });
        if (!this.mounted.has(row.fashionId)) {
            this.mounted.add(row.fashionId);
            const host = this.slots[this.index];
            BattleSpineService.instance.mountNamedSpine(host, String(row.fashionId), "stand", {
                onReady: () => { host.active = rules.fashions[this.index].fashionId === row.fashionId; },
            });
        }
        this.render();
    }

    /** 解锁前按配方切任务与灵力，解锁后仅保留当前穿戴操作。 */
    private render(): void {
        const state = this.controller.model.state;
        const row = rules.fashions[this.index];
        const active = !!state?.activeTypes.includes(row.type);
        const byTasks = row.unlockType === 1;
        this.loading.active = !state;
        this.taskProgress.active = this.tasks.node.active = !!state && !active && byTasks;
        this.spirit.active = !!state && !active && !byTasks;
        this.activePanel.active = active;
        this.actionButton.node.active = !!state;
        this.requirement.node.active = !!state && !active && (byTasks || !state.allGoddessesUnlocked);
        if (!state) {
            return;
        }
        this.total.setKey("goddess.fashion.total", GoddessFashionUtils.bonus(state));
        if (active) {
            const equipped = state.equippedType === row.type;
            this.actionText.setKey(equipped ? "goddess.fashion.remove" : "goddess.fashion.equip");
            this.actionButton.setDisabled(this.controller.busy);
            GlobalRes.setSprite(this.portrait.node, GoddessPresentationUtils.portrait(0, 0, row.fashionId),
                () => this.node?.isValid && rules.fashions[this.index].fashionId === row.fashionId);
            return;
        }
        const amount = this.controller.spirit;
        const ready = GoddessFashionUtils.canActivate(state, row.type, amount);
        this.actionText.setKey("goddess.fashion.activate");
        this.actionButton.setDisabled(this.controller.busy || !state.allGoddessesUnlocked || (byTasks && !ready));
        if (!state.allGoddessesUnlocked) {
            this.requirement.setKey("socket.failure.GODDESS_FASHION_NOT_READY");
        }
        if (byTasks) {
            const claimed = state.tasks.filter(task => task.claimed).length;
            this.taskFill.fillRange = claimed / rules.tasks.length;
            if (state.allGoddessesUnlocked) {
                this.requirement.setKey("goddess.fashion.tasks", claimed, rules.tasks.length);
            }
            this.tasks.list.setData(state.tasks);
        } else {
            this.spiritFill.fillRange = Math.min(1, amount / row.costQuantity);
            this.balance.string = amount.toLocaleString("en-US") + " / " + row.costQuantity.toLocaleString("en-US");
        }
    }

    /** 激活后不自动穿戴。材料不足时打开熔炼，不发起必败的消耗请求。 */
    private act(): void {
        const state = this.controller.model.state;
        if (!state || this.controller.busy) {
            return;
        }
        const row = rules.fashions[this.index];
        if (state.activeTypes.includes(row.type)) {
            this.controller.equip(state.equippedType === row.type ? 0 : row.type);
        } else if (GoddessFashionUtils.canActivate(state, row.type, this.controller.spirit)) {
            this.controller.activate(row.type);
        } else if (row.unlockType === 2 && state.allGoddessesUnlocked) {
            GlobalUI.instance.toast(GlobalI18n.instance.t("socket.failure.GODDESS_FASHION_SPIRIT_LACK"));
            this.openSmelt();
        }
    }

    private openSmelt(): void {
        GlobalEvent.instance.emit(GoddessFashionEvent.SMELT, undefined);
    }
}
