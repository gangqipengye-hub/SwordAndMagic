"""Offline locks for chapter ids, switches, and required beats.

Map JSON from the editable RPG Maker project is not in this repository. These
tests build the chapter command lists from the generators and compare switch
numbers with the fieldwork plugins. Running a chapter in-game still uses the
tools/playtest_*.py scripts.
"""

import copy
import re
import unittest
from pathlib import Path

from build_bell_mainline import (
    CHAPTER_TWO,
    FINAL_BOSS,
    FLOW,
    PUBLIC,
    PUBLIC_MAP,
    SEALED,
    SEALED_MAP,
    SIDE_WALL,
)
from build_bell_story import (
    ACCEPTED,
    BLED,
    CLOSED,
    CORD,
    DECISION,
    MAP_ID,
    OPENED,
    ROSTER,
    VERIFIED,
    WHEEL,
    guild_events,
    waterworks,
)
from build_bridge_chapter import (
    CARD_MODE,
    FINISHED as BRIDGE_FINISHED,
    LEDGER_REFUSAL,
    MIDDLE,
    NIGHT_CLOSED,
    NORTH,
    OFFICE,
    RULE_READ,
    SIDING,
    SOUTH,
    STARTED as BRIDGE_STARTED,
    TRIAL,
    TRIAL_DONE,
    TUBE_FOUND,
    WORK_POS,
    attach_case,
    office_floor,
    survey_floor,
    trial_floor,
)
from build_closure_chapter import (
    DUTY,
    FINISHED as CLOSURE_FINISHED,
    HELD,
    LANTERN,
    ORDER_READ,
    PRESS,
    PRINTED,
    RECORDS,
    SLOTS,
    STARTED as CLOSURE_STARTED,
    TRACE_MIDDLE,
    TRACE_NORTH,
    TRACE_SOUTH,
    duty_floor,
    press_floor,
    records_floor,
    ward_and_guild,
)
from build_north_dike import (
    ARRIVED,
    FINISHED as DIKE_FINISHED,
    HIGH_ZONE,
    LINK_COUNT,
    LINKED,
    LOAD_ZONE,
    LOADED,
    MID_LOG,
    NORTH_LOG,
    RAMP,
    RELAY,
    SOUTH_LOG,
    STARTED as DIKE_STARTED,
    TURN_IDS,
    WARD,
    guild_case,
    ramp_map,
    relay_map,
    ward_map,
)
from build_river_replies import PROGRESS
from build_sluice_chapter import (
    ARCHIVE,
    COPY,
    COURT,
    FINISHED as SLUICE_FINISHED,
    HEARING_STEP,
    RECEIPT,
    ROSTER as ARCHIVE_ROSTER,
    SEAL_BOOK,
    STARTED as SLUICE_STARTED,
    WITNESS,
    archive_map,
    court_map,
    guild_docket,
)


ROOT = Path(__file__).resolve().parents[1]
PLUGINS = ROOT / "game" / "js" / "plugins"


def template():
    return {"displayName": "模板", "tilesetId": 1, "events": [None], "width": 1, "height": 1, "data": [0]}


def blank():
    return {"events": [None]}


def event(map_, name):
    found = [entry for entry in map_["events"] if entry and entry["name"] == name]
    if len(found) != 1:
        raise AssertionError(f"{name}: {len(found)} events")
    return found[0]


def js_ints(filename):
    text = (PLUGINS / filename).read_text(encoding="utf-8")

    def grab(ident):
        match = re.search(rf"\b{ident}\s*=\s*(-?\d+)", text)
        if match is None:
            raise AssertionError(f"{filename} has no {ident}")
        return int(match.group(1))

    return grab


def satisfy(kind, params, switches, variables, scripts):
    if kind == 0:
        on = bool(switches.get(params[1], False))
        return on if params[2] == 0 else not on
    if kind == 1:
        value = variables.get(params[1], 0)
        expected = params[3]
        return [
            value == expected, value >= expected, value <= expected,
            value > expected, value < expected, value != expected,
        ][params[4]]
    if kind == 12:
        return bool(scripts.get(params[1], False))
    raise AssertionError(f"unsupported condition {params}")


