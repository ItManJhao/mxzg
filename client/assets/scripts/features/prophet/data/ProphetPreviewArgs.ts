/** 放大镜仅读取本次打开的池号与对应的服务器进度。 */
export interface ProphetPreviewArgs {
    readonly pool: number;
    readonly firstDrawAvailable: boolean;
    readonly miss: number;
}
