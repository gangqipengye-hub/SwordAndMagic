"""Offline checks that chapter builders agree with the story documents.

No browser, no RPG Maker project, and no game/data. Ambiguous spots are
listed in AMBIGUOUS and are not rewritten here.

未改、只记录的歧义：

- 接运坡区域 82 在 (14, 4)。剧本和路图都停在往北上高台，没有写最后一次东推。
  不挪区域，也不把东推补进路图。
- 联络亭掩码可以按 2、1、3、1、1 转通，维护门按北、中、南提示。剧本只要求从左下
  电源接通三条支路，三份原记对上再进门。不改掩码，不改收取顺序。
- 转运库结案句写上站、中站、下站。剧本称北站、中站、南站，没有写明上下游对应哪一站。
- 底联里的「先落内闸」是当夜的落闸对象。绿刻线上的门按剧本改称检修门。
- 第五章结案写「撤离栏留给实报」，剧本写署名、接令、撤离和放药时刻一起登出。
  两种读法都能对上「清场实刻单列」。不改句。
- 医师秦禾、堤工余舟是同一人的职务署名。剧本对白署名用名字。不改署名。
"""
import unittest

from build_bell_mainline import (
    FLOW,
    HEARING_STARTED,
    LAMP_GUARD,
    PUBLIC,
    PUBLIC_MAP,
    ROUTE_DONE,
    SEALED,
    SEALED_MAP,
    SERVICE_BOLT,
    SIDE_WALL,
    SPIKES_OFF,
    SWORD_GUARD,
    public_hall,
    road_entrance,
    service_channels,
)
from build_bell_story import (
    CLOSED,
    DECISION,
    OPENED,
    VERIFIED,
    command,
    guild_events,
    waterworks,
)
from build_bridge_chapter import (
    FINISHED as BRIDGE_FINISHED,
    OFFICE,
    SEALED_ENTRY as BRIDGE_SEALED_ENTRY,
    SURVEY,
    TRIAL,
    WORK_POS,
    attach_case,
    office_floor,
    survey_floor,
    trial_floor,
)
from build_bridge_chapter import PUBLIC_ENTRY as BRIDGE_PUBLIC_ENTRY
from build_closure_chapter import (
    DUTY,
    PRESS,
    RECORDS,
    SLOTS,
    press_floor,
    records_floor,
    ward_and_guild,
)
from build_closure_chapter import PUBLIC_ENTRY, SEALED_ENTRY
from build_north_dike import (
    HIGH_ZONE,
    LINK_COUNT,
    LOAD_ZONE,
    RAMP,
    RELAY,
    TURN_IDS,
    WARD,
    guild_case,
    ramp_map,
    relay_map,
)
from build_river_replies import PROGRESS, PROMPTS
from build_sluice_chapter import (
    ARCHIVE,
    COPY,
    COURT,
    FINISHED,
    HEARING_STEP,
    ROSTER,
    STARTED,
    court_map,
    guild_docket,
)


AMBIGUOUS = (
    "接运坡最后一次东推",
    "联络亭转次与原记顺序",
    "上站中站下站对北中南",
    "第五章撤离时刻是否已经登出",
    "职务前缀署名",
)


def lines_of(commands):
    return [c["parameters"][0] for c in commands if c["code"] == 401]


def event(map_, name):
    found = [entry for entry in map_["events"] if entry and entry["name"] == name]
    if len(found) != 1:
        raise AssertionError(f"{name}: {len(found)}")
    return found[0]


def page_matches(page, switches_on, variables):
    conditions = page["conditions"]
    if conditions["switch1Valid"] and conditions["switch1Id"] not in switches_on:
        return False
    if conditions["switch2Valid"] and conditions["switch2Id"] not in switches_on:
        return False
    if conditions["variableValid"] and variables.get(conditions["variableId"]) != conditions["variableValue"]:
        return False
    return True


def active_page(entry, switches_on=(), variables=None):
    variables = {} if variables is None else variables
    found = None
    for page in entry["pages"]:
        if page_matches(page, set(switches_on), variables):
            found = page
    if found is None:
        raise AssertionError(entry["name"])
    return found


