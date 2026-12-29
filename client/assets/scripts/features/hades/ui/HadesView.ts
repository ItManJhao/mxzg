/** 冥域双域入口。页面拥有显示期和播放挂点，离场后仍由战斗会话推进。 */
import { _decorator, Button, Node, UITransform } from "cc";
import { HADES_RULES } from "../../../game/config/HadesRules.generated";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { HadesEvent } from "../utils/HadesEvent";
import { HadesRulesUtils as Rules } from "../utils/HadesRulesUtils";
import { HadesBattlePlayback } from "./HadesBattlePlayback";
import { HadesBossView } from "./HadesBossView";
import { HadesDialog } from "./HadesDialog";
import { HadesInfoView } from "./HadesInfoView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hades",
    prefab: "bundles/module/hades/prefabs/HadesView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("HadesView")
export class HadesView extends HadesDialog<{ backToHome: () => void }> {
    @property(Node) private battleHost!: Node;
    @property(UITransform) private backdrop!: UITransform;
    @property(I18nText) private remaining!: I18nText;
    @property(Button) private rules!: Button;
    @property([Button]) private cards: Button[] = [];
    @property([Button]) private buy: Button[] = [];
    @property([I18nText]) private progress: I18nText[] = [];
    @property([I18nText]) private tickets: I18nText[] = [];
    @property([Node]) private dots: Node[] = [];

    private playback?: HadesBattlePlayback;

    /** 双域按配置取得不同券种，入场优先恢复未确认战报。 */
    public onOpen(): void {
        this.showPanel(() => this.paint(), this.args!.backToHome, ({ width, height }) => {
            const cover = Math.max(width, height / 2);
            this.backdrop.setContentSize(cover, cover * 2);
            this.battleHost.getComponent(UITransform)!.setContentSize(width, height);
        });
        this.cards.forEach((card, index) => {
            this.onClick(card, () => this.openDomain(index + 1));
            this.onClick(this.buy[index], () => this.controller.buyTicket(index + 1));
        });
        this.onClick(this.rules, () => {
            void GlobalUI.instance.openChild(this, HadesInfoView).catch(() => { /* 框架统一反馈。 */ });
        });
        this.playback = new HadesBattlePlayback(this, this.battleHost, domain => this.openDomain(domain),
            this.args!.backToHome);
        this.onEvent(HadesEvent.Challenge, () => this.playback?.resume());
        this.playback.resume();
        this.controller.refresh();
    }

    /** 只卸下当前画面，待确认结果留待再次进入时展示。 */
    public onClose(): void {
        this.playback?.close();
        this.playback = undefined;
    }

    private openDomain(domain: number): void {
        if (this.controller.state) {
            void GlobalUI.instance.openChild(this, HadesBossView, { domain }).catch(() => { /* 框架统一反馈。 */ });
        }
    }

    /** 首次快照前不展示虚构进度，扫荡次数和两个域的提示共用权威状态。 */
    private paint(): void {
        const state = this.controller.state;
        if (state) {
            this.remaining.setKey("hades.remaining", state.maxSweepCount - state.sweepCount, state.maxSweepCount);
        } else {
            this.remaining.setKey("hades.loading");
        }
        this.cards.forEach((_, index) => {
            const domain = index + 1;
            const total = HADES_RULES.floors.filter(row => row.domain === domain).length;
            this.dots[index].active = this.controller.domainDot(domain);
            this.progress[index].setKey(state ? "hades.progress" : "hades.loading", this.controller.passFloor(domain), total);
            this.tickets[index].setKey("hades.value", this.controller.quantity(Rules.floor(domain, 1).cost.itemId));
        });
    }
}
