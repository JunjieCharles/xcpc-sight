from __future__ import annotations

import argparse
import json
import os
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from core import (
    HduClient,
    NowcoderClient,
    RankLandClient,
    load_2025_2026_season,
    load_2026_2027_season,
    nowcoder_leaderboard_to_contest,
)
from core.models import Contest
from rating import (
    calculate_series_ratings,
    project_series_rating_data,
    project_static_data_index,
)


@dataclass(frozen=True, slots=True)
class SeriesSpec:
    series_id: str
    title: str
    path: str
    load: Callable[[], tuple[Contest, ...]]


@dataclass(frozen=True, slots=True)
class PreviewSpec:
    source: Path
    path: str


XCPC_SERIES_ID = "2025-2026"
XCPC_SERIES_TITLE = "2025–2026 ICPC + CCPC"
NOWCODER_SERIES_ID = "nowcoder-summer-2026"
NOWCODER_SERIES_TITLE = "2026牛客暑期多校训练营"
NOWCODER_CONTESTS = (
    (133876, "2026牛客暑期多校训练营（第一场）"),
    (133877, "2026牛客暑期多校训练营（第二场）"),
    (133878, "2026牛客暑期多校训练营（第三场）"),
    (133879, "2026牛客暑期多校训练营（第四场）"),
    (133880, "2026牛客暑期多校训练营（第五场）"),
    (133881, "2026牛客暑期多校训练营（第六场）"),
    (133882, "2026牛客暑期多校训练营（第七场）"),
    (133883, "2026牛客暑期多校训练营（第八场）"),
    (133884, "2026牛客暑期多校训练营（第九场）"),
    (133885, "2026牛客暑期多校训练营（第十场）"),
)
HDU_SERIES_ID = "hdu-summer-2026"
HDU_SERIES_TITLE = '2026“钉耙编程”中国大学生算法设计暑期联赛'
HDU_CONTEST_IDS = (1229, 1230, 1231, 1232, 1233, 1234, 1235, 1236, 1237, 1238)
PREVIEW_2026_2027_PATH = "previews/2026-2027.json"
PREVIEW_2026_2027_SECOND_PATH = "previews/icpc-2026-preliminary-2.json"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate static rating JSON data")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("static/data"),
        help="directory for generated JSON files (default: static/data)",
    )
    return parser.parse_args()


def write_json_atomic(output_path: Path, document: Any) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = output_path.with_name(f".{output_path.name}.tmp")
    try:
        serialized = json.dumps(
            document,
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        )
        temporary_path.write_text(f"{serialized}\n", encoding="utf-8", newline="\n")
        os.replace(temporary_path, output_path)
    finally:
        temporary_path.unlink(missing_ok=True)


def load_xcpc_series() -> tuple[Contest, ...]:
    with RankLandClient() as client:
        return load_2025_2026_season(client).contests


def load_xcpc_2026_2027_series() -> tuple[Contest, ...]:
    with RankLandClient() as client:
        return load_2026_2027_season(client).contests


def load_nowcoder_series() -> tuple[Contest, ...]:
    with NowcoderClient() as client:
        contests = tuple(
            nowcoder_leaderboard_to_contest(
                client.fetch_leaderboard(contest_id), title=title
            )
            for contest_id, title in NOWCODER_CONTESTS
        )
    return tuple(sorted(contests, key=lambda contest: contest.start_at))


def load_hdu_series() -> tuple[Contest, ...]:
    with HduClient() as client:
        contests = tuple(
            client.fetch_contest(contest_id) for contest_id in HDU_CONTEST_IDS
        )
    return tuple(sorted(contests, key=lambda contest: contest.start_at))


def series_specs() -> tuple[SeriesSpec, ...]:
    return (
        SeriesSpec(
            "2026-2027",
            "2026–2027 ICPC + CCPC",
            "series/2026-2027.json",
            load_xcpc_2026_2027_series,
        ),
        SeriesSpec(
            XCPC_SERIES_ID,
            XCPC_SERIES_TITLE,
            f"series/{XCPC_SERIES_ID}.json",
            load_xcpc_series,
        ),
        SeriesSpec(
            NOWCODER_SERIES_ID,
            NOWCODER_SERIES_TITLE,
            f"series/{NOWCODER_SERIES_ID}.json",
            load_nowcoder_series,
        ),
        SeriesSpec(
            HDU_SERIES_ID,
            HDU_SERIES_TITLE,
            f"series/{HDU_SERIES_ID}.json",
            load_hdu_series,
        ),
    )


