from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from core import DefaultNormalizer
from scripts import generate_preview_data as generator
from scripts.generate_preview_data import (
    AchievementIndex,
    PersonIndex,
    PersonRecord,
    competition_ranks,
    parse_registered_team,
    stable_team_id,
)


def test_ccpc_current_season_scores_match_pre_contest_history(tmp_path):
    root = Path(__file__).parents[1]
    document = json.loads((root / "static/data/previews/ccpc-2026-preliminary.json")
                          .read_text(encoding="utf-8"))
    series = json.loads((root / "static/data/series/2026-2027.json").read_text(encoding="utf-8"))
    series["contests"] = series["contests"][:2]
    prior = []
    for person in series["competitors"]:
        history = [p for p in person["participations"] if p["contestIndex"] < 2]
        if history:
            prior.append({**person, "participations": history,
                          "finalRating": history[-1]["after"],
                          "contestsParticipated": len(history)})
    series["competitors"] = prior
    source = tmp_path / "pre-contest.json"
    source.write_text(json.dumps(series), encoding="utf-8")
    records, source_at = generator.load_previous_series(source)
    normalizer = generator.load_normalizer(root / "config/school-aliases.json")
    index = PersonIndex(records, normalizer)
    matches = 0
    for team in document["teams"]:
        values = []
        for member in team["members"]:
            record = index.match(member["name"], team["school"])
            assert member["ratings"]["currentSeason"] == (record.rating if record else None)
            if record:
                matches += 1
                values.append(record.rating)
        assert team["ratings"]["currentSeason"] == generator.normalized_lse_rating(values)
    assert matches == document["matchingSummary"]["currentSeason"] == 5878
    assert document["sourceSnapshots"]["currentSeason"] == source_at


def test_competition_ranks_preserve_ties_and_skip_following_places() -> None:
    assert competition_ranks([600, 580, 600, 550, 580]) == [1, 3, 1, 5, 3]


def test_du_yuhao_user_provided_noi_ioi_achievements(tmp_path):
    (tmp_path / "index.json").write_text('{"years": []}', encoding="utf-8")
    awards = generator.load_achievements(tmp_path, tmp_path).match("杜瑜皓")
    assert [(a["competition"], a["year"], a["medal"], a["rank"], a["score"])
            for a in awards] == [
        ("noi", 2011, "silver", 93, 415), ("noi", 2012, "silver", 53, 429),
        ("noi", 2014, "gold", 4, 640),
        ("ioi", 2015, "gold", 4, 551),
    ]
    assert all(a["year"] != 2013 for a in awards)
    document = generator.load_json(Path("static/data/previews/icpc-2026-chengdu.json"))
    members = [m for t in document["teams"] for m in t["members"] if m["name"] == "杜瑜皓"]
    assert len(members) == 1
    assert members[0]["achievements"] == awards


def test_achievement_matching_uses_only_name_and_orders_noi_before_ioi() -> None:
    records = [
        {"name": "张三", "competition": "ioi", "year": 2025, "medal": "silver"},
        {"name": "张三", "competition": "noi", "year": 2025, "medal": "gold"},
        {"name": "张三", "competition": "noi", "year": 2024, "medal": "bronze"},
    ]
    index = AchievementIndex(records)

    matched = index.match("张三")

    assert records[0]["name"] == "张三"
    assert [(item["year"], item["competition"]) for item in matched] == [
        (2024, "noi"),
        (2025, "noi"),
        (2025, "ioi"),
    ]
    matched[0]["medal"] = "gold"
    assert index.match("张三")[0]["medal"] == "bronze"
    assert index.match("李四") == []


def test_person_matching_uses_name_first_and_requires_matching_school() -> None:
    normalizer = DefaultNormalizer(
        school_aliases={"测试大学（主校区）": "测试大学"}
    )
    index = PersonIndex(
        [
            PersonRecord("张三", "测试大学", 1800),
            PersonRecord("张三", "另一大学", 2200),
            PersonRecord("张三", "测试大学", 1900),
        ],
        normalizer,
    )

    matched = index.match("张 三", "测试大学（主校区）")

    assert matched is not None
    assert matched.rating == 1900
    assert index.match("张三", "未知大学") is None
    assert index.match("李四", "测试大学") is None


