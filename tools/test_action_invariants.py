"""Offline locks for the movement and combat input rules already on main.

The harness evaluates game/js/plugins/ZeldaActionRPG.js under Node. It does not
need RPG Maker MV, a map, or a browser. The tools/playtest_*.py scripts remain
the check against a local game or www directory.
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HARNESS = Path(__file__).resolve().parent / "action_input_harness.js"


def measure():
    node = shutil.which("node")
    if node is None:
        raise AssertionError("Node is required: node tools/action_input_harness.js")
    completed = subprocess.run(
        [node, str(HARNESS)],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    if completed.returncode != 0:
        raise AssertionError(completed.stderr or completed.stdout)
    return json.loads(completed.stdout)


class ActionInvariantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = measure()

    def test_latest_direction_and_aliases(self):
        result = self.result
        self.assertEqual(result["latestDirection"], [2, 6])
        self.assertEqual(result["aliasKeepsLatest"], 2)
        self.assertEqual(result["aliasSurvivesArrowRelease"], 2)
        self.assertEqual(result["aliasBecomesRight"], 6)
        self.assertEqual(result["reverseBeatsEarlier"], 4)
        self.assertEqual(result["earlierReturns"], 6)

    def test_corner_slide_uses_the_newest_open_side(self):
        result = self.result
        # Corner slide keeps the newest pressed heading (into the wall) per corner-heading feel.
        self.assertEqual(result["cornerSlide"], [6, 5, 8])
        self.assertEqual(result["cornerOpens"], [6, 4, 8])
        self.assertEqual(result["oppositeDoesNotReverse"], [5, 5, 4])
        self.assertEqual(result["eventPreventsSlide"], [5, 5, 8])
        self.assertEqual(result["passableEventDoesNotSlide"], [5, 5, 8])
        self.assertEqual(result["newestLateral"], [6, 5, 8])

    def test_dash_buffer_is_six_frames_and_can_be_cancelled(self):
        result = self.result
        self.assertEqual(result["bufferAtLastWindow"], {"queued": 6, "cooling": 6, "dashing": False})
        self.assertEqual(result["bufferedDashFires"]["dir"], 6)
        self.assertTrue(result["bufferedDashFires"]["dashing"])
        self.assertEqual(result["bufferedDashFires"]["pose"][0], 6)
        self.assertEqual(result["bufferOneFrameEarly"], {"queued": 0, "dashed": False})
        self.assertEqual(result["heldShiftDoesNotRetrigger"], 0)
        self.assertTrue(result["quickShiftBeforeFrame"]["dashing"])
        self.assertEqual(result["quickShiftBeforeFrame"]["dir"], 6)
        self.assertEqual(result["clickClearsQueuedDash"], 0)
        self.assertEqual(result["repeatedClickKeepsQueue"], 6)
        self.assertEqual(result["shiftOverridesClick"]["destination"], False)
        self.assertEqual(result["shiftOverridesClick"]["dir"], 2)
        self.assertEqual(result["focusClearsDash"], {"queued": 0, "dashed": False})
        self.assertEqual(result["secondShiftDoesNotQueue"]["queued"], 0)
        self.assertTrue(result["secondShiftDoesNotQueue"]["stillHeld"])
        self.assertEqual(result["cannotMoveClearsDash"], 0)

    def test_corner_dodge_and_guard_release(self):
        result = self.result
        self.assertEqual(result["cornerDodge"]["dir"], 6)
        self.assertEqual(result["cornerDodge"]["pose"], [6, 5, 6])
        self.assertTrue(result["cornerDodge"]["cooling"])
        self.assertFalse(result["blockedDodgeDoesNotSlide"]["dashing"])
        self.assertEqual(result["blockedDodgeDoesNotSlide"]["dir"], 2)
        self.assertEqual(result["blockedDodgeDoesNotSlide"]["pose"], [5, 5, 8])
        before = result["guardReleaseTurnsImmediately"]["before"]
        after = result["guardReleaseTurnsImmediately"]["after"]
        self.assertEqual(before, {"on": True, "fixed": True, "dir": 6})
        self.assertEqual(after, {"on": False, "fixed": False, "pose": [5, 6, 2]})

    def test_defense_resolves_before_the_enemy_hit(self):
        result = self.result
        self.assertLess(result["unguardedHit"]["hp"], 80)
        self.assertEqual(result["unguardedHit"]["order"], ["defense", "events", "hurt"])
        self.assertEqual(result["sameFrameGuard"]["hp"], 80)
        self.assertGreater(result["sameFrameGuard"]["stun"], 0)
        self.assertEqual(result["sameFrameGuard"]["order"][:3], ["defense", "events", "hurt"])
        self.assertTrue(result["sameFrameGuard"]["hurt"]["guarding"])
        self.assertEqual(result["sameFrameDodge"]["hp"], 80)
        self.assertEqual(result["sameFrameDodge"]["stun"], 0)
        self.assertEqual(result["sameFrameDodge"]["dir"], 6)
        self.assertGreater(result["sameFrameDodge"]["hurt"]["invincible"], 0)
        self.assertLess(
            result["sameFrameDodge"]["order"].index("defense"),
            result["sameFrameDodge"]["order"].index("hurt"),
        )

    def test_sword_buffer_landing_and_interaction(self):
        result = self.result
        self.assertEqual(result["tapSlash"], {"slashes": [6], "spins": 0})
        self.assertEqual(result["shortHoldDoesNotSpin"]["spins"], 0)
        self.assertGreaterEqual(result["shortHoldDoesNotSpin"]["slashes"], 1)
        self.assertEqual(result["longHoldSpins"]["charge"], 26)
        self.assertEqual(result["longHoldSpins"]["spins"], 1)
        self.assertGreaterEqual(result["longHoldSpins"]["slashes"], 1)
        self.assertEqual(result["swordBufferAccepted"], {"queued": "slash", "cooling": 6, "slashes": 1})
        self.assertEqual(result["swordBufferFires"], 2)
        self.assertEqual(result["swordBufferRejected"], {"queued": None, "slashes": 1})
        during = result["slashAfterDodgeTurn"]["duringDash"]
        self.assertEqual(during["queued"], "slash")
        self.assertEqual(during["slashes"], 0)
        self.assertTrue(during["dashing"])
        self.assertEqual(result["slashAfterDodgeTurn"]["slash"]["dir"], 2)
        self.assertFalse(result["slashAfterDodgeTurn"]["slash"]["dashing"])
        self.assertEqual(result["spinSurvivesExtraTap"], "spin")
        self.assertEqual(result["focusClearsSword"], {"queued": None, "slashes": 1})
        self.assertTrue(result["spaceInteracts"]["started"])
        self.assertIsNone(result["spaceInteracts"]["queued"])
        self.assertEqual(result["spaceInteracts"]["slashes"], 0)
        self.assertTrue(result["spaceDuringDashStillInteracts"]["acted"])
        self.assertTrue(result["spaceDuringDashStillInteracts"]["started"])
        self.assertIsNone(result["spaceDuringDashStillInteracts"]["queued"])
        self.assertEqual(result["spaceDuringDashStillInteracts"]["slashes"], 0)
        self.assertEqual(result["dialogueBlocksSword"], {"queued": None, "slashes": 0})


if __name__ == "__main__":
    unittest.main()
