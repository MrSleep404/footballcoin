import base64
import json
from datetime import datetime, timedelta, timezone

BJ = timezone(timedelta(hours=8))

LEAGUE_NAMES = {
    "PL": "英超",
    "PD": "西甲",
    "SA": "意甲",
    "BL1": "德甲",
    "FL1": "法甲",
    "CL": "欧冠",
}

# 队名映射与 normalize_fixtures.py / team_names.json 保持一致；新增球队需同步三处。
TEAM_TLA = {
    "ARS": "阿森纳", "AVL": "阿斯顿维拉", "BOU": "伯恩茅斯", "BRE": "布伦特福德",
    "BHA": "布莱顿", "CHE": "切尔西", "CRY": "水晶宫", "EVE": "埃弗顿",
    "FUL": "富勒姆", "LEE": "利兹联", "LIV": "利物浦", "MCI": "曼城",
    "MUN": "曼联", "NEW": "纽卡斯尔联", "NFO": "诺丁汉森林", "SUN": "桑德兰",
    "TOT": "热刺", "WHU": "西汉姆联", "WOL": "狼队", "BUR": "伯恩利",
    "ALA": "阿拉维斯", "ATH": "毕尔巴鄂竞技", "ATM": "马德里竞技", "BAR": "巴塞罗那",
    "BET": "皇家贝蒂斯", "CEL": "塞尔塔", "ESP": "西班牙人", "GET": "赫塔菲",
    "GIR": "赫罗纳", "LEG": "莱加内斯", "MLL": "马略卡", "OSA": "奥萨苏纳",
    "RAY": "巴列卡诺", "RMA": "皇家马德里", "RSO": "皇家社会", "SEV": "塞维利亚",
    "VAL": "瓦伦西亚", "VIL": "比利亚雷亚尔", "VLL": "巴拉多利德", "LPA": "拉斯帕尔马斯",
    "ATA": "亚特兰大", "BOL": "博洛尼亚", "CAG": "卡利亚里", "COM": "科莫",
    "EMP": "恩波利", "FIO": "佛罗伦萨", "GEN": "热那亚", "VER": "维罗纳",
    "INT": "国际米兰", "JUV": "尤文图斯", "LAZ": "拉齐奥", "LEC": "莱切",
    "MIL": "AC米兰", "MON": "蒙扎", "NAP": "那不勒斯", "PAR": "帕尔马",
    "ROM": "罗马", "TOR": "都灵", "UDI": "乌迪内斯", "VEN": "威尼斯",
    "B04": "勒沃库森", "BAY": "拜仁慕尼黑", "BOC": "波鸿", "BMG": "门兴格拉德巴赫",
    "BVB": "多特蒙德", "FCA": "奥格斯堡", "FCU": "柏林联合", "M05": "美因茨",
    "HDH": "海登海姆", "KIE": "荷尔斯泰因基尔", "RBL": "莱比锡红牛", "SCF": "弗赖堡",
    "SGE": "法兰克福", "STP": "圣保利", "SVW": "云达不莱梅", "TSG": "霍芬海姆",
    "VFB": "斯图加特", "WOB": "沃尔夫斯堡",
    "AJA": "欧塞尔", "SCO": "昂热", "ASM": "摩纳哥", "ASSE": "圣埃蒂安",
    "FCN": "南特", "HAC": "勒阿弗尔", "LIL": "里尔", "MHSC": "蒙彼利埃",
    "NIC": "尼斯", "OL": "里昂", "OM": "马赛", "PSG": "巴黎圣日耳曼",
    "RCL": "朗斯", "RCSA": "斯特拉斯堡", "SDR": "兰斯", "SB29": "布雷斯特",
    "SRFC": "雷恩", "TFC": "图卢兹",
}

