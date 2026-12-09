"""Offline check that a slowed walk tile no longer spends a motionless frame.

The node script evaluates game/js/plugins/ZeldaActionRPG.js. It does not need
RPG Maker MV, a map, or a browser. "Before" repeats the engine arrival test
(the real position must equal the tile). "After" is the plugin's updateMove.
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MEASURE = Path(__file__).resolve().parent / "test_walk_tile_arrival.js"


def measure():
    node = shutil.which("node")
    if node is None:
        raise AssertionError("Node is required: node tools/test_walk_tile_arrival.js")
    completed = subprocess.run(
        [node, str(MEASURE)],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        raise AssertionError(completed.stderr or completed.stdout)
    return json.loads(completed.stdout)


class WalkTileArrivalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = measure()

    def test_slowed_step_stays_near_one_twenty_fourth(self):
        pace = self.result["pace"]
        self.assertGreater(pace["distancePerFrame"], 1 / 25)
        self.assertLess(pace["distancePerFrame"], 1 / 16)
        self.assertNotEqual(pace["realMoveSpeed"], 4)

    def test_unsnapped_walk_pauses_on_the_known_coordinates(self):
        before = self.result["before"]
        self.assertEqual(before["chainFrom5"]["right"][3:11], [25] * 8)
        self.assertEqual(before["chainFrom5"]["right"][11], 24)
        bug = before["examples"]["rightFrom8"]
        self.assertEqual(bug["frames"], 25)
        self.assertLess(bug["lastStep"], 1e-9)
        self.assertEqual(bug["pixels"][-1], 0)
        self.assertEqual(before["examples"]["leftFrom16"]["frames"], 25)
        self.assertTrue(any(row["swapped"] for row in before["powerSwap"]))

    def test_every_direction_lands_in_twenty_four_equal_pixel_steps(self):
        after = self.result["after"]
        self.assertTrue(self.result["ok"])
        self.assertEqual(self.result["failures"], [])
        span = self.result["scan"]["to"] - self.result["scan"]["from"] + 1
        for group in after["groups"]:
            self.assertEqual(group["frames"], 24)
            self.assertEqual(group["count"], span)
            self.assertGreater(group["minLast"], (1 / 24) * 0.75)
        for direction in ("right", "left", "down", "up"):
            self.assertEqual(after["chainFrom5"][direction], [24] * 20)
        for row in after["powerSwap"]:
            self.assertEqual(row["right"], 24)
            self.assertEqual(row["left"], 24)
            self.assertFalse(row["swapped"])
        landed = after["examples"]["rightFrom8"]
        self.assertEqual(landed["frames"], 24)
        self.assertEqual(landed["pixels"], [2] * 24)
        self.assertGreater(landed["minStep"], (1 / 24) * 0.75)
        self.assertEqual(after["examples"]["leftFrom16"]["pixels"], [-2] * 24)
        self.assertEqual(after["examples"]["downFrom8"]["pixels"], [2] * 24)
        self.assertEqual(after["examples"]["upFrom16"]["pixels"], [-2] * 24)

    def test_guard_partial_step_and_dodge_pixels_stay(self):
        guard = self.result["guard"]
        self.assertEqual(
            [step["frames"] for step in guard["before"]],
            [step["frames"] for step in guard["after"]],
        )
        self.assertTrue(all(step["frames"] == 42 for step in guard["after"]))
        self.assertGreater(min(step["lastStep"] for step in guard["after"]), 0.01)
        dodge = self.result["dodge"]
        self.assertTrue(all(step["frames"] == 4 for step in dodge["before"]))
        self.assertTrue(all(step["frames"] == 4 for step in dodge["after"]))

    def test_arrival_does_not_offset_the_sprite(self):
        sprite = self.result["sprite"]
        self.assertEqual(sprite["deltas"], [2] * 24)
        self.assertTrue(all(offset["x"] == 0 and offset["y"] == 0 for offset in sprite["offsets"]))
        self.assertEqual(sprite["scaleX"], 1)
        self.assertEqual(sprite["scaleY"], 1)


if __name__ == "__main__":
    unittest.main()
