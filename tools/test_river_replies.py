"""Fixture-level tests for the generated RPG Maker MV event commands."""
import copy
import json
import tempfile
import unittest
from pathlib import Path

from build_river_replies import BACK, OPEN, OUTCOME, PROGRESS, PUBLIC, SEALED, extend, proposal, sequence
from build_bell_story import DECISION
from build_sluice_chapter import FINISHED, guild_docket


def fixture():
    world = {"events": [None], "width": 18, "height": 15, "data": [123]}
    guild_docket(world)
    system = {"versionId": 54780731, "variables": [""] * 14, "switches": [""] * 92}
    system["variables"][DECISION] = "证词归档方式"
    system["switches"][FINISHED] = "第三章落闸案已结案"
    return world, system


def execute_sequence(route, stage, selection):
    # Interpret only the emitted event codes under test, not arbitrary game scripts.
    got = []
    commands = sequence(route)
    for i, entry in enumerate(commands):
        if entry["code"] == 111 and entry["indent"] == 0 and entry["parameters"][3] == stage:
            inside = commands[i + 1:]
            header = next((c for c in inside if c["code"] == 102 and c["indent"] == 1), None)
            if header is None:
                return stage, [c["parameters"][0] for c in inside[:3] if c["code"] == 401]
            assert header["parameters"][0][-1] == BACK
            assert header["parameters"][1] == -2  # Cancel never selects an answer.
            for j, c in enumerate(inside):
                if c["code"] == 402 and c["indent"] == 1 and c["parameters"][0] == selection:
                    for p in inside[j + 1:]:
                        if p["indent"] < 2:
                            break
                        if p["code"] == 122:
                            assert p["parameters"][:4] == [PROGRESS, PROGRESS, 0, 0]
                            stage = p["parameters"][4]
                        elif p["code"] == 401:
                            got.append(p["parameters"][0])
                    break
            assert any(c["code"] == 115 and c["indent"] == 1 for c in inside)
            return stage, got
    return stage, [c["parameters"][0] for c in commands if c["code"] == 401 and c["indent"] == 0]


class RiverRepliesTests(unittest.TestCase):
    def test_all_answers_by_stage_and_exit(self):
        for route, correct in ((PUBLIC, (1, 2)), (SEALED, (2, 0, 1))):
            for stage, answer in enumerate(correct):
                for selection in range(4):
                    with self.subTest(route=route, stage=stage, selection=selection):
                        next_stage, dialogue = execute_sequence(route, stage, selection)
                        self.assertEqual(next_stage, stage + (selection == answer))
                        self.assertEqual(OUTCOME[route][0] in dialogue,
                                         selection == answer and next_stage == len(correct))
            for selection in range(4):
                self.assertEqual(execute_sequence(route, len(correct), selection),
                                 (len(correct), list(OUTCOME[route])))

    def test_invalid_progress_does_not_report_completion(self):
        for route in (PUBLIC, SEALED):
            for value in (-1, 7):
                self.assertNotIn(OUTCOME[route][0], execute_sequence(route, value, 0)[1])

    def test_only_two_completed_routes_change(self):
        world, system = fixture()
        old = copy.deepcopy(world)
        extend(world, system)
        before, after = old["events"][1], world["events"][1]
        self.assertEqual(world["data"], old["data"])
        self.assertEqual({k:v for k,v in before.items() if k != "pages"},
                         {k:v for k,v in after.items() if k != "pages"})
        self.assertEqual(before["pages"][:4], after["pages"][:4])
        for i in (4, 5):
            self.assertEqual(before["pages"][i]["conditions"], after["pages"][i]["conditions"])
            self.assertTrue(any(x["code"] == 102 and OPEN in x["parameters"][0]
                                for x in after["pages"][i]["list"]))
        once = copy.deepcopy((world, system))
        extend(world, system)
        self.assertEqual(once, (world, system))

    def test_refuses_another_mod_claiming_same_slot(self):
        world, system = fixture()
        system["variables"].append("other mod")
        with self.assertRaisesRegex(ValueError, "Already in use"):
            extend(world, system)

    def test_proposal_is_read_only_and_idempotent(self):
        world, system = fixture()
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "Game.rpgproject").write_text("RPGMV 1.6.2")
            (root / "data").mkdir()
            for name, value in (("Map002.json", world), ("System.json", system)):
                (root / "data" / name).write_text(json.dumps(value), encoding="utf-8")
            changes = proposal(root)
            self.assertEqual(len(changes), 2)
            self.assertEqual(json.loads((root / "data/System.json").read_text())["versionId"], 54780731)
            for p, s in changes:
                p.write_text(s, encoding="utf-8")
            self.assertEqual(json.loads((root / "data/System.json").read_text(encoding="utf-8"))["versionId"], 54780732)
            self.assertEqual(proposal(root), [])


if __name__ == "__main__":
    unittest.main()
