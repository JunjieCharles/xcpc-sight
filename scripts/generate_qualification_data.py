"""Explicit, offline publication of qualification standings from pinned SRK files."""
from __future__ import annotations

import argparse
import hashlib
import json
from collections.abc import Iterator
from dataclasses import replace
from itertools import groupby
from math import isfinite
from pathlib import Path

from core.models import TeamResult
from core.normalization import DefaultNormalizer
from core.rankland import normalize_srk_contest
from core.school_aliases import load_school_aliases
from scripts.generate_static_data import write_json_atomic

ROOT = Path(__file__).resolve().parents[1]


_TIME_UNITS_MS = {
    **dict.fromkeys(("ms", "millisecond", "milliseconds"), 1),
    **dict.fromkeys(("s", "sec", "second", "seconds"), 1000),
    **dict.fromkeys(("min", "minute", "minutes"), 60_000),
    **dict.fromkeys(("h", "hour", "hours"), 3_600_000),
}


def _submission_ms(time: list, context: str) -> float:
    if not isinstance(time, list) or not 1 <= len(time) <= 2:
        raise ValueError(f"{context}: invalid submission time {time!r}")
    amount = time[0]
    unit = str(time[1]).casefold() if len(time) == 2 else "min"
    if (type(amount) not in (int, float) or not isfinite(amount) or amount < 0
            or unit not in _TIME_UNITS_MS):
        raise ValueError(f"{context}: invalid submission time {time!r}")
    return amount * _TIME_UNITS_MS[unit]


def _last_ac(team: TeamResult, row: dict, contest_id: str) -> float | None:
    first_accepts = []
    for index, status in enumerate(row.get("statuses") or []):
        context = f"{contest_id}/{team.team_id}/statuses[{index}]"
        if not isinstance(status, dict):
            raise ValueError(f"{context}: invalid status")
        if status.get("result") not in ("AC", "FB"):
            continue
        submissions = status.get("solutions") or []
        if not isinstance(submissions, list) or not all(isinstance(s, dict) for s in submissions):
            raise ValueError(f"{context}: invalid solutions")
        accepted = [s.get("time") for s in submissions if s.get("result") in ("AC", "FB")]
        if accepted and None not in accepted:
            first_accepts.append(min(_submission_ms(t, context) for t in accepted))
        elif status.get("time") is not None:
            first_accepts.append(_submission_ms(status["time"], context))
        else:
            return None
    return max(first_accepts) if len(first_accepts) == team.solved and first_accepts else None


def _icpc_qualification_order(
    teams: tuple[TeamResult, ...], rows: list, contest_id: str,
) -> Iterator[TeamResult]:
    official = sorted(
        ((t, row) for t, row in zip(teams, rows, strict=True) if t.official),
        key=lambda pair: (pair[0].rank, pair[0].team_id),
    )
    for rank, group in groupby(official, key=lambda pair: pair[0].rank):
        tied = list(group)
        if len(tied) == 1 or not tied[0][0].solved:
            yield from (t for t, _ in tied)
            continue
        timed = [(_last_ac(t, row, contest_id), t) for t, row in tied]
        if any(time is None for time, _ in timed):
            yield from (t for t, _ in tied)
            continue
        timed.sort(key=lambda item: item[0])
        next_rank = rank
        for _, same_time in groupby(timed, key=lambda item: item[0]):
            place = next_rank
            for _, team in same_time:
                yield replace(team, rank=place)
                next_rank += 1


