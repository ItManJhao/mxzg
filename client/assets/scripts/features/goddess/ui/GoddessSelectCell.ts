/**
 * 女神布阵选择列表的一行。复用原版技能横幅，按服务器拥有状态显示可选、已选或解锁门槛。
 * 滚动列表复用节点时重设回调，按钮仅把操作交回窗口，不保存阵容或培养状态。
 */
import { _decorator, Button, Component, Label, Sprite } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { ResManager } from "../../../framework/assets/ResManager";
import type { GoddessState } from "../../../platform/Protocol";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";

const { ccclass, property } = _decorator;

/** 女神列表使用服务器目录条目的完整状态。 */
export type GoddessListEntry = GoddessState["goddesses"][number];

@ccclass("GoddessSelectCell")
export class GoddessSelectCell extends Component {
    /** 不同女神的原版横幅，异步图片只交付给当前条目。 */
    @property(Sprite) private banner: Sprite | null = null;
    /** 已拥有时展示的女神培养等级。 */
    @property(Label) private level: Label | null = null;
    /** 未拥有时展示的女神 VIP 解锁门槛。 */
    @property(Label) private requirement: Label | null = null;
    /** 查看当前可用或一级预览技能。 */
    @property(Button) private skillButton: Button | null = null;
    /** 选择一个已经解锁的女神。 */
    @property(Button) private selectButton: Button | null = null;
    /** 当前是可选还是已选，用原版两种颜色区分。 */
    @property(Label) private selectLabel: Label | null = null;
    /** 复用节点对应的当前女神编号，换绑时更新用于裁剪迟到图像。 */
    private type = 0;
    /** 本帧还可选择的动作，已选中、锁定或解绑时为空。 */
    private choose: (() => void) | null = null;
    /** 当前行说明入口的动作，解绑时清空。 */
    private inspect: (() => void) | null = null;

    /** 注册静态按钮，复用列表项时按钮监听仍只有一份。 */
    protected onLoad(): void {
        if (!this.banner || !this.level || !this.requirement || !this.skillButton
            || !this.selectButton || !this.selectLabel) {
            throw new Error("女神布阵列表缺少预制体绑定");
        }
        this.selectButton.node.on(Button.EventType.CLICK, this.select, this);
        this.skillButton.node.on(Button.EventType.CLICK, this.showSkill, this);
    }

    /** 回收列表节点时释放持有窗口的回调。 */
    protected onDisable(): void {
        this.choose = null;
        this.inspect = null;
    }

    /** 列表整窗关闭时子按钮可能先销毁，只解除仍有效的节点监听。 */
    protected onDestroy(): void {
        const selectNode = this.selectButton?.node;
        if (selectNode?.isValid) {
            selectNode.off(Button.EventType.CLICK, this.select, this);
        }
        const skillNode = this.skillButton?.node;
        if (skillNode?.isValid) {
            skillNode.off(Button.EventType.CLICK, this.showSkill, this);
        }
        this.choose = null;
        this.inspect = null;
    }

    /** 绑定一行女神信息，按钮只处理当前回调，不改写选中草稿。 */
    public render(entry: GoddessListEntry, level: number, selected: boolean,
        choose: () => void, inspect: () => void): void {
        this.type = entry.type;
        this.choose = entry.unlocked && !selected ? choose : null;
        this.inspect = inspect;
        this.level!.node.active = entry.unlocked;
        this.level!.string = `等级 ${level}`;
        this.requirement!.node.active = !entry.unlocked;
        this.requirement!.string = `女神 VIP ${entry.requiredVip} 解锁`;
        this.selectButton!.node.active = entry.unlocked;
        this.selectLabel!.string = selected ? "已出阵" : "出阵";
        const current = () => this.isValid && this.type === entry.type;
        ResManager.setSprite(this.banner!.node, GoddessPresentationUtils.banner(entry.type), current);
        if (entry.unlocked) {
            ResManager.setSprite(this.selectButton!.node, GameAssetPathUtils.ui("common",
                selected ? "button_btn-orange-4" : "button_btn-green-3"), current);
        }
    }

    /** 将当前仍可选择的按钮动作交给父窗。 */
    private select(): void {
        this.choose?.();
    }

    /** 在父窗打开实际技能资料。 */
    private showSkill(): void {
        this.inspect?.();
    }
}
