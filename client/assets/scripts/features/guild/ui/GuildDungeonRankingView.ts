/**
 * 公会副本的伤害详情与排名奖励窗口。
 * 伤害排行由副本控制器刷新，排名奖励直接读取当前服务端首领奖表。
 */
import { _decorator, Button, Label, Node, Sprite, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../config/GameAssetPathUtils";
import { EventDispatcher } from "../../../framework/EventDispatcher";
import { ResManager } from "../../../framework/assets/ResManager";
import { BaseView } from "../../../framework/ui/BaseView";
import { SuperScroll } from "../../../framework/ui/SuperScroll";
import { UILayer } from "../../../framework/ui/UILayer";
import { UIManager } from "../../../framework/ui/UIManager";
import { UIRegistry } from "../../../framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../framework/ui/ViewportLayoutUtils";
import type { GuildDungeonReward } from "../../../platform/Protocol";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GuildDungeonController } from "../GuildDungeonController";
import { GuildDungeonModel } from "../GuildDungeonModel";
import { GuildDungeonRankingCell } from "./GuildDungeonRankingCell";

const { ccclass, property } = _decorator;

/** 决定展示权威伤害资料或当前首领奖励，而不是切换公会。 */
export type GuildDungeonRankingMode = "damage" | "rewards";

@UIRegistry.view({
    id: "guild-dungeon-ranking",
    prefab: "bundles/module/guild/prefabs/GuildDungeonRankingView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("GuildDungeonRankingView")
export class GuildDungeonRankingView extends BaseView<{ mode: GuildDungeonRankingMode }> {
    /** 按固定比例适配竖屏的伤害榜主体。 */
    @property(UITransform) private panel: UITransform | null = null;
    /** 奖励页使用更短的独立窗口主体。 */
    @property(UITransform) private rewardPanel: UITransform | null = null;
    /** 关闭伤害排名。 */
    @property(Button) private closeButton: Button | null = null;
    /** 关闭奖励预览。 */
    @property(Button) private rewardCloseButton: Button | null = null;
    /** 服务端榜单前三组，顺序为第一、第二和第三。 */
    @property([Node]) private podiumSlots: Node[] = [];
    /** 领奖台页面的实际角色头像。 */
    @property([Sprite]) private podiumAvatars: Sprite[] = [];
    /** 领奖台页面的实际角色名。 */
    @property([Label]) private podiumNames: Label[] = [];
    /** 当前首领全量伤害排名列表。 */
    @property(SuperScroll) private damage: SuperScroll | null = null;
    /** 当前首领奖励档位列表。 */
    @property(SuperScroll) private rewardTiers: SuperScroll | null = null;
    /** 本人名次固定占一行，榜外仍显示角色资料。 */
    @property(SuperScroll) private own: SuperScroll | null = null;
    /** 在详情窗口保留最近真实战报入口。 */
    @property(Button) private reportButton: Button | null = null;

    /** 准备静态列表和事件，根据窗口用途读取真实排名或展示奖表。 */
    public onOpen(args?: { mode: GuildDungeonRankingMode }): void {
        super.onOpen(args);
        if (!args || !this.panel || !this.rewardPanel || !this.closeButton || !this.rewardCloseButton
            || !this.damage || !this.rewardTiers || !this.own
            || !this.reportButton || [this.podiumSlots, this.podiumAvatars, this.podiumNames].some(rows => rows.length !== 3)) {
            throw new Error("公会副本排名预制体绑定缺失");
        }
        this.bindClick(this.closeButton, () => this.close());
        this.bindClick(this.rewardCloseButton, () => this.close());
        this.bindClick(this.reportButton, () => this.openReport());
        this.ownListener(ViewportLayoutUtils.bindVisibleRefresh(this.node, () => this.fit()));
        this.ownListener(EventDispatcher.instance.on("guild.dungeon.updated", this, this.render));
        for (const list of [this.damage, this.own, this.rewardTiers]) {
            list.validateBindings();
            list.toStart();
        }
        if (args.mode === "damage") {
            GuildDungeonController.instance.setRankingVisible(true);
        }
        this.render();
    }

    /** 关闭后停掉榜单自动刷新并释放复用行。 */
    public onClose(): void {
        if (this.args?.mode === "damage") {
            GuildDungeonController.instance.setRankingVisible(false);
        }
        for (const list of [this.damage, this.own, this.rewardTiers]) {
            if (list?.node.isValid && list.content?.isValid) {
                list.list.clear();
            }
        }
    }

    /** 子窗按预制体设计比例适配有限高宽。 */
    private fit(): void {
        const box = ViewportLayoutUtils.fitVisibleRoot(this.node);
        const panel = this.args?.mode === "damage" ? this.panel! : this.rewardPanel!;
        const scale = Math.min(1, box.width / panel.width, box.height * 0.88 / panel.height);
        panel.node.setScale(scale, scale, 1);
    }

    /** 按钮仅在本窗口存续期间接收点击。 */
    private bindClick(button: Button, click: () => void): void {
        const node = button.node;
        node.on(Button.EventType.CLICK, click);
        this.ownListener(() => {
            if (node.isValid) {
                node.off(Button.EventType.CLICK, click);
            }
        });
    }

    /** 只渲染当前主窗所属首领的数据；普通刷新保留列表位置。 */
    private render(): void {
        const model = GuildDungeonModel.instance;
        const rankMode = this.args?.mode === "damage";
        this.panel!.node.active = rankMode;
        this.rewardPanel!.node.active = !rankMode;
        this.reportButton!.interactable = !GuildDungeonController.instance.busy;
        if (rankMode) {
            this.renderDamage();
            return;
        }
        const tiers = model.state?.rankRewards ?? [];
        this.rewardTiers!.list.setData(tiers, (node, tier) =>
            node.getComponent(GuildDungeonRankingCell)!.paintRewards(tier, reward => this.inspectReward(reward)));
    }

    /** 详情榜按实际记录显示名次，空榜保留奖台和真实个人行。 */
    private renderDamage(): void {
        const rank = GuildDungeonModel.instance.ranking;
        const entries = rank?.entries ?? [];
        for (let index = 0; index < this.podiumSlots.length; index++) {
            const player = entries[index];
            this.podiumSlots[index].active = !!player;
            if (player) {
                this.podiumNames[index].string = player.nickname;
                ResManager.setSprite(this.podiumAvatars[index].node, GameAssetPathUtils.head(player.avatarId) ?? "hero/ui/head-icon_0");
            }
        }
        this.damage!.list.setData(entries,
            (node, row) => node.getComponent(GuildDungeonRankingCell)!.paintMember(row, row.roleId === rank?.personal.roleId));
        this.own!.list.setData(rank ? [rank.personal] : [],
            (node, row) => node.getComponent(GuildDungeonRankingCell)!.paintMember(row, true));
    }

    /** 回放由副本主窗接管，榜单先关闭以释放模态。 */
    private openReport(): void {
        this.close();
        GuildDungeonController.instance.openLastBattle();
    }

    /** 奖励图标使用已有道具资料。 */
    private inspectReward(reward: GuildDungeonReward): void {
        void UIManager.instance.openChild(this, BagInfoView, {
            source: "description", face: BagItemCatalog.face(reward.itemId, reward.quantity),
        }).catch(() => { /* 由 UIManager 处理开窗结果。 */ });
    }
}
