/** 按当前语种换带字图，加载和释放交给 GlobalRes 的节点资源作用域。 */
import { ResourceAssetsUtils } from "../assets/ResourceAssetsUtils";
import { _decorator, assetManager, Component, SpriteFrame } from "cc";
import { GlobalI18n } from "../../config/GlobalI18n";
import { GlobalRes } from "../assets/GlobalRes";

const { ccclass, property } = _decorator;

@ccclass("I18nSprite")
export class I18nSprite extends Component {
    @property
    pathTemplate = "";

    /** 已有的无语种后缀美术在语种候选全部缺失时继续使用。 */
    @property
    fallbackPath = "";

    /** 帧组按 0 起始替换 {frame}，由调用方的播放时钟绘制。零表示单幅图。 */
    @property
    frameCount = 0;

    private stop?: () => void;

    /** 复用格展示新条目时更换语种图和原图，同一条目重复渲染沿用当前加载。 */
    public configure(pathTemplate: string, fallbackPath: string): void {
        if (pathTemplate === this.pathTemplate && fallbackPath === this.fallbackPath) {
            return;
        }
        this.pathTemplate = pathTemplate;
        this.fallbackPath = fallbackPath;
        if (this.enabledInHierarchy) {
            this.refresh();
        }
    }

    /** 取当前语言的完整帧组，缺帧或资源损坏时整组回退。返回的帧由标题节点持有至销毁。 */
    public async loadFrames(): Promise<readonly SpriteFrame[]> {
        const { node: owner, frameCount, pathTemplate, fallbackPath } = this;
        if (!owner?.isValid || !this.isValid) {
            throw new Error("多语言动画资源节点已销毁");
        }
        if (frameCount < 1 || !pathTemplate.includes("{frame}") || !fallbackPath.includes("{frame}")) {
            throw new Error("多语言动画缺少帧数或帧路径模板");
        }
        const pathsFor = (template: string) => Array.from({ length: frameCount },
            (_, index) => template.split("{frame}").join(String(index)));
        const load = (paths: string[]) => Promise.all(paths.map(path => GlobalRes.getSpriteFrame(owner, path)));
        for (const template of GlobalI18n.instance.spritePaths(pathTemplate)) {
            const paths = pathsFor(template);
            if (paths.every(I18nSprite.hasFrame)) {
                try {
                    return await load(paths);
                } catch (error) {
                    if (!owner.isValid || !this.isValid) {
                        throw error;
                    }
                }
            }
        }
        return load(pathsFor(fallbackPath));
    }

    /** 节点启用时立即取图，并随成功安装的语种刷新。 */
    protected onEnable(): void {
        if (this.frameCount) {
            return;
        }
        this.stop = GlobalI18n.instance.subscribe(() => this.refresh());
        this.refresh();
    }

    /** 结束本轮监听和在途赋图。 */
    protected onDisable(): void { this.release(); }
    protected onDestroy(): void { this.release(); }

    /** 仅跳过已加载包索引中缺失的语言帧，未加载的包仍由资源入口按需加载。 */
    private static hasFrame(path: string): boolean {
        const source = ResourceAssetsUtils.sprite(path);
        const bundle = assetManager.getBundle(source.bundle);
        return !bundle || !!bundle.getInfoWithPath(source.loadPath, SpriteFrame);
    }

    private refresh(): void {
        const i18n = GlobalI18n.instance;
        if (!this.frameCount && this.pathTemplate && i18n.locale) {
            let paths = i18n.spritePaths(this.pathTemplate);
            if (this.fallbackPath) {
                paths = paths.filter(I18nSprite.hasFrame);
                paths.push(this.fallbackPath);
            }
            GlobalRes.setSprite(this.node, paths, () => this.enabledInHierarchy);
        }
    }

    private release(): void {
        this.stop?.();
        this.stop = undefined;
        if (!this.frameCount && this.pathTemplate) {
            GlobalRes.setSprite(this.node, null);
        }
    }
}
