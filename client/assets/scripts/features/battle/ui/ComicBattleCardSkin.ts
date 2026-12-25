/** 漫画单卡的静态图集绑定。由 ComicBattleCardSlot 选皮，斜切只翻转底图与边框。 */
import { _decorator, Color, Component, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import type { BattleReplayUnitData } from "../data/BattleUtilityData";
import type { ComicBattleSlotData } from "../data/ComicBattleSlotData";
import { BattlePresentationUtils } from "../utils/BattlePresentationUtils";

const { ccclass, property } = _decorator;

@ccclass("ComicBattleCardSkin")
export class ComicBattleCardSkin extends Component {
    /** 八款边框缩放后，上下沿的不透明带约在距中心 117–122 像素处。破框层也沿同一底线裁切。 */
    public static readonly CLIP_HALF_HEIGHT = 119;

    /** 常规顺序为边格底、边格框、中格底、中格框。金框为边格框、角花、中格框、角花。 */
    @property([SpriteFrame]) allies: SpriteFrame[] = [];
    @property([SpriteFrame]) enemies: SpriteFrame[] = [];
    @property([SpriteFrame]) gold: SpriteFrame[] = [];
    /** 怪物依次为底、框、宝石、标识底纹、角魔徽章。精英另带紫电与卷纹。 */
    @property([SpriteFrame]) boss: SpriteFrame[] = [];
    @property([SpriteFrame]) elite: SpriteFrame[] = [];
    /** 火水木光暗、普通怪。血条依次为绿槽、绿芯、红槽、红芯。 */
    @property([SpriteFrame]) elements: SpriteFrame[] = [];
    @property([SpriteFrame]) health: SpriteFrame[] = [];
    @property([SpriteFrame]) strips: SpriteFrame[] = [];
    @property([SpriteFrame]) status: SpriteFrame[] = [];

    /** 外框和 HUD 仍以原始 226×248 格为准，横坐标从左上起顺时针排列。 */
    private corners: number[] = [];

    /** 单位入场或助战换人时执行一次，图层布局不随立绘动作更新。 */
    public paint(cell: ComicBattleSlotData<BattleReplayUnitData>, pvp: boolean, boss: boolean, elite: boolean): void {
        const unit = cell.unit!;
        const template = ProjectConfigStore.instance.getConfig(GlobalConfig.HeroType, unit.templateId);
        const enemy = unit.faction === 2;
        const monster = enemy && !pvp;
        const special = monster && (boss || elite);
        const ornament = boss ? this.boss : this.elite;
        // 当前源表只有初始星级，用最高初始星级显示双金框，不随养成星级变化。
        const golden = !monster && template?.star === 5;
        const center = cell.x === 0;
        const down = cell.row === "Row_1" || cell.row === "Row_3";
        const right = cell.x > 0;
        const top = down ? 125 : 101;
        const bottom = down ? 101 : 125;
        this.corners = center ? [-top, top, bottom, -bottom]
            : right ? [-bottom, 113, 113, -top] : [-113, bottom, top, -113];
        const body = this.node.getChildByName("Living_Card")!;
        const group = body.getChildByName("Slot_Mask_Group")!;
        const border = body.getChildByName("Slot_Frame_Layer")!;
        const base = monster ? this.enemies : this.allies;
        const offset = center ? 2 : 0;
        // 草稿只给了中格首领、边格精英。换列时放宽底纹后用真实梯形裁切，
        // 外侧改用同斜率的双金框着色，保留正向宝石、雷电与标识。
        const adapt = special && center !== boss;
        const original = special && !adapt;
        const frame = original ? ornament[1] : golden || adapt ? this.gold[offset] : base[offset + 1];
        const trim = original && !boss ? ornament[6] : golden || adapt ? this.gold[offset + 1] : null;
        const sx = right ? -1 : 1;
        const sy = down ? -1 : 1;
        const baseSign = (monster === center ? 1 : -1) * sy;
        const frameSign = golden || adapt ? (center ? 1 : -1) * sy : baseSign;
        const image = (node: Node, art: SpriteFrame | null, sign: number) => {
            node.active = !!art;
            node.getComponent(Sprite)!.spriteFrame = art;
            node.getComponent(UITransform)!.setContentSize(center ? 252 : 240, original ? 256 : 250);
            node.setScale(original && !boss ? -sx : sx, sign, 1);
            node.setPosition(center ? 0 : 6 * sx, original ? 3 * sign : 0, 0);
        };
        const background = group.getChildByName("Card_BG")!;
        image(background, special ? ornament[0] : base[offset], special ? -sy : baseSign);
        if (adapt) {
            background.getComponent(UITransform)!.setContentSize(340, 282);
            background.setPosition(0, 0, 0);
        }
        const rim = border.getChildByName("Frame")!;
        image(rim, frame, original ? -sy : frameSign);
        rim.getComponent(Sprite)!.color = adapt ? (boss ? new Color(255, 142, 77) : new Color(231, 152, 255))
            : new Color(255, 255, 255);
        image(border.getChildByName("Trim")!, trim, original ? -sy : frameSign);
        const lightning = group.getChildByName("Lightning")!;
        lightning.active = special && !boss;
        const jewel = border.getChildByName("Jewel")!;
        jewel.active = special;
        jewel.getComponent(Sprite)!.spriteFrame = ornament[2];
        // 取各套 PNG 黑边的共同实心区。边格竖边偏移 6px，且斜边宽端与中格相反。
        const clip = center
            ? (down ? [-121, 121, 93, -93] : [-93, 93, 121, -121])
            : (down ? [-108, 90, 120, -108] : [-108, 120, 90, -108]);
        const [a, b, c, d] = clip;
        this.drawPolygon(group, right ? [-b, -a, -d, -c] : clip,
            ComicBattleCardSkin.CLIP_HALF_HEIGHT, new Color(255, 255, 255, 0));
        this.drawEffects(group, golden);
        this.paintHud(body.getChildByName("Bottom_UI_Layer")!, unit, monster, special ? ornament : null, template?.elem);
    }

    /** 以实际下沿左右端点布置底条，窄底仅压缩血条，不缩放圆标和文字。 */
    private paintHud(hud: Node, unit: BattleReplayUnitData, monster: boolean, crest: SpriteFrame[] | null, elem?: number): void {
        const [, , right, left] = this.corners;
        const strip = hud.getChildByName("Status_Bar_BG")!;
        const red = unit.faction === 2 && !monster;
        strip.getComponent(Sprite)!.spriteFrame = this.strips[red ? 1 : 0];
        strip.getComponent(UITransform)!.setContentSize((right - left - 6) * 264 / (red ? 203 : 254), 30);
        strip.setPosition((right + left) / 2, -110, 0);
        const faction = hud.getChildByName("Faction_Icon")!;
        faction.setPosition(left, -124, 0);
        faction.getComponent(Sprite)!.spriteFrame = crest ? crest[4] : this.elements[monster ? 5 : elem! - 1];
        const level = hud.getChildByName("Label_Level")!;
        level.setPosition(left + 76, -110, 0);
        level.getComponent(Label)!.string = BattlePresentationUtils.overheadLevelText(unit.level)!;
        const hp = hud.getChildByName("HP_Bar_Node")!;
        const width = Math.min(108, right - left - 115);
        hp.setPosition(right - 8 - width / 2, -110, 0);
        hp.setScale(width / 108, 1, 1);
        const offset = unit.faction === 2 ? 2 : 0;
        hp.getChildByName("HP_Track")!.getComponent(Sprite)!.spriteFrame = this.health[offset];
        hp.getChildByName("HP_Fill")!.getComponent(Sprite)!.spriteFrame = this.health[offset + 1];
        hud.getChildByName("Buff_Grid_Layout")!.setPosition(right - 8, -92, 0);
        const badge = hud.getChildByName("Badge_Boss_or_Elite")!;
        badge.active = !!crest;
        if (crest) {
            badge.getComponent(Sprite)!.spriteFrame = crest[3];
            const title = badge.getChildByName("Title")!.getComponent(Label)!;
            title.string = crest === this.boss ? "BOSS" : "ELITE";
            title.color = crest === this.boss ? new Color(255, 235, 166) : new Color(255, 233, 255);
        }
    }

    /** 就绪高光、死亡与受击保留外轮廓，不跟随立绘遮罩内缩。 */
    public overlay(node: Node, fill: Color, line?: Color): void {
        this.drawPolygon(node, this.corners, 124, fill, line);
    }

    /** 用同一绕序绘制独立的内遮罩或外轮廓。 */
    private drawPolygon(node: Node, corners: number[], halfHeight: number, fill: Color, line?: Color): void {
        const [a, b, c, d] = corners;
        const pen = node.getComponent(Graphics)!;
        pen.clear();
        pen.fillColor = fill;
        pen.moveTo(a, halfHeight);
        pen.lineTo(b, halfHeight);
        pen.lineTo(c, -halfHeight);
        pen.lineTo(d, -halfHeight);
        pen.close();
        pen.fill();
        if (line) {
            pen.lineWidth = 4;
            pen.strokeColor = line;
            pen.stroke();
        }
    }

    /** 死亡框走外轮廓，金框光点仍由卡内遮罩裁切。 */
    private drawEffects(group: Node, golden: boolean): void {
        this.overlay(this.node.getChildByName("Defeated_Frame")!, new Color(23, 25, 29, 64), new Color(59, 61, 65, 64));
        const motes = group.getChildByName("SSR_Mote_Particles")!;
        motes.active = golden;
        if (golden) {
            const pen = motes.getComponent(Graphics)!;
            pen.clear();
            pen.fillColor = new Color(255, 255, 222, 238);
            for (let i = 0; i < 17; i++) {
                pen.circle((i * 59) % 206 - 103, (i * 109) % 188 - 86, i % 3 === 0 ? 2.2 : 1.2);
            }
            pen.fill();
        }
    }
}