def test_registration_parser_excludes_coach_columns() -> None:
    team = parse_registered_team(
        ["中文队名", "English name", "测试大学", "甲 / 乙/丙", "教练甲 / 教练乙"],
        7,
    )

    assert team.source_index == 7
    assert team.name == "中文队名"
    assert team.school == "测试大学"
    assert team.members == ("甲", "乙", "丙")
    assert "教练甲" not in team.members


@pytest.mark.parametrize("reverse", [False, True])
def test_cpcfinder_sums_normalized_identities_without_crossing_schools(reverse: bool) -> None:
    records = [
        PersonRecord("姜宣丞", "台湾大学", 10.10, (1, 2, 0)),
        PersonRecord("姜宣丞", "臺灣大學", 20.20, (2, 0, 3)),
        PersonRecord("姜宣丞", "另一大学", 999, (9, 9, 9)),
        PersonRecord("陳銘", "臺灣大學", 0, (0, 0, 0)),
        PersonRecord("陈铭", "台湾大学", 1.23, (0, 1, 0)),
    ]
    index = PersonIndex(
        records[::-1] if reverse else records, DefaultNormalizer(), sum_matches=True,
    )
    assert index.match("姜宣丞", "台湾大学") == PersonRecord(
        "姜宣丞", "台湾大学", 30.30, (3, 2, 3),
    )
    assert index.match("陳銘", "臺灣大學") == PersonRecord(
        "陈铭", "台湾大学", 1.23, (0, 1, 0),
    )
    assert index.match("姜宣丞", "未知大学") is None
    assert index.match("未知", "台湾大学") is None


def test_cpcfinder_merges_school_renames_aliases_and_punctuation(tmp_path: Path) -> None:
    normalizer = generator.load_normalizer(
        Path(__file__).resolve().parents[1] / "config/school-aliases.json"
    )
    schools = [
        "北京师范大学-香港浸会大学联合国际学院",
        "“北京师范大学香港浸会大学联合国际学院”",
        "北师香港浸会大学",
        "Beijing Normal-Hong Kong Baptist University",
        "北京師範大學香港浸會大學聯合國際學院",
    ]
    for page, school in enumerate(schools, start=1):
        (tmp_path / f"{page}.json").write_text(json.dumps({"data": [{
            "name": "陳銘" if page % 2 else "陈铭", "schoolName": school,
            "rating": "10.10", "goldCount": 1, "silverCount": 2, "bronzeCount": 3,
        }]}), encoding="utf-8")
    index = PersonIndex(generator.load_cpcfinder(tmp_path), normalizer, sum_matches=True)
    for school in schools:
        matched = index.match("陈铭", school)
        assert matched is not None
        assert matched.rating == 50.50
        assert matched.medals == (5, 10, 15)
    assert index.match("陈铭", "香港浸会大学") is None


@pytest.mark.parametrize("row", [[], ["队名", "English", "学校", ""]])
def test_registration_parser_rejects_incomplete_rows(row: list[str]) -> None:
    with pytest.raises(ValueError, match="team row 3"):
        parse_registered_team(row, 3)


def test_stable_team_id_uses_school_team_and_member_order() -> None:
    identity = stable_team_id("测试大学", "队名", ["甲", "乙", "丙"])

    assert identity == stable_team_id("测试大学", "队名", ["甲", "乙", "丙"])
    assert identity != stable_team_id("测试大学", "队名", ["甲", "丙", "乙"])


