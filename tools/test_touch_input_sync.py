"""Offline lock for MobileTouchControls / external Input._currentState sync."""

import json
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(__file__).resolve().parent / "test_touch_input_sync.js"


class TouchInputSyncTests(unittest.TestCase):
    def test_touch_input_sync_suite(self):
        node = shutil.which("node")
        self.assertIsNotNone(node, "Node is required")
        proc = subprocess.run(
            [node, str(SCRIPT)],
            cwd=ROOT,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)
        data = json.loads(proc.stdout)
        self.assertTrue(data["ok"])


if __name__ == "__main__":
    unittest.main()
