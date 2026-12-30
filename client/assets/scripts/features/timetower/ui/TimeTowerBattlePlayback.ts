/** 时空魔塔的前台舞台。频道持有冻结战报，切页只解绑本页，结算返回才消费结果。 */
import { AudioSource, type Node } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { TimeTowerController } from "../TimeTowerController";
import { TimeTowerResultView } from "./TimeTowerResultView";

export class TimeTowerBattlePlayback {
    private readonly stage = new BattleSessionStage();
    private readonly manager = BattleSessionManager.instance;
    private readonly music: AudioSource;
    private closed = false;

    public constructor(private readonly page: BaseView, private readonly host: Node,
        private readonly panel: Node, private readonly leave: () => void) {
        this.music = page.node.addComponent(AudioSource);
        this.music.playOnAwake = false;
        this.music.loop = true;
    }

    /** 进入时接上当前进度，后台已结束时直接展示对应结果。 */
    public resume(): void {
        const session = this.manager.get("timetower");
        this.display(!!session && !session.finished);
        if (!session) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        void this.stage.attach(session, this.host, () => this.showResult(session),
            GlobalI18n.instance.t("battle.replayLineup", session.title));
    }

    /** 只读重播复用冻结字节和同一份结果。弹窗加载异常时保留会话供下次重试。 */
    private async showResult(session: BattleSession<"timetower">): Promise<void> {
        this.stage.detach();
        this.display(false);
        const current = () => !this.closed && this.manager.get("timetower") === session;
        const dismiss = () => {
            if (current()) {
                this.manager.clear(session);
                TimeTowerController.instance.refresh();
            }
        };
        const replay = () => {
            if (current()) {
                this.manager.start("timetower", session.bytes, session.title, session.payload);
                this.resume();
            }
        };
        try {
            await GlobalUI.instance.openChild(this.page, TimeTowerResultView, { receipt: session.payload, dismiss, replay });
        } catch {
            if (current()) {
                this.leave();
            }
        }
    }

    /** 切换首页与战斗音轨，旧页请求晚到时不能抢回音乐。 */
    private display(fighting: boolean): void {
        // 播放期间停用首页控件，防止穿透到挑战和商店，外层导航仍可用。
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

    /** 切页只卸载当前画面与音乐，实战和回放都交给独立通道续播。 */
    public close(): void {
        this.closed = true;
        this.stage.detach();
        AudioPreferences.stopMusic(this.music);
    }
}