@pytest.mark.parametrize("values,expected", [
    ([1600, None], 1600), ([None, 1700, None], 1700), ([None], 1400),
    ([], 1400), ([1600, 0, None], 0),
])
def test_elo_loader_preserves_last_rated_value(tmp_path, values, expected) -> None:
    document = {
        "generatedAt": "2026-09-17T15:31:35.519Z",
        "config": {"initialRating": 1400},
        "players": [{"name": "甲", "organization": "学校",
                     "history": [[i, 1, 0, value] for i, value in enumerate(values)]}],
    }
    path = tmp_path / "data.js"
    path.write_text("window.__ELO_DATA__ = " + json.dumps(document) + ";", encoding="utf-8")
    records, generated_at = generator.load_xcpc_elo(path)
    assert records == [PersonRecord("甲", "学校", expected)]
    assert generated_at == document["generatedAt"]


@pytest.mark.parametrize("with_current", [False, True])
@pytest.mark.parametrize("team_format", ["registration", "pintia-public"])
def test_second_preview_metadata_and_cached_source_date(
    monkeypatch, tmp_path: Path, with_current: bool, team_format: str,
) -> None:
    teams = tmp_path / "teams.json"
    roster = {"xcpcRankings": {"rankings": [{"teamFid": "1", "teamInfo": {
        "teamName": "队名", "schoolName": "学校", "memberNames": ["甲", "乙"],
        "coachNames": ["教练"],
    }}]}} if team_format == "pintia-public" else [["队名", "Team", "学校", "甲 / 乙", "教练"]]
    teams.write_text(json.dumps(roster))
    monkeypatch.setattr("sys.argv", [
        "generate_preview_data", "--teams", str(teams),
        "--team-format", team_format,
        "--xcpcrating-data", ".", "--xcpc-elo-data", ".",
        "--previous-series", ".", "--cpcfinder-pages", ".",
        "--snapshot-date", "2026-09-07", "--cpcfinder-snapshot-date", "2026-09-04",
        "--preview-id", "icpc-2026-preliminary-2", "--preview-title", "第二场",
        "--team-source-url", "https://example.test/second", "--sort-at",
        "2026-09-12T13:00:00+08:00",
    ])
    monkeypatch.setattr(generator, "load_normalizer", lambda _: DefaultNormalizer())
    for name in ("load_xcpcrating", "load_xcpc_elo", "load_previous_series"):
        monkeypatch.setattr(generator, name, lambda _: ([], "2026-09-04"))
    monkeypatch.setattr(generator, "load_cpcfinder", lambda _: [
        PersonRecord("甲", "学校", 10.10, (1, 0, 2)),
        PersonRecord("甲", "學校", 20.20, (0, 3, 1)),
        PersonRecord("乙", "学校", 25, (2, 1, 0)),
    ])
    monkeypatch.setattr(generator, "load_achievements", lambda *_: AchievementIndex([]))

    args = generator.parse_args()
    assert args.school_aliases == Path(generator.__file__).resolve().parents[1] / (
        "config/school-aliases.json"
    )
    if with_current:
        current = tmp_path / "current.json"
        current.write_text(json.dumps({"id": "2026-2027", "contests": []}))
        args.current_series = current
        monkeypatch.setattr(generator, "load_previous_series", lambda path: (
            [PersonRecord("甲", "学校", 1600), PersonRecord("乙", "另一学校", 1700)]
            if path == current else [], "2026-09-06T13:00:00+08:00",
        ))
    args.end_at = "2026-09-12T18:00:00+08:00"
    args.host_school = " 承办大学 "
    document = generator.build_document(args)
    assert document["hostSchool"] == "承办大学"
    args.host_school = "  "
    with pytest.raises(ValueError, match="host-school"):
        generator.build_document(args)
    args.host_school = None
    assert "hostSchool" not in generator.build_document(args)
    assert document["endAt"] == args.end_at
    args.end_at = args.sort_at
    with pytest.raises(ValueError, match="end-at must follow"):
        generator.build_document(args)
    args.end_at = None

    baseline = generator.build_document(args)
    args.exclude_previous_season_power = True
    filtered = generator.build_document(args)
    assert "previousSeason" not in filtered.pop("powerMetrics")
    assert filtered == baseline
    args.exclude_previous_season_power = False

    assert document["ratingAggregation"] == "normalized-lse"
    assert document["id"] == "icpc-2026-preliminary-2"
    assert document["title"] == "第二场"
    assert document["sortAt"] == "2026-09-12T13:00:00+08:00"
    assert document["teamSource"]["url"] == "https://example.test/second"
    assert document["teamSource"]["title"] == (
        "Pintia 公开榜单队伍名单" if team_format == "pintia-public" else "ICPC 报名系统队伍公示"
    )
    assert document["snapshotDate"] == "2026-09-07"
    assert document["sourceSnapshots"]["cpcfinder"] == "2026-09-04"
    assert document["matchingSummary"]["members"] == 2
    assert document["matchingSummary"]["cpcfinder"] == 2
    assert document["teams"][0]["members"][0]["ratings"]["cpcfinder"] == 30.30
    assert document["teams"][0]["members"][0]["medals"] == {
        "gold": 1, "silver": 3, "bronze": 3,
    }
    assert document["teams"][0]["ratings"]["cpcfinder"] == 30.30
    assert document["teams"][0]["medals"] == {"gold": 3, "silver": 4, "bronze": 3}
    assert [m["name"] for m in document["teams"][0]["members"]] == ["甲", "乙"]
    if with_current:
        assert [s["id"] for s in document["metricSources"]] == [
            "xcpcrating", "xcpcElo", "previousSeason", "currentSeason", "cpcfinder",
        ]
        assert document["sourceSnapshots"]["currentSeason"] == "2026-09-06T13:00:00+08:00"
        assert document["teams"][0]["ratings"]["currentSeason"] == 1600
        assert document["teams"][0]["members"][1]["ratings"]["currentSeason"] is None
        assert document["matchingSummary"]["currentSeason"] == 1
        monkeypatch.setattr(generator, "load_previous_series", lambda path: (
            [PersonRecord("甲", "学校", 2000), PersonRecord("乙", "学校", 1600)]
            if path == current else [], "2026-09-06T13:00:00+08:00",
        ))
        assert generator.build_document(args)["teams"][0]["ratings"]["currentSeason"] == (
            pytest.approx(1896.1450757976976)
        )
        monkeypatch.setattr(generator, "load_previous_series", lambda _: (
            [], "2026-09-06T13:00:00+08:00",
        ))
        assert generator.build_document(args)["teams"][0]["ratings"]["currentSeason"] is None
        args.sort_at = "2026-09-06T13:00:00+08:00"
        with pytest.raises(ValueError, match="must precede"):
            generator.build_document(args)
        current.write_text(json.dumps({"id": "2025-2026"}))
        with pytest.raises(ValueError, match="expected series"):
            generator.build_document(args)
        args.sort_at = "2026-11-01T09:00:00+08:00"
        current.write_text(json.dumps({"id": "2026-2027", "contests": [{
            "id": "icpc2026a", "collection": "icpc2026", "title": "A",
            "startAt": "2026-10-18T09:00:00+08:00",
        }]}))
        with pytest.raises(ValueError, match="current-history-srk-root"):
            generator.build_document(args)
        source = Path(__file__).parent / "fixtures/review/contest.srk.json"
        (tmp_path / "icpc2026a.srk.json").write_bytes(source.read_bytes())
        args.current_history_srk_root = tmp_path
        refreshed = generator.build_document(args)
        assert refreshed["medalSources"]["addedContestIds"] == ["icpc2026a"]
    else:
        assert "currentSeason" not in document["teams"][0]["ratings"]


