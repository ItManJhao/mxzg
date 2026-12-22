/**
 * 聊天频道共用的复用消息行。公开、私聊的不同宽度以及系统提示底板由 Prefab 控制。
 * 页面传入安全正文或分享摘要及测量结果，格子换绑时清除旧图和失效的异步结果。
 */
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { ChatEvent } from "../utils/ChatEvent";
import { ChatShareUtils } from "../utils/ChatShareUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import type { ChatMessageLine } from "../data/ChatViewData";
import { _decorator, Component, Label, Node, RichText, SpriteAtlas, UITransform } from "cc";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import type { ChatMessage, ChatShareCard } from "../data/ChatData";

const { ccclass, property } = _decorator;
/** 原表情图集的第一组共 24 个图标。 */
const LEGACY_EMOJI_TOKEN = /#([1-9]|1[0-9]|2[0-4])#/g;

@ccclass("ChatWorldCell")
export class ChatWorldCell extends Component {
    /** 仅公开列表带有整块可点的分享卡片，私聊仍复用原来的文本行。 */
    public static readonly OPEN_SHARE = "chat-open-share";
    @property(Node) private shareCard: Node | null = null;
    @property(Node) private videoSummary: Node | null = null;
    @property(Label) private videoTitle: Label | null = null;
    @property(Label) private attacker: Label | null = null;
    @property(Label) private defender: Label | null = null;
    @property(Label) private verdict: Label | null = null;
    @property(Node) private heroSummary: Node | null = null;
    @property(Node) private heroFace: Node | null = null;
    @property(Label) private heroName: Label | null = null;
    @property(Label) private heroLevel: Label | null = null;
    @property(Label) private heroPower: Label | null = null;
    @property(Label) private actionLabel: Label | null = null;
    private bound?: ChatMessageLine;
    private visible?: () => boolean;
    private stopShare?: () => void;

    /** 左右气泡及系统公告由预制体的显示状态选择。 */
    @property(UIStateSwitch) private messageState!: UIStateSwitch;
    /** 由统一角色画像入口挂载头像，顺序是对方、本人。 */
    @property([Node]) private faces: Node[] = [];
    /** 与头像同序的角色边框。 */
    @property([Node]) private borders: Node[] = [];
    /** 发送者名称，左右各一份，按当前行方向显示。 */
    @property([Label]) private headers: Label[] = [];
    /** 气泡九宫图的真实大小随这一条消息宽高变化。 */
    @property([UITransform]) private balloons: UITransform[] = [];
    /** 与左右气泡同序的安全正文。 */
    @property([RichText]) private bodies: RichText[] = [];
    /** 公告行九宫背景，绑定正文测量后的行高。 */
    @property(UITransform) private noticeFrame: UITransform | null = null;
    /** 系统标签旁的公告正文。 */
    @property(RichText) private noticeBody: RichText | null = null;

    /** 转义玩家输入，仅将固定数字表情码变成预制图集标签。 */
    public static messageText(text: string): string {
        return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(LEGACY_EMOJI_TOKEN, (_token: string, index: string) => `<img src="emoji${index}" width=25 height=25/>`);
    }

    /** 整块卡片可点，点击时取虚拟列表此刻绑定的消息。 */
    protected onLoad(): void {
        if (this.shareCard) {
            this.stopShare = UIButton.bind(this.shareCard, () => {
                if (this.bound?.share && this.node.activeInHierarchy) {
                    this.node.parent?.emit(ChatWorldCell.OPEN_SHARE, this.bound);
                }
            });
        }
    }

    /** 虚拟列表先换绑后激活，补上刚进入显示期的卡片。 */
    protected onEnable(): void {
        this.refreshShare();
    }

