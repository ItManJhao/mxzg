/**
 * 世界首领的掠夺候选及攻防战报行。
 * 复用时更新文字、候选阵容和单个动作，关窗销毁后释放回调。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { LocalizedNumberUtils } from "../../common/utils/LocalizedNumberUtils";
import { _decorator, Button, Component, Label, Sprite, SpriteFrame } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import type { GuildWorldBossHistoryEntry, GuildWorldBossOpponent } from "../../../game/protocol/Protocol";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { RolePortraitUtils } from "../../account/utils/RolePortraitUtils";

const { ccclass, property } = _decorator;

@ccclass("GuildWorldBossDetailsCell")
export class GuildWorldBossDetailsCell extends Component {
    /** 掠夺候选的当前名次。 */
    @property(Label) private rankLabel: Label | null = null;
    /** 攻防战报中对手的角色头像。 */
    @property(Sprite) private portrait: Sprite | null = null;
    /** 战报头像按记录保留对手的头像框。 */
    @property(Sprite) private portraitFrame: Sprite | null = null;
    /** 战报中的冻结等级，未记录时隐藏标牌。 */
    @property(Label) private portraitLevel: Label | null = null;
    /** 对手所属区服和角色名。 */
    @property(Label) private nameLabel: Label | null = null;
    /** 公会名及积分或战斗日期。 */
    @property(Label) private infoLabel: Label | null = null;
    /** 对手战力或记录中的胜负与积分变化。 */
    @property(Label) private resultLabel: Label | null = null;
    /** 按站位显示对方参与世界首领的冻结英雄。 */
    @property([Sprite]) private heroIcons: Sprite[] = [];
    /** 选择掠夺目标的紫色按钮。 */
    @property(Button) private actionButton: Button | null = null;
    /** 战报模式使用原版回放图标。 */
    @property(Button) private reportButton: Button | null = null;
    /** 战报的掠夺成功、掠夺失败、防守成功与防守失败图章。 */
    @property([SpriteFrame]) private resultFrames: SpriteFrame[] = [];
    /** 在战报记录右列上方显示战果。 */
    @property(Sprite) private resultBadge: Sprite | null = null;
    /** 记录的发生时间和积分变化单独成列。 */
    @property(Label) private historyDetails: Label | null = null;
    /** 当前行最后一次绑定的唯一操作。 */
    private action: (() => void) | null = null;

    private readonly stops: (() => void)[] = [];

    /** 只绑定一次掠夺和回放入口，数据刷新只替换当前行回调。 */
    protected onLoad(): void {
        for (const button of [this.actionButton, this.reportButton]) {
            this.stops.push(UIButton.bind(button!.node, () => this.performAction()));
        }
    }

    /** 解除复用窗口动作，阻止销毁过程中的页面引用泄漏。 */
    protected onDestroy(): void {
        for (const stop of this.stops?.splice(0) ?? []) {
            stop();
        }
        this.action = null;
    }

    /** 显示候选、权威积分和冻结阵容。 */
    public paintOpponent(row: GuildWorldBossOpponent, action: () => void): void {
        this.action = action;
        this.setHistoryStyle(false);
        this.rankLabel!.node.parent!.active = true;
        this.rankLabel!.string = row.rank ? String(row.rank) : "—";
        this.nameLabel!.string = "[" + row.serverId + "] " + row.name;
        this.infoLabel!.string = row.guildName + "　" + GlobalI18n.instance.t("guild.points", LocalizedNumberUtils.formatCompact(row.points));
        this.resultLabel!.string = row.power === undefined ? "" : GlobalI18n.instance.t("guild.bossPower", LocalizedNumberUtils.formatCompact(row.power));
        const heroes = [...row.lineup].sort((a, b) => a.position - b.position);
        this.heroIcons.forEach((icon, index) => {
            const hero = heroes[index];
            icon.node.active = !!hero;
            if (hero) {
                GlobalRes.setSprite(icon.node, GameAssetPathUtils.head(hero.templateId) ?? "hero/ui/head-icon_0");
            }
        });
    }

    /** 左列显示冻结对手资料，右列显示战果、时间、积分变化及回放。 */
    public paintHistory(row: GuildWorldBossHistoryEntry, action: () => void): void {
        this.action = action;
        this.setHistoryStyle(true);
        this.rankLabel!.node.parent!.active = false;
        const levelBadge = this.portraitLevel!;
        levelBadge.node.parent!.active = !!row.level;
        levelBadge.string = row.level ? String(row.level) : "";
        this.nameLabel!.string = row.opponentName;
        this.infoLabel!.string = row.serverId ? "[" + row.serverId + "]" : "";
        this.resultLabel!.string = row.power === undefined ? "" : GlobalI18n.instance.t("guild.bossPower", LocalizedNumberUtils.formatCompact(row.power));
        const time = new Intl.DateTimeFormat(GlobalI18n.instance.locale || "zh-Hans", {
            timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
        }).format(new Date(row.foughtAtSeconds * 1000));
        const change = row.pointsDelta === 0 ? GlobalI18n.instance.t("guild.pointsUnchanged") : GlobalI18n.instance.t("guild.points", (row.pointsDelta > 0 ? "+" : "") + LocalizedNumberUtils.formatCompact(row.pointsDelta));
        this.historyDetails!.string = time + "\n" + change;
        this.resultBadge!.spriteFrame = this.resultFrames[(row.madeAttack ? 0 : 2) + (row.won ? 0 : 1)] ?? null;
        RolePortraitUtils.paint(this.portrait!.node, this.portraitFrame!.node, row.avatarId, row.frameId);
        this.heroIcons.forEach(icon => { icon.node.active = false; });
    }

    /** 在复用行中切换候选和战报的原版图标，防止上一行内容残留。 */
    private setHistoryStyle(history: boolean): void {
        this.portrait!.node.parent!.active = history;
        this.actionButton!.node.active = !history;
        this.reportButton!.node.active = history;
        this.resultBadge!.node.active = history;
        this.historyDetails!.node.active = history;
    }

    /** 交回窗口处理当前仍在显示的行。 */
    private performAction(): void {
        this.action?.();
    }
}
