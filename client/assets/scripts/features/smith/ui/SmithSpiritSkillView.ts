/** 精灵技能图鉴。铁匠铺按原四档浏览配置技能，列表和说明窗口都从同一只读目录读取。 */
import type { SmithSpiritSkillFaceData } from "../data/SmithUtilityData";
import { _decorator, Button, UITransform } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { UITabGroup } from "../../../kernel/framework/ui/UITabGroup";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { SuperContent } from "../../../kernel/framework/ui/SuperContent";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { SmithSpiritSkillUtils } from "../utils/SmithSpiritSkillUtils";
import { SmithSpiritSkillCell } from "./SmithSpiritSkillCell";
import { SmithSpiritSkillDetailView } from "./SmithSpiritSkillDetailView";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "smith-spirit-skills",
    prefab: "bundles/module/smith/prefabs/SmithSpiritSkillView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("SmithSpiritSkillView")
export class SmithSpiritSkillView extends BaseView {
    /** 主面板设计尺寸随窗口等比适配，内部布局由 Prefab 保存。 */
    @property(UITransform) private panel: UITransform | null = null;

    /** 从低级到超级的四个固定页签按钮。 */
    @property(UITabGroup) private tierTabs!: UITabGroup;

    /** 当前档位的四列虚拟滚动技能列表。 */
    @property(SuperScroll) private skills: SuperScroll | null = null;

    /** 返回精灵合成主页面的关闭按钮。 */
    @property(Button) private closeButton: Button | null = null;

    /** 当前展示档位，初次打开前及关闭后为 0；有效档位为 1～4。 */
    private level = 0;

    /** 打开后显示低级技能并绑定四档切换及统一列表点击。 */
    public onOpen(): void {
        super.onOpen();
        if (!this.panel || !this.skills || !this.closeButton || !this.tierTabs) {
            throw new Error("精灵技能图鉴缺少预制体绑定");
        }
        this.ownListener(this.tierTabs.onChange(key => this.selectTier(Number(key))));
        this.ownListener(GlobalI18n.instance.subscribe(() => this.renderTier()));
        this.onClick(this.closeButton, () => this.close());
        const content = this.skills.list.node;
        content.on(SuperContent.SELECT_ITEM, this.openDetail, this);
        this.ownListener(() => {
            if (content.isValid) {
                content.off(SuperContent.SELECT_ITEM, this.openDetail, this);
            }
        });
        this.bindPanelScale(this.panel!, 0.96, 0.88);
        this.selectTier(1);
    }

    /** 关闭后下次打开从第一档开始，子窗归属及监听由框架清理。 */
    public onClose(): void {
        this.level = 0;
    }

    /** 保持当前档点击无副作用，真正换档时重绑四列技能并返回顶部。 */
    private selectTier(level: number): void {
        if (level === this.level) {
            return;
        }
        this.level = level;
        this.tierTabs.select(String(level), false);
        this.renderTier();
        this.skills!.toStart();
    }

    /** 语言切换时按当前档位重新读取技能配置文案。 */
    private renderTier(): void {
        const rows = SmithSpiritSkillUtils.list(this.level);
        this.skills!.list.setData(rows, (node, skill) => node.getComponent(SmithSpiritSkillCell)!.show(skill));
    }

    /** 通用子窗生命周期保证关图鉴后迟到的技能详情不会再上屏。 */
    private openDetail(skill: SmithSpiritSkillFaceData): void {
        void GlobalUI.instance.openChild(this, SmithSpiritSkillDetailView, skill).catch(() => {
            // 加载失败反馈由 GlobalUI 统一处理。
        });
    }
}
