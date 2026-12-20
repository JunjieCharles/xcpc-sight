import copy
import hashlib
import json
from pathlib import Path

import pytest

from core.normalization import DefaultNormalizer
from core.school_aliases import load_school_aliases
from scripts.generate_qualification_data import build_document, project_station

FIXTURE = Path(__file__).parent / "fixtures/review/contest.srk.json"


def raw():
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    data["rows"] = data["rows"][:1]
    data["rows"][0]["user"]["teamMembers"] = [{"name": name} for name in ["甲", "乙", "丙"]]
    return data


def test_projection_identity_ignores_team_name_member_order_and_coaches():
    payload = raw()
    normalizer = DefaultNormalizer()
    spec = {"id": "one", "title": "fixture", "region": "mainland"}
    first = project_station(spec, payload, normalizer)
    original = copy.deepcopy(payload)
    payload["rows"][0]["user"]["teamMembers"].reverse()
    payload["rows"][0]["user"]["teamMembers"].insert(0, {"name": "老师", "role": "coach"})
    payload["rows"][0]["user"]["name"] = "renamed"
    second = project_station({**spec, "id": "two"}, payload, normalizer)
    assert first["teams"][0]["key"] == second["teams"][0]["key"]
    assert "老师" not in second["teams"][0]["members"]
    assert first == project_station(spec, original, normalizer)


def test_partial_rosters_remain_distinct_and_stars_are_excluded():
    payload = raw()
    payload["rows"][0]["user"]["teamMembers"].pop()
    first = project_station({"id": "one"}, payload, DefaultNormalizer())
    second = project_station({"id": "two"}, payload, DefaultNormalizer())
    assert first["teams"][0]["identityComplete"] is False
    assert first["teams"][0]["key"] != second["teams"][0]["key"]
    payload["rows"][0]["user"]["official"] = False
    empty = project_station({"id": "one"}, payload, DefaultNormalizer())
    assert empty["officialCount"] == empty["effectiveCount"] == 0


def test_icpc_last_ac_breaks_score_ties_and_keeps_equal_or_missing_times_tied():
    payload = raw()
    template = payload["rows"][0]
    payload["rows"] = []
    for name, millis in [("a", 10_002), ("b", 10_001), ("c", 10_001), ("star", 9999)]:
        row = copy.deepcopy(template)
        row["user"].update(id=name, name=name, official=name != "star",
                           teamMembers=[{"name": name + str(i)} for i in range(3)])
        row["statuses"] = [
            {"result": "FB", "time": [0, "min"]},
            {"result": "AC", "time": [10, "s"], "solutions": [
                {"result": "WA", "time": [9, "s"]}, {"result": "AC", "time": [millis, "ms"]},
                {"result": "AC", "time": [1, "min"]},
            ]},
        ]
        payload["rows"].append(row)

    def places(**options):
        station = project_station({"id": "example"}, payload, DefaultNormalizer(), **options)
        return [(t["name"], t["rank"]) for t in station["teams"]]

    assert places() == [("b", 1), ("c", 1), ("a", 3)]
    assert places(ccpcf=True) == [("a", 1), ("b", 1), ("c", 1)]
    del payload["rows"][0]["statuses"][1]["solutions"]
    assert places() == [("a", 1), ("b", 2), ("c", 2)]
    del payload["rows"][0]["statuses"][1]["time"]
    assert places() == [("a", 1), ("b", 1), ("c", 1)]
    payload["rows"][0]["statuses"][1]["time"] = [10, "bogus"]
    with pytest.raises(ValueError, match="example/a/statuses"):
        places()


def test_pinned_source_hash_failure_and_offline_build(tmp_path):
    payload = raw()
    binary = json.dumps(payload).encode()
    (tmp_path / "one.srk.json").write_bytes(binary)
    config = {"stations": [{"id": "one", "status": "finished"}]}
    source = {"sha256": hashlib.sha256(binary).hexdigest()}
    review = {"contests": [{"id": "one", "source": source}]}
    doc = build_document(config, [tmp_path], review, {})
    assert doc["stations"][0]["officialCount"] == 1
    assert doc == build_document(config, [tmp_path], review, {})
    ccpc_config = {**config, "kind": "ccpcf"}
    ccpc = build_document(ccpc_config, [tmp_path], review, {})
    assert ccpc["stations"][0]["teams"][0]["memberKeys"]
    assert ccpc == build_document(ccpc_config, [tmp_path], review, {})
    source["sha256"] = "0" * 64
    with pytest.raises(ValueError, match="SHA-256"):
        build_document(config, [tmp_path], review, {})
    with pytest.raises(ValueError, match="not found"):
        build_document(config, [tmp_path / "missing"], review, {})


