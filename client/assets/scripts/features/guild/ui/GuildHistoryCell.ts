/** 公会历史虚拟行。由 GuildHistoryView 复用，日期标题和事件正文共用同一行高。 */
import { _decorator, Component, Label, Node } from "cc";
import type { GuildHistoryRow } from "../data/GuildViewData";

const { ccclass, property } = _decorator;

@ccclass("GuildHistoryCell")
export class GuildHistoryCell extends Component {
    @property(Node) private _dateBar: Node | null = null;
    @property(Label) private _date: Label | null = null;
    @property(Node) private _entry: Node | null = null;
    @property(Label) private _text: Label | null = null;

    /** 换绑时同步显隐两种行。正文只写入普通 Label，昵称中的标记不作为富文本执行。 */
    public render(row: GuildHistoryRow): void {
        this._dateBar!.active = !!row.date;
        this._entry!.active = !row.date;
        this._date!.string = row.date;
        this._text!.string = row.text;
    }
}
