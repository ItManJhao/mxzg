/** 英雄模块的唯一名册快照，保存服务端同步的英雄、图鉴、阵容、召唤资格与独立装备。 */
import type { HeroRosterState } from "./data/HeroModelData";
import type { HeroArtifactState, HeroGodEquipmentState } from "./data/HeroUtilityData";
import { HeroSnapshotUtils } from "./utils/HeroSnapshotUtils";
import type { HeroIllustrationProgress, OwnedHeroData, HeroRosterInfo, MainFormation } from "./data/HeroSnapshotData";
import { FirstSummonUtils } from "./utils/FirstSummonUtils";
import type { SummonDetails } from "./data/FirstSummonData";
import { BaseModel } from "../../kernel/framework/BaseModel";
import { GlobalClock } from "../../kernel/core/GlobalClock";
import { HeroGodEquipmentUtils } from "./utils/HeroGodEquipmentUtils";
import { HeroArtifactUtils } from "./utils/HeroArtifactUtils";

export class HeroRosterModel extends BaseModel {
    static readonly instance = new HeroRosterModel();
    private state: HeroRosterState = Object.freeze({ status: "idle", heroes: Object.freeze([]), error: "" });

    /** 返回当前角色只读状态与基类版本，不另存版本计数。 */
    get snapshot(): HeroRosterState & { readonly revision: number } {
        return Object.freeze({ ...this.state, revision: this.version });
    }

    /** 当前普通单抽是否免费。冷却到期当秒即可免费，等待资格或服务器时间时返回 null。 */
    public get normalSummonFree(): boolean | null {
        const remaining = this.summonCooldown("NORMAL");
        return remaining === null ? null : remaining === 0;
    }

    /** 返回单抽距下次免费剩余秒数，旧快照缺字段时保持未知。 */
    public summonCooldown(pool: "NORMAL" | "ADVANCED"): number | null {
        const freeAt = pool === "NORMAL" ? this.state.normalFreeAtSeconds : this.state.summonDetails?.advancedFreeAtSeconds;
        if (freeAt == null || freeAt === 0) {
            return freeAt ?? null;
        }
        const now = GlobalClock.instance.nowSeconds();
        return now === null ? null : Math.max(0, freeAt - now);
    }

    /** 从同一份资产快照读取英雄、图鉴、阵容、召唤、神装和圣器，提交前一次校验。 */
    public static readSnapshot(state: Record<string, unknown>): HeroRosterState {
        const heroes = HeroSnapshotUtils.readOwnedHeroes(state.heroes);
        const heroIds = new Set(heroes.map(hero => hero.id));
        return {
            status: "ready",
            heroes,
            rosterInfo: HeroSnapshotUtils.readHeroRosterInfo(state.heroRoster),
            illustrations: HeroSnapshotUtils.readIllustrations(state.heroIllustration),
            mainFormation: HeroSnapshotUtils.readMainFormation(state.mainFormation, heroes),
            normalFreeAtSeconds: FirstSummonUtils.readFreeAt(state.heroSummon),
            summonDetails: FirstSummonUtils.readDetails(state.heroSummon),
            godEquipment: HeroGodEquipmentUtils.read(state.godEquipment, heroIds),
            artifacts: HeroArtifactUtils.read(state.artifacts, heroIds),
            error: "",
        };
    }

    /** 提交整批状态，复制英雄和图鉴进度避免外部后续修改。 */
    replace(state: HeroRosterState): void {
        this.state = Object.freeze({
            ...state,
            rosterInfo: state.rosterInfo ? Object.freeze({ ...state.rosterInfo }) : undefined,
            illustrations: state.illustrations && Object.freeze(state.illustrations.map(row => Object.freeze({ ...row }))),
            heroes: Object.freeze(state.heroes.map(hero => Object.freeze({ ...hero })))
        });
        this.incrementVersion();
    }

    /** 会话重置时清空名册；通知由 Controller 统一发布。 */
    protected onReset(): void {
        this.state = Object.freeze({ status: "idle", heroes: Object.freeze([]), error: "" });
    }
}
