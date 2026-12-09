"""Offline measure of walk pace, one sword hit, and dodge, shield, and turn.

The node script evaluates game/js/plugins/ZeldaActionRPG.js. It does not need
RPG Maker MV, a map, or a browser. The numbers below are the plugin shipped in
this worktree. Point node tools/measure_action_feel.js at another copy of the
plugin, or pass --revisions, to measure other branches. This file does not
change that plugin.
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

    def test_roll_travels_two_tiles_and_a_wall_blocks_the_start(self):
        dodge = self.result["dodge"]
        self.assertEqual(dodge["tiles"], [2, 0])
        self.assertEqual(dodge["tilesTraveled"], 2)
        self.assertEqual(dodge["dashFrames"], 9)
        self.assertEqual(dodge["motionFrames"], 8)
        self.assertEqual(dodge["cooldown"], 34)
        self.assertTrue(dodge["settled"])
        self.assertFalse(dodge["wallRollStarts"])
        self.assertEqual(dodge["wallTiles"], [0, 0])
        self.assertEqual(dodge["wallCooldown"], 0)

    def test_guard_slows_the_step_and_a_block_has_no_shield_shove(self):
        shield = self.result["shield"]
        block = shield["block"]
        self.assertTrue(shield["guarding"])
        self.assertTrue(shield["guardSlowsMovement"])
        self.assertEqual(shield["walkSpeed"], 4)
        self.assertEqual(shield["guardSpeed"], 3.2)
        self.assertEqual(shield["walkFramesPerTile"], 16)
        self.assertEqual(shield["guardFramesPerTile"], 28)
        self.assertEqual(shield["guardStepFrames"], 28)
        self.assertEqual(shield["guardStepTiles"], [1, 0])
        self.assertIsNone(block["error"])
        self.assertEqual(block["guardFrames"], 13)
        self.assertFalse(block["isParry"])
        self.assertEqual(block["hpLost"], 8)
        self.assertEqual(block["tile"], [-1, 0])
        self.assertEqual(block["kickFrames"], 0)
        self.assertEqual(block["catchStopFrames"], 0)
        self.assertEqual(block["spriteX"], 0)
        self.assertEqual(block["spriteY"], 0)
        self.assertFalse(block["shove"])

    def test_releasing_the_key_finishes_the_step_and_keeps_a_queued_turn(self):
        release = self.result["turn"]["release"]
        queued = self.result["turn"]["queued"]
        self.assertTrue(release["partial"])
        self.assertTrue(release["releaseFinishesStep"])
        self.assertEqual(release["stepOrigin"], [5, 5])
        self.assertEqual(release["stepTiles"], [1, 0])
        self.assertEqual(release["stepFrames"], self.result["walk"]["framesPerTile"])
        self.assertFalse(release["continuedAfterRelease"])
        self.assertTrue(queued["queuedTurnKept"])
        self.assertEqual(queued["queuedDirection"], 2)
        self.assertEqual(queued["facingDuringStep"], 6)
        self.assertTrue(queued["turnApplied"])
        self.assertEqual(queued["turnTiles"], [1, 1])
        self.assertEqual(queued["facingAfterTurn"], 2)
        self.assertEqual(queued["spriteLeadX"], 0)
        self.assertEqual(queued["spriteLeadY"], 0)


if __name__ == "__main__":
    unittest.main()