def test_nanjing_reviewed_ocr_names_and_recovered_ratings() -> None:
    root = Path(__file__).parents[1]
    roster = generator.load_json(root / "static/data/rosters/icpc-2026-nanjing.json")
    preview = generator.load_json(root / "static/data/previews/icpc-2026-nanjing.json")
    expected = [
        (38, 2, "滕鎧泽"), (96, 1, "胡文劼"), (117, 1, "黄暄骜"),
        (117, 2, "刘铖"), (125, 0, "谢锴立"), (149, 0, "高偲宸"),
        (149, 1, "陈梓慠"), (182, 2, "徐骁扬"), (192, 1, "赵沨"),
        (280, 0, "冯澳垲"), (319, 1, "王祾祯"), (342, 2, "宋俊璁"),
        (365, 2, "王思邈"),
    ]
    assert [(c["row"], c["memberIndex"], c["after"])
            for c in roster["source"]["previousSource"]["review"]["corrections"]] == expected
    for row, index, name in expected:
        assert roster["teams"][row - 1]["members"][index] == name
        member = preview["teams"][row - 1]["members"][index]
        assert member["name"] == name
        assert member["ratings"]["xcpcElo"] is not None
        if row != 365:
            assert member["ratings"]["currentSeason"] is not None
    # Restore the identity and its history, not just the displayed spelling.
    assert preview["teams"][181]["members"][2]["ratings"]["currentSeason"] == 1825
    assert preview["matchingSummary"] == {
        "members": 1122, "xcpcrating": 991, "xcpcElo": 1030,
        "previousSeason": 544, "cpcfinder": 699, "currentSeason": 966,
    }


