/** 英雄殿堂的分区和榜签只属于当前页面。名次与领奖进度始终从控制器快照重绘。 */
import { _decorator, Button, Label, Node, Sprite, SpriteFrame, UITransform } from "cc";
import { GameAssetPathUtils } from "../../../game/config/GameAssetPathUtils";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { RulesView } from "../../common/ui/RulesView";
import { HERO_PALACE_TYPES } from "../data/HeroPalaceData";
import { HeroPalaceController } from "../HeroPalaceController";
import { HeroPalaceDisplayUtils as Display } from "../utils/HeroPalaceDisplayUtils";
import { HeroPalaceEvent } from "../utils/HeroPalaceEvent";
import { HeroPalaceRewardView } from "./HeroPalaceRewardView";
import { HeroPalaceSeatSlot } from "./HeroPalaceSeatSlot";
import { HeroPalaceSeatInfoView } from "./HeroPalaceSeatInfoView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-palace",
    prefab: "bundles/module/heropalace/prefabs/HeroPalaceView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("HeroPalaceView")
export class HeroPalaceView extends BaseView {
    @property(UITransform) private panel!: UITransform;
    @property(UITransform) private background!: UITransform;
    @property(Button) private back!: Button;
    @property(Button) private rules!: Button;
    @property(I18nText) private title!: I18nText;
    @property(Button) private left!: Button;
    @property(Button) private right!: Button;
    @property([Button]) private tabs: Button[] = [];
    @property([Node]) private dots: Node[] = [];
    @property(Node) private selected!: Node;
    @property([HeroPalaceSeatSlot]) private seats: HeroPalaceSeatSlot[] = [];
    @property(Button) private rewards!: Button;
    @property(Node) private ticket!: Node;
    @property(Sprite) private sparkle!: Sprite;
    @property([SpriteFrame]) private frames: SpriteFrame[] = [];
    @property(Node) private rewardDot!: Node;
    @property(I18nText) private condition!: I18nText;
    @property(UIButton) private worship!: UIButton;
    @property(I18nText) private action!: I18nText;
    @property(Node) private worshipDot!: Node;
    @property(Label) private gold!: Label;

    private readonly controller = HeroPalaceController.instance;
    private origin?: string;
    private type = 1;

    /** 主城顶底栏留在原宿主，背景按长边铺满，台座与旗签一起适配。 */
    public onBind(): void {
        this.bindPanelScale(this.panel, 1, 0.83, box => {
            const width = Math.max(box.width, box.height / 2);
            this.background.setContentSize(width, width * 2);
        });
        this.onClick(this.back, this.close);
        this.onClick(this.rules, this.openRules);
        this.onClick(this.left, () => this.switchServer(-1));
        this.onClick(this.right, () => this.switchServer(1));
        this.tabs.forEach((button, i) => this.onClick(button, () => this.select(HERO_PALACE_TYPES[i])));
        this.seats.forEach(slot => this.onClick(slot.node, () => {
            if (slot.seat) {
                void GlobalUI.instance.openChild(this, HeroPalaceSeatInfoView, { seat: slot.seat }).catch(() => {});
            }
        }));
        this.onClick(this.rewards, () => {
            if (this.origin) {
                void GlobalUI.instance.openChild(this, HeroPalaceRewardView, {
                    originServerId: this.origin, palaceType: this.type,
                }).catch(() => {});
            }
        });
        this.onClick(this.worship.node, () => {
            if (this.origin) {
                this.controller.worship(this.origin, this.type);
            }
        });
        this.onEvent(HeroPalaceEvent.Updated, this.render);
        this.ownListener(GlobalI18n.instance.subscribe(() => this.render()));
    }

    /** 先显示主城已经读到的榜，再补读最新名次与个人装饰。 */
    public onOpen(): void {
        const system = ProjectConfigStore.instance.getFileByPath("config/system") as {
            rows: { key: string; value: string }[];
        };
        const reward = system.rows.find(row => row.key === "hero_palace_like_reward")!;
        this.gold.string = JSON.parse(reward.value)[0].item_num.toLocaleString("en-US");
        this.origin = undefined;
        this.select(1);
        this.controller.refresh();
        let frame = 0;
        const animate = () => {
            this.sparkle.spriteFrame = this.frames[frame];
            frame = (frame + 1) % this.frames.length;
        };
        this.schedule(animate, 0.12);
        this.ownListener(() => this.unschedule(animate));
    }

    public onClose(): void {
        this.seats.forEach(slot => slot.clear());
    }

    private openRules(): void {
        const i18n = GlobalI18n.instance;
        void GlobalUI.instance.openChild(this, RulesView, {
            title: i18n.t("heroPalace.title"), message: i18n.t("heroPalace.rules"),
        }).catch(() => {});
    }

    /** 分区切换不重置页签，不向其他原服单独发请求。 */
    private switchServer(delta: number): void {
        const servers = this.controller.model.state!.servers;
        const index = servers.findIndex(server => server.originServerId === this.origin);
        this.seats.forEach(slot => slot.clear());
        this.origin = servers[index + delta].originServerId;
        this.render();
    }

    private select(type: number): void {
        if (this.type !== type) {
            this.seats.forEach(slot => slot.clear());
        }
        this.type = type;
        this.selected.setPosition(this.tabs[type - 1].node.position);
        GlobalRes.setSprite(this.background.node, "maps/ui/map-bg-hero-palace-" + type);
        this.render();
    }

    /** 只有本人原区的席位可领券，膜拜次数按榜号在各分区共享。 */
    private render(): void {
        const state = this.controller.model.state;
        if (!state) {
            this.origin = undefined;
            this.left.node.active = this.right.node.active = false;
            this.rewardDot.active = this.worshipDot.active = false;
            this.dots.forEach(dot => dot.active = false);
            this.seats.forEach(slot => slot.show());
            this.worship.setDisabled(true);
            return;
        }
        const server = Display.server(state, this.origin);
        this.origin = server.originServerId;
        const index = state.servers.indexOf(server);
        this.left.node.active = index > 0;
        this.right.node.active = index < state.servers.length - 1;
        this.title.setKey("heroPalace.server", this.origin);
        this.dots.forEach((dot, i) => {
            dot.active = Display.hasDot(state, server, Display.board(server, HERO_PALACE_TYPES[i]));
        });
        const board = Display.board(server, this.type);
        this.seats.forEach((slot, i) => slot.show(board.seats[i]));
        GlobalRes.setSprite(this.ticket, GameAssetPathUtils.item(board.rewards[0].itemId));
        this.rewardDot.active = !!Display.claimRank(state, server, board) && !state.claimedTypes.includes(this.type);
        this.worshipDot.active = Display.canWorship(state, board);
        const done = state.worshippedTypes.includes(this.type);
        this.worship.setDisabled(done || this.controller.busy);
        this.action.setKey(done ? "heroPalace.worshipped" : "heroPalace.worship");
        this.condition.setKey(this.type === 6 ? "heroPalace.collect" : "heroPalace.forge",
            GlobalI18n.instance.t("heroPalace.tab" + this.type));
    }
}
