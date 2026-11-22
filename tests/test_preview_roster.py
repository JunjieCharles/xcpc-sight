from copy import deepcopy

import pytest

from core import DefaultNormalizer
from scripts.preview_roster import (
    ONLINE_CONTEST_IDS,
    attach_online_ranks,
    online_rank_index,
    parse_identity_roster,
    parse_roster_rows,
)

HEADERS = ["学校或单位", "中文队名", "类型", "队员1", "队员2", "队员3", "队伍 ID", "ICPC1"]


def frozen_regional_normalizer(path):
    from scripts.generate_preview_data import load_normalizer

    normalizer = load_normalizer(path)
    # These frozen snapshots predate the Nanjing aliases; never backfill them.
    new_aliases = {DefaultNormalizer().school(name) for name in [
        "蒙古国立大学(Монгол Улсын Их Сургууль)", "上海楷登电子科技有限公司",
        "上海洛谷网络科技有限公司", "上海顽岩私募基金管理有限公司",
    ]}
    return DefaultNormalizer(school_aliases={
        alias: canonical for alias, canonical in normalizer.school_aliases.items()
        if alias not in new_aliases
    }, member_aliases=normalizer.member_aliases)


def test_reviewed_identity_roster_keeps_eligibility_and_ignores_scores():
    rows = [{"school": "学校", "name": "女队", "members": ["甲", "乙"],
             "excluded": False, "ratings": {"untrusted": 9999}},
            {"school": "学校", "name": "打星女队", "members": ["丙"], "excluded": True}]
    parsed = parse_identity_roster({"teams": rows})
    assert [t.excluded for t in parsed] == [False, True]
    assert parsed[0].members == ("甲", "乙")
    assert [t.source_index for t in parsed] == [0, 1]
    with pytest.raises(ValueError, match="duplicate team identity"):
        parse_identity_roster({"teams": [rows[0], rows[0]]})
    for key, value in [("excluded", None), ("excluded", "女队"), ("members", []),
                       ("members", ["甲", "甲"]), ("members", ["=BAD()"]),
                       ("school", None), ("members", [""])]:
        with pytest.raises(ValueError):
            parse_identity_roster({"teams": [{**rows[0], key: value}]})

CCPC_HEADERS = ["序号", "所属学校", "中文队名", "队员1姓名", "队员2姓名", "队员3姓名", "教练姓名"]


PRINT_HEADERS = ["序号", "中文队名", "所属学校", "队员1", "队员2", "队员3", "教练", "队伍类型"]


def test_ccpc_print_roster_preserves_eligibility_and_skips_statistics():
    rows = [PRINT_HEADERS,
            [1, "队伍", "学校", "甲", "乙", "丙", "=PRIVATE()", "正式"],
            [2, "星队", "学校", "丁", "无无", "无无", "教练", "打星"],
            [None], ["统计", None, None, "=COUNTA(D2:D3)"]]
    teams = parse_roster_rows(rows)
    assert [t.excluded for t in teams] == [False, True]
    assert [t.members for t in teams] == [("甲", "乙", "丙"), ("丁",)]
    assert [t.source_index for t in teams] == [0, 1]
    with pytest.raises(ValueError, match="row 6: unexpected row"):
        parse_roster_rows([*rows, rows[1]])
    with pytest.raises(ValueError, match="duplicate team ID"):
        parse_roster_rows([PRINT_HEADERS, rows[1], rows[1]])


@pytest.mark.parametrize("column,value", [(0, True), (0, "统计"), (2, None),
                                         (3, "=BAD()"), (7, None), (7, "未知")])
def test_ccpc_print_roster_rejects_invalid_rows(column, value):
    row = [1, "队伍", "学校", "甲", "乙", "丙", "教练", "正式"]
    row[column] = value
    with pytest.raises(ValueError, match="roster row 2"):
        parse_roster_rows([PRINT_HEADERS, row])


def test_ccpc_roster_ignores_coach_and_preserves_identities():
    row = [1, "学校", "队伍", "张三", "李四", "王五", "=PRIVATE()"]
    teams = parse_roster_rows([["标题"], CCPC_HEADERS, row])
    assert len(teams) == 1
    assert teams[0].members == ("张三", "李四", "王五")
    assert teams[0].school == "学校"
    assert teams[0].name == "队伍"
    assert teams[0].source_index == 0
    assert not teams[0].excluded
    with pytest.raises(ValueError, match="row 4: duplicate team ID"):
        parse_roster_rows([["标题"], CCPC_HEADERS, row, row])


