/** 主城活动按钮的美术回归，检查原图裁切、标签绑定、触摸区域和倒计时间距。 */
import { strict as assert } from "node:assert";

interface ActivityPart {
    readonly __type__?: string;
    readonly _name?: string;
    readonly _children?: { __id__?: number }[];
    readonly _components?: { __id__?: number }[];
    readonly _target?: { __id__?: number };
    readonly _active?: boolean;
    readonly _type?: number;
    readonly _fillType?: number;
    readonly _fillStart?: number;
    readonly _fillRange?: number;
    readonly _contentSize?: { width: number; height: number };
    readonly _lpos?: { y: number };
    readonly langKey?: string;
    readonly shrink?: boolean;
}

const keys: Readonly<Record<string, string>> = {
    "BtnHeroRecommend": "4321",
    "ActivityMonthFund": "city.activity.monthlyFund",
    "ActivityHeroArrival": "990000241",
    "ActivityLoginGift": "city.activity.loginGift",
    "ActivityAdventureNotes": "commerce.adventureDiary.title",
    "ActivityPrivilege": "city.privilege",
    "ActivityFirstRecharge": "city.activity.firstTopUp",
    "ActivityDailyRecharge": "commerce.dailyPurchase.entry",
    "ActivityDevelopGift": "930010035",
    "ActivityWelfare": "city.activity.welfare",
    "ActivityLimitTime": "city.activity.eventCenter",
    "ActivityClanWar": "42040",
    "ActivityLimitGift": "city.pack",
    "ActivityWorldBoss": "42038"
};

/** 核对活动图标裁切及标题绑定，四语标题交给宿主专项逐语种渲染。 */
export function cityActivityTitles(data: ActivityPart[]): Map<string, string> {
    const captions = new Map<string, string>();
    for (const [name, key] of Object.entries(keys)) {
        const index = data.findIndex(node => node.__type__ === "cc.Node" && node._name === name);
        assert.ok(index > 0, name);
        const node = data[index];
        const components = (target: ActivityPart) => target._components!.map(ref => data[ref.__id__!]);
        const button = components(node).find(part => part.__type__ === "cc.Button");
        assert.equal(button?._target?.__id__, index, name + " 的触摸和过渡目标");
        assert.ok(components(node).some(part => part.__type__ === "e3fc0I2DZJBtqKQABUy3WRm"), name + " 的增强按钮");
        const sprite = components(node).find(part => part.__type__ === "cc.Sprite");
        if (name === "ActivityWelfare" || name === "ActivityDailyRecharge" || name === "ActivityLimitGift"
            || name === "ActivityAdventureNotes") {
            assert.equal(sprite?._type, 0, name + " 的无字图标保留完整画布");
        } else {
            assert.deepEqual([sprite?._type, sprite?._fillType, sprite?._fillStart, sprite?._fillRange],
                [3, 1, 0.35, 0.65], name + " 须裁去底部嵌字，保留原图上方图案");
        }
        const children = node._children!.map(ref => data[ref.__id__!]);
        const titles = children.filter(child => child._name === "ActivityCaption");
        assert.equal(titles.length, 1, name + " 恰好一个活动标题");
        const title = titles[0];
        const parts = components(title);
        assert.ok(title._active && parts.some(part => part.__type__ === "cc.Label"));
        assert.deepEqual(parts.filter(part => part.langKey).map(part => [part.langKey, part.shrink]), [[key, true]]);
        const timer = children.find(child => child._name?.endsWith("Countdown"));
        if (timer) {
            const size = parts.find(part => part.__type__ === "cc.UITransform")!._contentSize!;
            assert.ok(title._lpos!.y - size.height / 2 >= timer._lpos!.y, name + " 标题避开顶部锚定的阶段倒计时");
        }
        captions.set(name + "/ActivityCaption", key);
    }
    return captions;
}
