/** 遗迹主页面的显示期绑定。战报、波次与待确认结果由独立会话持有。 */
import { AudioSource, type Node } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { GlobalEvent } from "../../../kernel/framework/GlobalEvent";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleSessionManager } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { HeroGodEquipmentCatalogView } from "../../hero/ui/HeroGodEquipmentCatalogView";
import { HeroGodEquipmentDrawNavigation } from "../../hero/ui/HeroGodEquipmentDrawNavigation";
import { HeroGodEquipmentShopView } from "../../hero/ui/HeroGodEquipmentShopView";
import { RuinsEvent } from "../utils/RuinsEvent";
import { RuinsResultView } from "./RuinsResultView";

export class RuinsBattlePlayback {
    private readonly stage = new BattleSessionStage();
    private readonly background: Node;
    private readonly music: AudioSource;
    private playing = false;

    /** 每次进入先恢复已有战报，快捷入口共用当前页面作为窗口宿主。 */
    public constructor(private readonly page: BaseView, private readonly host: Node) {
        this.background = host.parent!.getChildByName("BattleBackground")!;
        this.music = host.getComponent(AudioSource) ?? host.addComponent(AudioSource);
        this.music.loop = true;
        this.music.playOnAwake = false;
        GlobalEvent.instance.on(RuinsEvent.Challenge, this, this.resume);
        GlobalEvent.instance.on(RuinsEvent.Shortcut, this, this.openShortcut);
        this.resume();
    }

    /** 只释放前台资源，留待再次进入时按战斗时钟恢复。 */
    public close(): void {
        GlobalEvent.instance.offTarget(this);
        this.stage.detach();
        this.show(false);
    }

    private openShortcut(kind: "draw" | "shop" | "catalog"): void {
        if (kind === "draw") {
            HeroGodEquipmentDrawNavigation.open(this.page);
            return;
        }
        const target = kind === "shop" ? HeroGodEquipmentShopView : HeroGodEquipmentCatalogView;
        void GlobalUI.instance.openChild(this.page, target).catch(() => { /* 框架负责开窗错误反馈。 */ });
    }

    /** 整场只创建一个结算窗；父页收起不视作手动确认。 */
    private resume(): void {
        const manager = BattleSessionManager.instance;
        const session = manager.get("ruins");
        this.show(!!session && !session.finished);
        if (!session) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        const onClosed = () => {
            if (manager.get("ruins") === session) {
                this.stage.confirm();
                this.show(false);
            }
        };
        void this.stage.attach(session, this.host, async () => {
            this.show(false);
            try {
                await GlobalUI.instance.openChild(this.page, RuinsResultView, { ...session.payload, onClosed });
            } catch {
                onClosed();
                GlobalUI.instance.toast(GlobalI18n.instance.t("ruins.error"));
            }
        }, GlobalI18n.instance.t("battle.replayLineup", GlobalI18n.instance.t("ruins.title")));
    }

    private show(active: boolean): void {
        this.playing = this.background.active = this.host.active = active;
        if (!active) {
            AudioPreferences.stopMusic(this.music);
            return;
        }
        ResourceAssetsUtils.loadForNode(this.host, "audio/battle-godrelic-1", "AudioClip", (_, clip) => {
            if (clip && this.playing) {
                this.music.clip = clip;
                AudioPreferences.playMusic(this.music);
            }
        });
    }
}