@pytest.mark.parametrize("column,value", [(0, None), (0, True), (0, 0), (1, None),
                                          (3, "=BAD()"), (4, "张三")])
def test_ccpc_roster_rejects_invalid_identity_with_source_row(column, value):
    row = [1, "学校", "队伍", "张三", "李四", "王五", "教练"]
    row[column] = value
    with pytest.raises(ValueError, match="roster row 4"):
        parse_roster_rows([["标题"], CCPC_HEADERS, [None], row])


def test_roster_uses_only_identities_and_preserves_order():
    rows = [["title"], HEADERS, ["学校", "队伍", "正式", "张三", "李四", None, "id", "=1/0"]]
    teams = parse_roster_rows(rows)
    assert teams[0].members == ("张三", "李四")
    assert teams[0].source_index == 0
    assert not teams[0].excluded
    changed = deepcopy(rows)
    changed[2][-1] = 9999
    assert parse_roster_rows(changed) == teams
    changed[2][2] = "打星"
    assert parse_roster_rows(changed)[0].excluded


@pytest.mark.parametrize("column,value", [(0, None), (2, "未知"), (3, "=BAD()"), (6, None)])
def test_roster_reports_bad_identity_with_row(column, value):
    row = ["学校", "队伍", "正式", "张三", None, None, "id", 1]
    row[column] = value
    with pytest.raises(ValueError, match="roster row 2"):
        parse_roster_rows([HEADERS, row])


def test_roster_rejects_duplicate_ids_and_missing_header():
    row = ["学校", "队伍", "正式", "张三", None, None, "id", 1]
    with pytest.raises(ValueError, match="duplicate team ID"):
        parse_roster_rows([HEADERS, row, row])
    with pytest.raises(ValueError, match="missing identity headers"):
        parse_roster_rows([["unrelated"]])


def sample_series():
    return {
        "contests": [{"id": id, "startAt": "2026-09-19T13:00:00+08:00"}
                     for id in ONLINE_CONTEST_IDS],
        "competitors": [
            {"school": school, "member": name, "participations": [
                {"contestIndex": i, "contestRank": rank} for i, rank in enumerate(ranks)
                if rank is not None
            ]}
            for school, name, ranks in [
                ("学校", "张三", [10, 40, None]), ("旧校名", "张三", [12, 30, 9]),
                ("学校", "李四", [20, 5, None]), ("另一学校", "张三", [1, 1, 1]),
            ]
        ],
    }


def test_online_matching_alias_reorganization_missing_and_order():
    normalizer = DefaultNormalizer(school_aliases={"旧校名": "学校"})
    series = sample_series()
    index = online_rank_index(series, normalizer, "2026-10-18T00:00:00+08:00")
    teams = [{"school": "学校", "members": [{"name": name}]
              } for name in ["张三", "新队员"]]
    teams.append({"school": "学校", "members": [{"name": "张三"}, {"name": "李四"}]})
    attach_online_ranks(teams, index, normalizer)
    assert teams[0]["onlineRanks"] == [10, 30, 9]
    assert teams[1]["onlineRanks"] == [None, None, None]
    assert teams[2]["onlineRanks"] == [10, 5, 9]
    series["competitors"].reverse()
    assert online_rank_index(series, normalizer, "2026-10-18T00:00:00+08:00") == index


def test_online_sources_require_all_three_past_contests_and_positive_ranks():
    series = sample_series()
    with pytest.raises(ValueError, match="precede"):
        online_rank_index(series, DefaultNormalizer(), "2026-09-19T13:00:00+08:00")
    series["competitors"][0]["participations"][0]["contestRank"] = 0
    with pytest.raises(ValueError, match="invalid rank"):
        online_rank_index(series, DefaultNormalizer(), "2026-10-18T00:00:00+08:00")
    series["contests"].pop()
    with pytest.raises(ValueError, match="expected both"):
        online_rank_index(series, DefaultNormalizer(), "2026-10-18T00:00:00+08:00")


