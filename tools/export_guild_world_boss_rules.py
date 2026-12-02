"""从同名策划工作簿导出公会世界首领的排期、战斗阵容和排名奖励。

默认检查服务端发行投影和客户端守军校验目录，显式使用 --write 更新。
策划工作簿与日服对应表一致。
"""

import argparse
import json

from export_gameconfig import DEFAULT_SRC, ROOT, json_content, loose_rows


TARGET = ROOT / "backend/src/main/resources/gameplay/guild-world-boss-rules.json"
CLIENT_ROSTERS = ROOT / "client/assets/scripts/game/config/GuildWorldBossReplayRoster.generated.ts"
DAY_SECONDS = 86_400


def rows(table, sheet="adventurereward"):
    """读取项目内保留原表标签的策划工作表。"""
    return loose_rows(DEFAULT_SRC / f"{table}.xlsx", sheet)


def positive(value, field):
    """确保策划列是正整数，缺值和非整数会中止导出。"""
    if type(value) is not int or value < 1:
        raise ValueError(f"公会世界首领配置 {field} 必须是正整数")
    return value


def schedules(settings):
    """按周日零点到下周日零点衔接各自然日的活动边界。"""
    schedule = []
    for row in sorted(rows("clanworldbossstage", "Sheet1"), key=lambda item: item["idx"]):
        day = len(schedule)
        forecast = positive(row["forecast_time"], "预告截止")
        challenge = positive(row["challenge_time"], "挑战截止")
        plunder = positive(row["rob_time"], "掠夺截止")
        end = positive(row["space_time"], "休战截止")
        if row["idx"] != day + 1 or not day * DAY_SECONDS < forecast < challenge < plunder < end:
            raise ValueError(f"公会世界首领第 {day + 1} 日的阶段顺序无效")
        if end != (day + 1) * DAY_SECONDS or row["next_round"] != (day + 1) % 7 + 1:
            raise ValueError(f"公会世界首领第 {day + 1} 日没有衔接下一自然日")
        max_challenges = positive(row["max_challenge"], "挑战次数")
        max_plunders = positive(row["max_rob"], "掠夺次数")
        if max_challenges != settings["clan_world_boss_challenge_times"] or max_plunders != settings["clan_world_boss_rob_times"]:
            raise ValueError("公会世界首领阶段表与系统表的次数不一致")
        schedule.append({
            "challengeStart": forecast - day * DAY_SECONDS,
            "plunderStart": challenge - day * DAY_SECONDS,
            "settlementStart": plunder - day * DAY_SECONDS,
            "challengeCooldownSeconds": positive(row["challenge_cd"], "挑战冷却"),
            "maxChallenges": max_challenges,
            "plunderCooldownSeconds": positive(row["rob_cd"], "掠夺冷却"),
            "maxPlunders": max_plunders,
        })
    if len(schedule) != 7:
        raise ValueError("公会世界首领排期必须覆盖一周七个自然日")
    return schedule


def ranks(table, item_ids):
    """保留有效且相邻的名次区间，确保每项邮件附件来自物品目录。"""
    groups = {}
    for row in sorted(rows(table), key=lambda item: (item["reward_rank_type"], item["rank_low"])):
        group = groups.setdefault(positive(row["reward_rank_type"], "排名奖组"), [])
        first = positive(row["rank_low"], "最低排名")
        last = positive(row["rank_up"], "最高排名")
        if first != (group[-1]["last"] + 1 if group else 1) or last < first:
            raise ValueError(f"公会世界首领奖励排名不连续：{table} 第 {row['idx']} 行")
        rewards = [{
            "itemId": positive(item["item_type"], "排名奖励物品"),
            "quantity": positive(item["item_num"], "排名奖励数量"),
        } for item in json.loads(row["rank_reward"])]
        ids = {reward["itemId"] for reward in rewards}
        if not rewards or len(ids) != len(rewards) or not ids <= item_ids:
            raise ValueError(f"公会世界首领排名附件缺失、重复或未知：{table} 第 {row['idx']} 行")
        group.append({"first": first, "last": last, "rewards": rewards})
    return groups


