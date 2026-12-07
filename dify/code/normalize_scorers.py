import base64
import json
from datetime import datetime, timedelta, timezone

BJ = timezone(timedelta(hours=8))

# API-Football 联赛 ID -> 站点赛事代码
LEAGUE_BY_ID = {
    "39": ("PL", "英超"),
    "140": ("PD", "西甲"),
    "135": ("SA", "意甲"),
    "78": ("BL1", "德甲"),
    "61": ("FL1", "法甲"),
    "2": ("CL", "欧冠"),
}

# API-Football 英文队名 -> 中文；未命中时回退英文名，新增球队在这里补一行即可。
TEAM_NAME_ZH = {
    # 英超
    "arsenal": "阿森纳", "aston villa": "阿斯顿维拉", "bournemouth": "伯恩茅斯",
    "brentford": "布伦特福德", "brighton": "布莱顿", "brighton & hove albion": "布莱顿",
    "chelsea": "切尔西", "crystal palace": "水晶宫", "everton": "埃弗顿",
    "fulham": "富勒姆", "leeds": "利兹联", "leeds united": "利兹联",
    "liverpool": "利物浦", "manchester city": "曼城", "man city": "曼城",
    "manchester united": "曼联", "man united": "曼联", "newcastle": "纽卡斯尔联",
    "newcastle united": "纽卡斯尔联", "nottingham forest": "诺丁汉森林",
    "nottm forest": "诺丁汉森林", "sunderland": "桑德兰", "tottenham": "热刺",
    "tottenham hotspur": "热刺", "west ham": "西汉姆联", "wolves": "狼队",
    "wolverhampton wanderers": "狼队", "burnley": "伯恩利",
    # 西甲
    "alaves": "阿拉维斯", "athletic club": "毕尔巴鄂竞技", "athletic bilbao": "毕尔巴鄂竞技",
    "atletico madrid": "马德里竞技", "barcelona": "巴塞罗那", "celta vigo": "塞尔塔",
    "elche": "埃尔切", "espanyol": "西班牙人", "getafe": "赫塔菲", "girona": "赫罗纳",
    "levante": "莱万特", "mallorca": "马略卡", "osasuna": "奥萨苏纳",
    "rayo vallecano": "巴列卡诺", "real betis": "皇家贝蒂斯", "real madrid": "皇家马德里",
    "real sociedad": "皇家社会", "sevilla": "塞维利亚", "valencia": "瓦伦西亚",
    "villarreal": "比利亚雷亚尔", "real oviedo": "皇家奥维耶多",
    # 意甲
    "atalanta": "亚特兰大", "bologna": "博洛尼亚", "cagliari": "卡利亚里", "como": "科莫",
    "cremonese": "克雷莫纳", "fiorentina": "佛罗伦萨", "genoa": "热那亚",
    "hellas verona": "维罗纳", "verona": "维罗纳", "inter": "国际米兰",
    "juventus": "尤文图斯", "lazio": "拉齐奥", "lecce": "莱切", "milan": "AC米兰",
    "napoli": "那不勒斯", "parma": "帕尔马", "pisa": "比萨", "roma": "罗马",
    "sassuolo": "萨索洛", "torino": "都灵", "udinese": "乌迪内斯",
    # 德甲
    "augsburg": "奥格斯堡", "bayern munich": "拜仁慕尼黑", "bayern": "拜仁慕尼黑",
    "bayer leverkusen": "勒沃库森", "leverkusen": "勒沃库森",
    "eintracht frankfurt": "法兰克福", "frankfurt": "法兰克福",
    "borussia dortmund": "多特蒙德", "dortmund": "多特蒙德",
    "rb leipzig": "莱比锡红牛", "leipzig": "莱比锡红牛", "stuttgart": "斯图加特",
    "freiburg": "弗赖堡", "mainz 05": "美因茨", "mainz": "美因茨",
    "werder bremen": "云达不莱梅", "borussia monchengladbach": "门兴格拉德巴赫",
    "borussia moenchengladbach": "门兴格拉德巴赫", "wolfsburg": "沃尔夫斯堡",
    "union berlin": "柏林联合", "hoffenheim": "霍芬海姆", "st. pauli": "圣保利",
    "heidenheim": "海登海姆", "hamburger sv": "汉堡", "hamburg": "汉堡",
    "koln": "科隆", "fc koln": "科隆",
    # 法甲
    "paris saint germain": "巴黎圣日耳曼", "psg": "巴黎圣日耳曼", "marseille": "马赛",
    "monaco": "摩纳哥", "lille": "里尔", "lyon": "里昂", "nice": "尼斯", "lens": "朗斯",
    "strasbourg": "斯特拉斯堡", "rennes": "雷恩", "toulouse": "图卢兹", "brest": "布雷斯特",
    "auxerre": "欧塞尔", "le havre": "勒阿弗尔", "nantes": "南特", "angers": "昂热",
    "lorient": "洛里昂", "metz": "梅斯", "paris fc": "巴黎FC",
    # 欧战常见球队
    "benfica": "本菲卡", "porto": "波尔图", "sporting cp": "葡萄牙体育",
    "sporting lisbon": "葡萄牙体育", "ajax": "阿贾克斯", "psv": "埃因霍温",
    "psv eindhoven": "埃因霍温", "feyenoord": "费耶诺德", "club brugge": "布鲁日",
    "celtic": "凯尔特人", "galatasaray": "加拉塔萨雷", "fenerbahce": "费内巴切",
    "olympiacos": "奥林匹亚科斯", "copenhagen": "哥本哈根",
    "slavia prague": "布拉格斯拉维亚", "sparta prague": "布拉格斯巴达",
    "red star belgrade": "贝尔格莱德红星", "dinamo zagreb": "萨格勒布迪纳摩",
    "shakhtar donetsk": "顿涅茨克矿工", "young boys": "伯尔尼年轻人",
    "sturm graz": "格拉茨风暴", "salzburg": "萨尔茨堡红牛",
    "bodo/glimt": "博多格林特", "malmo ff": "马尔默", "malmo": "马尔默",
    "qarabag": "卡拉巴赫", "union saint-gilloise": "圣吉尔联",
    "lask": "LASK林茨", "aek athens": "AEK雅典", "slovan bratislava": "布拉迪斯拉发",
}