@pytest.mark.parametrize("contest_id,count", [("icpc-2026-xian", 418),
                                             ("ccpc-2026-changchun", 336),
                                             ("icpc-2026-chengdu", 328),
                                             ("icpc-2026-wuhan", 438)])
def test_published_regional_ranks_and_ratings_match_local_series(contest_id, count, tmp_path):
    import json
    from pathlib import Path

    from rating import normalized_lse_rating
    from scripts.generate_preview_data import PersonIndex, load_previous_series

    root = Path(__file__).parents[1]
    preview = json.loads((root / f"static/data/previews/{contest_id}.json").read_text("utf-8"))
    roster = json.loads((root / f"static/data/rosters/{contest_id}.json").read_text("utf-8"))
    normalizer = frozen_regional_normalizer(root / "config/school-aliases.json")
    series = json.loads((root / "static/data/series/2026-2027.json").read_text("utf-8"))
    # Replay only pre-contest histories after the season adds these regional results.
    from datetime import datetime

    cutoff = datetime.fromisoformat(preview["sortAt"])
    eligible = {i for i, c in enumerate(series["contests"])
                if datetime.fromisoformat(c["startAt"]) < cutoff}
    prior = []
    for person in series["competitors"]:
        history = [p for p in person["participations"] if p["contestIndex"] in eligible]
        if history:
            prior.append({**person, "finalRating": history[-1]["after"]})
    current_path = tmp_path / "pre-contest.json"
    current_path.write_text(json.dumps({"competitors": prior,
                                      "contests": [c for i, c in enumerate(series["contests"])
                                                   if i in eligible]}), encoding="utf-8")
    indexes = {
        metric: PersonIndex(load_previous_series(path)[0],
                            normalizer)
        for metric, path in [("currentSeason", current_path),
                             ("previousSeason", root / "static/data/series/2025-2026.json")]
    }
    ranks = online_rank_index(series, normalizer, preview["sortAt"])
    projected = deepcopy(preview["teams"])
    attach_online_ranks(projected, ranks, normalizer)
    assert projected == preview["teams"]
    assert len(roster["teams"]) == len(projected) == count
    for team, identity in zip(projected, roster["teams"], strict=True):
        assert team["school"] == identity["school"]
        assert team["name"] == identity["name"]
        assert team.get("excluded", False) == identity["excluded"]
        assert [m["name"] for m in team["members"]] == identity["members"]
        for metric, index in indexes.items():
            values = []
            for member in team["members"]:
                match = index.match(member["name"], team["school"])
                assert member["ratings"][metric] == (match.rating if match else None)
                if match:
                    values.append(match.rating)
            assert team["ratings"][metric] == normalized_lse_rating(values)


def test_leshan_official_manual_preserves_verified_identities_and_affiliations():
    import hashlib
    import json
    from pathlib import Path

    root = Path(__file__).parents[1] / "static/data"
    roster = json.loads((root / "rosters/ccpc-2026-leshan.json").read_text("utf-8"))
    preview = json.loads((root / "previews/ccpc-2026-leshan.json").read_text("utf-8"))
    assert roster["source"]["file"] == "2026年CCPC（乐山）比赛手册.pdf"
    assert roster["source"]["pdfPages"] == [22, 32]
    assert roster["source"]["printedPages"] == [20, 30]
    assert "sheet" not in roster["source"]
    assert preview["teamSource"]["title"] == roster["source"]["file"]
    assert preview["teamSource"]["url"] == roster["source"]["url"] == (
        "./sources/ccpc-2026-leshan-manual.pdf"
    )
    pdf = root.parent / preview["teamSource"]["url"].removeprefix("./")
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == roster["source"]["sha256"] == (
        "29af971938ca8e0197d8b8d134ee231ddc348b77e16e018cd225153b19754758"
    )
    # All 348 identities match the manual after ignoring layout whitespace and
    # eligibility stars; retain existing display spelling and snapshot order.
    assert hashlib.sha256(json.dumps(
        roster["teams"], ensure_ascii=False, separators=(",", ":")
    ).encode()).hexdigest() == "04312ba1dc8b06f64078c855522e3998357976072cef0d9917f5a8ea276aed76"
    assert len(roster["teams"]) == 348
    assert sum(not t["excluded"] for t in roster["teams"]) == 300
    assert sum(len(t["members"]) for t in roster["teams"]) == 1039
    summaries = json.loads((root / "regional-cutoffs/2026-2027.json").read_text("utf-8"))
    summary = next(c for c in summaries["contests"] if c["id"] == preview["id"])
    assert summary["sources"]["rosterSha256"] == roster["source"]["sha256"]
    assert summary["sources"]["rosterUrl"] == preview["teamSource"]["url"]
    assert summary["cutoffs"] == {"cup": 11, "gold": 71, "silver": 213, "bronze": 462}
    for index, school, name, members, ranks in [
        (21, "北京邮电大学", "橙雨星瞳", ["安澍", "冯仁宇", "安奕轩"], [240, 218, 109]),
        (313, "郑州轻工业大学", "燎原之盒", ["杜永恒", "牛培宇", "李俊芃"],
         [1217, 1085, 1036]),
    ]:
        assert roster["teams"][index] == {
            "school": school, "name": name, "members": members, "excluded": False,
        }
        assert preview["teams"][index]["onlineRanks"] == ranks
    assert not {"三只企鹅", "轻度睡眠"} & {t["name"] for t in roster["teams"]}
    for school, count in [("四川省成都市树德中学", 5), ("四川省泸州高级中学校", 2),
                          ("个人参赛", 4)]:
        teams = [t for t in roster["teams"] if t["school"] == school]
        assert len(teams) == count
        assert all(t["excluded"] for t in teams)


