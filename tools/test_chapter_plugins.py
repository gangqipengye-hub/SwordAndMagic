"""Checks that do not need an RPG Maker runtime."""
import inspect
import json
import re
import tempfile
import unittest
from pathlib import Path

from build_bell_mainline import (
    HEARING_STARTED,
    LAMP_GUARD,
    PUBLIC,
    PUBLIC_MAP,
    ROUTE_DONE,
    SEALED_MAP,
    SERVICE_BOLT,
    SPIKES_OFF,
    SWORD_GUARD,
)
from build_bell_story import CLOSED, CORD, OPENED, ROSTER, VERIFIED, WHEEL
from build_bridge_chapter import (
    CARD_MODE,
    FINISHED as BRIDGE_FINISHED,
    LEDGER_REFUSAL,
    RULE_READ,
    OFFICE,
    SIDING,
    TRIAL_DONE,
    TUBE_FOUND,
    WORK_POS,
)
from build_closure_chapter import (
    DUTY,
    FINISHED as LEDGER_FINISHED,
    HELD,
    LANTERN,
    ORDER_READ,
    PRINTED,
    SLOTS,
    TRACE_MIDDLE,
    TRACE_NORTH,
    TRACE_SOUTH,
)
from build_north_dike import (
    ARRIVED,
    LINK_COUNT,
    LINKED,
    LOADED,
    LOAD_ZONE,
    HIGH_ZONE,
    MID_LOG,
    NORTH_LOG,
    SOUTH_LOG,
    WARD,
    FINISHED as DIKE_FINISHED,
)
from build_sluice_chapter import (
    COPY,
    FINISHED as SLUICE_FINISHED,
    HEARING_STEP,
    RECEIPT,
    ROSTER as ARCHIVE_ROSTER,
    SEAL_BOOK,
    WITNESS,
    build,
    enable_searchlights,
)
from build_bell_story import DECISION


ROOT = Path(__file__).resolve().parents[1]
PLUGINS = ROOT / "game" / "js" / "plugins"


def js_int(text, name):
    match = re.search(rf"\b{name}\s*=\s*(\d+)", text)
    if match is None:
        raise AssertionError(f"{name} is not assigned in the plugin")
    return int(match.group(1))


def js_list(text, name):
    match = re.search(rf"\b{name}\s*=\s*\[([0-9,\s]+)\]", text)
    if match is None:
        raise AssertionError(f"{name} is not a number list in the plugin")
    return [int(part) for part in match.group(1).split(",") if part.strip()]


def rotate(mask, turn, bits=4):
    # Same 4-bit rotate the fieldwork plugin uses.
    return ((mask << turn) | (mask >> (bits - turn))) & ((1 << bits) - 1)


