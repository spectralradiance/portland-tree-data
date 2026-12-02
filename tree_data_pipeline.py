"""Supported entry point for the Portland tree pipeline.

Adds ``code/`` to ``sys.path`` and delegates to ``tree_pipeline.cli``.  The
package is not imported as ``code.tree_pipeline`` because ``code`` is also a
standard-library module.
"""

from __future__ import annotations

import sys
from pathlib import Path

_CODE_DIR = Path(__file__).resolve().parent / "code"
if str(_CODE_DIR) not in sys.path:
    sys.path.insert(0, str(_CODE_DIR))

if __name__ == "__main__":
    from tree_pipeline.cli import main

    main()
