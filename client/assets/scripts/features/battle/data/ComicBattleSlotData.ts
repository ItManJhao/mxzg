/** 漫画战场的格位和占用快照，由静态挂机和战报渲染共用，保留原始单位身份。 */
export type ComicBattleSide = "P" | "E";

/** 坐标为正式漫画画布中心相对像素，挂机缩放只改变其显示容器。 */
export interface ComicBattleSlotData<T> {
    readonly id: `${ComicBattleSide}_${"Front" | "Back"}_${"L" | "C" | "R"}`;
    readonly row: `Row_${0 | 1 | 2 | 3}`;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly state: "Empty" | "Occupied" | "Defeated";
    readonly unit: T | null;
    /** 助战登场后仍能定位原阵亡单位，重放或回退时保留同一条轨迹。 */
    readonly replaced: T | null;
}
