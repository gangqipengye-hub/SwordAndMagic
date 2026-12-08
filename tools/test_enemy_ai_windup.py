"""Headless checks for enemy attack windup, recovery, and hit reaction.

Browser play needs a local RPG Maker MV project. This runs the combat plugin
against stand-ins for the engine and drives the enemy state machine directly.
"""

import subprocess
import sys
from pathlib import Path


def main():
    root = Path(__file__).resolve().parents[1]
    script = Path(__file__).with_suffix('.js')
    plugin = root / 'game' / 'js' / 'plugins' / 'ZeldaActionRPG.js'
    completed = subprocess.run(['node', str(script), str(plugin)], check=False)
    if completed.returncode != 0:
        sys.exit(completed.returncode)


if __name__ == '__main__':
    main()
