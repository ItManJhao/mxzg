/**
 * 本机音频设置：设置窗读取和更新音乐、音效偏好，场景和演出沿用各自的音源。
 * 音乐开关立即作用于当前背景音乐，音效开关控制后续播放，设置随设备保留。
 */
import type { AudioSource } from "cc";
import { DevicePreference } from "./DevicePreference";

export class AudioPreferences {
    /** 当前场景持有的背景音源。关闭音乐时保留音源，离开场景时由播放方解除。 */
    private static currentMusic: AudioSource | null = null;

    /** 统一由设置窗和播放入口访问，无需创建工具实例。 */
    private constructor() {
    }

    /** 获取本机背景音乐开关，首次读取后复用本次运行的选择。 */
    public static get musicEnabled(): boolean {
        return DevicePreference.music.current;
    }

    /** 获取本机音效开关，多个短音效共用当前选择。 */
    public static get effectsEnabled(): boolean {
        return DevicePreference.effects.current;
    }

    /** 应用本机音乐选择，立即启停当前场景的背景音乐。 */
    public static setMusicEnabled(enabled: boolean): void {
        if (this.musicEnabled === enabled) {
            return;
        }
        DevicePreference.music.write(enabled);
        const source = this.currentMusic;
        if (source?.isValid) {
            if (enabled) {
                source.play();
            } else {
                source.stop();
            }
        }
    }

    /** 更新设备音效偏好，从下一次申请播放起应用。 */
    public static setEffectsEnabled(enabled: boolean): void {
        DevicePreference.effects.write(enabled);
    }

    /** 接管已经绑定音频的背景音源。关闭设置时仍登记，便于玩家开启后播放。 */
    public static playMusic(source: AudioSource): void {
        if (this.currentMusic === source) {
            return;
        }
        if (this.currentMusic?.isValid) {
            this.currentMusic.stop();
        }
        this.currentMusic = source;
        if (this.musicEnabled) {
            source.play();
        }
    }

    /** 停止播放方自己的音源，旧场景退出不会清除新场景登记的背景音乐。 */
    public static stopMusic(source: AudioSource): void {
        if (this.currentMusic === source) {
            this.currentMusic = null;
        }
        if (source.isValid) {
            source.stop();
        }
    }

    /** 满足设备偏好时播放已有音源。音源和音频资源仍由发起方清理。 */
    public static playEffect(source: AudioSource): void {
        if (this.effectsEnabled) {
            source.play();
        }
    }
}
