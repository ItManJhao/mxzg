"""导出公会战胜负邮件、公告文本和按原权重抽取的宝箱掉落。"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, loose_rows, open_book


TARGET = ROOT / "backend/src/main/resources/gameplay/guild-war-reward-rules.json"
MAIL_SCENE_BY_OUTCOME = {1: 33, 2: 34}
WIN_NOTICE = 5


def rewards(row):
    """把旧表附件转成通用发奖计划的物品编号和数量。"""
    return [
        {"itemId": item["item_type"], "quantity": item["item_num"]}
        for item in json.loads(row["reward"])
    ]


def project():
    """将原表和简体语言文本关联后生成活动奖励配置，缺项视为源表漂移。"""
    mail = {row["idx"]: row for row in loose_rows(DEFAULT_SRC / "mail.xlsx", "mail")}
    notice = next(
        row for row in loose_rows(DEFAULT_SRC / "notice.xlsx", "notice") if row["idx"] == WIN_NOTICE
    )
    if json.loads(notice["channel"]) != [3] or json.loads(notice["param"]):
        raise ValueError("原公会战获胜公告必须是无占位参数的公会频道公告")
    text_ids = {notice["chat_lang"]}
    for scene in MAIL_SCENE_BY_OUTCOME.values():
        text_ids.update((mail[scene]["title_lang"], mail[scene]["content_lang"]))
    language = read_language(text_ids)
    attachments = {
        row["kind"]: rewards(row)
        for row in loose_rows(DEFAULT_SRC / "clanwarallreward.xlsx", "clanwarreward")
    }
    if set(attachments) != set(MAIL_SCENE_BY_OUTCOME):
        raise ValueError("公会战胜负邮件档位不完整")
    pool = {kind: [] for kind in MAIL_SCENE_BY_OUTCOME}
    for row in sorted(loose_rows(DEFAULT_SRC / "clanwarreward.xlsx", "clanwarreward"), key=lambda value: value["idx"]):
        items = rewards(row)
        if not isinstance(row["chance"], int) or row["chance"] <= 0 or len(items) != 1:
            raise ValueError(f"公会战宝箱 {row['idx']} 缺少正权重或单件奖励")
        pool[row["kind"]].append({"weight": row["chance"], "reward": items[0]})
    outcomes = []
    for kind, scene in MAIL_SCENE_BY_OUTCOME.items():
        template = mail[scene]
        if (
            not attachments[kind] or not pool[kind]
            or json.loads(template["title_param"]) or json.loads(template["content_param"])
        ):
            raise ValueError(f"公会战奖励 {scene} 缺附件、掉落池或需要额外邮件参数")
        outcomes.append({
            "kind": kind,
            "title": language[template["title_lang"]],
            "content": language[template["content_lang"]],
            "rewards": attachments[kind],
            "boxes": pool[kind],
        })
    return {"noticeId": WIN_NOTICE, "winNotice": language[notice["chat_lang"]], "outcomes": outcomes}


def read_language(ids):
    """只读取五条使用的原工作簿文本，保留与项目语言导出一致的 key/value 列。"""
    book = open_book(DEFAULT_SRC / "language.xlsx")
    try:
        rows = book["language"].iter_rows(values_only=True)
        next(rows)
        next(rows)
        columns = next(rows)
        key_index = columns.index("key")
        value_index = columns.index("value")
        result = {}
        for row in rows:
            if row[key_index] in ids:
                result[row[key_index]] = row[value_index]
                if len(result) == len(ids):
                    return result
        raise ValueError("公会战邮件或公告缺少简体文本")
    finally:
        book.close()


def main():
    """默认核对已有 JSON，--write 生成服务端实际使用的配置。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    options = parser.parse_args()
    expected = json_content(project())
    if options.write:
        TARGET.write_text(expected, encoding="utf-8")
    elif TARGET.read_text(encoding="utf-8") != expected:
        raise SystemExit("公会战奖励配置已漂移，请检查原表或重新导出")
    print("公会战胜负奖励、公告和宝箱权重配置一致")


if __name__ == "__main__":
    main()