def test_xian_manual_starred_teams_and_two_member_team():
    import json
    from pathlib import Path

    root = Path(__file__).parents[1]
    preview = json.loads((root / "static/data/previews/icpc-2026-xian.json").read_text("utf-8"))
    assert [team["name"] for team in preview["teams"] if team["excluded"]] == [
        "梦熊-PKU-1", "突然的陀螺", "梦熊信奥-D 类参赛", "动态仙人掌批发",
        "2026 感受内训 ACM 组队", "注意力大赛注意力战队", "海底小纵队", "不知道",
        "常常一等", "葫芦娃救爷爷", "没有赵哥的日子", "照输君", "信竞少女の廻天",
        "向着星辰与深渊", "西河谷底的发条公主",
    ]
    assert all(not team["excluded"] for team in preview["teams"][:403])
    assert all(team["excluded"] for team in preview["teams"][403:])
    assert [team["sourceIndex"] for team in preview["teams"]] == list(range(418))
    assert len({team["id"] for team in preview["teams"]}) == 418
    foshan = next(team for team in preview["teams"] if team["school"] == "佛山大学")
    assert [m["name"] for m in foshan["members"]] == ["刘骏学", "陈凯鹏"]
    assert preview["matchingSummary"]["members"] == 1253
    for metric in preview["metricSources"]:
        key = metric["id"]
        assert preview["matchingSummary"][key] == sum(
            member["ratings"][key] is not None
            for team in preview["teams"] for member in team["members"]
        )


def test_chengdu_official_source_is_original_pdf():
    import hashlib
    import json
    from pathlib import Path

    static = Path("static")
    preview = json.loads((static / "data/previews/icpc-2026-chengdu.json").read_text("utf-8"))
    assert preview["teamSource"]["url"] == "./sources/icpc-2026-chengdu-manual.pdf"
    assert preview["teamSource"]["title"] == (
        "“华为杯”第51届ICPC国际大学生程序设计竞赛亚洲区域赛（成都）参赛手册.pdf"
    )
    pdf = static / preview["teamSource"]["url"].removeprefix("./")
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == (
        "10526a069e7b69a1abd6f16fbb53a948325bb7e8f7f6b2df9526ee5d8dc0f257"
    )


