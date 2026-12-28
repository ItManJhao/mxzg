/** 单个前台战场的技能音效和角色语音。只使用项目已有素材，退出立即中止异步回调。 */
import { assetManager, AudioClip, AudioSource, Node } from "cc";
import { ResourceAssetsUtils } from "../../../kernel/framework/assets/ResourceAssetsUtils";
import { AudioPreferences } from "../../../game/config/AudioPreferences";

export class ComicBattleAudio {
    private readonly action: AudioSource;
    private readonly speaker: AudioSource;
    private roar?: AudioSource;
    private dragonSkill?: AudioSource;
    private dragonVoice = 0;
    private readonly effects = new Map<number, string>();
    private voice?: { clip: AudioClip; remaining: number };
    private voiceId = 0;
    private soundId = 0;
    private stopped = false;

    public constructor(private readonly owner: Node, rows: readonly { idx: number; sound: string }[]) {
        this.action = this.track("ActionSFX");
        this.speaker = this.track("Voice");
        for (const row of rows) {
            if (row.sound && row.sound !== "[]") {
                const [name] = JSON.parse(row.sound) as string[];
                if (name) {
                    this.effects.set(row.idx, name);
                }
            }
        }
    }

    /** 施法音取战报 presentation 对应的真实效果表，普通怪物只播放这条音轨。 */
    public play(configId: number): void {
        const name = this.effects.get(configId);
        if (name) {
            const id = ++this.soundId;
            this.load("audio/" + name, clip => {
                if (this.soundId === id) {
                    this.action.stop();
                    this.action.clip = clip;
                    AudioPreferences.playEffect(this.action);
                }
            });
        }
    }

    /** 飞入、吐息和龙技不与 Buff 音轨抢占。切至下一拍后拒收上一拍的迟到资源。 */
    public dragon(skillId?: number): void {
        const voice = ++this.dragonVoice;
        const play = (track: AudioSource, name: string) => {
            this.load("audio/" + name, clip => {
                if (voice === this.dragonVoice) {
                    track.stop();
                    track.clip = clip;
                    AudioPreferences.playEffect(track);
                }
            });
        };
        this.roar ??= this.track("DragonVoice");
        play(this.roar, skillId ? "dragon-atk" : "dragon-fly");
        if (skillId) {
            this.dragonSkill ??= this.track("DragonSkill");
            play(this.dragonSkill, "skill-" + skillId);
        }
    }

    /** 新版角色的可选语音按模板查索引，未交付的角色不发请求，不复用别人的台词。 */
    public speak(templateId: number, action: "skill1" | "damaged"): void {
        const id = ++this.voiceId;
        this.load("audio/comic/" + templateId + "/" + action, clip => {
            if (id === this.voiceId) {
                this.voice = { clip, remaining: this.speaker.playing ? 150 : 0 };
            }
        });
    }

    /** 同一音源先在 150 毫秒内淡出，再切换到最新台词。 */
    public update(deltaMs: number): void {
        if (this.voice) {
            this.voice.remaining -= deltaMs;
            if (this.voice.remaining > 0) {
                this.speaker.volume = this.voice.remaining / 150;
                return;
            }
            this.speaker.stop();
            this.speaker.volume = 1;
            this.speaker.clip = this.voice.clip;
            this.voice = undefined;
            AudioPreferences.playEffect(this.speaker);
        }
    }

    public stop(): void {
        this.stopped = true;
        this.voice = undefined;
        this.action.stop();
        this.speaker.stop();
        this.roar?.stop();
        this.dragonSkill?.stop();
    }

    private track(name: string): AudioSource {
        const node = new Node(name);
        node.parent = this.owner;
        return node.addComponent(AudioSource);
    }

    private load(path: string, accept: (clip: AudioClip) => void): void {
        const address = ResourceAssetsUtils.address(path, "AudioClip");
        if (AudioPreferences.effectsEnabled && assetManager.getBundle(address.bundle)?.getInfoWithPath(address.loadPath, AudioClip)) {
            ResourceAssetsUtils.loadForNode(this.owner, path, "AudioClip", (_, clip) => {
                if (clip && !this.stopped) {
                    accept(clip);
                }
            });
        }
    }
}
