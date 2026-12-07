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

# 先按英文名识别，再退回 tla 映射，避免 FCB 这类跨联赛重复 tla 认错队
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


def _team_name(team, league):
    team = team or {}
    hint_text = f"{team.get('shortName') or ''} {team.get('name') or ''}".lower()
    for keyword, value in NAME_HINTS:
        if keyword in hint_text:
            return value
    tla = str(team.get("tla") or "").strip().upper()
    names = TEAM_TLA_BY_LEAGUE.get(league or "", {})
    if tla and tla in names:
        return names[tla]
    if tla and tla in TEAM_TLA:
        return TEAM_TLA[tla]
    return team.get("shortName") or team.get("name") or tla or "未知球队"


def _round_snapshots(matches, league):
    """按 matchday 累计积分，返回 [{round, table: {队名: 积分}}]。"""
    raw = _parse(matches)
    games = raw.get("matches") if isinstance(raw, dict) else raw
    if not isinstance(games, list):
        return []

    by_round = {}
    for match in games:
        if not isinstance(match, dict):
            continue
        if str(match.get("status") or "").upper() != "FINISHED":
            continue
        matchday = match.get("matchday")
        if matchday is None:
            continue
        full_time = (match.get("score") or {}).get("fullTime") or {}
        home_goals, away_goals = full_time.get("home"), full_time.get("away")
        if home_goals is None or away_goals is None:
            continue
        home = _team_name(match.get("homeTeam") or {}, league)
        away = _team_name(match.get("awayTeam") or {}, league)
        by_round.setdefault(int(matchday), []).append((home, away, int(home_goals), int(away_goals)))

    if not by_round:
        return []

    totals = {}

    def stat(name):
        return totals.setdefault(name, {"points": 0, "gf": 0, "ga": 0})

    snapshots = []
    for matchday in sorted(by_round):
        for home, away, home_goals, away_goals in by_round[matchday]:
            h, a = stat(home), stat(away)
            h["gf"] += home_goals
            h["ga"] += away_goals
            a["gf"] += away_goals
            a["ga"] += home_goals
            if home_goals > away_goals:
                h["points"] += 3
            elif home_goals < away_goals:
                a["points"] += 3
            else:
                h["points"] += 1
                a["points"] += 1
        # 排序规则与主流联赛一致：积分 -> 净胜球 -> 进球
        ranked = sorted(
            totals.items(),
            key=lambda kv: (-kv[1]["points"], -(kv[1]["gf"] - kv[1]["ga"]), -kv[1]["gf"], kv[0]),
        )
        snapshots.append({"round": matchday, "table": {name: item["points"] for name, item in ranked}})
    return snapshots


def main(league_matches: list) -> dict:
    leagues = []
    for item in league_matches or []:
        if not isinstance(item, dict):
            continue
        code = str(item.get("code") or "").strip().upper()
        snapshots = _round_snapshots(item.get("matches"), code)
        if len(snapshots) < 2:
            continue
        # 以最后一轮的排名顺序作为球队顺序，前端图例、配色更稳定
        teams = list(snapshots[-1]["table"].keys())
        rounds = [
            {"round": snapshot["round"], "points": [snapshot["table"].get(name) for name in teams]}
            for snapshot in snapshots
        ]
        leagues.append({"code": code, "name": LEAGUE_NAMES.get(code, code), "teams": teams, "rounds": rounds})

    if not leagues:
        return {
            "hasData": "false",
            "contentBase64": "",
            "content": "",
            "commitMessage": "",
            "leagueCount": 0,
        }

    now = datetime.now(BJ)
    payload = {
        "schemaVersion": 1,
        # 7 月之后算新赛季，与射手/预测链的赛季口径一致
        "season": now.year if now.month >= 7 else now.year - 1,
        "updatedAt": now.isoformat(timespec="seconds"),
        "source": "football-data.org",
        "leagues": leagues,
    }
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    return {
        "hasData": "true",
        "contentBase64": base64.b64encode(text.encode("utf-8")).decode("ascii"),
        "content": text,
        "commitMessage": "data: 赛季排名走势（逐轮积分）",
        "leagueCount": len(leagues),
    }
