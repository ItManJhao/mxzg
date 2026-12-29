/** 时光神殿选将窗口。源英雄点选即返回，目标模板再展开同模材料清单，默认勾足但允许改选。 */
import { _decorator, Button, Node } from "cc";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { SuperScroll } from "../../../kernel/framework/ui/SuperScroll";
import { UILayer } from "../../../kernel/framework/ui/UILayer";
import { UIRegistry } from "../../../kernel/framework/ui/UIRegistry";
import type { TimeTemplePickerArgs, TimeTempleRow } from "../data/TimeTempleData";
import { TimeTempleUtils } from "../utils/TimeTempleUtils";
import { TimeTempleCell } from "./TimeTempleCell";
import { TimeTempleDialog } from "./TimeTempleDialog";

const { ccclass, property } = _decorator;

@UIRegistry.view({
    id: "time-temple-picker",
    prefab: "bundles/module/timetemple/prefabs/TimeTemplePickerView",
    layer: UILayer.Popup,
    hostId: "remake-modal",
    cache: false,
    allowMultiple: false,
    modal: { mask: true, closeOnOutside: true },
})
@ccclass("TimeTemplePickerView")
export class TimeTemplePickerView extends TimeTempleDialog<TimeTemplePickerArgs> {
    @property(I18nText) private hint!: I18nText;
    @property(I18nText) private summary!: I18nText;
    @property(Node) private empty!: Node;
    @property(SuperScroll) private board!: SuperScroll;
    @property(Button) private back!: Button;
    @property(Button) private submit!: Button;

    private target?: TimeTempleRow;
    private count = 0;
    private readonly ids = new Set<string>();

    /** 材料筛选始终从服务端可用集合开始。刷新时保留仍有效的选择。 */
    public onOpen(): void {
        this.bindScroll<TimeTempleRow>(this.board, (node, row) => {
            const selected = this.target ? this.ids.has(row.id) : row.templateId === this.args!.target;
            node.getComponent(TimeTempleCell)!.show(row, this.count, selected && !row.blocked);
        }, row => this.select(row));
        this.onClick(this.back, () => {
            this.target = undefined;
            this.refresh();
        });
        this.onClick(this.submit, () => {
            if (!this.target || this.ids.size !== this.count) {
                this.toast("socket.failure.TIME_TEMPLE_MATERIAL");
                return;
            }
            this.choose({ ...this.target, materialIds: Array.from(this.ids) });
        });
        this.show(() => this.refresh());
    }

    private refresh(): void {
        const state = this.controller.model.overview;
        if (!state) {
            this.close();
            return;
        }
        const { sourceId, tab } = this.args!;
        const heroes = this.heroes;
        const source = heroes.find(hero => hero.id === sourceId);
        let rows: TimeTempleRow[];
        if (sourceId) {
            if (!source || source.resonance !== undefined || !state.sources.some(row => row.heroId === sourceId && !row.switchBlock)) {
                this.close();
                return;
            }
            this.count = TimeTempleUtils.recipe(source)!.count;
            rows = TimeTempleUtils.targets(state, heroes, source);
            if (this.target) {
                this.target = rows.find(row => row.templateId === this.target!.templateId && !row.blocked);
            }
            this.hint.setKey(this.target ? "timeTemple.materialHint" : "timeTemple.targetHint", this.count);
        } else {
            rows = TimeTempleUtils.sources(state, heroes, tab);
            this.hint.setKey(tab === "switch" ? "timeTemple.switchHint" : "timeTemple.rollbackHint");
        }
        if (this.target) {
            const { templateId, materialIds } = this.target;
            this.ids.forEach(id => {
                if (!materialIds!.includes(id)) {
                    this.ids.delete(id);
                }
            });
            rows = materialIds!.map(id => ({ id, templateId, star: 5, level: 1, blocked: "" }));
            this.summary.setKey("timeTemple.selected", this.ids.size, this.count);
        } else {
            this.summary.setKey(sourceId ? "timeTemple.pickTarget" : "timeTemple.pickSource");
        }
        this.empty.active = !rows.length;
        this.submit.node.active = this.back.node.active = !!this.target;
        this.board.list.setData(rows);
    }

    /** 材料先按服务端许可与名册顺序勾选，再允许手动指定到实例。 */
    private select(row: TimeTempleRow): void {
        if (row.blocked) {
            this.toast("socket.failure." + row.blocked);
            return;
        }
        if (this.target) {
            if (!this.ids.delete(row.id) && this.ids.size < this.count) {
                this.ids.add(row.id);
            }
        } else if (row.materialIds) {
            this.target = row;
            this.ids.clear();
            const previous = this.args!.materialIds.filter(id => row.materialIds!.includes(id));
            const chosen = previous.length === this.count ? previous : row.materialIds.slice(0, this.count);
            chosen.forEach(id => this.ids.add(id));
        } else {
            this.choose(row);
            return;
        }
        this.refresh();
    }

    private choose(row: TimeTempleRow): void {
        this.args!.choose(row);
        this.close();
    }
}