def shown(commands, switches_on):
    """401 lines a switch branch would show. Ignores variables and choices."""
    shown_lines = []

    def truth(params):
        if params[0] != 0:
            raise AssertionError(params)
        is_on = params[1] in switches_on
        return is_on == (params[2] == 0)

    def walk(start, stop, indent):
        index = start
        while index < stop:
            current = commands[index]
            if current["indent"] != indent:
                index += 1
                continue
            if current["code"] == 401:
                shown_lines.append(current["parameters"][0])
                index += 1
                continue
            if current["code"] != 111:
                index += 1
                continue
            else_at = end_at = None
            scan = index + 1
            while scan < stop:
                marker = commands[scan]
                if marker["indent"] == indent and marker["code"] == 411 and else_at is None:
                    else_at = scan
                elif marker["indent"] == indent and marker["code"] == 412:
                    end_at = scan
                    break
                scan += 1
            if end_at is None:
                raise AssertionError("unclosed branch")
            if truth(current["parameters"]):
                walk(index + 1, else_at if else_at is not None else end_at, indent + 1)
            elif else_at is not None:
                walk(else_at + 1, end_at, indent + 1)
            index = end_at + 1
        return index

    walk(0, len(commands), 0)
    return shown_lines


def choice_map(commands, label):
    for index, current in enumerate(commands):
        if current["code"] != 402 or current["parameters"][1] != label:
            continue
        indent = current["indent"]
        maps = []
        sets = []
        for follow in commands[index + 1:]:
            if follow["indent"] == indent and follow["code"] in (402, 404):
                break
            if follow["indent"] != indent + 1:
                continue
            if follow["code"] == 201:
                maps.append(tuple(follow["parameters"][1:5]))
            elif follow["code"] == 122:
                sets.append(tuple(follow["parameters"]))
        return maps, sets
    raise AssertionError(label)