def test_nanjing_current_ratings_use_seven_contests_without_ladies() -> None:
    root = Path(__file__).resolve().parents[1]
    series = root / "static/data/series/2026-2027.json"
    normalizer = generator.load_normalizer(root / "config/school-aliases.json")
    # Freeze the comparison at the preview cutoff, even after regional results publish.
    document = generator.load_json(series)
    before = {i for i, c in enumerate(document["contests"])
              if c["startAt"][:10] < "2026-11-08"}
    assert len(before) == 7
    assert all(document["contests"][i]["id"] != "ccpc2026ladies" for i in before)
    records = []
    for person in document["competitors"]:
        history = [p for p in person["participations"] if p["contestIndex"] in before]
        if history:
            records.append(generator.PersonRecord(
                person["member"], person["school"], history[-1]["after"],
            ))
    index = generator.PersonIndex(records, normalizer)
    preview = generator.load_json(root / "static/data/previews/icpc-2026-nanjing.json")
    for team in preview["teams"]:
        for member in team["members"]:
            matched = index.match(member["name"], team["school"])
            assert member["ratings"]["currentSeason"] == (matched.rating if matched else None)
    assert "ccpc2026ladies" not in preview["medalSources"]["addedContestIds"]
    assert "ccpc2026ladies" not in preview["medalSources"]["cpcfinderCoveredContestIds"]


def test_shanghai_manual_identities_and_precontest_sources() -> None:
    static = Path(__file__).resolve().parents[1] / "static"
    roster = generator.load_json(static / "data/rosters/icpc-2026-shanghai.json")
    preview = generator.load_json(static / "data/previews/icpc-2026-shanghai.json")
    source = roster["source"]
    assert source["pdfPages"] == [13, 22]
    assert source["url"] == preview["teamSource"]["url"]
    assert source["url"] == "./sources/icpc-2026-shanghai-manual.pdf"
    pdf_hash = hashlib.sha256((static / source["url"]).read_bytes()).hexdigest()
    assert pdf_hash == source["sha256"] == (
        "c5541dc995632b50f981c2f3a2f30f56d5119e1a567d6c97674f270e57fa10fd")
    teams = roster["teams"]
    assert hashlib.sha256(json.dumps(teams, ensure_ascii=False, separators=(",", ":"))
                          .encode()).hexdigest() == source["identitySha256"] == (
        "650e33b6bc7c00db73d7667447bb22aa6d05954ddc1f3cd6a6299a55317f9fb8")
    assert teams == [
        dict(school=t["school"], name=t["name"], members=[m["name"] for m in t["members"]],
             excluded=t["excluded"]) for t in preview["teams"]
    ]
    assert teams[80]["members"][1] == "Tuvshinbayar Mandakh"
    assert teams[111]["excluded"] and teams[111]["members"][0] == "房辰燏"
    assert preview["matchingSummary"] == dict(members=1170, currentSeason=1057, previousSeason=566,
                                              xcpcrating=1085, xcpcElo=1108, cpcfinder=926)
    assert preview["sourceSnapshots"]["currentSeason"] == "2026-11-22T09:00:00+08:00"
    assert preview["sourceSnapshots"]["xcpcrating"] == "2026-11-25T09:02:17.118969+00:00"
    assert preview["sourceSnapshots"]["xcpcElo"] == "2026-12-02T07:17:07.585Z"
    assert preview["sourcesFetchedAt"] == preview["sourceSnapshots"]["cpcfinder"]
    history = {h["contestId"] for t in preview["teams"] for h in t["currentSeasonHistory"]}
    assert "ccpc2026xiamen" in history and len(history) == 9
    assert history == set(preview["medalSources"]["cpcfinderCoveredContestIds"])
    assert preview["medalSources"]["addedContestIds"] == []


