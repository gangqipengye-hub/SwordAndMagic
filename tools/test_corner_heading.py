"""Offline lock for corner sliding on the slowed walk.

The slide along a held side is the corner assist. Facing stays on the latest
key, which still points at the wall, for the whole slide. The path, the 24-frame
pace, the float extra frames, and the mid-step turn wait stay as they are.
"""

import json
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MEASURE = Path(__file__).resolve().parent / "measure_corner_heading.js"
STILL = {"x": 0, "y": 0, "scaleX": 1, "scaleY": 1}


def measure():
    node = shutil.which("node")
    if node is None:
        raise AssertionError("Node is required: node tools/measure_corner_heading.js")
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


class CornerHeadingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = measure()

    def test_opening_keeps_the_wall_heading(self):
        opening = self.result["opening"]
        self.assertEqual(opening["steps"], [
            {"tile": [6, 5], "facing": 8, "input": 8},
            {"tile": [7, 5], "facing": 8, "input": 8},
            {"tile": [7, 4], "facing": 8, "input": 8},
        ])
        self.assertEqual(opening["frames"], 72)
        self.assertEqual(opening["zeroMotionFrames"], 0)
        self.assertEqual(opening["simultaneousFrames"], 0)
        self.assertEqual(opening["framesAfterOpeningUntilUp"], 1)
        self.assertFalse(opening["overshot"])
        self.assertGreater(opening["slideFrames"], 0)
        self.assertEqual(opening["slideFacingMismatch"], 0)
        self.assertFalse(opening["slideSpriteMoved"])

    def test_slide_moves_sideways_without_turning_to_face_it(self):
        slide = self.result["slide"]
        self.assertTrue(slide["movedOnFirstFrame"])
        self.assertEqual(slide["dy"], 0)
        self.assertAlmostEqual(slide["dx"], self.result["distancePerFrame"])
        self.assertEqual(slide["facing"], 8)
        self.assertEqual(slide["input"], 8)
        self.assertEqual(slide["tile"], [6, 5])
        self.assertEqual(slide["sprite"], STILL)

    def test_a_single_key_into_the_wall_does_not_slide(self):
        wall = self.result["wall"]
        self.assertEqual(wall["facing"], 8)
        self.assertEqual(wall["input"], 8)
        self.assertEqual(wall["tiles"], [0, 0])
        self.assertEqual(wall["zeroMotionFrames"], 8)
        side = self.result["side"]
        self.assertEqual(side["stuckFacing"], 8)
        self.assertEqual(side["stuckDelta"], 0)
        self.assertEqual(side["facing"], 6)
        self.assertEqual(side["input"], 6)
        self.assertEqual(side["dy"], 0)
        self.assertGreater(side["dx"], 0)

    def test_pace_float_frames_and_turn_wait_stay(self):
        chain = self.result["chain"]
        self.assertAlmostEqual(chain["distancePerFrame"], 1 / 24)
        self.assertEqual(chain["framesPerTile"], [24, 24, 24] + [25] * 8 + [24] * 9)
        self.assertEqual(chain["emptyFramesBetweenTiles"], 0)
        self.assertEqual(chain["shortFrames"], 8)
        self.assertEqual(chain["maxSprite"], 0)
        early = self.result["earlyTurn"]
        self.assertEqual(early["oldFacingFrames"], 23)
        self.assertEqual(early["firstFacing"], 6)
        self.assertEqual(early["applyFacing"], 2)

    def test_dodge_still_faces_the_committed_direction(self):
        dash = self.result["dash"]
        self.assertEqual(dash["along"]["dir"], 6)
        self.assertEqual(dash["along"]["pose"], [6, 5, 6])
        self.assertTrue(dash["along"]["dashing"])
        self.assertFalse(dash["blocked"]["dashing"])
        self.assertEqual(dash["blocked"]["pose"], [5, 5, 8])


if __name__ == "__main__":
    unittest.main()
