/** 英雄详情设置打开的本服评价窗。只持有当前草稿，列表、额度及投票结果归控制器。 */
import { _decorator, Button, EditBox, Label, Node, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HeroCommentController } from "../HeroCommentController";
import type { HeroCommentArgs, HeroCommentEntry } from "../data/HeroCommentData";
import { HeroCatalog } from "../utils/HeroCatalog";
import { HeroCommentEvent } from "../utils/HeroCommentEvent";
import { HeroCommentUtils } from "../utils/HeroCommentUtils";
import { HeroCommentCell } from "./HeroCommentCell";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-comment",
    prefab: "bundles/module/hero/prefabs/HeroCommentView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroCommentView")
export class HeroCommentView extends BaseView<HeroCommentArgs> {
    @property(UITransform) private panel!: UITransform;
    @property(Button) private closeButton!: Button;
    @property(Node) private portrait!: Node;
    @property(Label) private heroName!: Label;
    @property(I18nText) private countText!: I18nText;
    @property(Button) private likeButton!: Button;
    @property(I18nText) private likeText!: I18nText;
    @property(Node) private liked!: Node;
    @property(SuperScroll) private comments!: SuperScroll;
    @property(I18nText) private message!: I18nText;
    @property(I18nText) private limitText!: I18nText;
    @property(Node) private composer!: Node;
    @property(EditBox) private input!: EditBox;
    @property(I18nText) private remainingText!: I18nText;
    @property(I18nText) private quotaText!: I18nText;
    @property(Button) private sendButton!: Button;

    private readonly controller = HeroCommentController.instance;
    private templateId = 0;
    private submitted = "";

    /** 读模板头像，绑定显示期事件，确认发表后只清掉对应的旧草稿。 */
    public onOpen({ templateId }: HeroCommentArgs): void {
        this.templateId = templateId;
        const hero = HeroCatalog.find(templateId);
        this.heroName.string = hero?.name ?? GlobalI18n.instance.t("hero.detail.unknownHero");
        GlobalRes.setSprite(this.portrait, hero?.icon ?? null);
        this.bindPanelScale(this.panel, 0.97, 0.94);
        this.onClick(this.closeButton, this.close);
        this.onClick(this.likeButton, () => this.controller.likeHero());
        this.onClick(this.sendButton, this.submit);
        this.bindScroll<HeroCommentEntry>(this.comments, (node, row) => node.getComponent(HeroCommentCell)!.show(row));
        this.onEvent(HeroCommentEvent.Updated, this.refresh);
        this.onEvent(HeroCommentEvent.Posted, id => {
            if (id === templateId) {
                if (this.input.string === this.submitted) {
                    this.input.string = "";
                    this.updateLength();
                }
                GlobalUI.instance.toast(GlobalI18n.instance.t("hero.comment.sent"));
            }
        });
        this.bindEditor();
        this.controller.enter(templateId);
        this.refresh();
    }

    /** 关闭时撤销编辑焦点与模板订阅，正在确认的操作仍由控制器收尾。 */
    public onClose(): void {
        this.controller.leave(this.templateId);
        if (this.input?.isValid) {
            this.input.blur();
        }
        GlobalRes.setSprite(this.portrait, null);
    }

    /** 原生输入框保留超过显示长度的正文，便于玩家收到提示后自行修改。 */
    private bindEditor(): void {
        const field = this.input.node;
        this.input.placeholder = GlobalI18n.instance.t("hero.comment.input");
        field.on(EditBox.EventType.TEXT_CHANGED, this.updateLength, this);
        field.on(EditBox.EventType.EDITING_RETURN, this.submit, this);
        this.ownListener(() => {
            if (field.isValid) {
                field.off(EditBox.EventType.TEXT_CHANGED, this.updateLength, this);
                field.off(EditBox.EventType.EDITING_RETURN, this.submit, this);
            }
        });
        this.updateLength();
    }

    private updateLength(): void {
        const remaining = HeroCommentUtils.MAX_LENGTH - HeroCommentUtils.showLength(this.input.string);
        this.remainingText.setKey("hero.comment.remaining", remaining);
    }

    /** 先结束输入法编辑，协议和重复操作交给控制器。 */
    private submit(): void {
        this.input.blur();
        if (!this.controller.busy) {
            this.submitted = this.input.string;
            this.controller.post(this.submitted);
        }
    }

    /** 按服务端返回顺序绘制。只读角色可以点击点赞查看解锁提示。 */
    private refresh(): void {
        const { state, writable } = this.controller;
        this.composer.active = writable;
        this.limitText.node.active = !!state && !writable;
        this.likeButton.interactable = !!state && !state.heroLiked;
        this.liked.active = !!state?.heroLiked;
        this.likeText.setKey(state?.heroLiked ? "hero.comment.liked" : "hero.comment.like");
        this.message.node.active = !state?.entries.length;
        this.message.setKey(state ? "hero.comment.empty" : "hero.comment.loading");
        this.comments.list.setData(state?.entries ?? []);
        this.countText.node.active = !!state;
        if (state) {
            this.countText.setKey("hero.comment.total", state.heroLikeCount);
            this.quotaText.setKey("hero.comment.quota", state.myPostCount, state.maxPostCount);
        }
    }
}
