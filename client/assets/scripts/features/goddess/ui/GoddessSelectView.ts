/**
 * 公会战布阵女神选择窗。五张原版横幅由 SuperScroll 绑定服务端已确认的拥有状态。
 * 选择结果只返回阵容草稿，实际确认仍由公会战阵容的保存流程完成。
 */
import type { GoddessListEntry, GoddessSelectArgs } from "../data/GoddessViewData";
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";
import { GoddessSelectCell } from "./GoddessSelectCell";
import { GoddessEvent } from "../utils/GoddessEvent";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "goddess-select",
    prefab: "bundles/module/goddess/prefabs/GoddessSelectView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GoddessSelectView")
export class GoddessSelectView extends BaseView<GoddessSelectArgs> {
    /** 选择纸面等比适配所用的预制体尺寸。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 关闭列表且保留父窗阵容草稿。 */
    @property(Button) private closeButton: Button | null = null;
    /** 固定竖向原横幅列表。 */
    @property(SuperScroll) private list: SuperScroll | null = null;
    /** 还未同步拥有列表时展示的状态。 */
    @property(UIStateSwitch) private listState: UIStateSwitch | null = null;
    /** 弹出的技能说明，不重排横幅列表。 */
    @property(Node) private skillPanel: Node | null = null;
    /** 关闭技能说明后可继续在原位选女神。 */
    @property(Button) private closeSkillButton: Button | null = null;
    /** 当前预览技能的名称。 */
    @property(Label) private skillName: Label | null = null;
    /** 当前预览技能的说明。 */
    @property(Label) private skillDescription: Label | null = null;
    /** 关闭后阻止在途更新或旧滚动行操作。 */
    private opened = false;
    private skillType: number | null = null;

    /** 初始化原版横幅列表、说明框和共用女神状态。 */
    public onOpen(args?: GoddessSelectArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.list || !this.listState || !this.skillPanel
            || !this.closeSkillButton || !this.skillName || !this.skillDescription) {
            throw new Error("女神布阵选择窗口缺少预制体绑定或草稿参数");
        }
        this.opened = true;
        this.skillPanel.active = false;
        this.list.validateBindings();
        this.onClick(this.closeButton, () => this.close());
        this.onClick(this.closeSkillButton, () => {
            this.skillType = null;
            this.skillPanel!.active = false;
        });
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
        this.onEvent(GoddessEvent.Updated, this.render);
        this.bindPanelScale(this.panel!, 0.96, 0.83);
        this.fitPanelScale(this.panel!, 0.96, 0.83);
        this.render();
        GoddessController.instance.read();
    }

    /** 选择窗关闭后停止绘制和转交行操作。 */
    public onClose(): void {
        this.opened = false;
        this.skillType = null;
    }

    /** 将已经确认的女神列表绑定给通用滚动组件。 */
    private render(): void {
        if (!this.opened) return;
        const state = GoddessModel.instance.snapshot;
        this.listState!.setState(state ? "ready" : "loading");
        this.list!.list.setData(state?.goddesses ?? [], (node, entry) => {
            const cell = node.getComponent(GoddessSelectCell)!;
            cell.render(entry, state!.level, this.args!.selected === entry.type,
                () => this.choose(entry), () => this.inspect(entry), state!.equippedFashionId);
        });
        const skill = state?.goddesses.find(entry => entry.type === this.skillType);
        if (skill) {
            this.inspect(skill);
        } else {
            this.skillType = null;
            this.skillPanel!.active = false;
        }
    }

    /** 在选择前再次检查当前权威拥有状态，已选或旧行不触发。 */
    private choose(entry: GoddessListEntry): void {
        const current = GoddessModel.instance.snapshot?.goddesses.find(goddess => goddess.type === entry.type);
        if (!this.opened || !current?.unlocked || entry.type === this.args!.selected) return;
        this.args!.choose(entry.type);
        this.close();
    }

    /** 读取预览技能说明，打开原列表上方的静态纸面。 */
    private inspect(entry: GoddessListEntry): void {
        if (!this.opened) return;
        this.skillType = entry.type;
        const level = entry.unlocked ? GoddessModel.instance.snapshot?.skillLevel ?? 1 : 1;
        const skill = GoddessPresentationUtils.skill(entry.skillId, level);
        this.skillName!.string = skill.name;
        this.skillDescription!.string = skill.description;
        this.skillPanel!.active = true;
    }
}