def test_nanchang_manual_and_precontest_metrics() -> None:
    from scripts.preview_roster import online_rank_index

    static = Path(__file__).resolve().parents[1] / "static"
    roster = generator.load_json(static / "data/rosters/icpc-2026-nanchang.json")
    preview = generator.load_json(static / "data/previews/icpc-2026-nanchang.json")
    source = roster["source"]
    assert source["url"] == preview["teamSource"]["url"]
    assert hashlib.sha256((static / source["url"]).read_bytes()).hexdigest() == source["sha256"]
    rows = roster["teams"]
    assert rows == [
        dict(school=t["school"], name=t["name"], excluded=t["excluded"],
             members=[m["name"] for m in t["members"]]) for t in preview["teams"]
    ]
    assert source["pdfPages"] == [21, 33]
    assert source["url"] == "./sources/icpc-2026-nanchang-manual.pdf"
    assert preview["snapshotDate"] == "2026-12-15"
    assert len(rows) == 417 and sum(t["excluded"] for t in rows) == 20
    assert rows[0]["excluded"] and rows[0]["name"] == "CMU-Team 4"
    assert rows[1]["school"] == rows[2]["school"] == "Huawei"
    assert rows[3]["members"][-1] == "Naranbat Munkh-erdene"
    assert rows[70]["members"] == ["钟卓远", "陈顾然", "程君豪"]
    assert rows[336]["members"][1] == "HALIM PUTRA WIDJAJA"
    assert rows[16]["excluded"] and rows[16]["name"] == "🤯📃😡🖥️🐷🍔"
    assert not rows[21]["excluded"] and "3519*2" in rows[21]["name"]
    assert rows[318]["members"] == ["林川翔"]
    assert preview["matchingSummary"] == dict(members=1249, currentSeason=1143, previousSeason=609,
                                              xcpcrating=1173, xcpcElo=1193, cpcfinder=1026)
    assert preview["powerMetrics"] == ["xcpcrating", "xcpcElo", "currentSeason", "onlineRanks"]
    assert preview["sourceSnapshots"]["xcpcrating"] == "2026-12-12T14:48:40.465399+00:00"
    assert preview["sourceSnapshots"]["xcpcElo"] == "2026-12-06T11:56:45.641Z"
    assert preview["sourceSnapshots"]["currentSeason"] == "2026-12-06T09:00:00+08:00"
    assert preview["medalSources"]["addedContestIds"] == []
    covered = preview["medalSources"]["cpcfinderCoveredContestIds"]
    assert len(covered) == 10 and "icpc2026shanghai" in covered
    history = [h for t in preview["teams"] for h in t["currentSeasonHistory"]]
    assert len(history) == 701
    assert sum(len(t["previousSeasonHistory"]) for t in preview["teams"]) == 848
    assert sum(h["contestId"] == "icpc2026shanghai" for h in history) == 53
    normalizer = generator.load_normalizer(static.parent / "config/school-aliases.json")
    series = generator.load_json(static / "data/series/2026-2027.json")
    index = online_rank_index(series, normalizer, preview["sortAt"])
    for team in preview["teams"]:
        assert set(team["ratings"]) == {
            "xcpcrating", "xcpcElo", "cpcfinder", "previousSeason", "currentSeason",
        }
        for member in team["members"]:
            key = (normalizer.school(team["school"]), normalizer.member(member["name"]))
            assert member["onlineRanks"] == index.get(key, [None, None, None])
            assert set(member["ratings"]) == set(team["ratings"])
        for slot, rank in enumerate(team["onlineRanks"]):
            ranks = [member["onlineRanks"][slot] for member in team["members"]]
            assert rank == min((r for r in ranks if r is not None), default=None)


