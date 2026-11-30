"""Check both generated Chapter Eight routes without game assets."""
import itertools
import unittest

import build_first_ferry as ferry
import build_watch_chapter as watch
from test_watch_chapter import Runtime, find
from ferry_cutscenes import cutscene


class FerryTest(unittest.TestCase):
    def test_cutscene_fallback_and_optional_sounds(self):
        for route in (ferry.PUBLIC, ferry.SEALED):
            with_sound = cutscene(route, ("Water2", "Gate2"))
            silent = cutscene(route)
            self.assertEqual([c["parameters"][0]["name"] for c in with_sound if c["code"] == 250],
                             ["Water2", "Gate2"])
            self.assertFalse(any(c["code"] == 250 for c in silent))
            self.assertEqual([c["parameters"][0] for c in silent if c["code"] == 230], [36, 45])
            self.assertFalse(any(c["code"] == 0 for c in silent))
        with self.assertRaises(ValueError):
            cutscene(3)

    template = {"tilesetId": 2, "scrollType": 0}

    def test_both_entries_require_chapter_seven_and_return_to_correct_location(self):
        pump = watch.pump_room(self.template)
        stations = watch.courier_room(self.template)
        ferry.attach(pump, stations)
        for area, route, name, choice, target, back, room in (
            (pump, 1, "清晨待复的双刻单", ferry.PUBLIC_ENTRY, ferry.HEARING, watch.PUMP, ferry.hearing(self.template)),
            (stations, 2, "清晨待发的双点空牌", ferry.SEALED_ENTRY, ferry.LANDING, watch.STATIONS,
             ferry.landing(self.template)),
        ):
            state = Runtime(values={ferry.DECISION: route})
            state.run(find(area, name))
            self.assertFalse(state.labels)
            state.switches.add(ferry.WATCH_CLOSED)
            state.run(find(area, name), "先不出发")
            self.assertIsNone(state.transfer)
            state.run(find(area, name), choice)
            self.assertEqual(state.transfer, target)
            self.assertIn(ferry.ACCEPTED, state.switches)
            state.run(find(room, "返回灰橡镇公会"), trigger=1)
            self.assertEqual(state.transfer, back)

    def test_public_reconstruction_every_draft(self):
        area = ferry.hearing(self.template)
        verdict = find(area, "秦禾的公验桌")
        reason = find(area, "渡牌停渡栏")
        hour = find(area, "渡牌解除栏")
        for cause, time in itertools.product(range(4), repeat=2):
            r = Runtime()
            if cause:
                r.run(reason, ("桥房漏签", "低棚触线", "无须停渡")[cause - 1])
            if time:
                r.run(hour, ("05:12", "05:18", "05:26")[time - 1])
            r.run(verdict)
            self.assertIn("缺桥道", r.lines[0])
            r.run(find(area, "桥房原水尺"))
            r.run(verdict)
            self.assertIn("缺低棚", r.lines[0])
            r.run(find(area, "低棚留底单"))
            r.run(verdict)
            self.assertIn("手闸模型", r.lines[0])
            r.run(find(area, "余舟留的手闸模型"), "用顶杆试撑")
            self.assertNotIn(ferry.TESTED_GATE, r.switches)
            r.run(find(area, "余舟留的手闸模型"), "抬起再松手")
            if (cause, time) == (2, 3):
                r.run(verdict, "再核对")
                self.assertNotIn(ferry.END, r.switches)
                r.run(verdict, ferry.PUBLIC_END)
                self.assertIn(ferry.END, r.switches)
                self.assertTrue(any("我愿意签名" in line for line in r.lines))
                r.run(verdict)
                self.assertIn("晨渡公开更正", r.lines)
                self.assertFalse(any("没有撑过来" in line for line in r.lines))
            else:
                r.run(verdict)
                self.assertFalse(r.labels)
                self.assertNotIn(ferry.END, r.switches)

    def test_sealed_priority_decoy_return_and_resume(self):
        area = ferry.landing(self.template)
        r = Runtime()
        action = lambda name, *pick: r.run(find(area, name), *pick)
        action("蓝绳急箱")
        self.assertNotIn(ferry.CRATE, r.values)
        action("双点木牌")
        action("医棚发箱簿")
        action("灰绳常箱")
        action("西站收常箱")
        self.assertEqual(r.values[ferry.CRATE], 2)
        self.assertNotIn(ferry.END, r.switches)
        action("归箱台", "先把箱放回去")
        action("蓝绳急箱")
        action("灰绳常箱")
        self.assertEqual(r.values[ferry.CRATE], 1)
        action("东站收急箱", "验单长线")
        self.assertEqual(r.values[ferry.CRATE], 1)
        action("东站收急箱", "验两点一短")
        r = Runtime(values=r.values.copy(), switches=r.switches.copy())
        action("蓝绳急箱")
        self.assertEqual(r.values[ferry.CRATE], 0)
        action("灰绳常箱")
        action("西站收常箱")
        self.assertIn("手闸模型", r.lines[0])
        action("余舟留的手闸模型", "抬起再松手")
        action("西站收常箱", "先不交")
        self.assertEqual(r.values[ferry.CRATE], 2)
        action("西站收常箱", ferry.SEALED_END)
        self.assertIn(ferry.END, r.switches)
        self.assertEqual(r.values[ferry.CRATE], 0)
        self.assertIn("晨渡无名验收", r.lines)
        self.assertTrue(any("我想自己留一晚" in line for line in r.lines))
        action("西站收常箱")
        self.assertIn("晨渡无名验收", r.lines)
        self.assertFalse(any("没有撑过来" in line for line in r.lines))


if __name__ == "__main__":
    unittest.main()
