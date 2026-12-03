/** 为通用按钮装配本游戏点击音。音源与加载都由当前场景节点持有。 */
import { AudioClip, AudioSource, type Node } from "cc";
import { GlobalLog } from "../../kernel/core/GlobalLog";
import { ResourceAssetsUtils } from "../../kernel/framework/assets/ResourceAssetsUtils";
import { UIButton } from "../../kernel/framework/ui/UIButton";
import { AudioPreferences } from "../config/AudioPreferences";

export class ButtonSoundBinding {
    private constructor() {}

    /** 安装当前场景的音效钩子，卸载后忽略迟到的音频。 */
    public static bind(host: Node): () => void {
        let active = true;
        let loading = false;
        let source: AudioSource | null = null;
        let clip: AudioClip | null = null;
        const play = () => {
            if (!active || !host.isValid || !AudioPreferences.effectsEnabled) {
                return;
            }
            if (clip) {
                source!.playOneShot(clip);
                return;
            }
            if (loading) {
                return;
            }
            loading = true;
            ResourceAssetsUtils.loadForNode(host, "audio/sfx-button-click", "AudioClip", (error, asset) => {
                loading = false;
                if (!active || !host.isValid) {
                    return;
                }
                if (error || !asset) {
                    GlobalLog.shared.warnOnce("APP", "ButtonSoundBinding", "click-audio", "公共按钮点击音暂不可用");
                    return;
                }
                source = host.addComponent(AudioSource);
                clip = asset as AudioClip;
                if (AudioPreferences.effectsEnabled) {
                    source.playOneShot(clip);
                }
            });
        };
        UIButton.configureClickSound(play);
        return () => {
            active = false;
            UIButton.configureClickSound(null);
            if (source?.isValid) {
                source.stop();
            }
            source = null;
            clip = null;
        };
    }
}
