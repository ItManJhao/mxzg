/** 旧版 SlzmLayer 的副本大厅。读取当前角色等级和统一配置包，展示五条入口和各自的奖励预览。 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { AccountState } from "../../account/data/AccountModelData";
import type { DungeonHallArgs, DungeonHallCardData } from "../data/DungeonViewData";
import { _decorator, Node, SpriteFrame, UITransform } from "cc";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { EntryGateUtils } from "../../../game/config/EntryGateUtils";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { AccountModel } from "../../account/AccountModel";
import { BagInfoView } from "../../bag/ui/BagInfoView";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import { GameRedDotKey } from "../../common/utils/GameRedDotKey";
import { DungeonHallCardView } from "./DungeonHallCardView";

/** 保留旧 SlzmContentLayer 四卡顺序，月神庇护所沿用太古战场的奖励预览。 */
const entries = [
    { gate: "main_mission", game: 1, description: 72231, titleKey: "city.daily" },
    { gate: "main_infinite", game: 2, description: 72119, titleKey: "dungeon.hallDream" },
    { gate: "main_proving_lang", game: 3, description: 72120, titleKey: "city.trial" },
    { gate: "main_chsd", game: 4, description: 54307, titleKey: "city.rainbow" },
    { gate: "main_dungeon", game: 1, description: null, titleKey: "shelter.title" },
] as const;

/** 策划表给大厅提供的产物展示，不代表本次真实结算数量。 */
interface DungeonRewardPreview {
    readonly game_type: number;
    readonly game_id: number;
    readonly reward_show: string;
}

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "dungeon-hall",
    prefab: "bundles/module/dungeon/prefabs/DungeonHallView",
    layer: UILayer.Page,
    cache: false,
    allowMultiple: false,
})
@ccclass("DungeonHallView")
export class DungeonHallView extends BaseView<DungeonHallArgs> {
    /** 预制体内的大厅布局，手机窄屏时按整体比例缩放。 */
    @property(UITransform) private _panel: UITransform | null = null;
    /** 存放入口卡模板和滚动裁剪的列表。 */
    @property(SuperScroll) private _list: SuperScroll | null = null;
    /** 五张可用入口图与最后一张旧版预告横幅。 */
    @property([SpriteFrame]) private _openArts: SpriteFrame[] = [];
    /** 五张对应的锁定入口图。 */
    @property([SpriteFrame]) private _lockedArts: SpriteFrame[] = [];
    /** 上次渲染的角色等级，只用于避免资产变化导致列表重复换绑。 */
    private shownLevel = 0;

    /** 接入服务端角色快照和卡片监听，页面关闭时释放二者。 */
    public onOpen(args?: DungeonHallArgs): void {
        super.onOpen(args);
        const model = args?.account;
        if (!model?.snapshot.role || !this._panel || !this._list
            || this._openArts.length !== entries.length + 1 || this._lockedArts.length !== entries.length) {
            throw new Error("副本大厅缺少角色快照或预制体绑定");
        }
        this.shownLevel = 0;
        this.bindScroll(this._list, this.renderCard, this.selectCard);
        this.bindPanelScale(this._panel!);
        this.ownListener(model.subscribe(state => this.render(state)));
        this.ownListener(GlobalI18n.instance.subscribe(() => {
            this.shownLevel = 0;
            this.render(model.snapshot);
        }));
        this.render(model.snapshot);
    }

    /** 投影入口、等级与奖励预览，日常副本卡汇总各类型资格红点。 */
    private render(state: AccountState): void {
        const level = state.role?.level ?? 0;
        if (!level || level === this.shownLevel) {
            return;
        }
        const config = ProjectConfigStore.instance;
        const { rows } = config.getFileByPath("config/gamerewardshow") as { rows: readonly DungeonRewardPreview[] };
        const lockTemplate = config.requireConfig(GlobalConfig.Language, 47032).value;
        if (!lockTemplate) {
            throw new Error("副本大厅缺少等级开启文案");
        }
        const cards: DungeonHallCardData[] = entries.map((entry, index) => {
            const gate = config.requireConfig(GlobalConfig.OpenCondition, entry.gate);
            const open = EntryGateUtils.isEntryOpen(gate, level, 0);
            const gameType = entry.gate === "main_dungeon" ? 3 : 1;
            const preview = rows.find(row => row.game_type === gameType && row.game_id === entry.game);
            if (!preview?.reward_show) {
                throw new Error(`副本大厅缺少奖励展示配置 ${entry.game}`);
            }
            const rewards = JSON.parse(preview.reward_show) as DungeonHallCardData["rewards"];
            if (rewards.length > 4) {
                throw new Error(`副本大厅奖励展示配置无效 ${entry.game}`);
            }
            return {
                art: (open ? this._openArts : this._lockedArts)[index],
                titleKey: entry.titleKey,
                description: entry.description === null ? GlobalI18n.instance.t("shelter.hallTip")
                    : config.requireConfig(GlobalConfig.Language, entry.description).value ?? "",
                lockText: open ? "" : lockTemplate.replace("%s", String(gate.level)),
                reminderPath: open && entry.gate === "main_mission" ? GameRedDotKey.DAILY_DUNGEON
                    : open && entry.gate === "main_dungeon" ? GameRedDotKey.SHELTER : undefined,
                rewards,
            };
        });
        cards.push({ art: this._openArts[entries.length], description: "", lockText: "", rewards: [] });
        this.shownLevel = level;
        this._list!.list.setData(cards);
    }

    /** 渲染当前滚动范围内的卡片，奖励点击与卡片主体选择分开。 */
    private renderCard(node: Node, card: DungeonHallCardData): void {
        node.getComponent(DungeonHallCardView)!.render(card, (id, quantity) => this.openReward(id, quantity));
    }

    /** 从大厅打开五条已接通的玩法，最后一张预告横幅没有玩法入口。 */
    private selectCard(card: DungeonHallCardData, index: number): void {
        if (index === 0) {
            this.args?.openDailyDungeon();
            return;
        }
        if (index === 1) {
            this.args?.openDreamland();
            return;
        }
        if (index === 2) {
            this.args?.openTrial();
            return;
        }
        if (index === 3) {
            this.args?.openRainbow();
            return;
        }
        if (index === 4) {
            this.args?.openShelter();
        }
    }

    /** 打开配置产物说明；旧表填 0 表示只预览种类，不能当作实际发放数量。 */
    private openReward(itemId: number, quantity: number): void {
        const face = BagItemCatalog.face(itemId, quantity);
        void GlobalUI.instance.openChild(this, BagInfoView, {
            source: "description",
            face: quantity > 0 ? face : { ...face, typeLine: GlobalI18n.instance.t("dungeon.rewardItem") },
        }).catch(() => {
            // 失败提示由统一开窗入口处理，切页取消时直接关闭。
        });
    }
}
