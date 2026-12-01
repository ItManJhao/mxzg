/**
 * 公会战对局详情。上下两块纸面展示服务端冻结阵容，再经控制器请求对应战报。
 * 回放启动后关闭详情与战况，由战场宿主统一处理相同的真实战报资源。
 */
import { _decorator, Button, Label, Node, Sprite, UITransform, tween, Tween, Vec3 } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { ResManager } from "../../../framework/assets/ResManager";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperContent } from "../../../framework/ui/SuperContent";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildWarBattleHero, GuildWarDuel } from "../../../platform/Protocol";
import { GoddessPresentationUtils } from "../../goddess/utils/GoddessPresentationUtils";
import { GuildWarController } from "../GuildWarController";
import { GuildWarBattleHeroCell } from "./GuildWarBattleHeroCell";

const { ccclass, property } = _decorator;

/** 窗口正在展示的对局以及通用回放宿主。 */
export interface GuildWarBattleInfoArgs {
    /** 战况页选择的冻结对局。 */
    readonly duel: GuildWarDuel;
    /** 用于判断己方固定显示在下半部。 */
    readonly guildId: string;
    /** 将已核验的回放字节交给战场页面。 */
    readonly play: (bytes: Uint8Array) => void;
}

@UIRegistry.view({
    id: "guild-war-battle-info",
    prefab: "bundles/module/guild/prefabs/GuildWarBattleInfoView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildWarBattleInfoView")
export class GuildWarBattleInfoView extends BaseView<GuildWarBattleInfoArgs> {
    /** 按原对决窗画幅等比适配的布局挂点。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 预制体中上方敌方、下方己方的两个动画节点。 */
    @property([Node]) private sides: Node[] = [];
    /** 绑定自上而下两方参战成员昵称。 */
    @property([Label]) private names: Label[] = [];
    /** 绑定对应参战队伍的冻结战力。 */
    @property([Label]) private powers: Label[] = [];
    /** 两方英雄列表，上下各一条横向只读列表。 */
    @property([SuperScroll]) private lineups: SuperScroll[] = [];
    /** 上下双方实战的冻结女神头像，未配置女神时隐藏。 */
    @property([Sprite]) private goddessPortraits: Sprite[] = [];
    /** 双方开战时各自冻结的女神等级。 */
    @property([Label]) private goddessLevels: Label[] = [];
    /** 原版 VS 下方的旋转法阵。 */
    @property(Node) private magic: Node | null = null;
    /** 中间原版 VS 标志，在双方站定后显示。 */
    @property(Sprite) private versus: Sprite | null = null;
    /** 右上角播放已确认的对局战报。 */
    @property(Button) private replayButton: Button | null = null;
    /** 点回放或关闭后清除，避免迟到响应重新打开战报。 */
    private opened = false;

    /** 根据当前公会确定上下双方，绑定真实参战阵容、女神和回放。 */
    public onOpen(args?: GuildWarBattleInfoArgs): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.magic || !this.versus || !this.replayButton
            || [this.sides, this.names, this.powers, this.lineups, this.goddessPortraits, this.goddessLevels]
                .some(entries => entries.length !== 2)) {
            throw new Error("公会战对局详情预制体或数据缺失");
        }
        this.opened = true;
        const attackerOwn = args.duel.attacker.guildId === args.guildId;
        const sides = attackerOwn ? [args.duel.defender, args.duel.attacker] : [args.duel.attacker, args.duel.defender];
        this.lineups.forEach((scroll, index) => {
            scroll.validateBindings();
            const side = sides[index];
            this.names[index].string = side.nickname;
            this.powers[index].string = String(side.power);
            const goddess = side.goddess;
            this.goddessPortraits[index].node.active = this.goddessLevels[index].node.active = !!goddess;
            if (goddess) {
                this.goddessLevels[index].string = `Lv.${goddess.level}`;
                const skin = GoddessPresentationUtils.skinType(goddess.type, goddess.skin);
                ResManager.setSprite(this.goddessPortraits[index].node, GameAssetPathUtils.portrait(skin),
                    () => this.opened && this.args?.duel === args.duel);
            }
            const listNode = scroll.list.node;
            listNode.on(SuperContent.RENDER_ITEM, this.renderHero, this);
            this.ownListener(() => {
                if (listNode.isValid) {
                    listNode.off(SuperContent.RENDER_ITEM, this.renderHero, this);
                }
            });
            scroll.list.setData(side.heroes);
            scroll.toStart();
        });
        const button = this.replayButton.node;
        button.on(Button.EventType.CLICK, this.requestReplay, this);
        this.ownListener(() => {
            if (button.isValid) {
                button.off(Button.EventType.CLICK, this.requestReplay, this);
            }
        });
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.fit();
        this.animateSides();
    }

    /** 立即结束详情页的布局动画和请求交付。 */
    public onClose(): void {
        this.opened = false;
        for (const node of [...this.sides, this.magic]) {
            if (node?.isValid) {
                Tween.stopAllByTarget(node);
            }
        }
    }

    /** 细节窗在横竖向使用同一缩放，保留原上下阵容留白。 */
    private fit(): void {
        const visible = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.panel!;
        const scale = Math.min(1, visible.width * 0.97 / panel.width, visible.height * 0.84 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 双方从内向外推出并略微回弹，居中的 VS 首帧即以预制尺寸显示。 */
    private animateSides(): void {
        this.sides.forEach((node, index) => {
            const settled = node.position.clone();
            const direction = index === 0 ? 1 : -1;
            node.setPosition(settled.x, settled.y - direction * 90, settled.z);
            tween(node)
                .to(0.20, { position: new Vec3(settled.x, settled.y + direction * 36, settled.z) })
                .to(0.15, { position: settled })
                .start();
        });
        const magic = this.magic!;
        tween(magic).by(10, { angle: 360 }).repeatForever().start();
    }

    /** 使用冻结外观、等级和开场存活状态绘制英雄。 */
    private renderHero(node: Node, hero: GuildWarBattleHero): void {
        node.getComponent(GuildWarBattleHeroCell)!.render(hero);
    }

    /** 同一请求等待时禁用回放，失败可重试，成功交给地图上的战场宿主。 */
    private requestReplay(): void {
        const args = this.args;
        if (!args || !this.replayButton!.interactable || !this.opened) {
            return;
        }
        this.replayButton!.interactable = false;
        GuildWarController.instance.readReplay(args.duel.battleId, bytes => {
            if (this.opened) {
                this.replayButton!.interactable = true;
                if (bytes) {
                    args.play(bytes);
                }
            }
        });
    }
}
