/**
 * 角色资料的系统设置窗口：展示当前区服，修改设备音频开关并转交既有账号切换操作。
 * 由角色资料打开，使用同一模态宿主。音频归 AudioPreferences，退出归账号层。
 */
import type { RoleSettingsOpenArgs } from "../data/AccountViewData";
import { _decorator, Button, Label, Node } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GameLocalizedLabels } from "../../../game/config/GameLocalizedLabels";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { LanguagePickerView } from "./LanguagePickerView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "role-settings",
    prefab: "bundles/module/role/prefabs/RoleSettingsView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("RoleSettingsView")
export class RoleSettingsView extends BaseView<RoleSettingsOpenArgs> {
    /** 显示当前角色所在的区服。 */
    @property(Label) serverName: Label | null = null;
    /** 关闭设置，回到角色资料页。 */
    @property(Button) closeButton: Button | null = null;
    @property(Label) audioTitle: Label | null = null;
    @property(Label) noticeLabel: Label | null = null;
    @property(Label) redeemCodeLabel: Label | null = null;
    /** 背景音乐复选框的输入区。 */
    @property(Button) musicButton: Button | null = null;
    /** 背景音乐开启时显示的勾选图。 */
    @property(Node) musicCheck: Node | null = null;
    /** 音效复选框的输入区。 */
    @property(Button) effectsButton: Button | null = null;
    /** 音效开启时显示的勾选图。 */
    @property(Node) effectsCheck: Node | null = null;
    /** 显式退出当前账号，返回登录。 */
    @property(Button) logoutButton: Button | null = null;
    /** 打开与登录页同一个本机语种选择窗。 */
    @property(Button) languageButton: Button | null = null;
    @property(Label) languageLabel: Label | null = null;

    /** 首次挂载注册控件，页面关闭时 BaseView 统一解除。 */
    public onCreate(): void {
        this.bindRequiredButton(this.closeButton, () => this.close());
        this.bindRequiredButton(this.musicButton, () => {
            AudioPreferences.setMusicEnabled(!AudioPreferences.musicEnabled);
            this.paintAudio();
        });
        this.bindRequiredButton(this.effectsButton, () => {
            AudioPreferences.setEffectsEnabled(!AudioPreferences.effectsEnabled);
            this.paintAudio();
        });
        this.bindRequiredButton(this.logoutButton, () => this.logout());
        if (this.languageButton) {
            this.onClick(this.languageButton, () => {
                const change = this.args?.changeLanguage;
                if (change) {
                    LanguagePickerView.openFor(this, change);
                }
            });
        }
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node,
            () => ViewportLayoutUtils.fitVisibleRoot(this.node)));
    }

    /** 展示本次真实区服资料，复选框以当前设备设置为准。 */
    public onOpen(args?: RoleSettingsOpenArgs): void {
        if (!args || !this.serverName || !this.musicCheck || !this.effectsCheck) {
            throw new Error("系统设置参数或预制体绑定缺失");
        }
        this.serverName.string = args.serverName;
        const panel = this.node.getChildByName("SettingsPanel");
        GameLocalizedLabels.paint(panel?.getChildByName("Title")?.getComponent(Label), "settings.title");
        GameLocalizedLabels.paint(this.audioTitle, "settings.audio");
        GameLocalizedLabels.paint(this.noticeLabel, "92");
        GameLocalizedLabels.paint(this.redeemCodeLabel, "93");
        GameLocalizedLabels.paint(panel?.getChildByName("ServerTitle")?.getComponent(Label), "settings.server");
        GameLocalizedLabels.caption(this.musicButton, "settings.music");
        GameLocalizedLabels.caption(this.effectsButton, "settings.effects");
        GameLocalizedLabels.caption(this.logoutButton, "login.account.logout", "LogoutTitle");
        GameLocalizedLabels.paint(this.languageLabel, "ui.language");
        GameLocalizedLabels.font(this.serverName);
        this.paintAudio();
    }

    /** 清除本次账号操作入口，由 BaseView 释放控件监听。 */
    public onClose(): void {
        this.args = undefined;
    }

    /** 点击只在该窗口生命周期内生效。 */
    private bindRequiredButton(button: Button | null, action: () => void): void {
        if (!button) {
            throw new Error("系统设置按钮未绑定");
        }
        this.onClick(button, action);
    }

    /** 更新音乐、音效各自的勾选状态。 */
    private paintAudio(): void {
        this.musicCheck!.active = AudioPreferences.musicEnabled;
        this.effectsCheck!.active = AudioPreferences.effectsEnabled;
    }

    /** 关闭窗口并转交一次退出操作，重复点击不再次调用账号层。 */
    private logout(): void {
        const action = this.args?.logout;
        if (action) {
            this.args = undefined;
            this.close();
            action();
        }
    }
}