def test_published_official_sources_match_reviewed_files():
    import hashlib
    import json
    from pathlib import Path

    static = Path(__file__).parents[1] / "static"
    xian = json.loads((static / "data/previews/icpc-2026-xian.json").read_text("utf-8"))
    roster = json.loads((static / "data/rosters/icpc-2026-xian.json").read_text("utf-8"))
    pdf = static / xian["teamSource"]["url"].removeprefix("./")
    assert pdf.suffix == ".pdf"
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == roster["sourceSha256"]
    changchun = json.loads((static / "data/previews/ccpc-2026-changchun.json").read_text("utf-8"))
    roster = json.loads((static / "data/rosters/ccpc-2026-changchun.json").read_text("utf-8"))
    pdf = static / changchun["teamSource"]["url"].removeprefix("./")
    assert pdf.name == "ccpc-2026-changchun-manual.pdf"
    assert changchun["teamSource"]["title"] == roster["source"]
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == roster["sourceSha256"] == (
        "386f3093f33ad88fe16d9f47d71f42815325e808cdf13dc4900312613f9d7497"
    )
    tianjin = next(t for t in roster["teams"] if t["school"] == "天津商业大学")
    assert tianjin["members"] == ["肖卫东", "魏泽鸣", "李洳帆"]
    assert sum(not t["excluded"] for t in roster["teams"]) == 300
    assert sum(len(t["members"]) for t in roster["teams"]) == 1007
    # Historical image sources remain available for existing links.
    gallery = static / "sources/ccpc-2026-changchun"
    html = (gallery / "index.html").read_text("utf-8")
    assert len(roster["statusSources"]) == html.count("<img ") == 10
    assert not list(gallery.glob("*.xlsx"))
    assert ".xlsx" not in html
    offsets = []
    for page in [7, 9, 4, 1, 6, 3, 5, 2, 8, 10]:
        source = roster["statusSources"][page - 1]
        digest = hashlib.sha256((gallery / source["file"]).read_bytes()).hexdigest()
        assert digest == source["sha256"]
        offsets.append(html.index(f'src="{source["file"]}"'))
    assert offsets == sorted(offsets)


def test_changchun_image_statuses_match_all_marked_teams():
    import json
    from pathlib import Path

    root = Path(__file__).parents[1]
    path = root / "static/data/previews/ccpc-2026-changchun.json"
    preview = json.loads(path.read_text("utf-8"))
    expected = {
        "该消息类型暂不支持查看", "兰德1队", "兰德2队", "兰德3队",
        "SET.部乐俱技竞子电搏滔", "被孤立的退役老哥和前途无量的学弟学妹", "运行时叛逆者",
        "德强", "平头弟", "平头哥", "哈理工202603CC", "征集雷霆队名",
        "主播我第一次打ccpc能不能赏我块牌啊", "天青色等烟雨", "帮我开下A103",
        "故障吉奇人", "卡卡", "没想好叫什么", "皮卡丘站起来是皮卡兵", "前有绝景",
        "时代码戏团", "我也要AC吗", "倚兰", "追忆", "区↺凶", "辽实东师附中联队",
        "我们常常追忆追忆", "网瘾战队", "掉进兔子洞", "默默不语", "贪得吴彦组",
        "云斗学院-星火燎原", "doro骑士团", "吃不完三菜一汤", "和光同尘", "正在启动",
    }
    assert {team["name"] for team in preview["teams"] if team["excluded"]} == expected
    female = next(team for team in preview["teams"] if team["name"] == "力拔山兮")
    assert female["school"] == "长春工业大学"
    assert not female["excluded"]
    hunan = next(team for team in preview["teams"] if team["school"] == "湖南农业大学")
    assert hunan["name"] == "零罚时"
    assert [m["name"] for m in hunan["members"]] == ["黄瑞莎", "周静", "颜诗祺"]
    assert not hunan["excluded"]