def test_hongkong_handbook_supplement_preserves_public_roster() -> None:
    from scripts.preview_roster import parse_identity_roster

    path = Path(__file__).parents[1] / "static/data/rosters/icpc-2026-hongkong.json"
    public = parse_identity_roster(generator.load_json(path))
    teams = generator.with_hongkong_handbook_teams(public)
    assert len(public) == 115 and teams[:115] == public
    assert len(teams) == 120 and sum(len(t.members) for t in teams) == 345
    assert [t.source_index for t in teams] == list(range(120))
    assert [(t.school, t.name) for t in teams if t.excluded] == [
        ("Carnegie Mellon University", "CMU2026-Team4"),
        ("Hong Kong Olympiad in Informatics", "HKOI 1"),
        ("Hong Kong Olympiad in Informatics", "HKOI 2"),
        ("Hong Kong Olympiad in Informatics", "HKOI 3"),
        ("Macao Olympiad in Informatics", "MOI"),
    ]
    assert all(t.members == () for t in teams[115:])
    assert generator.with_hongkong_handbook_teams(teams) == teams


def test_hongkong_full_preview_and_public_roster() -> None:
    from scripts.preview_roster import online_rank_index

    static = Path(__file__).resolve().parents[1] / "static"
    roster = generator.load_json(static / "data/rosters/icpc-2026-hongkong.json")
    preview = generator.load_json(static / "data/previews/icpc-2026-hongkong.json")
    assert preview["teamSource"]["url"] == roster["source"]["url"]
    assert not preview.get("onlineRanksOnly")
    assert preview["powerMetrics"] == ["xcpcrating", "xcpcElo", "currentSeason", "onlineRanks"]
    metrics = {s["id"] for s in preview["metricSources"]}
    assert metrics == {"xcpcrating", "xcpcElo", "previousSeason", "currentSeason", "cpcfinder"}
    assert preview["matchingSummary"] == {
        "members": 345, "xcpcrating": 327, "xcpcElo": 327, "currentSeason": 297,
        "previousSeason": 202, "cpcfinder": 280,
    }
    assert preview["sourceSnapshots"]["xcpcrating"] == "2026-12-21T06:01:52.703078+00:00"
    assert preview["sourceSnapshots"]["xcpcElo"] == "2026-12-21T02:35:48.679Z"
    assert preview["sourceSnapshots"]["currentSeason"] == "2026-12-20T09:00:00+08:00"
    assert preview["medalSources"]["addedContestIds"] == ["icpc2026nanchang"]
    assert len(preview["medalSources"]["cpcfinderCoveredContestIds"]) == 10
    assert len(preview["teams"]) == 120
    assert all(t["excluded"] and not t["members"] for t in preview["teams"][115:])
    teams = [t for t in preview["teams"] if not t["excluded"]]
    assert len(teams) == 115 and len({t["school"] for t in teams}) == 108
    history = [r for t in teams for r in t["currentSeasonHistory"]]
    assert len(history) == 182
    assert sum(r["contestId"] == "icpc2026nanchang" for r in history) == 16
    assert sum(len(t["previousSeasonHistory"]) for t in teams) == 256
    assert [sum(m["medalSupplement"][k] for t in teams for m in t["members"])
            for k in ("gold", "silver", "bronze")] == [0, 6, 11]
    assert sum(any(t["onlineRanks"]) for t in teams) == 97
    assert roster["teams"] == [
        dict(school=t["school"], name=t["name"], excluded=False,
             members=[m["name"] for m in t["members"]]) for t in teams
    ]
    assert roster["teams"][0]["members"] == ["李扬帆", "曾子轩", "林伟熙"]
    assert roster["teams"][16]["members"] == ["关智谦", "Sujal Khadka", "Zhansaya Makhambetaliyeva"]
    normalizer = generator.load_normalizer(static.parent / "config/school-aliases.json")
    series = generator.load_json(static / "data/series/2026-2027.json")
    index = online_rank_index(series, normalizer, preview["sortAt"])
    for team in teams:
        assert set(team["ratings"]) == metrics
        assert len(team["members"]) == 3
        for member in team["members"]:
            key = (normalizer.school(team["school"]), normalizer.member(member["name"]))
            assert member["onlineRanks"] == index.get(key, [None, None, None])
            assert set(member["ratings"]) == metrics
        for i, rank in enumerate(team["onlineRanks"]):
            values = [m["onlineRanks"][i] for m in team["members"]]
            assert rank == min((v for v in values if v is not None), default=None)