def enemies():
    """过滤空阵位并保留真实守军的属性顺序、64 位数值和阵位。"""
    teams = {}
    for row in sorted(rows("clanworldbossmission"), key=lambda item: (item["turn"], item["pos"])):
        attrs, equipment, runes = (json.loads(row[field]) for field in ("attr", "equipment", "runes"))
        if equipment or runes:
            raise ValueError(f"公会世界首领守军 {row['idx']} 需要接入装备或符文")
        if row["hero_type"] == 0:
            if row["hero_level"] or row["hero_star"] or attrs:
                raise ValueError(f"公会世界首领守军 {row['idx']} 的空阵位仍有英雄属性")
            continue
        position = positive(row["pos"], "守军阵位")
        team = teams.setdefault(positive(row["turn"], "守军所属轮换"), [])
        if position > 8 or any(member["position"] == position for member in team):
            raise ValueError(f"公会世界首领守军 {row['idx']} 的阵位无效或重复")
        team.append({
            "configId": positive(row["idx"], "守军行号"),
            "position": position,
            "template": positive(row["hero_type"], "守军英雄模板"),
            "level": positive(row["hero_level"], "守军等级"),
            "star": positive(row["hero_star"], "守军星级"),
            "modifiers": row["attr"],
            "equipment": row["equipment"],
            "runes": row["runes"],
        })
    return teams


def project():
    """将原表中的首领、阵位及奖励组按轮换编号合并，导出独立排期。"""
    settings = {row["key"]: row["value"] for row in rows("system", "system") if "value" in row}
    item_ids = {item["idx"] for item in rows("item", "item")}
    guild_rewards = ranks("clanworldbossrewardclan", item_ids)
    role_rewards = ranks("clanworldbossrewardplayer", item_ids)
    teams = enemies()
    bosses = []
    for row in sorted(rows("clanworldboss"), key=lambda item: item["round"]):
        boss_id = row["round"]
        if boss_id != len(bosses) + 1 or boss_id not in teams or not row["map"]:
            raise ValueError(f"公会世界首领轮换、地图或阵容缺失：{boss_id}")
        bosses.append({
            "id": boss_id,
            "templateId": positive(row["boss_type"], "首领展示模板"),
            "level": positive(row["level"], "首领展示等级"),
            "star": positive(row["star"], "首领展示星级"),
            "map": row["map"],
            "enemies": teams[boss_id],
            "guildRewards": guild_rewards[row["reward_rank_type_clan"]],
            "roleRewards": role_rewards[row["reward_rank_type_player"]],
        })
    if not bosses or {boss["id"] for boss in bosses} != set(teams):
        raise ValueError("公会世界首领轮换与战斗守军无法一一对应")
    plunder_ratio = positive(settings["clan_world_boss_rob_rate"], "掠夺万分比")
    if plunder_ratio > 10_000:
        raise ValueError("公会世界首领掠夺率超过 100%")
    lineup = next(row for row in rows("battleformation", "Sheet1") if row["idx"] == 7)
    return {
        "openDays": positive(settings["clan_world_boss_open_day"], "开服等待天数"),
        "minimumHeroLevel": positive(lineup["hero_need_level"], "独立阵容英雄门槛"),
        "damagePerPoint": positive(settings["clan_world_boss_damage_to_point"], "每点积分的伤害"),
        "plunderRatio": plunder_ratio,
        "searchRange": positive(settings["clan_world_boss_search_range"], "掠夺搜索排名范围"),
        "maxRecord": positive(settings["clan_world_boss_max_record"], "掠夺记录数"),
        "schedule": schedules(settings),
        "bosses": bosses,
    }


def main():
    """校验已发布的投影，或在指定写入参数时用当前策划数据更新。"""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    write = parser.parse_args().write
    config = project()
    for path, expected in [(TARGET, json_content(config)), (CLIENT_ROSTERS, replay_rosters(config))]:
        if not path.exists() or path.read_text(encoding="utf-8") != expected:
            if not write:
                raise SystemExit(f"公会世界首领配置与策划源不同：{path.name}，请检查后使用 --write")
            path.write_text(expected, encoding="utf-8", newline="\n")
    print("公会世界首领规则与客户端守军目录符合发行投影")


def replay_rosters(config):
    """原阵位、英雄模板、等级和星级用于客户端校验冻结战报。"""
    lines = [
        "/** 由 tools/export_guild_world_boss_rules.py 生成，用于校验世界首领战报守军。 */",
        "export const GUILD_WORLD_BOSS_REPLAY_ROSTERS: Readonly<Record<number,",
        "    readonly (readonly [number, number, number, number])[]>> = {",
    ]
    for boss in config["bosses"]:
        team = [[enemy["position"], enemy["template"], enemy["level"], enemy["star"]] for enemy in boss["enemies"]]
        lines.append(f'    {boss["id"]}: {json.dumps(team)},')
    return "\n".join([*lines, "};", ""])


if __name__ == "__main__":
    main()