def run_commands(commands, switches=None, variables=None, choices=(), scripts=None):
    """Follow the generated switch, variable, and choice commands."""
    switches = dict(switches or {})
    variables = dict(variables or {})
    choices = list(choices)
    scripts = scripts or {}
    commands = list(commands)
    index = 0
    exited = False
    transferred = False
    while index < len(commands):
        command = commands[index]
        code = command["code"]
        indent = command["indent"]
        if code == 111:
            if satisfy(command["parameters"][0], command["parameters"], switches, variables, scripts):
                index += 1
                continue
            index += 1
            while index < len(commands) and not (
                commands[index]["indent"] == indent and commands[index]["code"] in (411, 412)
            ):
                index += 1
            if index < len(commands) and commands[index]["code"] == 411:
                index += 1
            else:
                index += 1
            continue
        if code == 411:
            while index < len(commands) and not (
                commands[index]["indent"] == indent and commands[index]["code"] == 412
            ):
                index += 1
            index += 1
            continue
        if code == 115:
            exited = True
            break
        if code == 121:
            start, end, flag = command["parameters"][:3]
            for switch_id in range(start, end + 1):
                switches[switch_id] = flag == 0
            index += 1
            continue
        if code == 122:
            start, end, operation, operand_type, operand = command["parameters"][:5]
            if operand_type != 0:
                raise AssertionError(command)
            for variable_id in range(start, end + 1):
                current = variables.get(variable_id, 0)
                if operation == 0:
                    variables[variable_id] = operand
                elif operation == 1:
                    variables[variable_id] = current + operand
                else:
                    raise AssertionError(command)
            index += 1
            continue
        if code == 102:
            if not choices:
                index += 1
                while index < len(commands) and not (
                    commands[index]["indent"] == indent and commands[index]["code"] == 404
                ):
                    index += 1
                index += 1
                continue
            selected = choices.pop(0)
            index += 1
            while index < len(commands) and not (
                commands[index]["indent"] == indent and commands[index]["code"] == 402
                and commands[index]["parameters"][0] == selected
            ):
                index += 1
            if index >= len(commands):
                raise AssertionError(f"missing choice {selected}")
            index += 1
            continue
        if code == 402:
            while index < len(commands) and not (
                commands[index]["indent"] == indent and commands[index]["code"] == 404
            ):
                index += 1
            index += 1
            continue
        if code == 201:
            transferred = True
        index += 1
    return switches, variables, exited, transferred


def switched_ids(commands):
    found = set()
    for command in commands:
        if command["code"] == 121:
            start, end = command["parameters"][:2]
            found.update(range(start, end + 1))
        elif command["code"] == 111 and command["parameters"][0] == 0:
            found.add(command["parameters"][1])
        for parameter in command["parameters"]:
            if isinstance(parameter, str):
                found.update(int(value) for value in re.findall(r"\$gameSwitches\.value\((\d+)\)", parameter))
            elif isinstance(parameter, dict) and "list" in parameter:
                found.update(switched_ids(parameter["list"]))
    return found


def variable_ids(commands):
    found = set()
    for command in commands:
        if command["code"] == 122:
            start, end = command["parameters"][:2]
            found.update(range(start, end + 1))
        elif command["code"] == 111 and command["parameters"][0] == 1:
            found.add(command["parameters"][1])
        for parameter in command["parameters"]:
            if isinstance(parameter, str):
                found.update(int(value) for value in re.findall(
                    r"\$gameVariables\.(?:value|setValue)\((\d+)", parameter))
            elif isinstance(parameter, dict) and "list" in parameter:
                found.update(variable_ids(parameter["list"]))
    return found


