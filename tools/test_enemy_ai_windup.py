"""Headless checks for enemy attack windup, recovery, telegraphs, and unified hit reaction.

Browser play needs a local RPG Maker MV project. This runs the combat plugin
against stand-ins for the engine and drives the enemy state machine directly.
"""

import shutil
import subprocess
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(__file__).resolve().with_suffix('.js')
PLUGIN = ROOT / 'game' / 'js' / 'plugins' / 'ZeldaActionRPG.js'


class EnemyAiWindupTests(unittest.TestCase):
    def test_enemy_ai_windup_suite(self):
        node = shutil.which('node')
        self.assertIsNotNone(node, 'Node is required')
        completed = subprocess.run(
            [node, str(SCRIPT), str(PLUGIN)],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr or completed.stdout)
        self.assertIn('Passed enemy windup, recovery, and hit-reaction checks.', completed.stdout)


def main():
    completed = subprocess.run(['node', str(SCRIPT), str(PLUGIN)], check=False)
    if completed.returncode != 0:
        sys.exit(completed.returncode)


if __name__ == '__main__':
    main()
