/**
 * 英雄技能只读说明窗口：由 GlobalUI 打开，读取当前英雄实例与共享配置。
 * 通用获得反馈可传回执中的只读技能，不依赖后来名册；不发送查询或修改资产，关窗释放事件。
 */
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { HeroSkillFaceData } from "../data/HeroUtilityData";
import type { HeroSkillArgs } from "../data/HeroViewData";
import { _decorator, Button, Label, view as ccView } from "cc";
import { BaseView } from "../../../kernel/framework/ui/BaseView";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import { ViewportLayoutUtils } from "../../../kernel/framework/ui/ViewportLayoutUtils";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { HeroRosterEvent } from "../utils/HeroRosterEvent";
import { HeroRosterModel } from "../HeroRosterModel";
import { HeroSkillUtils } from "../utils/HeroSkillUtils";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "hero-skill",
    prefab: "bundles/module/hero/prefabs/HeroSkillView",
    layer: UILayer.Popup,
    cache: false,
    allowMultiple: false,
    hostId: "remake-modal",
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("HeroSkillView")
export class HeroSkillView extends BaseView<HeroSkillArgs> {
    /** 技能名称，由同等级语言配置提供。 */
    @property(Label) title: Label | null = null;
    /** 当前等级或强化解锁条件。 */
    @property(Label) status: Label | null = null;
    /** 当前等级效果；锁定时明确展示一级预览。 */
    @property(Label) description: Label | null = null;
    /** 关闭按钮，只关闭技能窗口。 */
    @property(Button) closeButton: Button | null = null;
    /** 页面关闭后为true，忽略关闭后迟到的展示刷新；账号变化由应用统一关闭页面。 */
    private closed = true;

    /** 实例说明订阅名册，获得回执说明复制原技能；不发送查询或反推发放时成长。 */
    onOpen(args: HeroSkillArgs): void {
        if (!args || !Number.isInteger(args.slot) || args.slot < 0 || args.slot > 3
            || (!!args.heroId === !!args.readonlyFace)
            || (args.readonlyFace && (!args.readonlyFace.id || !args.readonlyFace.available
                || typeof args.readonlyFace.name !== "string" || typeof args.readonlyFace.description !== "string"))) {
            throw new Error("英雄技能说明来源无效");
        }
        this.args = { ...args, readonlyFace: args.readonlyFace ? { ...args.readonlyFace } : undefined };
        this.closed = false;
        const size = ccView.getVisibleSize();
        const scale = Math.min(1, size.width * .92 / 560, size.height * .85 / 520) / ViewportLayoutUtils.ancestorScale(this.node);
        this.node.setScale(scale, scale, 1);
        if (this.closeButton) {
            this.onClick(this.closeButton, this.close);
        }
        this.ownListener(GlobalI18n.instance.subscribe(() => this.refresh()));
        if (!args.readonlyFace) {
            GlobalEvent.instance.on(HeroRosterEvent.Updated, this, this.refresh);
        }
        this.refresh();
    }

    /** 获得回执说明只读原参数；当前实例则同步读取同一技能，移除或换号立即关闭。 */
    private refresh(): void {
        if (this.closed) {
            return;
        }
        const hero = this.args?.readonlyFace ? null
            : HeroRosterModel.instance.snapshot.heroes.find(row => row.id === this.args?.heroId);
        const skill = this.args?.readonlyFace || (hero ? HeroSkillUtils.present(hero)[this.args!.slot] : null);
        if (!skill?.id || !skill.available) {
            this.close();
            return;
        }
        if (this.title) this.title.string = skill.name;
        if (this.status) {
            const status = HeroSkillUtils.status(skill);
            this.status.string = skill.level === 0 ? GlobalI18n.instance.t("hero.detail.skillLockedPreview", status) : status;
        }
        if (this.description) {
            this.description.string = skill.description.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]+>/g, "");
        }
    }

    /** 关窗清理名册订阅与展示参数。 */
    onClose(): void {
        this.closed = true;
        GlobalEvent.instance.offTarget(this);
        this.args = undefined;
    }
}
