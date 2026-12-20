"""Publish the Nanchang review and season ratings from fourteen pinned SRK files."""

import argparse
from pathlib import Path

from scripts.publish_november_15_2026_results import publish_results
from scripts.publish_shanghai_2026_results import SHANGHAI
from scripts.publish_xiamen_2026_results import PREVIOUS_INPUTS, XIAMEN

NANCHANG = (
    "icpc2026nanchang", "icpc2026", "icpc-2026-nanchang", "128194429847834624",
    "6d424b0ecf31bc2913794e675c025f58f2cf4859f3cfe76b054a74d03c766b3d",
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, required=True)
    parser.add_argument("--previous-input-dir", type=Path, action="append", required=True)
    parser.add_argument("--data-dir", type=Path, default=Path("static/data"))
    args = parser.parse_args()
    prior = (*PREVIOUS_INPUTS, *((s[0], s[1], s[4]) for s in (XIAMEN, SHANGHAI)))
    publish_results(args.input_dir, args.previous_input_dir, args.data_dir, prior, (NANCHANG,))


if __name__ == "__main__":
    main()
