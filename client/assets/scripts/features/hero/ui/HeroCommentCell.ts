/** 英雄评价虚拟行。按最新绑定的评论 ID 投票，复用时同时刷新票数和热评标记。 */
import { _decorator, Button, Component, Label, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { HeroCommentController } from "../HeroCommentController";
import type { HeroCommentEntry } from "../data/HeroCommentData";

const { ccclass, property } = _decorator;

@ccclass("HeroCommentCell")
export class HeroCommentCell extends Component {
    @property(Node) private avatar!: Node;
    @property(Node) private border!: Node;
    @property(Label) private nickname!: Label;
    @property(I18nText) private level!: I18nText;
    @property(Label) private time!: Label;
    @property(Node) private hot!: Node;
    @property(Label) private body!: Label;
    @property(Button) private likeButton!: Button;
    @property(Button) private dislikeButton!: Button;
    @property(Node) private likeMark!: Node;
    @property(Node) private dislikeMark!: Node;
    @property(Label) private likes!: Label;
    @property(Label) private dislikes!: Label;

    private commentId = "";
    private readonly postedTime = new Intl.DateTimeFormat(GlobalI18n.instance.locale || "zh-Hans", {
        timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hour12: false,
    });

    /** 点击监听随格子创建一次，回收换绑时不重复注册。 */
    protected onLoad(): void {
        UIButton.bind(this.likeButton.node, () => HeroCommentController.instance.vote(this.commentId, 1));
        UIButton.bind(this.dislikeButton.node, () => HeroCommentController.instance.vote(this.commentId, 2));
    }

    /** 玩家正文按纯文本换行。发表时间以秒传输，按区服时区显示。 */
    public show(row: HeroCommentEntry): void {
        this.commentId = row.commentId;
        RolePortraitUtils.paint(this.avatar, this.border, row.authorAvatar);
        this.nickname.string = row.authorName;
        this.level.setKey("hero.comment.level", row.authorLevel);
        this.time.string = this.postedTime.format(new Date(row.createdAt * 1000));
        this.hot.active = row.hot;
        this.body.string = row.content;
        this.likes.string = String(row.likes);
        this.dislikes.string = String(row.dislikes);
        this.likeMark.active = row.myVote === 1;
        this.dislikeMark.active = row.myVote === 2;
        this.likeButton.interactable = !row.myVote;
        this.dislikeButton.interactable = !row.myVote;
    }
}
