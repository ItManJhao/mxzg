/** 共鸣槽与选将列表的复用格。每次绘制都清除上一个格子的选中、锁和计时状态。 */
import { _decorator, Component, Label, Node } from "cc";
import { GlobalClock } from "../../../kernel/core/GlobalClock";
import type { OwnedHeroData } from "../../hero/data/HeroSnapshotData";
import type { MagicCubeSlot } from "../data/MagicCubeData";
import { MagicCubeUtils } from "../utils/MagicCubeUtils";
import { MagicCubePortrait } from "./MagicCubePortrait";

const { ccclass, property } = _decorator;

@ccclass("MagicCubeCell")
export class MagicCubeCell extends Component {
    @property(MagicCubePortrait) private portrait!: MagicCubePortrait;
    @property(Node) private next!: Node;
    @property(Node) private locked!: Node;
    @property(Node) private plus!: Node;
    @property(Node) private selected!: Node;
    @property(Node) private cooling!: Node;
    @property(Label) private timer!: Label;

    /** 只有下一格显示可解锁图标，余下各格按顺序逐个开放。 */
    public showSlot(slot: MagicCubeSlot | undefined, hero: OwnedHeroData | undefined, next: boolean): void {
        this.portrait.show(hero);
        this.selected.active = false;
        this.next.active = next;
        this.locked.active = !slot && !next;
        const now = GlobalClock.instance.nowSeconds();
        const kind = MagicCubeUtils.kind(slot, now);
        this.plus.active = kind === "empty";
        this.cooling.active = kind === "cooldown";
        if (slot && this.cooling.active) {
            this.timer.string = MagicCubeUtils.countdown(MagicCubeUtils.remaining(slot, now));
        }
    }

    public showChoice(hero: OwnedHeroData, chosen: boolean): void {
        this.portrait.show(hero);
        this.selected.active = chosen;
    }
}