class SearchlightRegistrationTests(unittest.TestCase):
    def test_builder_registers_the_archive_plugin(self):
        self.assertIn("enable_searchlights()", inspect.getsource(build))

    def test_registration_appends_once(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            plugin_dir = root / "js" / "plugins"
            plugin_dir.mkdir(parents=True)
            (plugin_dir / "ArchiveSearchlights.js").write_text("// stub\n", encoding="utf-8")
            manifest = root / "js" / "plugins.js"
            manifest.write_text(
                "var $plugins =\n[\n"
                '{"name":"ZeldaActionRPG","status":true,"description":"","parameters":{}}\n'
                "];\n",
                encoding="utf-8",
            )
            self.assertTrue(enable_searchlights(root))
            self.assertFalse(enable_searchlights(root))
            text = manifest.read_text(encoding="utf-8")
            begin = text.index("[", text.index("var $plugins"))
            end = text.rindex("]") + 1
            plugins = json.loads(text[begin:end])
        self.assertEqual([item["name"] for item in plugins], ["ZeldaActionRPG", "ArchiveSearchlights"])
        self.assertTrue(plugins[1]["status"])
        self.assertEqual(plugins[1]["description"], "落闸案转运库巡灯")


class PluginConstantTests(unittest.TestCase):
    def test_chapter_ids_match_the_builders(self):
        lights = (PLUGINS / "ArchiveSearchlights.js").read_text(encoding="utf-8")
        dike = (PLUGINS / "DikeFieldwork.js").read_text(encoding="utf-8")
        bridge = (PLUGINS / "NightBridge.js").read_text(encoding="utf-8")
        ledger = (PLUGINS / "NightLedger.js").read_text(encoding="utf-8")
        quests = (PLUGINS / "SimpleQuestTracker.js").read_text(encoding="utf-8")

        self.assertEqual(js_int(lights, "CHAPTER_FINISHED"), SLUICE_FINISHED)
        self.assertEqual(js_int(lights, "HELD_COPY"), COPY)
        self.assertEqual((js_int(lights, "RESET_X"), js_int(lights, "RESET_Y"), js_int(lights, "RESET_DIR")), (9, 13, 8))

        self.assertEqual(js_int(dike, "LOADED"), LOADED)
        self.assertEqual(js_int(dike, "ARRIVED"), ARRIVED)
        self.assertEqual(js_int(dike, "LINKED"), LINKED)
        self.assertEqual(js_int(dike, "LINK_COUNT"), LINK_COUNT)
        self.assertEqual(js_int(dike, "LOAD_REGION"), LOAD_ZONE)
        self.assertEqual(js_int(dike, "ARRIVAL_REGION"), HIGH_ZONE)
        self.assertEqual(js_int(dike, "PORT_BITS"), 4)

        self.assertEqual(js_int(bridge, "SIDING"), SIDING)
        self.assertEqual(js_int(bridge, "TUBE_FOUND"), TUBE_FOUND)
        self.assertEqual(js_list(bridge, "MAIN_RAIL"), [4, 7, 14, 7])
        self.assertEqual(js_list(bridge, "SIDING_RAIL"), [9, 5, 9, 7])

        self.assertEqual(js_int(ledger, "HELD"), HELD)
        self.assertEqual(js_int(ledger, "LANTERN"), LANTERN)
        self.assertEqual(js_int(ledger, "FIRST_SLOT"), SLOTS[0])
        self.assertIn("21:12", ledger)
        self.assertIn("21:30", ledger)

        self.assertEqual(js_int(quests, "DECISION"), DECISION)
        self.assertEqual(js_int(quests, "PUBLIC_ROUTE"), PUBLIC)
        self.assertEqual(js_int(quests, "HEARING_STEP"), HEARING_STEP)
        self.assertEqual(js_int(quests, "CASE_CLOSED"), CLOSED)
        self.assertEqual(js_int(quests, "SLUICE_DOOR"), OPENED)
        self.assertEqual(js_list(quests, "SLUICE_CLUES"), [ROSTER, WHEEL, CORD])
        self.assertEqual(js_int(quests, "TESTIMONY"), VERIFIED)
        self.assertEqual(js_int(quests, "PUBLIC_HALL"), PUBLIC_MAP)
        self.assertEqual(js_int(quests, "SERVICE_CHANNEL"), SEALED_MAP)
        self.assertEqual(js_int(quests, "HEARING_STARTED"), HEARING_STARTED)
        self.assertEqual(js_list(quests, "HALL_GUARDS"), [SWORD_GUARD, LAMP_GUARD])
        self.assertEqual(js_int(quests, "SERVICE_BOLT"), SERVICE_BOLT)
        self.assertEqual(js_int(quests, "ROUTE_DONE"), ROUTE_DONE)
        self.assertEqual(js_int(quests, "SPIKES_OFF"), SPIKES_OFF)
        self.assertEqual(js_int(quests, "SLUICE_DONE"), SLUICE_FINISHED)
        self.assertEqual(js_list(quests, "SLUICE_EXHIBITS"), [SEAL_BOOK, RECEIPT, WITNESS])
        self.assertEqual(js_int(quests, "ROSTER_READ"), ARCHIVE_ROSTER)
        self.assertEqual(js_int(quests, "HELD_COPY"), COPY)
        self.assertEqual(js_int(quests, "DIKE_DONE"), DIKE_FINISHED)
        self.assertEqual(js_int(quests, "CART_LOADED"), LOADED)
        self.assertEqual(js_int(quests, "CART_ARRIVED"), ARRIVED)
        self.assertEqual(js_int(quests, "RELAY_LINKED"), LINKED)
        self.assertEqual(js_list(quests, "DIKE_LOGS"), [NORTH_LOG, MID_LOG, SOUTH_LOG])
        self.assertEqual(js_int(quests, "WARD_MAP"), WARD)
        self.assertEqual(js_int(quests, "LINK_COUNT"), LINK_COUNT)
        self.assertEqual(js_int(quests, "LEDGER_DONE"), LEDGER_FINISHED)
        self.assertEqual(js_int(quests, "PROOF_PRINTED"), PRINTED)
        self.assertEqual(js_int(quests, "LANTERN_TAKEN"), LANTERN)
        self.assertEqual(js_list(quests, "RUBBINGS"), [TRACE_NORTH, TRACE_MIDDLE, TRACE_SOUTH])
        self.assertEqual(js_int(quests, "ORDER_READ"), ORDER_READ)
        self.assertEqual(js_int(quests, "DUTY_MAP"), DUTY)
        self.assertEqual(js_int(quests, "HELD_TYPE"), HELD)
        self.assertEqual(js_int(quests, "FIRST_SLOT"), SLOTS[0])
        self.assertEqual(js_int(quests, "SLOT_COUNT"), len(SLOTS))
        self.assertEqual(js_int(quests, "BRIDGE_DONE"), BRIDGE_FINISHED)
        self.assertEqual(js_int(quests, "OLD_GATE_REFUSED"), LEDGER_REFUSAL)
        self.assertEqual(js_int(quests, "BRIDGE_CARD"), CARD_MODE)
        self.assertEqual(js_int(quests, "TRIAL_DONE"), TRIAL_DONE)
        self.assertEqual(js_int(quests, "TUBE_FOUND"), TUBE_FOUND)
        self.assertEqual(js_int(quests, "RULE_READ"), RULE_READ)
        self.assertEqual(js_int(quests, "WORK_POS"), WORK_POS)
        self.assertEqual(js_int(quests, "WORK_IN_SIDING"), 2)
        self.assertEqual(js_int(quests, "OFFICE_MAP"), OFFICE)

    def test_known_relay_solution_still_powers_three_stations(self):
        bits = js_int((PLUGINS / "DikeFieldwork.js").read_text(encoding="utf-8"), "PORT_BITS")
        ports = [
            (0, -1, 1, 4),
            (1, 0, 2, 8),
            (0, 1, 4, 1),
            (-1, 0, 8, 2),
        ]
        spacing = 2
        pieces = {
            "source": (5, 10, 1, 0, True, False),
            "bendL": (5, 8, 9, 2, False, False),
            "horiz": (7, 8, 5, 1, False, False),
            "splitS": (9, 8, 7, 3, False, False),
            "bendR": (11, 8, 12, 1, False, False),
            "splitU": (9, 6, 14, 0, False, False),
            "north": (9, 4, 4, 0, False, True),
            "mid": (7, 6, 2, 0, False, True),
            "south": (11, 6, 4, 0, False, True),
        }

        def powered(extra):
            nodes = []
            for name, (x, y, mask, turn, live, station) in pieces.items():
                nodes.append({
                    "x": x, "y": y, "station": station, "powered": live, "links": 0,
                    "ports": rotate(mask, extra.get(name, turn), bits),
                })
            by_pos = {(node["x"], node["y"]): node for node in nodes}

            def neighbor(node, port):
                return by_pos.get((node["x"] + spacing * port[0], node["y"] + spacing * port[1]))

            for node in nodes:
                for port in ports:
                    if node["ports"] & port[2]:
                        other = neighbor(node, port)
                        if other and other["ports"] & port[3]:
                            node["links"] |= port[2]
            queue = [node for node in nodes if node["powered"]]
            for node in queue:
                for port in ports:
                    if not node["links"] & port[2]:
                        continue
                    other = neighbor(node, port)
                    if other and not other["powered"]:
                        other["powered"] = True
                        queue.append(other)
            return sorted(node["x"] for node in nodes if node["station"] and node["powered"])

        # The playtest turns the first four joints, then the upper splitter once.
        self.assertEqual(powered({}), [7, 11])
        self.assertEqual(powered({"splitU": 1}), [7, 9, 11])


if __name__ == "__main__":
    unittest.main()
