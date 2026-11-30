"""Check generated MV commands without needing the copyrighted game assets."""

import copy
import itertools
import json
import tempfile
import unittest
from pathlib import Path

import build_handoff_chapter as H
from build_bell_story import command, event, page
from build_closure_chapter import ward_and_guild


def find(map_, name):
    return next(e for e in map_["events"] if e and e["name"] == name)


class Runtime:
    """Small test adapter for this chapter's subset of MV event commands."""

    def __init__(self, *, switches=(), values=None):
        self.switches = set(switches)
        self.values = values or {}
        self.transfer = None
        self.labels = []
        self.lines = []

    def run(self, entry, *pick, trigger=0):
        self.transfer, self.labels, self.lines = None, [], []
        options = iter(pick)
        for p in reversed(entry["pages"]):
            c = p["conditions"]
            if any(c[f"switch{i}Valid"] and c[f"switch{i}Id"] not in self.switches for i in (1, 2)):
                continue
            if c["variableValid"] and self.values.get(c["variableId"], 0) < c["variableValue"]:
                continue
            if p["trigger"] == trigger:
                self.commands(p["list"], options)
            return

    def commands(self, commands, options):
        i = 0

        def seek(start, indent, codes):
            return next(j for j in range(start, len(commands))
                        if commands[j]["indent"] == indent and commands[j]["code"] in codes)

        while i < len(commands):
            c = commands[i]
            code, p, indent = c["code"], c["parameters"], c["indent"]
            if code == 111:
                if p[0] == 0:
                    ok = (p[1] in self.switches) == (p[2] == 0)
                elif p[0] == 1 and p[2] == 0 and p[4] in (0, 5):
                    ok = (self.values.get(p[1], 0) == p[3]) == (p[4] == 0)
                else:
                    raise AssertionError(c)
                if not ok:
                    i = seek(i+1, indent, {411, 412})
            elif code == 411:
                i = seek(i+1, indent, {412})
            elif code == 102:
                self.labels.append(list(p[0]))
                if p[1] != -2:
                    raise AssertionError("Unexpected cancel semantics")
                # Selecting cancel skips the choice body when no cancel branch exists.
                selected = next(options)
                if selected is None:
                    i = seek(i+1, indent, {404})
                else:
                    index = p[0].index(selected)
                    while i+1 < len(commands):
                        i = seek(i+1, indent, {402})
                        if commands[i]["parameters"][0] == index:
                            break
            elif code == 402:
                i = seek(i+1, indent, {404})
            elif code == 115:
                return
            elif code == 121:
                assert p[0] == p[1]
                (self.switches.add if p[2] == 0 else self.switches.discard)(p[0])
            elif code == 122:
                assert p[0] == p[1] and p[2:4] == [0, 0]
                self.values[p[0]] = p[4]
            elif code == 201:
                self.transfer = p[1]
            elif code == 401:
                self.lines.extend(p)
            elif code not in {0, 101, 108, 250, 404, 412}:
                raise AssertionError(c)
            i += 1


