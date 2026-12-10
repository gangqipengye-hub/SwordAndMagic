"""Exercise generated Chapter Seven events without MV or game assets."""

import copy
import contextlib
import io
import itertools
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import build_bell_mainline as mainline
import build_bell_story as story
import build_bridge_chapter as bridge
import build_watch_chapter as watch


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
            elif code not in {0, 101, 108, 230, 250, 404, 412}:
                raise AssertionError(c)
            i += 1


class WatchTest(unittest.TestCase):
    template = {"tilesetId": 2, "scrollType": 0}

    def setUp(self):
        self.pump = watch.pump_room(self.template)
        self.stations = watch.courier_room(self.template)
        self.office = bridge.office_floor(self.template)
        self.guild = {"events": [None]}
        bridge.attach_case({"events": [None]}, self.guild)

    def test_existing_guild_menu_and_exact_routing(self):
        previous = copy.deepcopy(find(self.guild, bridge.DOCKET))
        watch.connect(self.office, self.guild)
        event = find(self.guild, bridge.DOCKET)
        self.assertEqual(event["id"], previous["id"])
        self.assertEqual(event["pages"][:3], previous["pages"][:3])
        for route, choice, target, revisit, old_target, receipt in (
                (1, watch.PUBLIC_ENTRY, watch.PUMP, "回试车桥看公示", bridge.TRIAL, "北汛桥雨夜双刻放行单"),
                (2, watch.SEALED_ENTRY, watch.STATIONS, "回测档间看档匣", bridge.SURVEY, "三站雨夜递牌回执")):
            r = Runtime(values={watch.DECISION: route})
            r.run(find(self.office, watch.ENTRY))
            self.assertFalse(r.labels)
            r.switches.add(watch.BRIDGE_CLOSED)
            r.run(event, revisit)
            self.assertEqual(r.transfer, old_target)
            r.run(event, watch.GUILD_ENTRY, "先不出发")
            self.assertNotIn(watch.STARTED, r.switches)
            r.run(event, watch.GUILD_ENTRY, choice)
            self.assertEqual(r.transfer, target)
            self.assertIn(watch.STARTED, r.switches)
            r.run(find(self.office, watch.ENTRY), choice)
            self.assertEqual(r.transfer, target)
            r.switches.add(watch.FINISHED)
            r.run(event, watch.GUILD_ENTRY)
            self.assertIn(receipt, r.lines)
            self.assertIsNone(r.transfer)
        invalid = Runtime(switches=[watch.BRIDGE_CLOSED], values={watch.DECISION: 3})
        invalid.run(find(self.office, watch.ENTRY))
        self.assertFalse(invalid.labels)
        self.assertIsNone(invalid.transfer)

    def test_hydraulic_truth_table(self):
        for intake, bypass in itertools.product(range(2), range(3)):
            r = Runtime(switches=[watch.STARTED])
            r.run(find(self.pump, "进水总闸"), ("五格·急转", "四格·稳轮")[intake])
            r.run(find(self.pump, "低棚岔闸"), ("低棚一格", "低棚二格", "低棚三格")[bypass])
            r.run(find(self.pump, "双刻水尺"))
            supply, side = 5 - intake, bypass + 1
            numbers = "一二三四五"
            self.assertTrue(any(f"总水{numbers[supply-1]}格，低棚{numbers[side-1]}格，桥道{numbers[supply-side-1]}格"
                                in line for line in r.lines))
            lever = find(self.pump, "雨夜放行柄")
            if side <= 2 and supply - side <= 2:
                r.run(lever, "继续验尺")
                self.assertNotIn(watch.FINISHED, r.switches)
                r.run(lever, watch.END_PUBLIC)
                self.assertIn(watch.FINISHED, r.switches)
                r.run(find(self.pump, "进水总闸"))
                self.assertFalse(r.labels)
            else:
                r.run(lever)
                self.assertNotIn(watch.FINISHED, r.switches)
                self.assertFalse(r.labels)

    def test_luoke_keeps_her_established_portrait(self):
        event = find(self.stations, "西端值守露珂")
        sprites = [page["image"] for page in event["pages"] if page["image"]["characterName"]]
        self.assertTrue(sprites)
        for image in sprites:
            self.assertEqual((image["characterName"], image["characterIndex"]), (story.LUOKE[1], story.LUOKE[2]))
        faces = [cmd["parameters"][:2] for page in event["pages"] for cmd in page["list"]
                 if cmd["code"] == 101 and cmd["parameters"][0]]
        self.assertTrue(faces)
        self.assertTrue(all(face == [story.LUOKE[1], story.LUOKE[2]] for face in faces))

    def test_sealed_decoys_and_state_resume(self):
        r = Runtime(switches=[watch.STARTED])
        e = lambda name, *pick: r.run(find(self.stations, name), *pick)
        e("南站接车灯")
        e("中站验牌桌")
        e("西端值守露珂")
        self.assertIn("先看", r.lines[0])
        e("交岗告示")
        e("西端值守露珂")
        self.assertIn("滴漏", r.lines[0])
        e("西端滴漏")
        for decoy in ("抄 21:34 准行", "抄 21:43 回棚", "先不抄"):
            e("西端值守露珂", decoy)
            self.assertEqual(r.values.get(watch.DELIVERY, 0), 0)
        e("西端值守露珂", "抄 21:41 离桥")
        self.assertEqual(r.values[watch.DELIVERY], 1)
        r = Runtime(switches=sorted(r.switches), values=dict(r.values))
        e("南站接车灯")
        self.assertFalse(r.labels)
        e("中站验牌桌")
        self.assertIn("挂钩", r.lines[0])
        e("中站挂钩")
        for decoy in ("挂一号", "挂三号", "先不挂"):
            e("中站验牌桌", decoy)
            self.assertEqual(r.values[watch.DELIVERY], 1)
        e("中站验牌桌", "挂二号")
        self.assertEqual(r.values[watch.DELIVERY], 2)
        e("南站接车灯", "先复查记录")
        self.assertNotIn(watch.FINISHED, r.switches)
        e("南站接车灯", watch.END_SEALED)
        self.assertIn(watch.FINISHED, r.switches)
        e("西端值守露珂")
        self.assertIn("封套还是封的", r.lines[-1])

    def test_idempotent_build_and_conflict_no_writes(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            root = Path(d)
            data = root / "data"
            data.mkdir()
            slots = [""] * 119
            slots[watch.BRIDGE_CLOSED] = "第六章桥规已结案"
            inputs = {"Map002.json": self.guild, "Map008.json": self.template, "Map024.json": self.office,
                      "MapInfos.json": [None, None, {"id": 2, "order": 1}],
                      "System.json": {"versionId": 400, "switches": slots, "variables": [""]}}
            for name, content in inputs.items():
                (data / name).write_text(json.dumps(content), encoding="utf-8")
            def snapshot():
                return {p.name: p.read_bytes() for p in data.iterdir()}
            with patch.object(story, "DATA", data), patch.object(mainline, "DATA", data):
                before = snapshot()
                blocker = data / "Map026.json"
                blocker.write_text('{"displayName":"其他项目的地图"}', encoding="utf-8")
                occupied = snapshot()
                with self.assertRaisesRegex(ValueError, "already in use"):
                    watch.build()
                self.assertEqual(snapshot(), occupied)
                blocker.unlink()
                watch.build()
                generated = snapshot()
                self.assertEqual(set(generated) - set(before), {"Map025.json", "Map026.json"})
                self.assertEqual(story.load("System.json")["versionId"], 401)
                self.assertEqual(story.load("Map008.json"), self.template)
                watch.build()
                self.assertEqual(snapshot(), generated)


if __name__ == "__main__":
    unittest.main()
