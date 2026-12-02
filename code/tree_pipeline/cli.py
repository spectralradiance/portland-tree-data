"""Command-line interface for the tree pipeline.

Parsing is separate from execution so library callers can invoke
:func:`run_pipeline` directly without touching ``sys.argv``.
"""

from __future__ import annotations

import argparse


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Build Portland tree outputs from City open data.")
    parser.add_argument(
        "--refresh-downloads",
        action="store_true",
        help="Re-download every source layer (about 160 MB) instead of reusing data/input.",
    )
    parser.add_argument(
        "--write-schema",
        action="store_true",
        help="Write data/output/output_schema.csv and exit.",
    )
    return parser


def main(argv: list[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    if args.write_schema:
        from .io import write_schema

        write_schema()
        return

    from .runner import run_pipeline

    run_pipeline(refresh_downloads=args.refresh_downloads)
