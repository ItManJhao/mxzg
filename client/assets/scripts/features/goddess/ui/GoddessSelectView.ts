/**
 * 公会战布阵女神选择窗。五张原版横幅由 SuperScroll 绑定服务端已确认的拥有状态。
 * 选择结果只返回阵容草稿，实际确认仍由公会战阵容的保存流程完成。
 */
import { _decorator, Button, Label, Node, UITransform } from "cc";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import { GoddessController } from "../GoddessController";
import { GoddessModel } from "../GoddessModel";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";
import { GoddessSelectCell, type GoddessListEntry } from "./GoddessSelectCell";

const { ccclass, property } = _decorator;

/** 来自已打开的布阵草稿。 */
export interface GoddessSelectArgs {
    /** 本页暂选的女神编号，0 表示空槽。 */
    readonly selected: number;
    /** 向父页提交已拥有女神的编号，关闭或重复选择不触发。 */
    readonly choose: (type: number) => void;
}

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
    @property(Label) private status: Label | null = null;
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

    /** 初始化原版横幅列表、说明框和共用女神状态。 */
    public onOpen(args?: GoddessSelectArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.closeButton || !this.list || !this.status || !this.skillPanel
            || !this.closeSkillButton || !this.skillName || !this.skillDescription) {
            throw new Error("女神布阵选择窗口缺少预制体绑定或草稿参数");
        }
        this.opened = true;
        this.skillPanel.active = false;
        this.list.validateBindings();
        this.listen(this.closeButton, () => this.close());
        this.listen(this.closeSkillButton, () => { this.skillPanel!.active = false; });
        this.ownListener(EventDispatcher.instance.on(GoddessModel.Updated, this, this.render));
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        this.render();
        GoddessController.instance.read();
    }

    /** 选择窗关闭后停止绘制和转交行操作。 */
    public onClose(): void {
        this.opened = false;
    }

    /** 将按钮监听归属页面生命周期。 */
    private listen(button: Button, action: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, action);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, action);
            }
        });
    }

    /** 适配安全区范围，列表保持原横幅宽高与间距。 */
    private fit(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, visible.width * 0.96 / panel.width, visible.height * 0.83 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 将已经确认的女神列表绑定给通用滚动组件。 */
    private render(): void {
        if (!this.opened) return;
        const state = GoddessModel.instance.snapshot;
        this.status!.node.active = !state;
        this.list!.list.setData(state?.goddesses ?? [], (node, entry) => {
            const cell = node.getComponent(GoddessSelectCell)!;
            cell.render(entry, state!.level, this.args!.selected === entry.type,
                () => this.choose(entry), () => this.inspect(entry));
        });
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
        const level = entry.unlocked ? GoddessModel.instance.snapshot?.skillLevel ?? 1 : 1;
        const skill = GoddessPresentationUtils.skill(entry.skillId, level);
        this.skillName!.string = skill.name;
        this.skillDescription!.string = skill.description;
        this.skillPanel!.active = true;
    }
}