class StoryFactTests(unittest.TestCase):
    def test_ambiguous_items_stay_listed(self):
        self.assertGreaterEqual(len(AMBIGUOUS), 5)

    def test_switch_variable_and_chapter_order(self):
        self.assertEqual(DECISION, 11)
        self.assertEqual(FLOW, 12)
        self.assertEqual(HEARING_STEP, 13)
        self.assertEqual(PROGRESS, 14)
        self.assertEqual(tuple(TURN_IDS), (15, 16, 17, 18, 19))
        self.assertEqual(LINK_COUNT, 20)
        self.assertEqual(SLOTS, (22, 23, 24, 25))
        self.assertEqual(WORK_POS, 26)
        self.assertEqual((STARTED, FINISHED), (85, 86))
        self.assertEqual((ROSTER, COPY), (90, 91))
        self.assertEqual((LOAD_ZONE, HIGH_ZONE), (81, 82))
        self.assertEqual((PUBLIC, SEALED), (1, 2))
        self.assertEqual(
            (PUBLIC_MAP, SEALED_MAP, COURT, ARCHIVE, RAMP, RELAY, WARD, PRESS, RECORDS, DUTY, TRIAL, SURVEY, OFFICE),
            (12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24),
        )
        self.assertLess(CLOSED, STARTED)
        self.assertLess(FINISHED, 92)
        self.assertEqual((ROUTE_DONE, SWORD_GUARD, LAMP_GUARD, SERVICE_BOLT, SPIKES_OFF), (79, 81, 82, 83, 84))
        self.assertEqual(SIDE_WALL, 48)

    def test_filing_sets_the_route_variable(self):
        guild = {"events": [None]}
        guild_events(guild)
        public_maps, public_sets = choice_map(event(guild, "档案员米拉")["pages"][2]["list"], "公开露珂的实名证词")
        sealed_maps, sealed_sets = choice_map(event(guild, "档案员米拉")["pages"][2]["list"], "更正记录，先封存署名")
        self.assertEqual(public_maps, [])
        self.assertEqual(sealed_maps, [])
        self.assertIn((DECISION, DECISION, 0, 0, PUBLIC), public_sets)
        self.assertIn((DECISION, DECISION, 0, 0, SEALED), sealed_sets)
        self.assertTrue(any(page["conditions"]["switch1Id"] == VERIFIED for page in event(guild, "档案员米拉")["pages"]))

    def test_gauge_names_the_maintenance_door(self):
        works = waterworks({})
        gauge = " ".join(lines_of(active_page(event(works, "压力表"), switches_on=(OPENED,))["list"]))
        self.assertIn("检修门升起", gauge)
        self.assertNotIn("内闸", gauge)
        procedure = " ".join(lines_of(event(works, "旧检修规程")["pages"][0]["list"]))
        self.assertIn("先把压力放走", procedure)
        self.assertIn("再闭东侧进水阀", procedure)

    def test_public_door_keeps_one_bolt_until_both_guards_fall(self):
        hall = public_hall({})
        door = event(hall, "公验铜门")
        waiting = shown(active_page(door)["list"], ())
        self.assertIn("去公验台递交回执", " ".join(waiting))
        hearing = active_page(door, switches_on=(HEARING_STARTED,))["list"]
        self.assertIn("两枚铜闩", " ".join(shown(hearing, ())))
        self.assertIn("一枚铜闩", " ".join(shown(hearing, (SWORD_GUARD,))))
        self.assertIn("一枚铜闩", " ".join(shown(hearing, (LAMP_GUARD,))))
        self.assertIn("卫兵在厅内", " ".join(shown(hearing, (SWORD_GUARD,))))
        opened = active_page(door, switches_on=(SWORD_GUARD, LAMP_GUARD))
        transfers = [tuple(c["parameters"][1:5]) for c in opened["list"] if c["code"] == 201]
        switches = [c["parameters"][0] for c in opened["list"] if c["code"] == 121]
        self.assertEqual(transfers, [(8, 12, 16, 8)])
        self.assertEqual(switches, [ROUTE_DONE])
        self.assertNotIn("一枚铜闩", " ".join(lines_of(opened["list"])))

    def test_water_gate_follows_the_repair_diagram(self):
        channels = service_channels({})
        wheel = event(channels, "支渠分水轮")["pages"][0]["list"]
        east_choice, east_sets = choice_map(wheel, "引水向东，抬西桥栅")
        west_choice, west_sets = choice_map(wheel, "引水向西，抬东桥栅")
        self.assertEqual(east_choice, [])
        self.assertEqual(west_choice, [])
        self.assertIn((FLOW, FLOW, 0, 0, 1), east_sets)
        self.assertIn((FLOW, FLOW, 0, 0, 2), west_sets)
        west_gate = event(channels, "西桥过水栅")
        east_gate = event(channels, "东桥过水栅")
        for flow, west_open, east_open in ((0, False, False), (1, True, False), (2, False, True)):
            self.assertEqual(active_page(west_gate, variables={FLOW: flow})["through"], west_open)
            self.assertEqual(active_page(east_gate, variables={FLOW: flow})["through"], east_open)
        cover = active_page(event(channels, "东室检修盖板"), switches_on=(SERVICE_BOLT,))
        self.assertEqual(
            [tuple(c["parameters"][1:5]) for c in cover["list"] if c["code"] == 201],
            [(8, 21, 11, 4)],
        )
        self.assertEqual(
            [c["parameters"][0] for c in cover["list"] if c["code"] == 121],
            [SIDE_WALL, ROUTE_DONE],
        )
        self.assertIn("从内侧推开石板", " ".join(lines_of(cover["list"])))

    def test_fork_does_not_open_the_route_switch(self):
        road = {"events": [None, {
            "id": 1, "name": "进入王都遗迹", "x": 1, "y": 1, "note": "",
            "pages": [{"list": [command(250, {}), command(0)]}],
        }]}
        road_entrance(road)
        commands = road["events"][1]["pages"][0]["list"]
        self.assertFalse(any(c["code"] == 121 for c in commands))
        self.assertIn((12, 9, 12, 8), choice_free_transfers(commands, "公验见证人已经入席"))
        self.assertIn((13, 9, 12, 8), choice_free_transfers(commands, "水门底下的支渠"))

    def test_hearing_record_names_luoke(self):
        guild = {"events": [None]}
        guild_docket(guild)
        public = active_page(event(guild, "落闸案案卷"), switches_on=(FINISHED,), variables={DECISION: PUBLIC})
        text = " ".join(lines_of(public["list"]))
        self.assertIn("露珂", text)
        self.assertIn("21:27", text)
        self.assertIn("岑望暂停独签", text)
        court = court_map({})
        minutes = " ".join(lines_of(active_page(event(court, "覆核证物台"), switches_on=(FINISHED,))["list"]))
        self.assertIn("露珂于 21:27 上岸", minutes)
        self.assertIn("北站 21:12 接令", minutes)
        placed = {entry["name"]: (entry["x"], entry["y"]) for entry in guild["events"] if entry}
        guild_case(guild)
        self.assertEqual(placed["落闸案案卷"], (5, 10))
        self.assertEqual(event(guild, "北堤案卷")["x"], 7)
        self.assertLess(placed["落闸案案卷"][0], event(guild, "北堤案卷")["x"])

    def test_replies_use_landing_and_withdrawal(self):
        public = PROMPTS[PUBLIC][0]
        self.assertEqual(public[2][public[3]], "把接令和上岸压成了一个时刻")
        self.assertIn("21:12 接令", public[4])
        self.assertIn("21:27 上岸", public[4])
        self.assertNotIn("清场", public[2][public[3]] + public[4])
        self.assertEqual(PROMPTS[PUBLIC][1][2][PROMPTS[PUBLIC][1][3]], "留原稿，发附页勘误")
        sealed = PROMPTS[SEALED]
        self.assertEqual([item[2][item[3]] for item in sealed], ["北站", "中站", "南站"])
        hints = " ".join(item[1] for item in sealed)
        self.assertIn("撤出", hints)
        self.assertNotIn("上岸", hints)
        self.assertIn("机械打孔", sealed[0][0] + sealed[0][1])
        self.assertIn("誊录", sealed[1][0])
        self.assertIn("不附证人封套", sealed[2][1])

    def test_dike_case_waits_for_the_corrected_bulletin(self):
        guild = {"events": [None]}
        guild_case(guild)
        case = event(guild, "北堤案卷")
        self.assertNotIn("北堤医棚案卷", case["name"])
        blocked = " ".join(lines_of(case["pages"][1]["list"]))
        self.assertIn("接令和上岸压成一个时刻", blocked)
        self.assertIn("旧案卷处理新到的回执", blocked)
        self.assertNotIn("写成清场", blocked)
        self.assertEqual(choice_map(case["pages"][1]["list"], "持勘误附页去接运坡")[0], [(RAMP, 9, 12, 8)])
        self.assertEqual(choice_map(case["pages"][2]["list"], "带三站回条去联络亭")[0], [(RELAY, 9, 12, 8)])
        ramp = ramp_map({})
        yu = " ".join(lines_of(event(ramp, "堤工余舟")["pages"][0]["list"]))
        self.assertIn("走过去推空担架，先上中转格，再上高台格。", yu)
        route = " ".join(lines_of(event(ramp, "接运坡路图")["pages"][0]["list"]))
        self.assertIn("南段从右口进中转格", route)
        self.assertIn("再往北上高台", route)
        relay = relay_map({})
        diagram = " ".join(lines_of(event(relay, "联络亭配线图")["pages"][0]["list"]))
        self.assertIn("从左下方的电源开始，把线路分给北、中、南站。", diagram)

    def test_ledger_order_sides_and_duty_desk(self):
        press = press_floor({})
        by_type = {}
        for entry in press["events"]:
            if entry and entry["note"].startswith("<LedgerType:"):
                by_type[int(entry["note"][len("<LedgerType:"):-1])] = " ".join(
                    lines_of(entry["pages"][0]["list"]))
        self.assertIn("21:12，北站钟机打孔接令。", by_type[1])
        self.assertIn("21:24，高台收到第三副担架。", by_type[2])
        self.assertIn("21:27，最后一人上岸。", by_type[3])
        self.assertNotIn("登岸", by_type[3])
        self.assertIn("21:30，补写「人员已清」。", by_type[4])
        records = records_floor({})
        keeper = " ".join(lines_of(event(records, "保管员何弦")["pages"][0]["list"]))
        self.assertIn("从蓝石那一侧退两格", keeper)
        sides = {
            "北站夹纸": ("<LedgerTrace:6>", "西侧"),
            "中站领印底纸": ("<LedgerTrace:8>", "南侧"),
            "南站销卷片": ("<LedgerTrace:4>", "东侧"),
        }
        for name, (note, side) in sides.items():
            paper = event(records, name)
            self.assertEqual(paper["note"], note)
            self.assertIn(side, " ".join(lines_of(paper["pages"][0]["list"])))
        ward = {"events": [None]}
        guild = {"events": [None]}
        ward_and_guild(ward, guild)
        self.assertLess(event(ward, "医棚夜签旧夹")["x"], 9)
        self.assertEqual(choice_map(
            event(ward, "医棚夜签旧夹")["pages"][1]["list"], PUBLIC_ENTRY)[0], [(PRESS, 9, 12, 8)])
        self.assertEqual(choice_map(
            event(ward, "医棚夜签旧夹")["pages"][1]["list"], SEALED_ENTRY)[0], [(RECORDS, 9, 12, 8)])

    def test_bridge_routes_desk_and_overlap(self):
        duty = {"events": [None], "width": 19, "height": 15}
        guild = {"events": [None]}
        attach_case(duty, guild)
        slip = event(duty, "第二趟药车放行单")
        self.assertEqual((slip["x"], slip["y"]), (12, 9))
        self.assertGreater(slip["y"], 7)
        self.assertEqual(choice_map(slip["pages"][1]["list"], BRIDGE_PUBLIC_ENTRY)[0], [(TRIAL, 9, 12, 8)])
        self.assertEqual(choice_map(slip["pages"][1]["list"], BRIDGE_SEALED_ENTRY)[0], [(SURVEY, 9, 12, 8)])
        office_events = trial_floor({})
        self.assertIn("向西挪了两格", " ".join(
            lines_of(event(office_events, "检修车调车轮")["pages"][0]["list"])))
        self.assertIn("桥面空", " ".join(lines_of(event(office_events, "放行凭据夹")["pages"][1]["list"])))
        survey = survey_floor({})
        echoes = [entry["name"] for entry in survey["events"] if entry and any(
            "有回响" in line for line in lines_of(entry["pages"][0]["list"]))]
        self.assertEqual(echoes, ["勘验格乙二"])
        self.assertIn("交岗钩", " ".join(lines_of(
            active_page(event(survey, "三站通行收讫"), switches_on=(BRIDGE_FINISHED,))["list"])))
        self.assertIn("中站挂空牌", " ".join(lines_of(
            active_page(event(survey, "三站通行收讫"), switches_on=(BRIDGE_FINISHED,))["list"])))
        office = office_floor({})
        self.assertLess(event(office, "单桥堵车簿")["x"], event(office, "夜规续签单")["x"])
        revisit = " ".join(lines_of(active_page(
            event(office, "桥运官沈栖"), switches_on=(BRIDGE_FINISHED,), variables={DECISION: PUBLIC})["list"]))
        self.assertIn("西头值一班", revisit)
        self.assertIn("第一辆药车离桥的实刻", revisit)
        self.assertNotIn("试行跑一遍", revisit)


def choice_free_transfers(commands, snippet):
    """Map transfers in the same indent span as a message containing snippet."""
    hits = []
    for index, current in enumerate(commands):
        if current["code"] == 401 and snippet in current["parameters"][0]:
            indent = current["indent"]
            for follow in commands[index:]:
                if follow["indent"] < indent:
                    break
                if follow["code"] == 201 and follow["indent"] == indent:
                    hits.append(tuple(follow["parameters"][1:5]))
    return hits


if __name__ == "__main__":
    unittest.main()