def test_wuhan_official_manual_and_all_reviewed_identities():
    import hashlib
    import json
    import re
    from pathlib import Path

    root = Path(__file__).parents[1]
    normalizer = frozen_regional_normalizer(root / "config/school-aliases.json")
    roster = json.loads((root / "static/data/rosters/icpc-2026-wuhan.json").read_text("utf-8"))
    preview = json.loads((root / "static/data/previews/icpc-2026-wuhan.json").read_text("utf-8"))
    pdf = root / "static/sources/icpc-2026-wuhan-manual.pdf"
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == (
        "2668146ffc9f62a5494676acd099a4028ed2dc89af0e3794413bce33ecc7b0ac")
    assert preview["teamSource"]["url"] == "./sources/icpc-2026-wuhan-manual.pdf"
    assert preview["teamSource"]["title"] == roster["source"] == "2026年ICPC武汉参赛手册1029.pdf"
    assert not preview.get("unlisted", False)
    assert len(roster["teams"]) == 438
    assert sum(not t["excluded"] for t in roster["teams"]) == 369
    assert sum(len(t["members"]) for t in roster["teams"]) == 1310
    canonical = [[normalizer.school(t["school"]),
                  re.sub(r"\s|\u200b", "", t["name"]).lstrip("*★"),
                  [normalizer.member(m) for m in t["members"]], t["excluded"]]
                 for t in roster["teams"]]
    canonical.sort(key=lambda t: json.dumps(t, ensure_ascii=False))
    digest = hashlib.sha256(json.dumps(canonical, ensure_ascii=False,
                                       separators=(",", ":")).encode()).hexdigest()
    # Independently extracted from all PDF roster tables and visually reviewed.
    assert digest == "d74ca6f42570ae0db24876f70b9215c0bdde66f99f5bf862832966f2896bd961"
    assert roster["officialSource"]["identitySha256"] == digest
    by_name = {t["name"]: t for t in roster["teams"]}
    assert not by_name["彩云归"]["excluded"]
    assert by_name["彩云归"]["school"] == "河南师范大学"
    assert by_name["彩云归"]["members"] == ["陈春宇", "董天逸", "孙胜锺"]
    assert sum(t["excluded"] for t in roster["teams"]) == 69
    assert by_name["紫麒麟"]["members"] == [
        "朴冠全", "Abdurakhmanuly Duman", "Martin Khachatryan"]
    assert by_name["永恒行旅"]["members"] == ["李天舒", "姚陆涵茗", "徐锐"]
    assert by_name["网瘾重度患者"]["school"] == "University of New South Wales"
    assert "菜得气势磅礴" in by_name
    for row, team in zip(roster["teams"], preview["teams"], strict=True):
        assert row == {"school": team["school"], "name": team["name"],
                       "members": [m["name"] for m in team["members"]],
                       "excluded": team["excluded"]}


def test_static_generator_copies_xian_identity_source(tmp_path, monkeypatch):
    import json

    from scripts import generate_static_data

    monkeypatch.setattr(generate_static_data, "series_specs", lambda: ())
    monkeypatch.setattr(generate_static_data, "review_specs", lambda: ())
    generate_static_data.generate_static_data(tmp_path)
    roster = json.loads((tmp_path / "rosters/icpc-2026-xian.json").read_text("utf-8"))
    assert len(roster["teams"]) == 418
    assert (tmp_path / "previews/icpc-2026-xian.json").is_file()
    roster = json.loads((tmp_path / "rosters/ccpc-2026-changchun.json").read_text("utf-8"))
    assert len(roster["teams"]) == 336
    assert (tmp_path / "previews/ccpc-2026-changchun.json").is_file()
    summaries = json.loads((tmp_path / "regional-cutoffs/2026-2027.json").read_text("utf-8"))
    assert {c["id"] for c in summaries["contests"]} == {
        "icpc-2026-chengdu", "icpc-2026-wuhan", "ccpc-2026-leshan", "icpc-2026-shanghai",
    }
    index = json.loads((tmp_path / "index.json").read_text("utf-8"))
    entry = next(e for e in index["series"] if e["id"] == "2026-2027")
    assert entry["regionalCutoffsPath"] == "regional-cutoffs/2026-2027.json"
    assert (tmp_path / "previews/icpc-2026-chengdu.json").is_file()
    roster = json.loads((tmp_path / "rosters/icpc-2026-chengdu.json").read_text("utf-8"))
    assert len(roster["teams"]) == 328
    wuhan = json.loads((tmp_path / "previews/icpc-2026-wuhan.json").read_text("utf-8"))
    assert not wuhan.get("unlisted", False)
    assert len(wuhan["teams"]) == 438
    roster = json.loads((tmp_path / "rosters/icpc-2026-wuhan.json").read_text("utf-8"))
    assert len(roster["teams"]) == 438
    nanjing = json.loads((tmp_path / "previews/icpc-2026-nanjing.json").read_text("utf-8"))
    roster = json.loads((tmp_path / "rosters/icpc-2026-nanjing.json").read_text("utf-8"))
    assert len(nanjing["teams"]) == len(roster["teams"]) == 374
    assert sum(not t["excluded"] for t in roster["teams"]) == 332
    assert roster["source"]["url"] == "./sources/icpc-2026-nanjing-manual.pdf"
    assert nanjing["teamSource"]["url"] == roster["source"]["url"]
    shenyang = json.loads((tmp_path / "previews/icpc-2026-shenyang.json").read_text("utf-8"))
    roster = json.loads((tmp_path / "rosters/icpc-2026-shenyang.json").read_text("utf-8"))
    assert len(shenyang["teams"]) == len(roster["teams"]) == 416
    assert shenyang["teamSource"]["url"] == roster["source"]["url"]
    jingzhou = json.loads((tmp_path / "previews/ccpc-2026-jingzhou.json").read_text("utf-8"))
    roster = json.loads((tmp_path / "rosters/ccpc-2026-jingzhou.json").read_text("utf-8"))
    assert len(jingzhou["teams"]) == len(roster["teams"]) == 321
    assert jingzhou["teamSource"]["url"] == roster["source"]["url"]
    assert {p["id"] for p in entry["previews"]} >= {
        "icpc-2026-shenyang", "ccpc-2026-jingzhou",
    }