class HandoffTest(unittest.TestCase):
    template = {"displayName": "北堤·三站联络亭", "tilesetId": 4, "scrollType": 0}

    def setUp(self):
        self.yard = H.yard(self.template)
        self.depot = H.depot(self.template)
        self.guild = {"events": [None]}
        ward_and_guild({"events": [None]}, self.guild)
        self.original = copy.deepcopy(self.guild)
        H.guild_event(self.guild)

    def test_exact_route_and_gate(self):
        docket = find(self.guild, H.DOCKET)
        for route, entry, target in ((1, H.PUBLIC_ENTRY, H.YARD), (2, H.SEALED_ENTRY, H.DEPOT)):
            r = Runtime(values={H.DECISION: route})
            r.run(docket)
            self.assertEqual(r.labels, [])
            r.switches.update([H.CLOSED_FIVE])
            r.run(docket, H.CONTINUE, H.WAIT)
            self.assertNotIn(H.STARTED, r.switches)
            r.run(docket, H.CONTINUE, entry)
            self.assertEqual(r.transfer, target)
            self.assertIn(H.STARTED, r.switches)
            r.switches.add(H.FINISHED)
            r.run(docket, H.CONTINUE, "合上案卷")
            self.assertIn("北堤公开交接牌" if route == 1 else "北堤三站无名交割", r.lines)
        invalid = Runtime(switches=[H.CLOSED_FIVE], values={H.DECISION: 3})
        invalid.run(docket, H.CONTINUE)
        self.assertIsNone(invalid.transfer)
        self.assertNotIn(H.STARTED, invalid.switches)

    def test_public_flow_all_orders(self):
        entries = [find(self.yard, x) for x in H.PAD_NAMES]
        bell = find(self.yard, H.BELL)
        for sequence in itertools.product(range(3), repeat=4):
            r = Runtime(switches=[H.STARTED])
            step = 0
            for number in sequence:
                r.run(entries[number], trigger=0)
                self.assertEqual(r.values.get(H.STEP, 0), step)
                r.run(entries[number], trigger=1)
                if number == step:
                    step += 1
                self.assertEqual(r.values.get(H.STEP, 0), step)
            if step < 3:
                r.run(bell)
                self.assertNotIn(H.FINISHED, r.switches)
            else:
                r.run(bell, "先不摇铃")
                self.assertNotIn(H.FINISHED, r.switches)
                r.run(bell, H.PUBLIC_END)
                self.assertIn(H.FINISHED, r.switches)
                r.run(bell)
                self.assertIn("北堤公开交接牌", r.lines)

    def test_sealed_truth_table_and_uniqueness(self):
        counts = find(self.depot, H.COUNTS)
        checks = (lambda n,m,s: m>s, lambda n,m,s: abs(n-m)==1, lambda n,m,s: n!=3)
        perms = list(itertools.permutations((1, 2, 3)))
        self.assertEqual([p for p in perms if all(check(*p) for check in checks)], [H.ANSWER])
        for missing in range(3):
            self.assertGreater(len([p for p in perms
                                   if all(check(*p) for i,check in enumerate(checks) if i!=missing)]), 1)
        for values in itertools.product(range(4), repeat=3):
            r = Runtime(switches=[H.STARTED, *H.SITES], values=dict(zip(H.BALLOTS, values)))
            if values == H.ANSWER:
                r.run(counts, "先留作草稿")
                self.assertNotIn(H.FINISHED, r.switches)
                r.run(counts, H.SEALED_END)
                self.assertIn(H.FINISHED, r.switches)
                r.run(counts)
                self.assertIn("北堤三站无名交割", r.lines)
            else:
                before = dict(r.values)
                r.run(counts)
                self.assertNotIn(H.FINISHED, r.switches)
                self.assertEqual(r.values, before)

    def test_station_cancel_and_reopen(self):
        station = find(self.depot, H.STATION_NAMES[0])
        r = Runtime(switches=[H.STARTED], values={H.BALLOTS[0]: 3})
        r.run(station, None)
        self.assertEqual(r.values[H.BALLOTS[0]], 3)
        r.run(station, "先不改")
        self.assertIn(H.NORTH, r.switches)
        self.assertEqual(r.values[H.BALLOTS[0]], 3)
        r.run(station, H.NUMBERS[1])
        self.assertEqual(r.values[H.BALLOTS[0]], 2)
        r.switches.add(H.FINISHED)
        r.run(station)
        self.assertEqual(r.values[H.BALLOTS[0]], 2)
        self.assertFalse(r.labels)

    def test_dry_run_idempotent_and_only_owned_data_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            data = root / "data"
            data.mkdir()
            (root / "Game.rpgproject").touch()
            slots = [""] * (H.CLOSED_FIVE + 1)
            slots[H.CLOSED_FIVE] = "第五章夜签已结案"
            init = {"Map002.json": self.original, "Map017.json": self.template, "Map021.json": {},
                    "MapInfos.json": [None, None, {"id": 2, "order": 1}],
                    "System.json": {"versionId": 20, "switches": slots, "variables": [""]}}
            for k,v in init.items():
                (data/k).write_text(json.dumps(v), encoding="utf-8")
            sentinel = root / "audio"
            sentinel.mkdir()
            (sentinel / "sentinel").write_bytes(b"preserved")
            self.assertEqual(len(H.build(root)), 5)
            self.assertFalse((data/"Map022.json").exists())
            self.assertEqual(len(H.build(root, apply=True)), 5)
            self.assertEqual(H.build(root, apply=True), [])
            self.assertEqual(H.read_data(data,"System.json")["versionId"], 21)
            original = self.original["events"][1]
            updated = H.read_data(data, "Map002.json")["events"][1]
            self.assertEqual(updated["pages"][:-2], original["pages"][:-2])
            self.assertEqual((sentinel / "sentinel").read_bytes(), b"preserved")
            (data/"Map022.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "already belongs"):
                H.build(root, apply=True)


if __name__ == "__main__":
    unittest.main()
