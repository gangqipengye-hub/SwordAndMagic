"""Offline measure of normal walk pace and one sword hit.

The node script evaluates game/js/plugins/ZeldaActionRPG.js. It does not need
RPG Maker MV, a map, or a browser. The numbers below are the plugin shipped in
this worktree. Point node tools/measure_action_feel.js at another copy of the
plugin to measure a different revision; this file does not change that plugin.
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MEASURE = Path(__file__).resolve().parent / "measure_action_feel.js"


def measure():
    node = shutil.which("node")
    if node is None:
        raise AssertionError("Node is required: node tools/measure_action_feel.js")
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


class ActionFeelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = measure()

    def test_normal_walk_crosses_one_tile_in_sixteen_frames(self):
        walk = self.result["walk"]
        self.assertEqual(walk["authoredMoveSpeed"], 4)
        self.assertEqual(walk["realMoveSpeed"], 4)
        self.assertEqual(walk["distancePerFrame"], 0.0625)
        self.assertEqual(walk["framesPerTile"], 16)
        self.assertEqual(walk["distanceSource"], "rpg-maker-mv")

    def test_sword_hit_stops_shakes_and_knocks_the_enemy_back(self):
        hit = self.result["swordHit"]
        self.assertTrue(hit["connected"])
        self.assertEqual(hit["hitstopFrames"], 2)
        self.assertEqual(hit["frozenFrames"], 2)
        self.assertEqual(hit["shakeFrames"], 6)
        self.assertEqual(hit["shakeMagnitude"], 2)
        self.assertEqual(hit["screenShake"], [])
        self.assertFalse(hit["playerRecoils"])
        self.assertEqual(hit["playerLungeFrames"], 8)
        self.assertEqual(hit["playerTile"], [0, 0])
        self.assertTrue(hit["enemyRecoils"])
        self.assertEqual(hit["enemyTile"], [1, 0])
        self.assertEqual(hit["enemyRecoilFrames"], 0)
        self.assertEqual(hit["enemyHitRecoilFrames"], 0)
        self.assertEqual(hit["enemyDirection"], 6)

    def test_enemy_events_accept_set_direction(self):
        probe = self.result["enemySetDirection"]
        self.assertEqual(probe["assigned"], 8)
        self.assertEqual(probe["facing"], 8)
        self.assertEqual(probe["contactTick"], "ok")


if __name__ == "__main__":
    unittest.main()
