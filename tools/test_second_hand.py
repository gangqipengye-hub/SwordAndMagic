"""Check both generated Chapter Nine routes without game assets."""
import itertools
import unittest

import build_bell_story as story
import build_first_ferry as ferry
import build_second_hand as hand
from test_watch_chapter import Runtime, find


def writings(map_):
    switches, variables = set(), set()
    for event in map_["events"]:
        if not event:
            continue
        for page in event["pages"]:
            for command in page["list"]:
                if command["code"] == 121:
                    switches.add(command["parameters"][0])
                elif command["code"] == 122:
                    variables.add(command["parameters"][0])
    return switches, variables


def spoken(map_):
    return [command["parameters"][0]
            for event in map_["events"] if event
            for page in event["pages"]
            for command in page["list"] if command["code"] == 401]


class SecondHandTest(unittest.TestCase):
    template = {"tilesetId": 2, "scrollType": 0}

    def test_ids_follow_chapter_eight(self):
        self.assertEqual([hand.STARTED, hand.READ_SIGN, hand.READ_NOTE, hand.READ_REACH, hand.END],
                         list(range(129, 134)))
        self.assertEqual([hand.MEASURE, hand.FAULT, hand.METHOD], list(range(33, 36)))
        self.assertEqual((hand.REVIEW, hand.CABINET), (29, 30))
        self.assertLess(ferry.END, hand.STARTED)
        self.assertLess(ferry.CRATE, hand.MEASURE)
        self.assertLess(ferry.LANDING, hand.REVIEW)
        public, sealed = hand.public_room(self.template), hand.sealed_room(self.template)
        for area in (public, sealed):
            switches, variables = writings(area)
            self.assertTrue(switches)
            self.assertTrue(variables)
            self.assertTrue(switches <= set(range(129, 134)))
            self.assertTrue(variables <= {hand.MEASURE, hand.FAULT, hand.METHOD})
            self.assertNotIn(hand.DECISION, variables)

    def test_entries_keep_the_old_route_and_do_not_bring_yu_across(self):
        hearing, landing = ferry.hearing(self.template), ferry.landing(self.template)
        hand.attach(hearing, landing)
        forbidden = ("余舟过来", "余舟跨", "余舟走", "余舟进了", "从闸外走进")
        for area, route, name, choice, target, back, room in (
            (hearing, 1, "交班待贴的第二手柄单", hand.PUBLIC_ENTRY, hand.REVIEW, ferry.HEARING,
             hand.public_room(self.template)),
            (landing, 2, "交班待挂的技术页", hand.SEALED_ENTRY, hand.CABINET, ferry.LANDING,
             hand.sealed_room(self.template)),
        ):
            state = Runtime(values={hand.DECISION: route})
            state.run(find(area, name))
            self.assertFalse(state.labels)
            state.switches.add(hand.FERRY_CLOSED)
            state.run(find(area, name), "先不出发")
            self.assertEqual(state.labels, [[choice, "先不出发"]])
            self.assertIsNone(state.transfer)
            self.assertNotIn(hand.STARTED, state.switches)
            state.run(find(area, name), choice)
            self.assertEqual(state.transfer, target)
            self.assertIn(hand.STARTED, state.switches)
            state.run(find(room, "返回灰橡镇公会"), trigger=1)
            self.assertEqual(state.transfer, back)
            lines = spoken(room)
            self.assertTrue(any("余舟没有从南闸外侧过来。" in line for line in lines))
            self.assertFalse(any(phrase in line for line in lines for phrase in forbidden))
            for event in room["events"]:
                if not event:
                    continue
                self.assertNotIn("余舟", event["name"])
                for page in event["pages"]:
                    image = page["image"]
                    self.assertNotEqual((image["characterName"], image["characterIndex"]), ("People2", 4))
        wrong = Runtime(values={hand.DECISION: 2}, switches={hand.FERRY_CLOSED})
        wrong.run(find(hearing, "交班待贴的第二手柄单"))
        self.assertFalse(wrong.labels)
        self.assertIsNone(wrong.transfer)
        wrong = Runtime(values={hand.DECISION: 1}, switches={hand.FERRY_CLOSED})
        wrong.run(find(landing, "交班待挂的技术页"))
        self.assertFalse(wrong.labels)

    def test_public_reconstruction_every_draft(self):
        area = hand.public_room(self.template)
        desk = find(area, "秦禾的交班桌")
        reach = find(area, "外侧够手尺")
        fault = find(area, "交班牌失效栏")
        method = find(area, "交班牌办法栏")
        blank = Runtime()
        blank.run(desk)
        self.assertIn("署名页", blank.lines[0])
        blank.run(find(area, "卫苔署名页"))
        blank.run(desk)
        self.assertIn("下游收条", blank.lines[0])
        for measured, cause, plan in itertools.product(range(4), repeat=3):
            r = Runtime()
            r.run(find(area, "卫苔署名页"))
            r.run(find(area, "下游收条"))
            if measured:
                r.run(reach, ("够得到手柄", "差半臂", "差一整步")[measured - 1])
            if cause:
                r.run(fault, ("有人没跟上", "石槽被冲", "顶杆太短")[cause - 1])
            if plan:
                r.run(method, ("内侧再留一人", "外侧加第二手柄", "把顶杆加长")[plan - 1])
            if (measured, cause, plan) == (2, 2, 2):
                r.run(desk, "再核对")
                self.assertNotIn(hand.END, r.switches)
                r.run(desk, hand.PUBLIC_END)
                self.assertIn(hand.END, r.switches)
                self.assertTrue(any("我的名字已经在上面。" in line for line in r.lines))
                self.assertTrue(any("从杯上拿开" in line for line in r.lines))
                self.assertTrue(any("她还在低棚" in line for line in r.lines))
                self.assertFalse(any("露珂" in line for line in r.lines))
                r.run(desk)
                self.assertIn("交班第二手柄", r.lines)
                self.assertFalse(any("从杯上拿开" in line for line in r.lines))
                self.assertFalse(any("没有撑过来" in line for line in r.lines))
            else:
                r.run(desk)
                self.assertNotIn(hand.END, r.switches)
                self.assertFalse(r.labels)

    def test_sealed_sheets_decoy_return_and_resume(self):
        area = hand.sealed_room(self.template)
        r = Runtime()
        action = lambda name, *pick: r.run(find(area, name), *pick)
        action("人名页")
        self.assertEqual(r.values.get(hand.MEASURE, 0), 0)
        action("南墙技术页")
        action("三钩木牌")
        action("人名页")
        self.assertIn("够手复记", r.lines[0])
        action("页边够手复记")
        action("人名页")
        self.assertEqual(r.values[hand.MEASURE], 1)
        action("二号交班钩")
        self.assertIn("只收技术页", r.lines[0])
        self.assertEqual(r.values[hand.MEASURE], 1)
        action("一号钩")
        self.assertIn("不收交班页", r.lines[0])
        action("归页夹", "先把页放回去")
        self.assertEqual(r.values[hand.MEASURE], 0)
        action("空杯签")
        action("三号钩")
        self.assertEqual(r.values[hand.MEASURE], 3)
        action("归页夹", "继续带着")
        self.assertEqual(r.values[hand.MEASURE], 3)
        action("归页夹", "先把页放回去")
        action("技术页抄件")
        action("二号交班钩", "先不挂")
        self.assertEqual(r.values[hand.MEASURE], 2)
        self.assertNotIn(hand.END, r.switches)
        r = Runtime(values=r.values.copy(), switches=r.switches.copy())
        action("二号交班钩", hand.SEALED_END)
        self.assertIn(hand.END, r.switches)
        self.assertEqual(r.values[hand.MEASURE], 0)
        self.assertEqual(r.values[hand.FAULT], 2)
        self.assertIn("交班技术页", r.lines)
        self.assertTrue(any("还在我这页上。" in line for line in r.lines))
        self.assertTrue(any("我哥教我进门先敲两下。" in line for line in r.lines))
        self.assertFalse(any("妹妹" in line for line in r.lines))
        self.assertFalse(any("林栎" in line for line in r.lines))
        action("二号交班钩")
        self.assertIn("交班技术页", r.lines)
        self.assertFalse(any("从杯上拿开" in line for line in r.lines))
        self.assertFalse(any("没有撑过来" in line for line in r.lines))

    def test_luoke_keeps_her_portrait_and_the_sister_stays_unresolved(self):
        public, sealed = hand.public_room(self.template), hand.sealed_room(self.template)
        event = find(sealed, "西端值守露珂")
        sprites = [page["image"] for page in event["pages"] if page["image"]["characterName"]]
        self.assertTrue(sprites)
        for image in sprites:
            self.assertEqual((image["characterName"], image["characterIndex"]), (story.LUOKE[1], story.LUOKE[2]))
        faces = [command["parameters"][:2] for page in event["pages"] for command in page["list"]
                 if command["code"] == 101 and command["parameters"][0]]
        self.assertTrue(all(face == [story.LUOKE[1], story.LUOKE[2]] for face in faces))
        public_lines, sealed_lines = spoken(public), spoken(sealed)
        self.assertTrue(any("她还在低棚" in line for line in public_lines))
        self.assertFalse(any("露珂" in line for line in public_lines))
        self.assertTrue(any("西端值守露珂" in line for line in sealed_lines))
        self.assertFalse(any("妹妹" in line or "林栎" in line or "粥" in line for line in sealed_lines))
        self.assertFalse(any("妹妹露珂" in line or "露珂是" in line for line in public_lines + sealed_lines))


if __name__ == "__main__":
    unittest.main()