def preview_specs() -> tuple[PreviewSpec, ...]:
    repository_root = Path(__file__).resolve().parents[1]
    return (
        PreviewSpec(
            repository_root / "static" / "data" / PREVIEW_2026_2027_PATH,
            PREVIEW_2026_2027_PATH,
        ),
        PreviewSpec(
            repository_root / "static" / "data" / PREVIEW_2026_2027_SECOND_PATH,
            PREVIEW_2026_2027_SECOND_PATH,
        ),
        PreviewSpec(
            repository_root / "static/data/previews/ccpc-2026-preliminary.json",
            "previews/ccpc-2026-preliminary.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-xian.json",
            "previews/icpc-2026-xian.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/ccpc-2026-changchun.json",
            "previews/ccpc-2026-changchun.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-chengdu.json",
            "previews/icpc-2026-chengdu.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-wuhan.json",
            "previews/icpc-2026-wuhan.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/ccpc-2026-leshan.json",
            "previews/ccpc-2026-leshan.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-nanjing.json",
            "previews/icpc-2026-nanjing.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-shenyang.json",
            "previews/icpc-2026-shenyang.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/ccpc-2026-jingzhou.json",
            "previews/ccpc-2026-jingzhou.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/ccpc-2026-xiamen.json",
            "previews/ccpc-2026-xiamen.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-shanghai.json",
            "previews/icpc-2026-shanghai.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-nanchang.json",
            "previews/icpc-2026-nanchang.json",
        ),
        PreviewSpec(
            repository_root / "static/data/previews/icpc-2026-hongkong.json",
            "previews/icpc-2026-hongkong.json",
        ),
    )


def review_specs() -> tuple[PreviewSpec, ...]:
    root = Path(__file__).resolve().parents[1] / "static" / "data"
    return tuple(
        PreviewSpec(source, source.relative_to(root).as_posix())
        for source in sorted((root / "reviews").glob("*.json"))
    )


def generate_static_data(output_dir: Path) -> None:
    publications: list[tuple[dict[str, object], str]] = []
    for spec in series_specs():
        contests = spec.load()
        result = calculate_series_ratings(contests)
        document = project_series_rating_data(
            result,
            series_id=spec.series_id,
            title=spec.title,
        )
        publications.append((document, spec.path))

    preview_publications = [
        (json.loads(spec.source.read_text(encoding="utf-8")), spec.path) for spec in preview_specs()
    ]
    preview_ids = {document["id"] for document, _ in preview_publications}
    roster_root = Path(__file__).resolve().parents[1] / "static/data/rosters"
    roster_publications = [
        (json.loads(path.read_text(encoding="utf-8")), f"rosters/{path.name}")
        for path in sorted(roster_root.glob("*.json")) if path.stem in preview_ids
    ]
    published_preview_series = {document["seriesId"] for document, _ in preview_publications}
    review_publications = [
        (document, spec.path)
        for spec in review_specs()
        if (document := json.loads(spec.source.read_text(encoding="utf-8")))["seriesId"]
        in published_preview_series
    ]
    index = project_static_data_index(
        publications,
        preview_publications=preview_publications,
        review_publications=review_publications,
    )
    # Summary-only stations are published independently of full preview snapshots.
    cutoff_root = Path(__file__).resolve().parents[1] / "static/data/regional-cutoffs"
    for entry in index["series"]:
        source = cutoff_root / f"{entry['id']}.json"
        if source.is_file():
            path = f"regional-cutoffs/{source.name}"
            document = json.loads(source.read_text(encoding="utf-8"))
            if document["seriesId"] != entry["id"]:
                raise ValueError(f"{source}: inconsistent series ID")
            entry["regionalCutoffsPath"] = path
            write_json_atomic(output_dir / path, document)
    for document, path in publications:
        write_json_atomic(output_dir / path, document)
    qualification_root = Path(__file__).resolve().parents[1] / "static/data/qualification"
    for entry in index["series"]:
        for prefix, field in [("", "qualificationPath"), ("ccpcf-", "ccpcfQualificationPath")]:
            source = qualification_root / f"{prefix}{entry['id']}.json"
            if source.is_file():
                document = json.loads(source.read_text(encoding="utf-8"))
                if document["seriesId"] != entry["id"]:
                    raise ValueError(f"{source}: inconsistent series ID")
                path = f"qualification/{source.name}"
                entry[field] = path
                write_json_atomic(output_dir / path, document)
    for document, path in preview_publications:
        write_json_atomic(output_dir / path, document)
    for document, path in roster_publications:
        write_json_atomic(output_dir / path, document)
    for document, path in review_publications:
        write_json_atomic(output_dir / path, document)
    write_json_atomic(output_dir / "index.json", index)


def main() -> int:
    args = parse_args()
    generate_static_data(args.output_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
