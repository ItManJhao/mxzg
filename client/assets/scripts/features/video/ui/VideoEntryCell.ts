/** 录像复用行。攻守顺序和胜负来自当场快照，点击只处理当前绑定的条目。 */
import { _decorator, Component, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { VideoController } from "../VideoController";
import type { VideoParticipant, VideoSummary } from "../data/VideoData";
import { VideoDisplayUtils } from "../utils/VideoDisplayUtils";
import { VideoShareChannelView } from "./VideoShareChannelView";

const { ccclass, property } = _decorator;

@ccclass("VideoEntryCell")
export class VideoEntryCell extends Component {
    @property(I18nText) private category!: I18nText;
    @property(I18nText) private time!: I18nText;
    @property([Node]) private faces: Node[] = [];
    @property([Node]) private borders: Node[] = [];
    @property([I18nText]) private names: I18nText[] = [];
    @property([I18nText]) private levels: I18nText[] = [];
    @property([I18nText]) private powers: I18nText[] = [];
    @property([I18nText]) private results: I18nText[] = [];
    @property([Node]) private winners: Node[] = [];
    @property(UIButton) private play!: UIButton;
    @property(UIButton) private favorite!: UIButton;
    @property(I18nText) private action!: I18nText;
    @property(UIButton) private share!: UIButton;

    private row!: VideoSummary;
    private favorites = false;
    private owner!: BaseView;

    /** 每个格子只绑定一次，列表换绑时不叠加旧条目的监听。 */
    protected onLoad(): void {
        this.play.onClick(() => VideoController.instance.playEntry(this.row.entryId!, this.owner));
        this.favorite.onClick(() => {
            if (this.favorites) {
                VideoController.instance.unkeep(this.row.entryId!);
            } else {
                VideoController.instance.keep(this.row);
            }
        });
        this.share.onClick(() => {
            void GlobalUI.instance.openChild(this.owner, VideoShareChannelView,
                { entryId: this.row.entryId! }).catch(() => {});
        });
    }

    /** 同一录像在公共榜和个人记录的条目号不同，已收藏状态以录像号为准。 */
    public show(row: VideoSummary, favorites: boolean, owner: BaseView): void {
        this.row = row;
        this.favorites = favorites;
        this.owner = owner;
        this.category.setKey(VideoDisplayUtils.typeKey(row.videoType));
        this.time.setKey("video.value", VideoDisplayUtils.time(row.createdAtSeconds, GlobalI18n.instance.locale));
        this.participant(0, row.attacker, row.won);
        this.participant(1, row.defender, !row.won);
        const { busy, model } = VideoController.instance;
        this.action.setKey(VideoDisplayUtils.actionKey(favorites, model.isFavorite(row.replayId)));
        this.favorite.setDisabled(busy);
    }

    /** 快照未记录的战力和等级用占位符，不拿当前角色数值回填。 */
    private participant(index: number, role: VideoParticipant, won: boolean): void {
        RolePortraitUtils.paint(this.faces[index], this.borders[index], role.avatarId, role.borderId);
        this.names[index].setKey("video.value", role.name);
        this.levels[index].setKey("video.level", role.level ?? "—");
        this.powers[index].setKey("video.power", role.power == null ? "—" : LocalizedNumberUtils.formatCompact(role.power));
        this.winners[index].active = won;
        this.results[index].setKey(VideoDisplayUtils.resultKey(won));
    }
}
