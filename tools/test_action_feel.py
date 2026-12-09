"""Offline measure of walk pace, one sword hit, and dodge, shield, and turn.

The node script evaluates game/js/plugins/ZeldaActionRPG.js. It does not need
RPG Maker MV, a map, or a browser. The numbers below are the plugin shipped in
this worktree. Point node tools/measure_action_feel.js at another copy of the
plugin, or pass --revisions, to measure other branches. This file does not
change that plugin. The awkwardness cases lock this worktree: how long a turn
waits, whether a held walk has an empty frame, how two directions and a corner
move, and whether the sprite leans. The five-revision comparison is the
--revisions run, not this file.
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

    def test_held_walk_turn_corner_and_sprite_do_not_add_a_hitch(self):
        still = {"x": 0, "y": 0, "scaleX": 1, "scaleY": 1}
        awkward = self.result["awkward"]
        coordinates = awkward["coordinates"]
        self.assertEqual(coordinates["from"], -16)
        self.assertEqual(coordinates["to"], 48)
        self.assertEqual(coordinates["distancePerFrame"], 0.0625)
        self.assertEqual(coordinates["decreasingDiffs"], [])
        self.assertEqual(len(coordinates["increasing"]), 1)
        rhythm = coordinates["increasing"][0]
        self.assertEqual(rhythm["frames"], 16)
        self.assertEqual(rhythm["count"], 65)
        self.assertEqual(rhythm["minLast"], 0.0625)
        self.assertEqual(rhythm["maxLast"], 0.0625)
        self.assertIsNone(rhythm["starts"])

        chain = awkward["chain"]
        self.assertEqual(chain["startTile"], [5, 5])
        self.assertEqual(chain["framesPerTile"], [16] * 20)
        self.assertEqual(chain["tileBoundaries"], 19)
        self.assertEqual(chain["emptyFramesBetweenTiles"], 0)
        self.assertEqual(chain["zeroMotionFrames"], 0)
        self.assertTrue(chain["evenSteps"])
        self.assertEqual(chain["shortFrames"], 0)
        self.assertEqual(chain["simultaneousFrames"], 0)
        self.assertEqual(chain["minDelta"], 0.0625)
        self.assertEqual(chain["maxDelta"], 0.0625)
        self.assertEqual(chain["arrivalDeltas"], [0.0625] * 20)
        self.assertEqual(chain["sprite"]["first"], still)
        self.assertEqual(chain["sprite"]["landing"], still)
        self.assertEqual(chain["sprite"]["nextTile"], still)
        self.assertEqual(chain["sprite"]["fullOffsetFrames"], 0)
        self.assertEqual(chain["sprite"]["popX"], 0)
        self.assertEqual(chain["sprite"]["popY"], 0)

        early = awkward["turn"]["early"]
        self.assertEqual(early["pressedAfterFrames"], 1)
        self.assertEqual(early["oldFacingFrames"], 15)
        self.assertEqual(early["continuedOnOldAxis"], 15)
        self.assertEqual(early["zeroMotionFrames"], 0)
        self.assertEqual(early["simultaneousFrames"], 0)
        self.assertEqual(early["first"]["facing"], 6)
        self.assertEqual(early["first"]["queued"], 2)
        self.assertEqual(early["first"]["sprite"], still)
        self.assertEqual(early["landing"]["facing"], 6)
        self.assertFalse(early["landing"]["moving"])
        self.assertEqual(early["landing"]["queued"], 2)
        self.assertEqual(early["landing"]["realX"], 6)
        self.assertEqual(early["landing"]["realY"], 5)
        self.assertEqual(early["landing"]["sprite"], still)
        self.assertEqual(early["apply"]["facing"], 2)
        self.assertEqual(early["apply"]["queued"], 0)
        self.assertEqual(early["apply"]["realX"], 6)
        self.assertEqual(early["apply"]["dx"], 0)
        self.assertEqual(early["apply"]["dy"], 0.0625)
        self.assertEqual(early["apply"]["sprite"], still)

        late = awkward["turn"]["late"]
        self.assertTrue(late["pressedWithOneFrameLeft"])
        self.assertEqual(late["oldFacingFrames"], 1)
        self.assertEqual(late["continuedOnOldAxis"], 1)
        self.assertEqual(late["zeroMotionFrames"], 0)
        self.assertEqual(late["landing"]["sprite"], still)
        self.assertEqual(late["apply"]["facing"], 2)
        self.assertEqual(late["apply"]["sprite"], still)

        idle = awkward["turn"]["idle"]
        self.assertTrue(idle["changedOnFirstFrame"])
        self.assertEqual(idle["dx"], 0)
        self.assertEqual(idle["dy"], 0.0625)
        self.assertEqual(idle["sprite"], still)

        both = awkward["diagonal"]["bothHeld"]
        self.assertEqual(both["tiles"], [0, 3])
        self.assertEqual(both["frames"], 48)
        self.assertEqual(both["simultaneousFrames"], 0)
        self.assertEqual(both["facing"], 2)
        self.assertEqual(both["input"], 2)
        chord = awkward["diagonal"]["afterOneFrame"]
        self.assertEqual(chord["simultaneousFrames"], 0)
        self.assertEqual(chord["overshootTiles"], 1)
        self.assertEqual(chord["realXWhenDownStarts"], 6)
        self.assertEqual(chord["realYWhenDownStarts"], 5.0625)
        self.assertEqual(chord["facing"], 2)
        self.assertEqual(chord["sprite"], still)

        slide = awkward["corner"]["slideFromStand"]
        self.assertTrue(slide["movedOnFirstFrame"])
        self.assertEqual(slide["dx"], 0.0625)
        self.assertEqual(slide["dy"], 0)
        self.assertEqual(slide["facing"], 6)
        self.assertEqual(slide["input"], 8)
        self.assertEqual(slide["tile"], [6, 5])
        self.assertEqual(slide["sprite"], still)
        wall = awkward["corner"]["wall"]
        self.assertEqual(wall["facing"], 8)
        self.assertEqual(wall["input"], 8)
        self.assertEqual(wall["tiles"], [0, 0])
        self.assertEqual(wall["zeroMotionFrames"], 8)
        self.assertEqual(wall["sprite"], still)
        side = awkward["corner"]["sideAfterWall"]
        self.assertEqual(side["stuckFacing"], 8)
        self.assertEqual(side["stuckDelta"], 0)
        self.assertTrue(side["movedOnPressFrame"])
        self.assertEqual(side["dx"], 0.0625)
        self.assertEqual(side["dy"], 0)
        self.assertEqual(side["facing"], 6)
        self.assertEqual(side["input"], 6)
        opening = awkward["corner"]["opening"]
        self.assertEqual(opening["steps"], [
            {"tile": [6, 5], "facing": 6, "input": 8},
            {"tile": [7, 5], "facing": 6, "input": 8},
            {"tile": [7, 4], "facing": 8, "input": 8},
        ])
        self.assertEqual(opening["frames"], 48)
        self.assertEqual(opening["zeroMotionFrames"], 0)
        self.assertEqual(opening["simultaneousFrames"], 0)
        self.assertEqual(opening["framesAfterOpeningUntilUp"], 1)
        self.assertFalse(opening["overshot"])

        guard = awkward["guardPose"]
        self.assertTrue(guard["guarding"])
        self.assertFalse(guard["moved"])
        self.assertEqual(guard["facing"], 6)
        self.assertEqual(guard["sprite"], still)


if __name__ == "__main__":
    unittest.main()