def project_station(
    spec: dict, payload: dict, normalizer: DefaultNormalizer, *, ccpcf: bool = False,
) -> dict:
    """Project official results without ratings or submission/account details."""
    contest = normalize_srk_contest(
        payload, contest_uk=spec["id"], series="ccpc2026" if ccpcf else "icpc2026",
    )
    official = (sorted((t for t in contest.teams if t.official), key=lambda t: (t.rank, t.team_id))
                if ccpcf else _icpc_qualification_order(contest.teams, payload["rows"], spec["id"]))
    teams = []
    for team in official:
        school_key = normalizer.school(team.school_name)
        members = sorted(normalizer.member(member) for member in team.members)
        if not members or len(members) > 3 or len(set(members)) != len(members):
            raise ValueError(f"{spec['id']}/{team.team_id}: invalid contestant list")
        complete = len(members) == 3
        identity_parts = (
            [school_key, members] if complete and not ccpcf else [spec["id"], team.team_id]
        )
        identity = json.dumps(identity_parts, ensure_ascii=False, separators=(",", ":"))
        teams.append({
            "key": hashlib.sha256(identity.encode()).hexdigest(),
            "schoolKey": school_key,
            "school": team.school_name,
            "name": team.team_name,
            "members": list(team.members),
            "identityComplete": complete,
            "rank": team.rank,
            "solved": team.solved,
        })
        if ccpcf:
            teams[-1]["memberKeys"] = members
    if len({team["key"] for team in teams}) != len(teams):
        raise ValueError(f"{spec['id']}: duplicate team identity within station")
    return {
        **spec, "status": "finished", "date": contest.start_at.date().isoformat(),
        "officialCount": len(teams),
        "effectiveCount": sum(team["solved"] > 0 for team in teams),
        "teams": teams,
    }


def build_document(config: dict, input_dirs: list[Path], review: dict, aliases: dict,
                   *, previews: dict | None = None) -> dict:
    sources = {contest["id"]: contest["source"] for contest in review["contests"]}
    normalizer = DefaultNormalizer(school_aliases=aliases)
    stations = []
    for spec in config["stations"]:
        if spec["status"] == "pending":
            station = {**spec, "teams": []}
            if preview_id := spec.get("previewId"):
                preview = (previews or {}).get(preview_id)
                if not preview or (preview["id"], preview["seriesId"]) != (
                    preview_id, config["seriesId"]
                ):
                    raise ValueError(f"{spec['id']}: missing or mismatched preview {preview_id}")
                station["previewIdentities"] = {
                    t["id"]: {
                        "schoolKey": normalizer.school(t["school"]),
                        "memberKeys": sorted(normalizer.member(m["name"]) for m in t["members"]),
                    }
                    for t in preview["teams"] if not t["excluded"]
                }
                if config.get("kind") != "ccpcf":
                    station["officialCount"] = sum(not t["excluded"] for t in preview["teams"])
                    station["source"] = preview["teamSource"]
            stations.append(station)
            continue
        if spec["id"] not in sources:
            raise ValueError(f"{spec['id']}: no pinned source in published review")
        source = sources[spec["id"]]
        files = [directory / f"{spec['id']}.srk.json" for directory in input_dirs]
        path = next((path for path in files if path.is_file()), None)
        if path is None:
            raise ValueError(f"{spec['id']}: pinned SRK not found in input directories")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != source["sha256"]:
            raise ValueError(f"{path}: SHA-256 does not match published review")
        station = project_station(
            spec, json.loads(data), normalizer, ccpcf=config.get("kind") == "ccpcf",
        )
        station["source"] = source
        stations.append(station)
    return {**config, "stations": stations}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, action="append", required=True)
    parser.add_argument("--config", type=Path, default=ROOT / "config/qualification-2026-2027.json")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "static/data")
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    review = json.loads((ROOT / "static/data/reviews/2026-2027.json").read_text(encoding="utf-8"))
    previews = {
        pid: json.loads((ROOT / f"static/data/previews/{pid}.json").read_text(encoding="utf-8"))
        for s in config["stations"] if s["status"] == "pending" and (pid := s.get("previewId"))
    }
    document = build_document(
        config, args.input_dir, review, load_school_aliases(ROOT / "config/school-aliases.json"),
        previews=previews,
    )
    ccpcf = document.get("kind") == "ccpcf"
    path = f"qualification/{'ccpcf-' if ccpcf else ''}{document['seriesId']}.json"
    index_path = args.output_dir / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else None
    if index:
        entry = next(entry for entry in index["series"] if entry["id"] == document["seriesId"])
        entry["ccpcfQualificationPath" if ccpcf else "qualificationPath"] = path
    write_json_atomic(args.output_dir / path, document)
    if index:
        write_json_atomic(index_path, index)


if __name__ == "__main__":
    main()
