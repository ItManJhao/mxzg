/**
 * 女神布阵选择列表的一行。复用原版技能横幅，按服务器拥有状态显示可选、已选或解锁门槛。
 * 滚动列表复用节点时重设回调，按钮仅把操作交回窗口，不保存阵容或培养状态。
 */
import type { GoddessListEntry } from "../data/GoddessViewData";
import { _decorator, Button, Component, Label, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { I18nSprite } from "../../../kernel/framework/ui/I18nSprite";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GoddessPresentationUtils } from "../utils/GoddessPresentationUtils";

const { ccclass, property } = _decorator;

@ccclass("GoddessSelectCell")
export class GoddessSelectCell extends Component {
    /** 不同女神的原版横幅，异步图片只交付给当前条目。 */
    @property(I18nSprite) private banner: I18nSprite | null = null;
    /** 已出阵行单列穿戴头像，五张原横幅与技能身份仍可区分。 */
    @property(Sprite) private equippedPortrait: Sprite | null = null;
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
    @property(UIStateSwitch) private ownership: UIStateSwitch | null = null;
    private stopSelect?: () => void;
    private stopSkill?: () => void;

    /** 复用节点对应的当前女神编号，换绑时更新用于裁剪迟到图像。 */
    private type = 0;
    /** 本帧还可选择的动作，已选中、锁定或解绑时为空。 */
    private choose: (() => void) | null = null;
    /** 当前行说明入口的动作，解绑时清空。 */
    private inspect: (() => void) | null = null;

    /** 注册静态按钮，复用列表项时按钮监听仍只有一份。 */
    protected onLoad(): void {
        if (!this.banner || !this.equippedPortrait || !this.level || !this.requirement || !this.skillButton
            || !this.selectButton || !this.selectLabel || !this.ownership) {
            throw new Error("女神布阵列表缺少预制体绑定");
        }
        this.stopSelect = UIButton.bind(this.selectButton.node, () => this.choose?.());
        this.stopSkill = UIButton.bind(this.skillButton.node, () => this.inspect?.());
    }

    /** 回收列表节点时释放持有窗口的回调。 */
    protected onDisable(): void {
        this.type = 0;
        this.choose = null;
        this.inspect = null;
    }

    /** 列表整窗关闭时子按钮可能先销毁，只解除仍有效的节点监听。 */
    protected onDestroy(): void {
        this.stopSelect?.();
        this.stopSkill?.();
        this.choose = null;
        this.inspect = null;
    }

    /** 绑定一行女神信息，按钮只处理当前回调，不改写选中草稿。 */
    public render(entry: GoddessListEntry, level: number, selected: boolean,
        choose: () => void, inspect: () => void, fashionId?: number): void {
        this.type = entry.type;
        this.choose = entry.unlocked && !selected ? choose : null;
        this.inspect = inspect;
        const i18n = GlobalI18n.instance;
        this.ownership!.setState(entry.unlocked ? "unlocked" : "locked");
        this.level!.string = i18n.t("goddess.level", level);
        this.requirement!.string = i18n.t("goddess.vipRequirement", entry.requiredVip);
        this.selectLabel!.string = i18n.t(selected ? "goddess.deployed" : "goddess.deploy");
        const current = () => this.isValid && this.type === entry.type;
        const portrait = this.equippedPortrait!.node;
        portrait.active = selected && !!fashionId;
        GlobalRes.setSprite(portrait, portrait.active
            ? GoddessPresentationUtils.portrait(entry.type, entry.skin, fashionId) : null, current);
        const banner = GoddessPresentationUtils.banner(entry.type);
        this.banner!.configure(banner + "-{locale}", banner);
        if (entry.unlocked) {
            GlobalRes.setSprite(this.selectButton!.node, GameAssetPathUtils.sharedControl(
                selected ? "button_btn-orange-4" : "button_btn-green-3"), current);
        }
    }

}
