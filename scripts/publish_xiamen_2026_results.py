"""Publish the Xiamen review and season ratings from twelve pinned SRK files."""

import argparse
from pathlib import Path

from scripts.publish_november_15_2026_results import INPUTS, RESULTS, publish_results

PREVIOUS_INPUTS = (*INPUTS, *((cid, collection, sha) for cid, collection, _, _, sha in RESULTS))
XIAMEN = (
    "ccpc2026xiamen", "ccpc2026", "ccpc-2026-xiamen", "117909606474412032",
    "2e99b8e72d9ed1474afee2156feaad5187669a505fd445d8fc855551ca498f54",
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, required=True)
    parser.add_argument("--previous-input-dir", type=Path, action="append", required=True)
    parser.add_argument("--data-dir", type=Path, default=Path("static/data"))
    args = parser.parse_args()
    publish_results(
        args.input_dir, args.previous_input_dir, args.data_dir, PREVIOUS_INPUTS, (XIAMEN,),
    )


if __name__ == "__main__":
    main()