    /** 绑定当前消息。列表可能在节点激活前换绑，所以气泡使用已计算的宽高。 */
    public paint(line: ChatMessageLine, emojiAtlas: SpriteAtlas, visible?: () => boolean): void {
        const { message, own, notice, share } = line;
        if (this.bound?.share?.shareType === "HERO" && this.bound.share !== share) {
            GlobalRes.setSprite(this.heroFace, null);
        }
        this.bound = line;
        this.visible = visible;
        if (this.shareCard) {
            this.shareCard.active = !!share;
        }
        this.messageState.setState(notice ? "notice" : own ? "outgoing" : "incoming");
        if (notice && this.noticeBody && this.noticeFrame) {
            this.clearPortraits(0);
            this.clearPortraits(1);
            this.noticeFrame.setContentSize(this.noticeFrame.width, line.height - 4);
            this.paintText(this.noticeBody, line, emojiAtlas);
            return;
        }
        const side = own ? 1 : 0;
        this.clearPortraits(1 - side);
        RolePortraitUtils.paint(this.faces[side], this.borders[side], message.avatarId, message.borderId);
        this.headers[side].string = this.senderLabel(message);
        this.balloons[side].setContentSize(Math.max(63, line.width + 32), line.height - 37);
        this.bodies[side].node.active = !share;
        if (share) {
            this.paintShare(share);
        } else {
            this.paintText(this.bodies[side], line, emojiAtlas);
        }
    }

    /** 仅进入绘制范围的录像卡请求胜负。迟到的头像和胜负不能更新另一条消息。 */
    private paintShare(share: ChatShareCard): void {
        const i18n = GlobalI18n.instance;
        this.heroSummary!.active = share.shareType === "HERO";
        this.videoSummary!.active = share.shareType === "VIDEO";
        if (share.shareType === "HERO") {
            const template = ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType, share.templateId);
            GlobalRes.setSprite(this.heroFace, GameAssetPathUtils.hero(template?.item_id ?? 0),
                () => this.isValid && this.bound?.share === share);
            this.heroName!.string = ChatShareUtils.caption(share);
            this.heroLevel!.string = i18n.t("chat.shareHeroLevel", share.star, share.level);
            this.heroPower!.string = i18n.t("chat.shareHeroPower", share.power);
            this.actionLabel!.string = i18n.t("chat.shareInspect");
            return;
        }
        this.videoTitle!.string = ChatShareUtils.caption(share);
        this.attacker!.string = i18n.t("chat.shareAttack", share.attacker.name);
        this.defender!.string = i18n.t("chat.shareDefense", share.defender.name);
        this.actionLabel!.string = i18n.t("chat.shareWatch");
        this.verdict!.string = "";
        this.refreshShare();
    }

    /** 入队、实际补读和回显均要匹配原消息，缓冲行、已复用或已关窗的格子均不再读取。 */
    public refreshShare(): void {
        const line = this.bound;
        if (line?.share?.shareType !== "VIDEO" || this.verdict!.string) {
            return;
        }
        const active = () => this.isValid && this.bound === line && this.shareCard!.activeInHierarchy
            && (this.visible?.() ?? true);
        if (!active()) {
            return;
        }
        GlobalEvent.instance.emit(ChatEvent.ShareVerdict, {
            shareId: line.share.shareId,
            active,
            show: won => {
                if (active()) {
                    this.verdict!.string = ChatShareUtils.verdict(won);
                }
            },
        });
    }

    /** 跨服与全服标题保留区服前缀，公告行使用固定的系统名称。 */
    private senderLabel(message: ChatMessage): string {
        if (!message.roleId) {
            return GlobalI18n.instance.t("chat.senderSystem");
        }
        const server = message.serverId;
        if (server && (message.channel === "cross" || message.channel === "global")) {
            const tag = /^\d+$/.test(server) ? `S${server}` : server;
            return `[${tag}] ${message.name}`;
        }
        return message.name;
    }

    /** 复用行重设断行宽度，文字靠近气泡尖端一侧排版。 */
    private paintText(body: RichText, line: ChatMessageLine, emojiAtlas: SpriteAtlas): void {
        if (body.imageAtlas !== emojiAtlas) {
            body.imageAtlas = emojiAtlas;
        }
        body.maxWidth = line.width;
        body.string = line.text;
    }

    /** 隐藏的一侧释放原头像和框，避免复用时保留其他行的图。 */
    private clearPortraits(side: number): void {
        GlobalRes.setSprite(this.faces[side], null);
        GlobalRes.setSprite(this.borders[side], null);
    }

    /** 虚拟格销毁时交还头像和边框的资源持有。 */
    protected onDestroy(): void {
        this.bound = undefined;
        this.visible = undefined;
        this.stopShare?.();
        GlobalRes.setSprite(this.heroFace, null);
        this.clearPortraits(0);
        this.clearPortraits(1);
    }
}
