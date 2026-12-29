/** 冥域前台舞台。只有玩家确认返回才清掉已结算战报；只读回放不重复挑战。 */
import { AudioSource, type Node } from "cc";
import { AudioPreferences } from "../../../game/config/AudioPreferences";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { BattleSessionManager, type BattleSession } from "../../battle/BattleSessionManager";
import { BattleSessionStage } from "../../battle/ui/BattleSessionStage";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";
import { HadesResultView } from "./HadesResultView";

export class HadesBattlePlayback {
    private readonly stage = new BattleSessionStage();
    private readonly manager = BattleSessionManager.instance;
    private readonly music: AudioSource;
    private closed = false;
    private replay?: SettledBattlePlayback;

    public constructor(private readonly page: BaseView, private readonly host: Node,
        private readonly returnToDomain: (domain: number) => void, private readonly leave: () => void) {
        this.music = host.getComponent(AudioSource) ?? host.addComponent(AudioSource);
        this.music.playOnAwake = false;
        this.music.loop = true;
    }

    /** 只绑定当前页，后台已播完时直接展示冻结结算。 */
    public resume(): void {
        const session = this.manager.get("hades");
        if (!session) {
            return;
        }
        GlobalUI.instance.closeChildren(this.page);
        if (!session.finished) {
            this.showStage();
        }
        const i18n = GlobalI18n.instance;
        void this.stage.attach(session, this.host, () => this.showResult(session),
            i18n.t("battle.replayLineup", i18n.t("hades.title")));
    }

    /** 回放始终读取本次战报字节。离页后停止回放，恢复时仍保留待确认结果。 */
    private async showResult(session: BattleSession<"hades">): Promise<void> {
        this.stage.detach();
        this.host.active = false;
        AudioPreferences.stopMusic(this.music);
        const current = () => !this.closed && this.manager.get("hades") === session;
        const dismiss = () => {
            if (current()) {
                this.manager.clear(session);
                this.returnToDomain(session.payload.domain);
            }
        };
        const replay = () => {
            if (current()) {
                this.showStage();
                this.replay = new SettledBattlePlayback(this.page, this.host, session.title,
                    () => { void this.showResult(session); });
                this.replay.playReplay(session.bytes);
            }
        };
        try {
            await GlobalUI.instance.openChild(this.page, HadesResultView, { receipt: session.payload, dismiss, replay });
        } catch {
            // 切页取消和加载失败都保留结果。后者退回远古，便于再次进入重试。
            if (current()) {
                this.leave();
            }
        }
    }

    private showStage(): void {
        this.host.active = true;
        ResourceAssetsUtils.loadForNode(this.host, "audio/battle-fantasy-tower", "AudioClip", (_, clip) => {
            if (clip && !this.closed && this.host.active) {
                this.music.clip = clip;
                AudioPreferences.playMusic(this.music);
            }
        });
    }

    /** 解绑画面，不清理后台战斗计时。 */
    public close(): void {
        this.closed = true;
        this.stage.detach();
        this.replay?.close();
        AudioPreferences.stopMusic(this.music);
    }
}
