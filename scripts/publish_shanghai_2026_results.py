"""Publish the Shanghai review and season ratings from thirteen pinned SRK files."""

import argparse
from pathlib import Path

from scripts.publish_november_15_2026_results import publish_results
from scripts.publish_xiamen_2026_results import PREVIOUS_INPUTS, XIAMEN

SHANGHAI = (
    "icpc2026shanghai", "icpc2026", "icpc-2026-shanghai", "123027977683570688",
    "935007ef49c17198d51b67d1af449a6d423941a7e4ffb555ce2affd9baf6aa00",
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, required=True)
    parser.add_argument("--previous-input-dir", type=Path, action="append", required=True)
    parser.add_argument("--data-dir", type=Path, default=Path("static/data"))
    args = parser.parse_args()
    prior = (*PREVIOUS_INPUTS, (XIAMEN[0], XIAMEN[1], XIAMEN[4]))
    publish_results(args.input_dir, args.previous_input_dir, args.data_dir, prior, (SHANGHAI,))


if __name__ == "__main__":
    main()
