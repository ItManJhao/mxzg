/**
 * 公会战战况行。复用格呈现双方冻结的代表英雄及胜负，点击由路况窗口处理。
 * 正在交战的固定卡也使用同一套布局，避免两处角色或称谓不一致。
 */
import { _decorator, Button, Component, Label, Node, Sprite, SpriteFrame } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import type { GuildWarActiveTeam, GuildWarBattleHero, GuildWarDuel } from "../../../game/protocol/Protocol";
import { HeroIconCellView } from "../../hero/ui/HeroIconCellView";
import { HeroCatalog } from "../../hero/utils/HeroCatalog";

const { ccclass, property } = _decorator;

@ccclass("GuildWarHistoryCell")
export class GuildWarHistoryCell extends Component {
    /** 右上观战卡和虚拟历史行共用的点击区域。 */
    @property(Button) private detailsButton: Button | null = null;
    /** 先绘制败方底色，胜利对局时打开上层浅色卡框。 */
    @property(Node) private winBackground: Node | null = null;
    /** 中间的胜负或当前交战图案。 */
    @property(Sprite) private result: Sprite | null = null;
    /** 固定次序为获胜、战败、对战。 */
    @property([SpriteFrame]) private resultFrames: SpriteFrame[] = [];
    /** 左侧己方角色名、右侧对方角色名。 */
    @property([Label]) private names: Label[] = [];
    /** 与左右角色对应的区服标题或阵营说明。 */
    @property([Label]) private sides: Label[] = [];
    /** 依次绑定己方和对手的代表英雄头像。 */
    @property([HeroIconCellView]) private icons: HeroIconCellView[] = [];

    /** 启用列表前校验颜色、头像和胜负框的静态绑定。 */
    public validateBindings(): void {
        if (!this.detailsButton || !this.winBackground || !this.result || this.resultFrames.length !== 3
            || [this.names, this.sides, this.icons].some(entries => entries.length !== 2)) {
            throw new Error("公会战战况卡片预制体绑定不完整");
        }
        this.icons.forEach(icon => icon.validateBindings());
    }

    /** 绘制己方在左、敌方在右的战报，当前没有可回放对局时关闭点击。 */
    public render(duel: GuildWarDuel | null, guildId: string, captions: readonly [string, string], current = false): void {
        const mine = duel?.attacker.guildId === guildId ? duel.attacker : duel?.defender;
        const theirs = duel?.attacker.guildId === guildId ? duel.defender : duel?.attacker;
        const won = duel?.winnerGuildId === guildId;
        this.detailsButton!.interactable = !!duel?.battleId;
        this.winBackground!.active = current || won;
        this.result!.node.active = true;
        this.result!.spriteFrame = this.resultFrames[current || !duel?.winnerGuildId ? 2 : won ? 0 : 1];
        this.renderSide(mine?.nickname, mine?.heroes[0], 0, captions[0]);
        this.renderSide(theirs?.nickname, theirs?.heroes[0], 1, captions[1]);
    }

    /** 显示双方真实等候队伍，空列留白且没有可点战报。 */
    public renderQueue(own: GuildWarActiveTeam | undefined, opponent: GuildWarActiveTeam | undefined,
        captions: readonly [string, string]): void {
        this.detailsButton!.interactable = false;
        this.winBackground!.active = true;
        this.result!.node.active = false;
        this.renderQueueSide(own, 0, captions[0]);
        this.renderQueueSide(opponent, 1, captions[1]);
    }

    /** 已加载剑光时隐藏旧版的静态 VS 备用图。 */
    public showCurrentSword(ready: boolean): void {
        this.result!.node.active = !ready;
    }

    /** 把服务端待战条目的英雄展示字段交给共用左右画法。 */
    private renderQueueSide(team: GuildWarActiveTeam | undefined, index: number, caption: string): void {
        this.renderSide(team?.nickname, team ? {
            templateId: team.templateId,
            level: team.heroLevel,
            star: team.star,
            portraitIconId: team.portraitIconId,
        } : undefined, index, caption);
    }

    /** 绘制单侧的冻结参战成员，队列空列保持留白。 */
    private renderSide(nickname: string | undefined,
        representative: Pick<GuildWarBattleHero, "templateId" | "level" | "star" | "portraitIconId"> | undefined,
        index: number, caption: string): void {
        this.names[index].string = nickname ?? "";
        this.sides[index].string = nickname === undefined ? "" : caption;
        const icon = this.icons[index];
        const entry = representative ? HeroCatalog.find(representative.templateId) : null;
        icon.node.active = !!entry;
        if (entry && representative) {
            icon.show({
                kind: "catalog",
                name: entry.name,
                showName: false,
                face: GameAssetPathUtils.portrait(representative.portraitIconId) ?? entry.icon,
                elem: entry.elem,
                level: representative.level,
                stars: representative.star,
                locked: false,
                deployed: false,
            });
            icon.button!.enabled = false;
        }
    }
}
