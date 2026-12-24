/** 关卡与战果共用目标栏。文字由策划目标字典本地化，点亮状态采用对应一场的目标编号。 */
import { _decorator, Component, Node, Sprite } from "cc";
import { GlobalConfig } from "../../../game/config/GlobalConfig";
import { ProjectConfigStore } from "../../../game/config/ProjectConfigStore";
import { I18nText } from "../../../kernel/framework/ui/I18nText";
import { RuinsRulesUtils } from "../utils/RuinsRulesUtils";

const { ccclass, property } = _decorator;

@ccclass("RuinsGoals")
export class RuinsGoals extends Component {
    @property([Sprite]) private flags: Sprite[] = [];
    @property([Node]) private checks: Node[] = [];
    @property([I18nText]) private texts: I18nText[] = [];

    /** 保留关卡指定的排列，不跨次拼合达成条件。 */
    public show(targets: readonly number[], earned: readonly number[]): void {
        targets.forEach((id, index) => {
            const key = RuinsRulesUtils.targetKey(id);
            const text = ProjectConfigStore.instance.getConfig(GlobalConfig.Language, key)?.value;
            this.checks[index].active = earned.includes(id);
            this.flags[index].grayscale = !this.checks[index].active;
            this.texts[index].setKey("ruins.value", text ?? "");
        });
    }
}