def page_switches(map_):
    found = set()
    for entry in map_["events"]:
        if not entry:
            continue
        for page in entry["pages"]:
            conditions = page["conditions"]
            if conditions["switch1Valid"]:
                found.add(conditions["switch1Id"])
            if conditions["switch2Valid"]:
                found.add(conditions["switch2Id"])
            found.update(switched_ids(page["list"]))
    return found


def page_variables(map_):
    found = set()
    for entry in map_["events"]:
        if not entry:
            continue
        for page in entry["pages"]:
            conditions = page["conditions"]
            if conditions["variableValid"]:
                found.add(conditions["variableId"])
            found.update(variable_ids(page["list"]))
    return found


class StoryHookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.works = waterworks(template())
        cls.court = court_map(template())
        cls.archive = archive_map(template())
        cls.ramp = ramp_map(template())
        cls.relay = relay_map(template())
        cls.ward = ward_map(template())
        cls.press = press_floor(template())
        cls.records = records_floor(template())
        cls.duty = duty_floor(template())
        cls.trial = trial_floor(template())
        cls.survey = survey_floor(template())
        cls.office = office_floor(template())
        cls.guild = blank()
        guild_events(cls.guild)
        guild_docket(cls.guild)
        guild_case(cls.guild)
        ward_and_guild(cls.ward, cls.guild)
        attach_case(cls.duty, cls.guild)
        cls.maps = [
            cls.works, cls.court, cls.archive, cls.ramp, cls.relay, cls.ward,
            cls.press, cls.records, cls.duty, cls.trial, cls.survey, cls.office, cls.guild,
        ]

    def test_hook_ids_do_not_overlap_and_match_plugins(self):
        switches = {
            "bell": set(range(ACCEPTED, CLOSED + 1)),
            "mainline": {CHAPTER_TWO, SIDE_WALL, FINAL_BOSS},
            "sluice": set(range(SLUICE_STARTED, COPY + 1)),
            "dike": set(range(DIKE_STARTED, SOUTH_LOG + 1)),
            "closure": set(range(CLOSURE_STARTED, ORDER_READ + 1)),
            "bridge": set(range(BRIDGE_STARTED, RULE_READ + 1)),
        }
        self.assertEqual(switches["bell"], set(range(71, 79)))
        self.assertEqual(switches["sluice"], set(range(85, 92)))
        self.assertEqual(switches["dike"], set(range(92, 100)))
        self.assertEqual(switches["closure"], set(range(100, 108)))
        self.assertEqual(switches["bridge"], set(range(108, 119)))
        seen = {}
        for name, values in switches.items():
            for value in values:
                self.assertNotIn(value, seen, f"switch {value} is both {seen.get(value)} and {name}")
                seen[value] = name
        variables = {
            DECISION: "decision", FLOW: "flow", HEARING_STEP: "hearing", PROGRESS: "replies",
            LINK_COUNT: "links", HELD: "plate", WORK_POS: "bridge",
        }
        for turn in TURN_IDS:
            variables[turn] = "turn"
        for slot in SLOTS:
            variables[slot] = "slot"
        self.assertEqual(len(variables), len(set(variables)))
        self.assertEqual(list(TURN_IDS), [15, 16, 17, 18, 19])
        self.assertEqual(SLOTS, (22, 23, 24, 25))
        self.assertEqual(LINK_COUNT, 20)
        self.assertEqual(HELD, 21)
        self.assertEqual(WORK_POS, 26)
        from build_bridge_chapter import SURVEY
        maps = {
            MAP_ID: "works", PUBLIC_MAP: "hall", SEALED_MAP: "channel", COURT: "court",
            ARCHIVE: "archive", RAMP: "ramp", RELAY: "relay", WARD: "ward", PRESS: "press",
            RECORDS: "records", DUTY: "duty", TRIAL: "trial", SURVEY: "survey", OFFICE: "office",
        }
        self.assertEqual(sorted(maps), list(range(11, 25)))

        dike = js_ints("DikeFieldwork.js")
        self.assertEqual((dike("LOADED"), dike("ARRIVED"), dike("LINKED")), (LOADED, ARRIVED, LINKED))
        self.assertEqual(dike("LINK_COUNT"), LINK_COUNT)
        self.assertEqual((dike("LOAD_REGION"), dike("ARRIVAL_REGION")), (LOAD_ZONE, HIGH_ZONE))
        ledger = js_ints("NightLedger.js")
        self.assertEqual((ledger("HELD"), ledger("LANTERN"), ledger("FIRST_SLOT")), (HELD, LANTERN, SLOTS[0]))
        bridge = js_ints("NightBridge.js")
        self.assertEqual((bridge("SIDING"), bridge("TUBE_FOUND")), (SIDING, TUBE_FOUND))
        archive = js_ints("ArchiveSearchlights.js")
        self.assertEqual((archive("CHAPTER_FINISHED"), archive("HELD_COPY")), (SLUICE_FINISHED, COPY))

    def test_generated_ids_stay_inside_those_hooks(self):
        allowed_switches = set(range(71, 119)) | {CHAPTER_TWO, SIDE_WALL, FINAL_BOSS}
        allowed_variables = set(range(10, 27))
        for map_ in self.maps:
            self.assertLessEqual(page_switches(map_), allowed_switches)
            self.assertLessEqual(page_variables(map_), allowed_variables)

    def test_generators_are_idempotent(self):
        again = waterworks(template())
        self.assertEqual(again, self.works)
        guild = blank()
        guild_events(guild)
        guild_docket(guild)
        guild_case(guild)
        ward = copy.deepcopy(self.ward)
        duty = copy.deepcopy(self.duty)
        # The chapter maps already contain one copy of the handoff events.
        ward_and_guild(ward, guild)
        attach_case(duty, guild)
        self.assertEqual(guild, self.guild)
        self.assertEqual(ward, self.ward)
        self.assertEqual(duty, self.duty)

    def test_bell_beats_require_the_previous_clue(self):
        valve = event(self.works, "东阀·进水")
        self.assertFalse(valve["pages"][0]["conditions"]["switch1Valid"])
        self.assertNotIn(OPENED, switched_ids(valve["pages"][0]["list"]))
        self.assertEqual(valve["pages"][1]["conditions"]["switch1Id"], BLED)
        self.assertIn(OPENED, switched_ids(valve["pages"][1]["list"]))
        gate = event(self.works, "检修门")
        self.assertEqual(gate["pages"][1]["conditions"]["switch1Id"], OPENED)
        luoke = event(self.works, "守闸员露珂")["pages"][0]["list"]
        clues = {ROSTER, WHEEL, CORD}
        for missing in clues:
            flags = {clue: True for clue in clues}
            flags[missing] = False
            switches, _, exited, _ = run_commands(luoke, flags, choices=(1,))
            self.assertTrue(exited)
            self.assertNotIn(VERIFIED, switches)
        for choice in (0, 2):
            switches, _, exited, _ = run_commands(luoke, {clue: True for clue in clues}, choices=(choice,))
            self.assertNotIn(VERIFIED, switches)
            self.assertFalse(exited)
        switches, _, exited, _ = run_commands(luoke, {clue: True for clue in clues}, choices=(1,))
        self.assertEqual(switches.get(VERIFIED), True)
        self.assertFalse(exited)

        mira = event(self.guild, "档案员米拉")["pages"][2]["list"]
        for choice, decision in ((0, PUBLIC), (1, SEALED)):
            switches, variables, _, _ = run_commands(mira, {}, {}, choices=(choice,))
            self.assertEqual(variables[DECISION], decision)
            self.assertTrue(switches[CLOSED])
        switches, variables, _, _ = run_commands(mira, {}, {})
        self.assertNotIn(CLOSED, switches)
        self.assertNotIn(DECISION, variables)
        ladder = event(self.guild, "旧引水所铁梯")
        self.assertFalse(any(command["code"] == 201 for command in ladder["pages"][0]["list"]))
        self.assertEqual(ladder["pages"][1]["conditions"]["switch1Id"], ACCEPTED)

    def test_hearing_and_archive_beats(self):
        bench = event(self.court, "覆核证物台")
        exhibits = {SEAL_BOOK: False, RECEIPT: False, WITNESS: False}
        for page, correct, step in ((0, 1, 1), (1, 0, 2), (2, 2, 3)):
            commands = bench["pages"][page]["list"]
            if page == 0:
                switches, variables, exited, _ = run_commands(commands, exhibits, {}, choices=(correct,))
                self.assertTrue(exited)
                self.assertNotIn(HEARING_STEP, variables)
            ready = {SEAL_BOOK: True, RECEIPT: True, WITNESS: True}
            variables = {HEARING_STEP: page}
            for choice in range(3):
                switches, updated, exited, _ = run_commands(commands, ready, variables, choices=(choice,))
                if choice == correct:
                    self.assertEqual(updated[HEARING_STEP], step)
                    self.assertEqual(switches.get(SLUICE_FINISHED, False), page == 2)
                    self.assertFalse(exited)
                else:
                    self.assertEqual(updated.get(HEARING_STEP, page), page)
                    self.assertNotIn(SLUICE_FINISHED, switches)
        copy = event(self.archive, "乙六落闸底联")
        self.assertEqual(copy["pages"][1]["conditions"]["switch1Id"], ARCHIVE_ROSTER)
        self.assertIn(COPY, switched_ids(copy["pages"][1]["list"]))
        machine = event(self.archive, "南侧三联抄送机")
        self.assertEqual(machine["pages"][1]["conditions"]["switch1Id"], COPY)
        switches, _, _, _ = run_commands(machine["pages"][1]["list"], {COPY: True}, choices=(0,))
        self.assertTrue(switches[SLUICE_FINISHED])
        self.assertFalse(switches[COPY])
        switches, _, _, _ = run_commands(machine["pages"][1]["list"], {COPY: True}, choices=(1,))
        self.assertNotIn(SLUICE_FINISHED, switches)
        self.assertTrue(switches[COPY])
        self.assertIn("<ArchiveScans>", self.archive["note"])

    def test_dike_relay_and_press_beats(self):
        self.assertIn("<DikeDrill>", self.ramp["note"])
        self.assertEqual(event(self.ramp, "空担架")["note"], "<DikeCart>")
        self.assertIn(LOAD_ZONE, self.ramp["data"])
        self.assertIn(HIGH_ZONE, self.ramp["data"])
        door = event(self.ramp, "高台医棚门")
        self.assertEqual(door["pages"][1]["conditions"]["switch1Id"], ARRIVED)
        self.assertIn("<DikeRelay>", self.relay["note"])
        wires = [entry["note"] for entry in self.relay["events"] if entry and "<DikeWire:" in entry["note"]]
        turned = [note for note in wires if "," in note]
        self.assertEqual(
            [int(note.split(",")[1].rstrip(">")) for note in turned],
            list(TURN_IDS),
        )
        for name, switch_id in (("北站原记", NORTH_LOG), ("中站原记", MID_LOG), ("南站原记", SOUTH_LOG)):
            pages = event(self.relay, name)["pages"]
            self.assertEqual(pages[1]["conditions"]["switch1Id"], LINKED)
            self.assertIn(switch_id, switched_ids(pages[1]["list"]))
        hatch = event(self.relay, "医棚维护门")["pages"][0]["list"]
        logs = {NORTH_LOG: True, MID_LOG: True, SOUTH_LOG: True}
        for missing in logs:
            flags = dict(logs)
            flags[missing] = False
            _, _, exited, transferred = run_commands(hatch, flags)
            self.assertTrue(exited)
            self.assertFalse(transferred)
        _, _, exited, transferred = run_commands(hatch, logs)
        self.assertFalse(exited)
        self.assertTrue(transferred)

        press = event(self.press, "手摇校印机")["pages"][0]["list"]
        correct = {HELD: 0, **{slot: number for number, slot in enumerate(SLOTS, 1)}}
        switches, _, exited, _ = run_commands(press, {}, correct)
        self.assertTrue(switches.get(PRINTED))
        self.assertFalse(exited)
        empty = dict(correct)
        empty[SLOTS[0]] = 0
        switches, _, exited, _ = run_commands(press, {}, empty)
        self.assertNotIn(PRINTED, switches)
        self.assertTrue(exited)
        swapped = dict(correct)
        swapped[SLOTS[0]] = 2
        switches, _, exited, _ = run_commands(press, {}, swapped)
        self.assertNotIn(PRINTED, switches)
        self.assertTrue(exited)
        self.assertEqual(
            [entry["note"] for entry in self.press["events"] if entry and entry["note"].startswith("<LedgerType:")],
            [f"<LedgerType:{number}>" for number in (3, 1, 4, 2)],
        )
        self.assertEqual(
            [entry["note"] for entry in self.press["events"] if entry and entry["note"].startswith("<LedgerSlot:")],
            [f"<LedgerSlot:{slot}>" for slot in SLOTS],
        )
        self.assertIn("<LedgerRubbings>", self.records["note"])
        self.assertEqual(
            [(entry["name"], entry["note"]) for entry in self.records["events"] if entry and "LedgerTrace" in entry["note"]],
            [("北站夹纸", "<LedgerTrace:6>"), ("中站领印底纸", "<LedgerTrace:8>"), ("南站销卷片", "<LedgerTrace:4>")],
        )
        side = event(self.records, "值房侧门")["pages"][0]["list"]
        traces = {TRACE_NORTH: True, TRACE_MIDDLE: True, TRACE_SOUTH: True}
        _, _, exited, transferred = run_commands(side, {TRACE_NORTH: False, TRACE_MIDDLE: True, TRACE_SOUTH: True})
        self.assertTrue(exited)
        self.assertFalse(transferred)
        _, _, exited, transferred = run_commands(side, traces)
        self.assertFalse(exited)
        self.assertTrue(transferred)

    def test_route_endings_and_chapter_gates(self):
        qin = event(self.ward, "医师秦禾")
        for index, outcome in ((0, PUBLIC), (1, SEALED)):
            self.assertEqual(qin["pages"][index]["conditions"]["variableValue"], outcome)
            switches, _, _, _ = run_commands(qin["pages"][index]["list"], {}, {DECISION: outcome}, choices=(0,))
            self.assertTrue(switches.get(DIKE_FINISHED))
            switches, _, _, _ = run_commands(qin["pages"][index]["list"], {}, {DECISION: outcome}, choices=(1,))
            self.assertNotIn(DIKE_FINISHED, switches)
        cen = event(self.duty, "前任调度岑望")
        self.assertEqual(cen["pages"][1]["conditions"]["switch1Id"], ORDER_READ)
        for outcome, choice_page in ((PUBLIC, 0), (SEALED, 0)):
            switches, _, _, _ = run_commands(
                cen["pages"][1]["list"], {}, {DECISION: outcome}, choices=(choice_page,))
            self.assertTrue(switches.get(CLOSURE_FINISHED))
            switches, _, _, _ = run_commands(
                cen["pages"][1]["list"], {}, {DECISION: outcome}, choices=(1,))
            self.assertNotIn(CLOSURE_FINISHED, switches)
        shen = event(self.office, "桥运官沈栖")
        self.assertEqual(shen["pages"][1]["conditions"]["switch1Id"], RULE_READ)
        for outcome in (PUBLIC, SEALED):
            switches, _, _, _ = run_commands(
                shen["pages"][1]["list"], {}, {DECISION: outcome}, choices=(0,))
            self.assertTrue(switches.get(BRIDGE_FINISHED))
            switches, _, _, _ = run_commands(
                shen["pages"][1]["list"], {}, {DECISION: outcome}, choices=(1,))
            self.assertNotIn(BRIDGE_FINISHED, switches)

        lever = event(self.trial, "药车放行杆")["pages"][0]["list"]
        switches, _, exited, _ = run_commands(lever, {CARD_MODE: False}, {WORK_POS: 1})
        self.assertTrue(exited)
        self.assertNotIn(TRIAL_DONE, switches)
        self.assertNotIn(LEDGER_REFUSAL, switches)
        switches, _, exited, _ = run_commands(lever, {CARD_MODE: False}, {WORK_POS: 2})
        self.assertTrue(exited)
        self.assertTrue(switches[LEDGER_REFUSAL])
        self.assertNotIn(TRIAL_DONE, switches)
        switches, _, exited, _ = run_commands(lever, {CARD_MODE: True}, {WORK_POS: 2})
        self.assertFalse(exited)
        self.assertTrue(switches[TRIAL_DONE])
        self.assertEqual(event(self.trial, "桥运值房门")["pages"][1]["conditions"]["switch1Id"], TRIAL_DONE)
        self.assertIn("<NightBridgeTrial>", self.trial["note"])

        tubes = [entry for entry in self.survey["events"] if entry and "<BridgeTube>" in entry["note"]]
        self.assertEqual([entry["name"] for entry in tubes], ["勘验格乙二"])
        self.assertIn(TUBE_FOUND, switched_ids(tubes[0]["pages"][0]["list"]))
        here = "$gamePlayer.pos(this.character(0).x, this.character(0).y)"
        stations = {NORTH: True, MIDDLE: True, SOUTH: True}
        for name, switch_id in (("北站补筑图", NORTH), ("中站领盖簿", MIDDLE), ("南站斜撑记", SOUTH)):
            self.assertIn(switch_id, switched_ids(event(self.survey, name)["pages"][0]["list"]))
        switches, _, exited, _ = run_commands(
            tubes[0]["pages"][0]["list"], {NORTH: False, MIDDLE: True, SOUTH: True}, scripts={here: True})
        self.assertTrue(exited)
        self.assertNotIn(TUBE_FOUND, switches)
        switches, _, exited, _ = run_commands(tubes[0]["pages"][0]["list"], stations, scripts={here: False})
        self.assertNotIn(TUBE_FOUND, switches)
        switches, _, exited, _ = run_commands(tubes[0]["pages"][0]["list"], stations, scripts={here: True})
        self.assertTrue(switches.get(TUBE_FOUND))
        self.assertFalse(exited)
        for entry in self.survey["events"]:
            if entry and entry["name"].startswith("勘验格") and entry is not tubes[0]:
                self.assertNotIn(TUBE_FOUND, switched_ids(entry["pages"][0]["list"]))
        self.assertEqual(event(self.survey, "桥运值房侧门")["pages"][1]["conditions"]["switch1Id"], TUBE_FOUND)
        self.assertIn("<NightBridgeSurvey>", self.survey["note"])

        docket = event(self.guild, "落闸案案卷")
        self.assertEqual(docket["pages"][2]["conditions"]["switch1Id"], FINAL_BOSS)
        self.assertEqual(docket["pages"][2]["conditions"]["switch2Id"], CLOSED)
        self.assertEqual(docket["pages"][2]["conditions"]["variableValue"], PUBLIC)
        follow = event(self.ward, "医棚夜签旧夹")
        self.assertEqual(follow["pages"][1]["conditions"]["switch1Id"], DIKE_FINISHED)
        self.assertIn(CLOSURE_STARTED, switched_ids(follow["pages"][1]["list"]))
        bridge_follow = event(self.duty, "第二趟药车放行单")
        self.assertEqual(bridge_follow["pages"][1]["conditions"]["switch1Id"], NIGHT_CLOSED)
        self.assertIn(BRIDGE_STARTED, switched_ids(bridge_follow["pages"][1]["list"]))
        self.assertEqual(NIGHT_CLOSED, CLOSURE_FINISHED)


if __name__ == "__main__":
    unittest.main()
