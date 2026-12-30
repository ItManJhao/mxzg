/** 浮空岛的前台舞台。频道持有冻结战报，切页只解绑本页，结算返回才消费结果。 */
import { AudioSource, type Node } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { FloatingIslandsResultView } from "./FloatingIslandsResultView";

export class FloatingIslandsBattlePlayback {
    private readonly stage = new BattleSessionStage();
    private readonly manager = BattleSessionManager.instance;
    private readonly music: AudioSource;
    private closed = false;
    private replay?: SettledBattlePlayback;

    public constructor(private readonly page: BaseView, private readonly host: Node,
        private readonly panel: Node, private readonly leave: () => void) {
        this.music = page.node.addComponent(AudioSource);
        this.music.playOnAwake = false;
        this.music.loop = true;
    }

    /** 进入时接上当前进度，后台已结束时直接展示对应结果。 */
    public resume(): void {
        const session = this.manager.get("floating");
        this.display(!!session && !session.finished);
        if (!session) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        void this.stage.attach(session, this.host, () => this.showResult(session),
            GlobalI18n.instance.t("battle.replayLineup", session.title));
    }

    /** 只读重播复用冻结字节和同一份结果。弹窗加载异常时保留会话供下次重试。 */
    private async showResult(session: BattleSession<"floating">): Promise<void> {
        this.stage.detach();
        this.display(false);
        const current = () => !this.closed && this.manager.get("floating") === session;
        const dismiss = () => {
            if (current()) {
                this.manager.clear(session);
            }
        };
        const replay = () => {
            if (current()) {
                this.display(true);
                this.replay = new SettledBattlePlayback(this.page, this.host, session.title,
                    () => { void this.showResult(session); });
                this.replay.playReplay(session.bytes);
            }
        };
        try {
            await GlobalUI.instance.openChild(this.page, FloatingIslandsResultView, { receipt: session.payload, dismiss, replay });
        } catch {
            if (current()) {
                this.leave();
            }
        }
    }

    /** 切换首页与战斗音轨，旧页请求晚到时不能抢回音乐。 */
    private display(fighting: boolean): void {
        // 播放期间停用首页控件，防止穿透到购次和商店，外层导航仍可用。
        this.panel.active = !fighting;
        this.host.active = fighting;
        AudioPreferences.stopMusic(this.music);
        ResourceAssetsUtils.loadForNode(this.page.node, fighting ? "audio/battle-clan-boss" : "audio/clan-1", "AudioClip", (_, clip) => {
            if (clip && !this.closed && fighting === this.host.active) {
                this.music.clip = clip;
                AudioPreferences.playMusic(this.music);
            }
        });
    }

    /** 关闭后暂停历史回放和音乐，正在进行的实战留给独立通道。 */
    public close(): void {
        this.closed = true;
        this.stage.detach();
        this.replay?.close();
        AudioPreferences.stopMusic(this.music);
    }
}