def test_default_publication_includes_all_preview_snapshots() -> None:
    from scripts.generate_static_data import preview_specs

    documents = [json.loads(spec.source.read_text(encoding="utf-8")) for spec in preview_specs()]
    assert [document["id"] for document in documents] == [
        "icpc-2026-preliminary-1", "icpc-2026-preliminary-2", "ccpc-2026-preliminary",
        "icpc-2026-xian", "ccpc-2026-changchun", "icpc-2026-chengdu", "icpc-2026-wuhan",
        "ccpc-2026-leshan", "icpc-2026-nanjing", "icpc-2026-shenyang", "ccpc-2026-jingzhou",
        "ccpc-2026-xiamen", "icpc-2026-shanghai", "icpc-2026-nanchang", "icpc-2026-hongkong",
    ]
    assert [len(document["teams"]) for document in documents] == [
        2535, 2636, 2173, 418, 336, 328, 438, 348, 374, 416, 321, 326, 390, 417, 120,
    ]
    for document in documents[:2]:
        matches = [
            member for team in document["teams"] for member in team["members"]
            if member["name"] == "姜宣丞" and team["school"] == "香港中文大学"
        ]
        assert len(matches) == 1
        assert matches[0]["ratings"]["cpcfinder"] == 1880.17
        assert matches[0]["medals"] == {"gold": 5, "silver": 3, "bronze": 1}


def test_pintia_roster_keeps_zero_submission_and_excluded_teams() -> None:
    document = generator.load_json(Path("tests/fixtures/preview/pintia-public.json"))
    document["xcpcRankings"]["rankings"][0]["teamInfo"]["coachNames"] = ["教练"]
    teams = generator.parse_pintia_teams(document)
    assert len(teams) == 3
    assert teams[0] == generator.RegisteredTeam(0, "可乐麻瓜", "北京师范大学", ("王晨宇",))
    assert teams[1].members == ("谷旭涵", "陆珏行")
    assert teams[2].name == "treap粉丝团"
    assert teams[2].excluded is True
    assert teams[0].excluded is False


@pytest.mark.parametrize("field,value", [
    ("memberNames", []), ("memberNames", "甲/乙"), ("memberNames", [None]),
    ("schoolName", ""), ("teamName", None),
    ("excluded", "false"),
])
def test_pintia_roster_rejects_malformed_identity(field, value) -> None:
    document = generator.load_json(Path("tests/fixtures/preview/pintia-public.json"))
    document["xcpcRankings"]["rankings"][1]["teamInfo"][field] = value
    with pytest.raises(ValueError, match="Pintia team row 1"):
        generator.parse_pintia_teams(document)


def test_pintia_roster_rejects_missing_rows_and_duplicate_ids() -> None:
    for document in ({}, {"xcpcRankings": {"rankings": []}}, []):
        with pytest.raises(ValueError, match="Pintia public rankings"):
            generator.parse_pintia_teams(document)
    document = generator.load_json(Path("tests/fixtures/preview/pintia-public.json"))
    document["xcpcRankings"]["rankings"].append(document["xcpcRankings"]["rankings"][0])
    with pytest.raises(ValueError, match="duplicate teamFid"):
        generator.parse_pintia_teams(document)
