/**
 * 使用 Cocos 的离线替身校验设备开关的历史编码和存储失败行为。
 * 通过音频和竞技场的实际业务入口检查运行期选择以及赛季解锁条件。
 */
import { strict as assert } from "node:assert";
import { mock } from "node:test";
import { sys } from "cc";
import { ProjectConfigStore } from "../assets/scripts/game/config/ProjectConfigStore";
import { AudioPreferences } from "../assets/scripts/game/config/AudioPreferences";
import { GamePreferences } from "../assets/scripts/game/config/GamePreferences";
import { ArenaController } from "../assets/scripts/features/arena/ArenaController";
import { ArenaModel } from "../assets/scripts/features/arena/ArenaModel";
import { GlobalUI } from "../assets/scripts/kernel/framework/ui/GlobalUI";

/** 模拟设备可读写、部分受限和拒绝访问时的设置操作。 */
function checkPreferences(): void {
    const entries = new Map<string, string>();
    let rejectRead = false;
    let rejectWrite = false;
    const storage = {
        /** 返回已保存的历史编码，按用例模拟读权限被关闭。 */
        getItem(key: string): string | null {
            if (rejectRead) {
                throw new Error("测试设备拒绝读取设置");
            }
            return entries.get(key) ?? null;
        },

        /** 在允许写入时保存编码，拒绝时保留原值。 */
        setItem(key: string, value: string): void {
            if (rejectWrite) {
                throw new Error("测试设备拒绝保存设置");
            }
            entries.set(key, value);
        },
    };
    Object.assign(sys, { localStorage: storage });

    assert.equal(AudioPreferences.musicEnabled, true);
    assert.equal(GamePreferences.globalChat.read(), false);
    entries.set("mxzg.audio.effects", "false");
    entries.set("mxzg.remake.chat.global.enabled", "1");
    assert.equal(AudioPreferences.effectsEnabled, false);
    assert.equal(GamePreferences.globalChat.read(), true);
    AudioPreferences.setMusicEnabled(false);
    AudioPreferences.setEffectsEnabled(true);
    GamePreferences.globalChat.write(false);
    assert.equal(entries.get("mxzg.audio.music"), "false");
    assert.equal(entries.get("mxzg.audio.effects"), "true");
    assert.equal(entries.get("mxzg.remake.chat.global.enabled"), "0");

    rejectRead = true;
    assert.equal(GamePreferences.arenaSkipBattle.read(), false);
    rejectWrite = true;
    AudioPreferences.setMusicEnabled(true);
    GamePreferences.globalChat.write(true);
    assert.equal(AudioPreferences.musicEnabled, true);
    assert.equal(GamePreferences.globalChat.read(), true);
    rejectRead = false;
    assert.equal(GamePreferences.globalChat.read(), true, "写入失败后重开窗口应保留本次选择");
    assert.equal(entries.get("mxzg.remake.chat.global.enabled"), "0");
    rejectWrite = false;
    GamePreferences.globalChat.write(true);
    assert.equal(entries.get("mxzg.remake.chat.global.enabled"), "1");
    entries.set("mxzg.remake.chat.global.enabled", "unexpected");
    assert.equal(GamePreferences.globalChat.read(), false, "数字编码恢复读取设备，未知值沿用关闭默认值");

    const arena = ArenaController.instance;
    const required = 5;
    mock.method(ProjectConfigStore.instance, "getFileByPath", () => ({
        rows: [{ key: "pvp_jump_times_season", value: required }],
    }));
    const toast = mock.method(GlobalUI.instance, "toast", () => {});
    const season = { seasonEndsAt: 0, dailyEndsAt: 0, chests: [], dailyTiers: [], seasonTiers: [] };
    ArenaModel.instance.season = { ...season, seasonChallenges: required - 1 };
    arena.setSkipBattle(true);
    assert.equal(toast.mock.callCount(), 1);
    assert.equal(entries.has("mxzg.arena.skipBattle"), false);
    ArenaModel.instance.season = { ...season, seasonChallenges: required };
    arena.setSkipBattle(true);
    assert.equal(entries.get("mxzg.arena.skipBattle"), "1");
    assert.equal(arena.skipBattle, true);
    rejectRead = true;
    assert.equal(arena.skipBattle, true, "临时读取失败仍显示上次选择");
    rejectWrite = true;
    arena.setSkipBattle(false);
    assert.equal(arena.skipBattle, false);
    arena.setSkipBattle(true);
    ArenaModel.instance.season = { ...season, seasonChallenges: 0 };
    assert.equal(arena.skipBattle, false, "赛季重置后即使偏好开启也必须播放演出");
    mock.restoreAll();
}

checkPreferences();
console.log("设备偏好、历史编码、存储失败和竞技场解锁检查通过");