def test_shenyang_identity_pdf_source_and_complete_metrics():
    import hashlib
    import json
    from pathlib import Path

    from scripts.generate_preview_data import load_normalizer

    root = Path(__file__).parents[1]
    data = root / "static/data"
    roster = json.loads((data / "rosters/icpc-2026-shenyang.json").read_text("utf-8"))
    preview = json.loads((data / "previews/icpc-2026-shenyang.json").read_text("utf-8"))
    identities = roster["teams"]
    digest = hashlib.sha256(json.dumps(
        identities, ensure_ascii=False, separators=(",", ":")
    ).encode()).hexdigest()
    assert digest == "b7dc530e20fea5ec7e94d7112d4cf4fee3bc47cfd7108af1176c344be1b6fc2d"
    assert digest == roster["source"]["identitySha256"]
    assert len(identities) == 416
    assert sum(not t["excluded"] for t in identities) == 401
    assert sum(len(t["members"]) for t in identities) == 1248
    assert preview["sortAt"] == "2026-11-15T09:00:00+08:00"
    assert preview["endAt"] == "2026-11-15T14:00:00+08:00"
    assert preview["hostSchool"] == "东北大学"
    assert preview["teamSource"]["url"] == "./sources/icpc-2026-shenyang-manual.pdf"
    pdf = root / "static/sources/icpc-2026-shenyang-manual.pdf"
    assert hashlib.sha256(pdf.read_bytes()).hexdigest() == roster["source"]["sha256"]
    assert ".xlsx" not in json.dumps(preview["teamSource"])
    normalizer = load_normalizer(root / "config/school-aliases.json")
    series = json.loads((data / "series/2026-2027.json").read_text("utf-8"))
    assert not preview.get("onlineRanksOnly", False)
    assert len(preview["metricSources"]) == 5
    assert preview["powerMetrics"] == ["xcpcrating", "xcpcElo", "currentSeason", "onlineRanks"]
    projected = deepcopy(preview["teams"])
    attach_online_ranks(projected, online_rank_index(series, normalizer, preview["sortAt"]),
                        normalizer)
    assert projected == preview["teams"]
    for row, team in zip(identities, preview["teams"], strict=True):
        assert row["school"] == team["school"]
        assert row["name"] == team["name"]
        assert row["excluded"] == team.get("excluded", False)
        assert row["members"] == [m["name"] for m in team["members"]]
        assert set(team["ratings"]) == {s["id"] for s in preview["metricSources"]}
        assert "currentSeasonHistory" in team
        assert "previousSeasonHistory" in team
        for member in team["members"]:
            assert set(member["ratings"]) == set(team["ratings"])
    assert sum(len(t["currentSeasonHistory"]) for t in preview["teams"]) == 412
    assert sum(len(t["previousSeasonHistory"]) for t in preview["teams"]) == 782
    for competition, count in [("noi", 87), ("ioi", 3)]:
        assert sum(any(a["competition"] == competition for a in m["achievements"])
                   for t in preview["teams"] for m in t["members"]) == count