def test_host_metadata_matches_config_and_survives_projection():
    root = Path(__file__).resolve().parents[1]
    config = json.loads((root / "config/qualification-2026-2027.json").read_text(encoding="utf-8"))
    snapshot_path = root / "static/data/qualification/2026-2027.json"
    published = json.loads(snapshot_path.read_text(encoding="utf-8"))
    by_id = {station["id"]: station for station in published["stations"]}
    for spec in config["stations"]:
        assert by_id[spec["id"]]["hostSchool"] == spec["hostSchool"]
        assert by_id[spec["id"]]["hostSource"] == spec["hostSource"]
    spec = config["stations"][0]
    projected = project_station(spec, raw(), DefaultNormalizer())
    assert projected["hostSchool"] == spec["hostSchool"]
    assert projected["hostSource"] == spec["hostSource"]


def test_pending_icpc_size_uses_the_official_roster():
    root = Path(__file__).resolve().parents[1]
    config = json.loads((root / "config/qualification-2026-2027.json").read_text(encoding="utf-8"))
    spec = next(s for s in config["stations"] if s["title"] == "上海")
    preview_id = "icpc-2026-shanghai"
    spec = {**spec, "status": "pending", "date": "2026-12-06", "previewId": preview_id}
    preview = json.loads((root / f"static/data/previews/{preview_id}.json").read_text("utf-8"))
    snapshot = json.loads((root / "static/data/qualification/2026-2027.json").read_text("utf-8"))
    generated = build_document(
        {**config, "stations": [spec]}, [], {"contests": []},
        load_school_aliases(root / "config/school-aliases.json"), previews={preview_id: preview},
    )["stations"][0]
    shanghai = next(s for s in snapshot["stations"] if s["id"] == spec["id"])
    assert shanghai["status"] == "finished"
    assert shanghai["officialCount"] == generated["officialCount"]
    assert shanghai["effectiveCount"] == 360
    nanchang = next(s for s in snapshot["stations"] if s["title"] == "南昌")
    roster = json.loads((root / "static/data/previews/icpc-2026-nanchang.json").read_text("utf-8"))
    assert nanchang["officialCount"] == sum(not team["excluded"] for team in roster["teams"]) == 397
    assert nanchang["status"] == "finished" and "previewId" not in nanchang
    assert nanchang["effectiveCount"] == 393
    assert sum(t["solved"] == 0 for t in nanchang["teams"]) == 4
    assert sum(not t["identityComplete"] for t in nanchang["teams"]) == 1
    assert [(t["rank"], t["name"]) for t in nanchang["teams"][239:241]] == [
        (240, "Focus Lost"), (241, "来只奶龙"),
    ]
    review = json.loads((root / "static/data/reviews/2026-2027.json").read_text("utf-8"))
    assert nanchang["source"] == review["contests"][-1]["source"]
    assert generated["officialCount"] == 361
    assert generated["source"] == preview["teamSource"]
    assert "estimatedCount" not in generated
    assert not generated["teams"]


def test_ccpcf_projection_preserves_duplicate_unranked_records_for_member_merging():
    payload = raw()
    original = payload["rows"][0]
    duplicate = copy.deepcopy(original)
    duplicate["user"]["id"] = "inactive-duplicate"
    duplicate["score"] = {"value": 0, "time": [0, "s"]}
    duplicate["statuses"] = []
    payload["rows"].append(duplicate)
    result = project_station({"id": "ccpc-test"}, payload, DefaultNormalizer(), ccpcf=True)
    assert result["officialCount"] == 2
    assert result["effectiveCount"] == 1
    first, second = result["teams"]
    assert first["rank"] == 0
    assert first["key"] != second["key"]
    assert first["memberKeys"] == second["memberKeys"]
    assert first["memberKeys"] == sorted(first["memberKeys"])


def test_ccpcf_snapshot_matches_config_and_review_sources():
    root = Path(__file__).resolve().parents[1]
    config = json.loads(
        (root / "config/ccpcf-qualification-2026-2027.json").read_text(encoding="utf-8")
    )
    published = json.loads(
        (root / "static/data/qualification/ccpcf-2026-2027.json").read_text(encoding="utf-8")
    )
    review = json.loads((root / "static/data/reviews/2026-2027.json").read_text(encoding="utf-8"))
    sources = {c["id"]: c["source"] for c in review["contests"]}
    for key, value in config.items():
        if key != "stations":
            assert published[key] == value
    for spec, station in zip(config["stations"], published["stations"], strict=True):
        assert station["id"] == spec["id"]
        if spec["status"] == "finished":
            assert station["source"] == sources[spec["id"]]
            assert all(t["memberKeys"] for t in station["teams"])
        else:
            assert station["teams"] == []
            preview_id = spec["previewId"]
            assert station["previewId"] == preview_id
            path = root / f"static/data/previews/{preview_id}.json"
            preview = json.loads(path.read_text(encoding="utf-8"))
            normalizer = DefaultNormalizer(school_aliases=load_school_aliases(
                root / "config/school-aliases.json"))
            assert station["previewIdentities"] == {
                t["id"]: {"schoolKey": normalizer.school(t["school"]),
                          "memberKeys": sorted(normalizer.member(m["name"]) for m in t["members"])}
                for t in preview["teams"] if not t["excluded"]
            }
