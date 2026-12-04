/** 公会成员列表的复用格，显示服务端身份、职务和主阵战力，把会长的任免操作交给成员窗。 */
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import type { GuildMemberData } from "../data/GuildModelData";
import { _decorator, Button, Component, Label, Node, Sprite } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";

const { ccclass, property } = _decorator;

@ccclass("GuildMemberCell")
export class GuildMemberCell extends Component {
    /** 头像下方等级底牌中的数字。 */
    @property(Label) private _level: Label | null = null;
    /** 成员的角色昵称。 */
    @property(Label) private _nameLabel: Label | null = null;
    /** 显示本成员是会长、副会长或普通成员。 */
    @property(Label) private _position: Label | null = null;
    /** 已同步的主阵容战力行；字段缺失时隐藏。 */
    @property(Label) private _power: Label | null = null;
    /** 本人所在行的黄色背景，复用到其他成员时清掉。 */
    @property(Node) private _selfHighlight: Node | null = null;
    /** 成员实际头像；旧回包未同步时隐藏。 */
    @property(Node) private _face: Node | null = null;
    /** 成员当前头像框；0 使用默认框。 */
    @property(Node) private _border: Node | null = null;
    /** 现任会长可见的任免入口，按被操作成员职务替换文案。 */
    @property(Button) private _deputyButton: Button | null = null;
    /** 任免按钮内的动作文字。 */
    @property(Label) private _deputyLabel: Label | null = null;
    /** 上一次实际下发头像的组合，换人时清掉旧画面。 */
    private portraitKey = "";
    /** 绑定可操作行的任免回调，变更在途、无权限或回收时清空。 */
    private requestDeputyChange: (() => void) | null = null;

    /** 每个实例只绑定一次任免按钮点击。 */
    private readonly stops: (() => void)[] = [];

    protected onLoad(): void {
        this.stops.push(UIButton.bind(this._deputyButton!.node, this.changeDeputy, this));
    }

    /** 行离开视口后释放旧成员的任免回调。 */
    protected onDisable(): void {
        this.requestDeputyChange = null;
    }

    /** 销毁时释放成员意图，并清理仍存活的按钮节点上的监听。 */
    protected onDestroy(): void {
        this.requestDeputyChange = null;
        for (const stop of this.stops?.splice(0) ?? []) {
            stop();
        }
    }

    /** 绑定真实成员与本人标记，只有会长绑定了任免动作时才显示按钮。 */
    public render(member: GuildMemberData, self: boolean, busy: boolean, changeDeputy: (() => void) | null): void {
        this._level!.string = String(member.level);
        this._nameLabel!.string = member.nickname;
        this._position!.string = GlobalI18n.instance.t("guild.position", GlobalI18n.instance.t(member.leader ? "guild.leader" : member.deputy ? "guild.deputy" : "guild.member"));
        this._power!.node.active = member.power !== undefined;
        this._power!.string = member.power === undefined ? "" : GlobalI18n.instance.t("guild.power", LocalizedNumberUtils.formatCompact(member.power));
        this._selfHighlight!.active = self;
        this.requestDeputyChange = busy ? null : changeDeputy;
        this._deputyButton!.node.active = changeDeputy !== null;
        this._deputyButton!.interactable = !busy;
        this._deputyLabel!.string = member.deputy ? GlobalI18n.instance.t("guild.demote") : GlobalI18n.instance.t("guild.promote");
        const portraitKey = `${member.headId}:${member.borderId}`;
        if (portraitKey !== this.portraitKey) {
            this.portraitKey = portraitKey;
            if (member.headId === undefined) {
                for (const node of [this._face!, this._border!]) {
                    GlobalRes.setSprite(node, null);
                    node.active = false;
                }
            } else {
                this._face!.getComponent(Sprite)!.spriteFrame = null;
                this._border!.getComponent(Sprite)!.spriteFrame = null;
                RolePortraitUtils.paint(this._face, this._border, member.headId, member.borderId);
            }
        }
    }

    /** 将点击交给成员窗打开确认框。 */
    private changeDeputy(): void {
        this.requestDeputyChange?.();
    }
}
