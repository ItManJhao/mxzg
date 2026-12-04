/** 公共货币胶囊，显示期订阅角色钱包和背包资产，无写入入口。 */
import { _decorator, Component, Label, Node, Sprite } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { GlobalRes } from "../../../kernel/framework/assets/GlobalRes";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import type { AccountModel } from "../../account/AccountModel";
import { BagModel } from "../../bag/BagModel";
import { BagEvent } from "../../bag/utils/BagEvent";
import { BagItemCatalog } from "../../bag/utils/BagItemCatalog";
import type { CurrencyBarItemData } from "../data/CommonComponentData";
import { LocalizedNumberUtils } from "../utils/LocalizedNumberUtils";

const { ccclass, property } = _decorator;

@ccclass("CurrencyBar")
export class CurrencyBar extends Component {
    @property([Node]) private slots: Node[] = [];
    @property([Sprite]) private icons: Sprite[] = [];
    @property([Label]) private amounts: Label[] = [];
    @property([UIButton]) private addButtons: UIButton[] = [];

    private account?: AccountModel;
    private items: readonly CurrencyBarItemData[] = [];
    private stops: (() => void)[] = [];
    private stopAccount?: () => void;

    /** 由应用或宿主页面绑定当前账号唯一的只读模型。 */
    public bindAccount(account: AccountModel): void {
        this.account = account;
        if (this.enabledInHierarchy) {
            this.watchAccount();
            this.refreshBalances();
        }
    }

    /** 配置面板上按槽位排列的币种及可选的加号操作。 */
    public configure(items: readonly CurrencyBarItemData[]): void {
        this.items = items.slice(0, this.slots.length);
        this.refreshSlots();
    }

    /** 打开后订阅钱包、背包和语种变化，加号每个显示期只绑定一次。 */
    protected onEnable(): void {
        this.watchAccount();
        this.stops = [
            GlobalEvent.instance.on(BagEvent.BagUpdate, () => this.refreshBalances()),
            GlobalI18n.instance.subscribe(() => this.refreshBalances()),
            ...this.addButtons.map((button, index) => button.onClick(() => this.items[index]?.onAdd?.())),
        ];
        this.refreshSlots();
    }

    protected onDisable(): void {
        this.stopAccount?.();
        this.stopAccount = undefined;
        for (const stop of this.stops?.splice(0) ?? []) {
            stop();
        }
    }

    protected onDestroy(): void {
        this.onDisable();
        for (const icon of this.icons ?? []) {
            GlobalRes.setSprite(icon?.node ?? null, null);
        }
        this.account = undefined;
        this.items = [];
    }

    private watchAccount(): void {
        this.stopAccount?.();
        this.stopAccount = this.account?.subscribe(() => this.refreshBalances());
    }

    private refreshSlots(): void {
        this.slots.forEach((slot, index) => {
            const item = this.items[index];
            slot.active = !!item;
            const button = this.addButtons[index];
            if (button) {
                button.node.active = !!item?.showAdd;
            }
            const face = item ? BagItemCatalog.face(item.itemId, 0) : undefined;
            GlobalRes.setSprite(this.icons[index].node, face ? [face.icon, face.fallback] : null);
        });
        this.refreshBalances();
    }

    /** 两种角色货币取角色快照，其他配置 ID 读背包绝对数量。 */
    private refreshBalances(): void {
        const role = this.account?.snapshot.role;
        this.items.forEach(({ itemId }, index) => {
            const amount = itemId === 900001 ? role?.gold ?? 0
                : itemId === 900002 ? role?.diamonds ?? 0
                : BagModel.instance.quantity(itemId);
            this.amounts[index].string = LocalizedNumberUtils.formatCompact(amount);
        });
    }
}
