/** 控制器统一交付星盘快照，入口红点与各窗口共用，换号失效。 */
import { BaseModel } from "../../kernel/framework/BaseModel";
import type { HeroAstrolabeState } from "./data/HeroAstrolabeData";

export class HeroAstrolabeModel extends BaseModel {
    public static readonly instance = new HeroAstrolabeModel();
    private snapshot: HeroAstrolabeState | null = null;

    public get state(): HeroAstrolabeState | null {
        return this.snapshot;
    }

    /** 保留同一次服务端计算的纪录、点位与红点。 */
    public replace(state: HeroAstrolabeState): void {
        this.snapshot = state;
        this.incrementVersion();
    }

    protected onReset(): void {
        this.snapshot = null;
    }
}
