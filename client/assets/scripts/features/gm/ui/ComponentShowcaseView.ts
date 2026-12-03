/** Creator 的公共组件陈列页。视觉结构保存在 Prefab，操作只影响本次演示。 */
import { _decorator, Node, Prefab, UITransform } from "cc";
import { PREVIEW } from "cc/env";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import { GlobalI18n, type I18nKey } from "../../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { CountdownLabel } from "../../../kernel/framework/ui/CountdownLabel";
import { GlobalRedDot } from "../../../kernel/framework/ui/GlobalRedDot";
import { GlobalUI, OpenCancelled } from "../../../kernel/framework/ui/GlobalUI";
import { UIButton } from "../../../kernel/framework/ui/UIButton";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { UIStateSwitch } from "../../../kernel/framework/ui/UIStateSwitch";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import type { AccountModel } from "../../account/AccountModel";
import { CommonDialogShell } from "../../common/ui/CommonDialogShell";
import { CurrencyBar } from "../../common/ui/CurrencyBar";
import { PriceButton } from "../../common/ui/PriceButton";
import { RewardStrip } from "../../common/ui/RewardStrip";

const { ccclass, property } = _decorator;
const tabDot = "showcase.tabs.rewards";
const freeDot = "showcase.price.free";
const states = ["locked", "available", "claimable", "claimed"] as const;

@UIRegistry.view({
    id: "component-showcase",
    prefab: "bundles/module/gm/prefabs/ComponentShowcaseView",
    layer: UILayer.Dialog,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: false },
})
@ccclass("ComponentShowcaseView")
export class ComponentShowcaseView extends BaseView<AccountModel> {
    @property(Prefab) private shellPrefab: Prefab | null = null;
    @property(Prefab) private currencyPrefab: Prefab | null = null;
    @property(Prefab) private rewardPrefab: Prefab | null = null;
    @property(Prefab) private pricePrefab: Prefab | null = null;
    @property(Node) private content: Node | null = null;
    @property(Node) private currencyHost: Node | null = null;
    @property(Node) private rewardHost: Node | null = null;
    @property([Node]) private priceHosts: Node[] = [];
    @property(UITabGroup) private tabs: UITabGroup | null = null;
    @property(CountdownLabel) private shortTime: CountdownLabel | null = null;
    @property(CountdownLabel) private longTime: CountdownLabel | null = null;
    @property(UIStateSwitch) private state: UIStateSwitch | null = null;
    @property(UIButton) private nextState: UIButton | null = null;
    @property(UIButton) private sampleButton: UIButton | null = null;
    @property(UIButton) private toggleButton: UIButton | null = null;

    /** 挂载库组件并绑定当前展示期交互，关窗时清理演示红点和时钟。 */
    public onOpen(account: AccountModel): void {
        if (!PREVIEW) {
            throw new OpenCancelled();
        }
        const panel = PrefabLoader.spawnPrefab(this.shellPrefab!, this.node);
        const shell = panel.getComponent(CommonDialogShell)!;
        this.content!.setParent(shell.contentSlot!);
        shell.configure({ titleKey: "showcase.title", ruleKey: "showcase.rules", onClose: () => this.close() });
        this.bindPanelScale(panel.getComponent(UITransform)!, 0.98, 0.95);

        const currency = PrefabLoader.spawnPrefab(this.currencyPrefab!, this.currencyHost!).getComponent(CurrencyBar)!;
        currency.bindAccount(account);
        currency.configure([900001, 900002].map(itemId => ({ itemId, showAdd: true,
            onAdd: () => this.toast("showcase.previewOnly") })));

        const reward = PrefabLoader.spawnPrefab(this.rewardPrefab!, this.rewardHost!).getComponent(RewardStrip)!;
        reward.configure([
            { itemId: 900001, quantity: 12500 },
            { itemId: 900101, quantity: 200 },
            { itemId: 900102, quantity: 15, badgeKey: "showcase.bonus" },
            { itemId: 900701, quantity: 3 },
        ], () => this.toast("showcase.previewOnly"));

        this.bindTabs();
        this.bindTimers();
        this.bindStates();
        this.bindPrices();
    }

    /** 切换页签并演示锁定反馈与使用后熄灭的红点。 */
    private bindTabs(): void {
        const tabs = this.tabs!;
        tabs.configure(tabs.tabs, "overview");
        tabs.setLocked("locked", true);
        tabs.onLockedClick = () => this.toast("showcase.lockedToast");
        tabs.bindRedDot("rewards", tabDot);
        GlobalRedDot.instance.set(tabDot, true);
        this.ownListener(tabs.onChange(key => {
            if (key === "rewards") {
                GlobalRedDot.instance.set(tabDot, false);
            }
        }));
        this.ownListener(() => GlobalRedDot.instance.set(tabDot, false));
    }

    /** 演示服务端基准的短、长倒计时，关闭时主动停止。 */
    private bindTimers(): void {
        const now = GlobalClock.instance.nowSeconds();
        if (now === null) {
            return;
        }
        this.shortTime!.startUntil(now + 195, { mode: "hms", prefixKey: "showcase.shortTime" });
        this.longTime!.startUntil(now + 184508, { mode: "dhms", prefixKey: "showcase.longTime" });
        this.ownListener(() => {
            this.shortTime?.stop();
            this.longTime?.stop();
        });
    }

    /** 一个按钮循环互斥状态，另一个切换示例按钮的灰态。 */
    private bindStates(): void {
        const state = this.state!;
        const button = this.sampleButton!;
        let current = 0;
        let disabled = false;
        state.setState(states[current]);
        this.ownListener(this.nextState!.onClick(() => {
            current = (current + 1) % states.length;
            state.setState(states[current]);
        }));
        this.ownListener(button.onClick(() => this.toast("showcase.previewOnly")));
        this.ownListener(this.toggleButton!.onClick(() => {
            disabled = !disabled;
            button.setDisabled(disabled);
        }));
    }

    /** 演示四个购买与领取状态，点击仅显示本地反馈。 */
    private bindPrices(): void {
        const [cash, tokens, free, done] = this.priceHosts.map(host =>
            PrefabLoader.spawnPrefab(this.pricePrefab!, host).getComponent(PriceButton)!);
        const format = new Intl.NumberFormat(GlobalI18n.instance.locale || "en", {
            style: "currency", currency: "USD", currencyDisplay: "symbol",
        });
        cash.configure({ kind: "realMoney", price: format.format(4.99), originalPrice: format.format(12.49),
            discount: "−60%" }, () => this.toast("showcase.previewOnly"));
        tokens.configure({ kind: "currency", itemId: 900002, amount: 9999, affordable: false },
            () => this.toast("showcase.insufficient"));
        free.configure({ kind: "free", redDotPath: freeDot }, () => {
            GlobalRedDot.instance.set(freeDot, false);
            this.toast("showcase.previewOnly");
        });
        done.configure({ kind: "done" });
        GlobalRedDot.instance.set(freeDot, true);
        this.ownListener(() => GlobalRedDot.instance.set(freeDot, false));
    }

    private toast(key: I18nKey): void {
        GlobalUI.instance.toast(GlobalI18n.instance.t(key));
    }
}