def _parse(raw):
    if isinstance(raw, (dict, list)):
        return raw
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return {}


def _team_name(team):
    name = str((team or {}).get("name") or "").strip()
    key = name.lower().replace("'", "").replace(".", "").strip()
    if key in TEAM_NAME_ZH:
        return TEAM_NAME_ZH[key]
    return name or "未知球队"


def _first_stat(row):
    stats = row.get("statistics") or []
    if not stats:
        return {}
    # 取出场最多的一条，兼容转会球员存在多条统计的情况
    if len(stats) > 1 and all(isinstance(x, dict) for x in stats):
        return max(stats, key=lambda x: int(((x.get("games") or {}).get("appearences")
                                             or (x.get("games") or {}).get("appearances") or 0)))
    return stats[0] if isinstance(stats[0], dict) else {}


def main(league_scorers: list) -> dict:
    leagues = []
    for item in league_scorers or []:
        if not isinstance(item, dict):
            continue
        raw_id = str(item.get("code") or "").strip()
        code, name = LEAGUE_BY_ID.get(raw_id, (raw_id, raw_id))
        body = _parse(item.get("scorers"))
        rows = body.get("response") if isinstance(body, dict) else None
        scorers = []
        # API-Football 按进球降序返回，取前 10 并保留助攻与出场
        for index, row in enumerate((rows or [])[:10], start=1):
            if not isinstance(row, dict):
                continue
            player = row.get("player") or {}
            stat = _first_stat(row)
            team = stat.get("team") or {}
            goals = stat.get("goals") or {}
            games = stat.get("games") or {}
            played = games.get("appearences")
            if played is None:
                played = games.get("appearances")
            scorers.append({
                "rank": index,
                "player": player.get("name") or "Unknown",
                "team": _team_name(team),
                "teamTla": None,
                "crest": team.get("logo") or "",
                "goals": int(goals.get("total") or 0),
                "assists": int(goals.get("assists") or 0),
                "played": int(played or 0),
            })
        if scorers:
            leagues.append({"league": code, "name": name, "scorers": scorers})

    payload = {
        "schemaVersion": 1,
        "updatedAt": datetime.now(BJ).isoformat(timespec="seconds"),
        "leagues": leagues,
    }
    if not leagues:
        # 一个赛事都没拿到（限流、开关关闭或接口报错），不写文件，避免覆盖线上已有数据
        return {"scorers": payload, "syncTasks": []}
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    return {
        "scorers": payload,
        "syncTasks": [{
            "contentBase64": base64.b64encode(text.encode("utf-8")).decode("ascii"),
            "commitMessage": "data: 五大联赛与欧冠射手榜",
        }],
    }