TEAM_TLA_BY_LEAGUE = {
    "PL": {"HUL": "赫尔城", "COV": "考文垂", "IPS": "伊普斯维奇", "NOT": "诺丁汉森林"},
    "PD": {
        "FCB": "巴塞罗那", "ATL": "马德里竞技", "SAN": "桑坦德竞技", "DEP": "拉科鲁尼亚",
        "LEV": "莱万特", "ELC": "埃尔切", "MAL": "马拉加",
    },
    "SA": {"FRO": "弗罗西诺内", "USL": "莱切", "SAS": "萨索洛"},
    "BL1": {
        "FCB": "拜仁慕尼黑", "KOE": "科隆", "ELV": "埃尔弗斯贝格", "HSV": "汉堡",
        "SCP": "帕德博恩", "S04": "沙尔克04", "UNB": "柏林联合",
    },
    "FL1": {
        "PFC": "巴黎FC", "LYO": "里昂", "MAR": "马赛", "REN": "雷恩", "FCL": "洛里昂",
        "TOU": "图卢兹", "LMF": "勒芒", "ETR": "特鲁瓦", "RC": "斯特拉斯堡", "ANG": "昂热",
        "BRE": "布雷斯特",
    },
    "CL": {
        "BRU": "布鲁日", "SPO": "葡萄牙体育", "LIN": "LASK林茨", "GAL": "加拉塔萨雷",
        "FEN": "费内巴切", "SHD": "顿涅茨克矿工", "VIK": "维京", "ATL": "马德里竞技",
        "PSV": "埃因霍温", "FCP": "波尔图", "AEK": "AEK雅典", "SAB": "萨巴巴库",
        "FEY": "费耶诺德", "SLP": "布拉格斯拉维亚", "SBA": "布拉迪斯拉发", "FK": "博多格林特",
    },
}

NAME_HINTS = (
    ("bayern", "拜仁慕尼黑"),
    ("barcelona", "巴塞罗那"),
    ("barça", "巴塞罗那"),
    ("atleti", "马德里竞技"),
    ("bodø", "博多格林特"),
    ("bodo", "博多格林特"),
    ("slavia", "布拉格斯拉维亚"),
    ("bratislava", "布拉迪斯拉发"),
    ("shak", "顿涅茨克矿工"),
    ("lask", "LASK林茨"),
    ("aek", "AEK雅典"),
)


def _parse(raw):
    if isinstance(raw, (dict, list)):
        return raw
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return {}


def _team_name(team, league=None):
    team = team or {}
    tla = str(team.get("tla") or "").strip().upper()
    names = TEAM_TLA_BY_LEAGUE.get(league or "", {})
    if tla and tla in names:
        return names[tla]
    if tla and tla in TEAM_TLA:
        return TEAM_TLA[tla]
    hint_text = f"{team.get('shortName') or ''} {team.get('name') or ''}".lower()
    for keyword, value in NAME_HINTS:
        if keyword in hint_text:
            return value
    return team.get("shortName") or team.get("name") or "未知球队"


def main(league_scorers: list) -> dict:
    leagues = []
    for item in league_scorers or []:
        if not isinstance(item, dict):
            continue
        code = str(item.get("code") or "").strip().upper()
        raw = _parse(item.get("scorers"))
        scorers = []
        # 免费版固定返回 top 10；这里只取前 10 并同时保留助攻字段
        for index, row in enumerate((raw.get("scorers") or [])[:10], start=1):
            if not isinstance(row, dict):
                continue
            player = row.get("player") or {}
            team = row.get("team") or {}
            scorers.append({
                "rank": index,
                "player": player.get("name") or "Unknown",
                "team": _team_name(team, code),
                "teamTla": str(team.get("tla") or "").upper() or None,
                "crest": team.get("crest") or "",
                "goals": int(row.get("goals") or 0),
                "assists": int(row.get("assists") or 0),
                "played": int(row.get("playedMatches") or 0),
            })
        if scorers:
            leagues.append({"league": code, "name": LEAGUE_NAMES.get(code, code), "scorers": scorers})

    payload = {
        "schemaVersion": 1,
        "updatedAt": datetime.now(BJ).isoformat(timespec="seconds"),
        "leagues": leagues,
    }
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    return {
        "scorers": payload,
        "syncTasks": [{
            "contentBase64": base64.b64encode(text.encode("utf-8")).decode("ascii"),
            "commitMessage": "data: 五大联赛与欧冠射手榜",
        }],
    }
