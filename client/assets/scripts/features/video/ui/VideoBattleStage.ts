/** 列表和分享卡共用的全屏战场挂点。背景取公共章节地图，生命周期随发起页，不打开结算。 */
import { _decorator, Component, Node } from "cc";
import { GlobalI18n } from "../../../kernel/config/GlobalI18n";
import { PrefabLoader } from "../../../kernel/framework/assets/PrefabLoader";
import type { BaseView } from "../../../kernel/framework/ui/BaseView";
import { GlobalUI } from "../../../kernel/framework/ui/GlobalUI";
import { SettledBattlePlayback } from "../../battle/ui/SettledBattlePlayback";

const { ccclass, property } = _decorator;

@ccclass("VideoBattleStage")
export class VideoBattleStage extends Component {
    @property(Node) private arena!: Node;
    @property(Node) private plunder!: Node;
    @property(Node) private host!: Node;
    private static readonly activePages = new WeakSet<BaseView>();

    /** 资源加载期间也持有播放资格，关闭页面后迟到的资源不再挂载。 */
    public static async play(owner: BaseView, bytes: Uint8Array, videoType: number): Promise<void> {
        if (this.activePages.has(owner)) {
            return;
        }
        this.activePages.add(owner);
        let stage: Node | null = null;
        let playback: SettledBattlePlayback | null = null;
        let closed = false;
        const finish = () => {
            closed = true;
            this.activePages.delete(owner);
            playback?.close();
            stage?.destroy();
        };
        const release = owner.onViewClose(finish);
        try {
            const prefab = await PrefabLoader.loadPrefab("bundles/module/video/prefabs/VideoBattleStage");
            if (closed) {
                return;
            }
            stage = PrefabLoader.spawnPrefab(prefab, owner.node);
            const field = stage.getComponent(VideoBattleStage)!;
            field.arena.active = videoType === 1;
            field.plunder.active = videoType === 2;
            playback = new SettledBattlePlayback(owner, field.host, GlobalI18n.instance.t("video.title"), () => {
                release();
                finish();
            });
            playback.playReplay(bytes);
        } catch {
            if (!closed) {
                release();
                finish();
                GlobalUI.instance.toast(GlobalI18n.instance.t("battle.replayFailed"));
            }
        }
    }
}
