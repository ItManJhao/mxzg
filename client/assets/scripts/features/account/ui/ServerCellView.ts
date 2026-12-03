/** 选服列表格子由 SuperContent 复用，显示区域或服务器的名称、状态和按钮可用性。 */
import type { GameServer } from "../data/AccountControllerData";
import { _decorator, Button, Component, Label, Node, UITransform } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
const { ccclass, property } = _decorator;
@ccclass("ServerCellView")
export class ServerCellView extends Component {
    /** 格子选择按钮，关闭区服不可点击。 */
    @property(Button)
    button: Button | null = null;
    /** 区服或区域名称。 */
    @property(Label)
    caption: Label | null = null;
    /** 当前选择的标记。 */
    @property(Node)
    selected: Node | null = null;
    /** 旧角色标记，未接入时隐藏。 */
    @property(Node)
    role: Node | null = null;
    /** 服务器开放状态图片。 */
    @property(Node)
    status: Node | null = null;
    /** 格子内部背景，按两列宽度适配。 */
    @property([Node])
    backgrounds: Node[] = [];

    /** 目录内置分区按稳定编号翻译，自定义分区保留运营下发名称。 */
    public static regionName(server: GameServer): string {
        if (server.regionId === "lan-personal") {
            return GlobalI18n.instance.t("login.server.regionPersonal");
        }
        if (server.regionId === "local") {
            return GlobalI18n.instance.t("login.server.regionLocal");
        }
        return server.regionName;
    }

    /** 为区服名称附上首次检测或维护状态，便于玩家辨认不可进入的原因。 */
    public static displayName(server: GameServer): string {
        if (server.enabled) {
            return server.name;
        }
        const i18n = GlobalI18n.instance;
        const suffix = server.checking ? i18n.t("login.server.detecting")
            : i18n.t("login.server.maintenance");
        return server.name + suffix;
    }

    /** 绘制区域或服务器；区域始终可以切换，检测中或维护的服务器禁用选择按钮。 */
    show(server: GameServer, chosen: boolean, region: boolean): void {
        if (!this.button || !this.caption) {
            throw new Error("ChooseServerCell 未绑定按钮或名称");
        }
        this.button.interactable = region || server.enabled;
        this.caption.string = region ? ServerCellView.regionName(server) : ServerCellView.displayName(server);
        const width = region ? 176 : 360;
        const left = region ? 14 : 65;
        const right = region ? 14 : 15;

        this.caption.node.getComponent(UITransform)?.setContentSize(width - left - right, 56);
        this.caption.node.setPosition(left, 40, 0);
        for (const background of this.backgrounds) {
            background.getComponent(UITransform)?.setContentSize(width, 72);
            background.setPosition(width / 2, 40, 0);
        }
        if (this.selected) {
            this.selected.active = chosen && !region;
            this.selected.setPosition(width - 16, 72, 0);
        }
        if (this.role) {
            this.role.active = false;
        }
        if (this.status) {
            this.status.active = !region;
            if (!region) {
                GlobalRes.setSprite(this.status, ["login/ui/choose-server_spot-" + (server.enabled ? "normal" : "disabled")]);
            }
        }
    }
}
