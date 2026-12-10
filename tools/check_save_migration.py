"""Offline save-migration contract for this clone.

A packaged RPG Maker MV save is LZString(JsonEx(DataManager.makeSaveContents())).
This repository has none of that runtime, no System.json, and no .rpgsave, so the
check does not open a save file. It locks the switch ids, variable ids, and plugin
fields the chapter scripts and plugins themselves require after a load, and it
runs the load hooks those plugins actually define.

Page conditions are read with RPG Maker MV's "variable >= value, last matching
page wins" rule. Command 111 operand 0 is equality and operand 1 is >=. Those
two comparisons live in rpg_objects.js, which is not here; the tests also assert
the raw condition arrays the builders emit.
"""

import ast
import json
import re
import subprocess
import unittest
from pathlib import Path

import build_bell_mainline as mainline
import build_bell_story as story
import build_bridge_chapter as bridge
import build_closure_chapter as closure
import build_north_dike as dike
import build_river_replies as replies
import build_sluice_chapter as sluice
from build_bell_story import command


ROOT = Path(__file__).resolve().parents[1]
PLUGINS = ROOT / "game" / "js" / "plugins"
HOOKS = Path(__file__).resolve().parent / "save_migration_hooks.js"

# Present in a playable MV project. None of them are in this clone.
ENGINE = (
    "game/data/System.json",
    "game/js/rpg_core.js",
    "game/js/rpg_managers.js",
    "game/js/rpg_objects.js",
    "game/js/plugins.js",
    "game/js/libs/lz-string.js",
    "game/index.html",
)

CHAPTERS = (story, mainline, sluice, replies, dike, closure, bridge)


def js_int(filename, ident):
    text = (PLUGINS / filename).read_text(encoding="utf-8")
    found = [int(value) for value in re.findall(rf"\b{ident}\s*=\s*(-?\d+)", text)]
    if len(found) != 1:
        raise AssertionError(f"{filename} {ident} resolved to {found}")
    return found[0]


def literals(filename, kind):
    text = (PLUGINS / filename).read_text(encoding="utf-8")
    return {int(value) for value in re.findall(rf"\$game{kind}\.(?:value|setValue)\(\s*(\d+)", text)}


def is_reserve(stmt):
    call = stmt.value if isinstance(stmt, ast.Expr) else None
    return isinstance(call, ast.Call) and isinstance(call.func, ast.Name) and call.func.id == "reserve"


def apply_reservations(module, system):
    tree = ast.parse(Path(module.__file__).read_text(encoding="utf-8"))
    statements, covered = [], 0
    for node in tree.body:
        if not isinstance(node, ast.FunctionDef):
            continue
        for stmt in node.body:
            if isinstance(stmt, ast.For) and stmt.body and all(is_reserve(item) for item in stmt.body):
                statements.append(stmt)
                covered += len(stmt.body)
            elif is_reserve(stmt):
                statements.append(stmt)
                covered += 1
    calls = [
        node for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "reserve"
    ]
    if covered != len(calls):
        raise AssertionError(f"{module.__name__} has a reserve() call outside a direct statement")
    if not statements:
        raise AssertionError(f"{module.__name__} reserves nothing")
    module_tree = ast.Module(body=statements, type_ignores=[])
    ast.fix_missing_locations(module_tree)
    env = dict(module.__dict__)
    env["system"] = system
    exec(compile(module_tree, module.__file__, "exec"), env)


def labeled(rows):
    return {index: name for index, name in enumerate(rows) if name}


def reserve_all():
    system = {"switches": [""], "variables": [""]}
    for module in CHAPTERS:
        apply_reservations(module, system)
    first = (system["switches"][:], system["variables"][:])
    for module in CHAPTERS:
        apply_reservations(module, system)
    if first != (system["switches"][:], system["variables"][:]):
        raise AssertionError("Reserving the same chapters twice changed a label")
    switches, variables = labeled(system["switches"]), labeled(system["variables"])
    if 0 in switches or 0 in variables:
        raise AssertionError("RPG Maker id 0 was reserved")
    if len(set(switches.values())) != len(switches) or len(set(variables.values())) != len(variables):
        raise AssertionError("Two save slots share a label")
    return system, switches, variables


def template():
    return {}


def blank():
    return {"events": [None]}


def shell(commands):
    return {"conditions": {}, "list": list(commands)}


def named(map_, name):
    found = [entry for entry in map_["events"] if entry and entry["name"] == name]
    if len(found) != 1:
        raise AssertionError(f"{name}: found {len(found)}")
    return found[0]


def pages_with_choice(event, label):
    found = []
    for index, page in enumerate(event["pages"]):
        for cmd in page["list"]:
            if cmd["code"] == 102 and label in cmd["parameters"][0]:
                found.append((index, page))
                break
    if not found:
        raise AssertionError(f"{event['name']} has no choice {label!r}")
    return found


def branch_at(commands, index):
    cond = commands[index]
    indent = cond["indent"]
    then, otherwise, mode = [], [], "then"
    cursor = index + 1
    while cursor < len(commands):
        cmd = commands[cursor]
        if cmd["indent"] < indent:
            break
        if cmd["indent"] == indent and cmd["code"] == 411:
            mode = "else"
            cursor += 1
            continue
        if cmd["indent"] == indent and cmd["code"] == 412:
            break
        (then if mode == "then" else otherwise).append(cmd)
        cursor += 1
    return cond["parameters"], then, otherwise


def choice_labels(commands):
    labels = []
    for cmd in commands:
        if cmd["code"] == 102:
            labels.extend(cmd["parameters"][0])
    return labels


def show_text(commands):
    return [cmd["parameters"][0] for cmd in commands if cmd["code"] == 401]


def page_matches(page, switches, variables):
    """MV Game_Event.meetsConditions for the fields these chapters use.

    rpg_objects.js is not in the clone. Variable page conditions use >=, and the
    last matching page is the active one. Tests also check the raw fields.
    """
    cond = page["conditions"]
    if cond.get("switch1Valid") and not switches.get(cond["switch1Id"], False):
        return False
    if cond.get("switch2Valid") and not switches.get(cond["switch2Id"], False):
        return False
    if cond.get("variableValid") and variables.get(cond["variableId"], 0) < cond["variableValue"]:
        return False
    if cond.get("selfSwitchValid") or cond.get("itemValid") or cond.get("actorValid"):
        raise AssertionError("page uses a condition this check does not evaluate")
    return True


def active_page(event, switches, variables):
    chosen = None
    for page in event["pages"]:
        if page_matches(page, switches, variables):
            chosen = page
    if chosen is None:
        raise AssertionError(f"{event['name']} matched no page")
    return chosen


def command111(params, switches, variables):
    """Operand table written by the builders. rpg_objects.js is not in the clone."""
    if params[0] == 0:
        return bool(switches.get(params[1], False)) == (params[2] == 0)
    if params[0] != 1:
        raise AssertionError(f"unsupported command 111 {params}")
    value = variables.get(params[1], 0)
    other = params[3] if params[2] == 0 else variables.get(params[3], 0)
    return (
        value == other,
        value >= other,
        value <= other,
        value > other,
        value < other,
        value != other,
    )[params[4]]


def decision_branch(page):
    hits = [
        index for index, cmd in enumerate(page["list"])
        if cmd["code"] == 111 and len(cmd["parameters"]) > 1 and cmd["parameters"][1] == story.DECISION
    ]
    if len(hits) != 1:
        raise AssertionError(f"expected one route branch, found {len(hits)}")
    return branch_at(page["list"], hits[0])


def relay_solution():
    text = (ROOT / "tools" / "playtest_dike_migration.py").read_text(encoding="utf-8")
    block = re.search(r"for label, variable, turns in \((.*?)\):", text, re.S)
    if block is None:
        raise AssertionError("playtest_dike_migration.py has no relay turn list")
    pairs = re.findall(r'\("([^"]+)", (\d+), (\d+)\)', block.group(1))
    if len(pairs) != len(tuple(dike.TURN_IDS)):
        raise AssertionError(pairs)
    return [(name, int(variable), int(turns)) for name, variable, turns in pairs]


def quest_blocks(text):
    consts = {name: int(value) for name, value in re.findall(r"var\s+([A-Z0-9_]+)\s*=\s*(\d+);", text)}
    lists = {
        name: [int(part) for part in body.split(",") if part.strip()]
        for name, body in re.findall(r"var\s+([A-Z0-9_]+)\s*=\s*\[([0-9,\s]+)\];", text)
    }
    quest_id = consts.get("WATERWORKS_QUEST_ID")
    if quest_id is None:
        raise AssertionError("SimpleQuestTracker.js has no waterworks quest id")
    normalized = text.replace("id: WATERWORKS_QUEST_ID", "id: " + str(quest_id))
    parts = re.split(r"\n\s*\{\s*\n\s*id:\s*", normalized)
    blocks = {}
    for part in parts[1:]:
        number = int(re.match(r"(\d+)", part).group(1))
        blocks[number] = (part, consts, lists)
    last = max(blocks)
    blocks[last] = (blocks[last][0].split("];", 1)[0], consts, lists)
    return blocks


def resolve_quest_id(expr, consts, lists):
    expr = expr.strip()
    if expr.isdigit():
        return int(expr)
    if expr in consts:
        return consts[expr]
    indexed = re.fullmatch(r"([A-Z0-9_]+)\[(\d+)\]", expr)
    if indexed and indexed.group(1) in lists:
        return lists[indexed.group(1)][int(indexed.group(2))]
    raise AssertionError(f"Unresolved SimpleQuestTracker constant: {expr}")


def quest_ids(entry):
    block, consts, lists = entry
    switches = {
        resolve_quest_id(expr, consts, lists)
        for expr in re.findall(r"\$gameSwitches\.value\(([^)]+)\)", block)
    }
    for name in re.findall(r"countSwitches\(([A-Z0-9_]+)\)", block):
        switches.update(lists[name])
    variables = {
        resolve_quest_id(expr, consts, lists)
        for expr in re.findall(r"\$gameVariables\.value\(([^)]+)\)", block)
    }
    if "filledSlots()" in block:
        first_slot = consts["FIRST_SLOT"]
        variables.update(range(first_slot, first_slot + consts["SLOT_COUNT"]))
    accept = resolve_quest_id(re.search(r"acceptSwitch:\s*([A-Z0-9_]+)", block).group(1), consts, lists)
    complete = resolve_quest_id(re.search(r"completeSwitch:\s*([A-Z0-9_]+)", block).group(1), consts, lists)
    for group in re.findall(r"\[(\d+(?:\s*,\s*\d+)+)\]\s*\.filter", block):
        if "$gameVariables.value(id)" not in block:
            raise AssertionError("numeric filter is not reading a variable")
        variables.update(int(value) for value in group.split(","))
    return switches | {accept, complete}, variables, accept, complete


def script_variables(map_):
    found = set()
    for event in map_["events"]:
        if not event:
            continue
        for page in event["pages"]:
            for cmd in page["list"]:
                for param in cmd["parameters"]:
                    if isinstance(param, str):
                        found.update(int(value) for value in re.findall(
                            r"\$gameVariables\.(?:value|setValue)\((\d+)", param))
    return found


def condition_key(page):
    cond = page["conditions"]
    return (
        cond["switch1Valid"], cond["switch1Id"], cond["switch2Valid"], cond["switch2Id"],
        cond["variableValid"], cond["variableId"], cond["variableValue"],
    )


def build_maps(system):
    guild = {"events": [None, {
        "id": 1, "name": "公会会长", "note": "", "x": 0, "y": 0,
        "pages": [
            shell([]), shell([]), shell([]),
            shell([command(102, ["占位"], -2, 0, 2, 0)]),
            shell([command(0)]),
            shell([command(401, "全章节主线圆满制霸！感谢游玩与热爱！")]),
        ],
    }]}
    story.guild_events(guild)
    mainline.guild_scenes(guild)
    sluice.guild_docket(guild)
    before = [condition_key(page) for page in named(guild, "落闸案案卷")["pages"]]
    replies.extend(guild, system)
    if before != [condition_key(page) for page in named(guild, "落闸案案卷")["pages"]]:
        raise AssertionError("River replies retargeted a completed-page condition")
    dike.guild_case(guild)

    ward = dike.ward_map(template())
    closure.ward_and_guild(ward, guild)
    duty = closure.duty_floor(template())
    bridge.attach_case(duty, guild)
    road = {"events": [None, {
        "id": 1, "name": "进入王都遗迹", "note": "", "x": 1, "y": 1,
        "pages": [shell([command(250, {"name": "Move1", "volume": 90, "pitch": 100, "pan": 0})])],
    }]}
    mainline.road_entrance(road)
    corridor = {"events": [None, {
        "id": 1, "name": "地刺", "note": "<arpgSpike:1>", "x": 1, "y": 1, "pages": [],
    }]}
    mainline.corridor_scenes(corridor)
    observatory = blank()
    mainline.star_archive(observatory)
    throne = {"events": [None, {
        "id": 1, "name": "第二章终幕与片尾", "note": "", "x": 1, "y": 1,
        "pages": [shell([]), shell([command(101, "")])],
    }]}
    mainline.finale(throne)
    return {
        "guild": guild,
        "ward": ward,
        "duty": duty,
        "road": road,
        "corridor": corridor,
        "observatory": observatory,
        "throne": throne,
        "waterworks": story.waterworks(template()),
        "public": mainline.public_hall(template()),
        "sealed": mainline.service_channels(template()),
        "court": sluice.court_map(template()),
        "archive": sluice.archive_map(template()),
        "ramp": dike.ramp_map(template()),
        "relay": dike.relay_map(template()),
        "press": closure.press_floor(template()),
        "records": closure.records_floor(template()),
        "survey": bridge.survey_floor(template()),
        "trial": bridge.trial_floor(template()),
        "office": bridge.office_floor(template()),
    }


def player(x, y, direction_fix, speed, forcing=False, vehicle=False):
    return {
        "x": x, "y": y, "directionFix": direction_fix, "moveSpeed": speed,
        "forcing": forcing, "vehicle": vehicle,
    }


def base_actor(character="$HeroineDusk"):
    return {
        "characterName": character, "characterIndex": 0,
        "faceName": "HeroineDusk", "faceIndex": 0, "profile": "现行简介",
    }


def actor(character, index=0, face="People1", face_index=0, profile="自定义简介"):
    return {
        "characterName": character, "characterIndex": index,
        "faceName": face, "faceIndex": face_index, "profile": profile,
    }


def load_request(name, **spec):
    save = {
        "player": spec.get("player", player(8, 11, False, 4)),
        "map": spec.get("map", {"_arpgGuardWasFixed": False, "_arpgDashFrames": 0, "_arpgDashSteps": 0}),
        "gold": spec.get("gold", 137),
        "switches": spec.get("switches", {}),
        "variables": spec.get("variables", {}),
        "selfSwitches": spec.get("selfSwitches", {}),
        "system": spec.get("system", {}),
    }
    if "actor" in spec:
        save["actor"] = spec["actor"]
        save["baseActor"] = spec.get("baseActor", base_actor())
    return {"op": "load", "id": name, "save": save}


def numbered(data):
    return {int(key) if str(key).isdigit() else key: value for key, value in data.items()}


def hook_results(requests):
    proc = subprocess.run(
        ["node", str(HOOKS)],
        input=json.dumps({"root": str(ROOT), "requests": requests}, ensure_ascii=False),
        text=True, capture_output=True, check=False,
    )
    if proc.returncode != 0:
        raise AssertionError(proc.stderr.strip() or proc.stdout.strip() or "node hook runner failed")
    results = json.loads(proc.stdout)
    return {item["id"]: item for item in results}


def missing_engine():
    missing = [rel for rel in ENGINE if not (ROOT / rel).exists()]
    present = [rel for rel in ENGINE if (ROOT / rel).exists()]
    saves = sorted(path.relative_to(ROOT).as_posix() for path in ROOT.rglob("*.rpgsave"))
    return missing, present, saves


def report(switches, variables, missing, saves):
    lines = [
        "Offline save contract. This does not decode a .rpgsave.",
        "Missing from this clone, so the save container itself is unchecked:",
    ]
    lines.extend("  " + rel for rel in missing)
    lines.append(f"Sample .rpgsave files in the clone: {len(saves)}.")
    lines.append(
        "Page conditions use MV's >= / last-page rule, and command 111 uses "
        "operand 0 as equality and operand 1 as >=. Those comparisons are not in rpg_objects.js here."
    )
    lines.append(f"Reserved switches ({len(switches)}):")
    lines.extend(f"  {index} {name}" for index, name in sorted(switches.items()))
    lines.append(f"Reserved variables ({len(variables)}):")
    lines.extend(f"  {index} {name}" for index, name in sorted(variables.items()))
    return "\n".join(lines)


class SaveMigrationContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        system, switches, variables = reserve_all()
        cls.system, cls.switches, cls.variables = system, switches, variables
        cls.maps = build_maps(system)
        cls.solution = relay_solution()
        cls.missing, cls.present, cls.saves = missing_engine()
        cls.zelda = (PLUGINS / "ZeldaActionRPG.js").read_text(encoding="utf-8")
        cls.quests = quest_blocks((PLUGINS / "SimpleQuestTracker.js").read_text(encoding="utf-8"))
        cls.results = hook_results(cls.requests())
        print(report(switches, variables, cls.missing, cls.saves))

    @classmethod
    def requests(cls):
        chapter = {
            "switches": {
                sluice.FINISHED: True,
                dike.STARTED: False,
                dike.FINISHED: False,
                closure.FINISHED: True,
            },
            "variables": {story.DECISION: mainline.SEALED, replies.PROGRESS: 0, dike.LINK_COUNT: 2},
            "selfSwitches": {"23,8,A": True},
            "system": {
                "_questHudVisible": False,
                "_trackedQuestId": 14,
                "_arpgSpellIndex": 2,
                "_arpgHideRadar": True,
                "_versionId": 54780731,
            },
        }
        bios = [bio.replace("\\n", "\n") for bio in re.findall(r"oldBio === '([^']*)'", cls.zelda)]
        if len(bios) != 3:
            raise AssertionError(f"expected three legacy bios, found {bios}")
        walks = re.findall(r"walk === '(\$[^']+)'", cls.zelda)
        if walks != ["$Heroine", "$HeroineV2", "$HeroineLong"]:
            raise AssertionError(walks)
        requests = [
            {"op": "slice", "id": "slice-extract", "plugin": "ZeldaActionRPG.js",
             "needle": "DataManager.extractSaveContents = function"},
            {"op": "slice", "id": "slice-legacy", "plugin": "ZeldaActionRPG.js",
             "needle": "function restoreLegacyMovement()"},
            load_request(
                "stuck",
                player=player(8, 11, True, 4),
                map={"_arpgDashFrames": 0, "_arpgDashSteps": 0},
                switches={sluice.FINISHED: True},
                variables={story.DECISION: mainline.PUBLIC},
            ),
            load_request(
                "dash",
                player=player(3, 5, True, 6),
                map={"_arpgDashFrames": 5, "_arpgDashSteps": 2},
                gold=40,
            ),
            load_request(
                "forcing",
                player=player(3, 5, True, 4, forcing=True),
                map={"_arpgDashFrames": 0},
            ),
            load_request(
                "vehicle",
                player=player(3, 5, True, 4, vehicle=True),
                map={"_arpgDashFrames": 0},
            ),
            load_request(
                "postfix",
                player=player(3, 5, True, 6),
                map={"_arpgGuardWasFixed": False, "_arpgDashFrames": 4, "_arpgDashSteps": 1,
                     "_arpgGuarding": True},
            ),
            load_request("chapter", **chapter),
            load_request("no-hero", player=player(1, 2, True, 4), map={"_arpgDashFrames": 0}),
            load_request(
                "walk-index",
                map={"_arpgGuardWasFixed": False},
                actor=actor("$Heroine", 1),
            ),
            load_request(
                "walk-custom",
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero"),
            ),
            load_request(
                "walk-other-base",
                map={"_arpgGuardWasFixed": False},
                actor=actor("$Heroine"),
                baseActor=base_actor("Other"),
            ),
            load_request(
                "face-current",
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero", face="HeroineDusk"),
            ),
            load_request(
                "face-other",
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero", face="Heroine", face_index=1),
            ),
            load_request(
                "profile-custom",
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero", profile="不在旧简介列表里"),
            ),
        ]
        for name in walks:
            requests.append(load_request(
                "walk-" + name,
                map={"_arpgGuardWasFixed": False},
                actor=actor(name),
            ))
        for face in ("Heroine", "HeroineLong"):
            requests.append(load_request(
                "face-" + face,
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero", face=face),
            ))
        for index, bio in enumerate(bios):
            requests.append(load_request(
                f"bio-{index}",
                map={"_arpgGuardWasFixed": False},
                actor=actor("CustomHero", profile=bio),
            ))
        stale = {
            "_dikeCircuit": {"key": "stale"},
            "_archiveClock": 40,
            "_archiveSight": {"key": "kept-until-this-plugin"},
            "_arpgDashFrames": 5,
            "_arpgDashSteps": 2,
            "_arpgGuarding": True,
            "_arpgGuardWasFixed": True,
        }
        for name, plugin in (
            ("setup-zelda", "ZeldaActionRPG.js"),
            ("setup-dike", "DikeFieldwork.js"),
            ("setup-archive", "ArchiveSearchlights.js"),
        ):
            requests.append({
                "op": "setup", "id": name, "plugin": plugin, "mapId": 15,
                "map": dict(stale),
                "player": player(8, 11, True, 6),
                "switches": {sluice.COPY: True, sluice.FINISHED: True},
                "variables": {dike.LINK_COUNT: 2, story.DECISION: mainline.SEALED},
                "selfSwitches": {"15,4,A": True},
            })
        requests.append({
            "op": "setup", "id": "setup-legacy-speed", "plugin": "ZeldaActionRPG.js", "mapId": 2,
            "map": {"_arpgDashFrames": 5, "_arpgDashSteps": 1, "_arpgGuarding": True},
            "player": player(8, 11, True, 6),
            "switches": {}, "variables": {}, "selfSwitches": {},
        })
        relay_events = [
            {"x": entry["x"], "y": entry["y"], "note": entry.get("note", "")}
            for entry in cls.maps["relay"]["events"] if entry and entry.get("note")
        ]
        solved = {variable: turns for _, variable, turns in cls.solution}
        requests.append({"op": "relay", "id": "relay-solved", "events": relay_events,
                         "switches": {}, "variables": solved})
        requests.append({"op": "relay", "id": "relay-zero", "events": relay_events,
                         "switches": {}, "variables": {variable: 0 for variable in dike.TURN_IDS}})
        requests.extend([
            {"op": "quest", "id": "quest-missing", "system": {}},
            {"op": "quest", "id": "quest-hidden", "system": {"_questHudVisible": False, "_trackedQuestId": 0}},
            {"op": "quest", "id": "quest-tracked", "system": {"_questHudVisible": True, "_trackedQuestId": 14}},
            {"op": "spell", "id": "spell-missing", "learned": [15, 16, 17, 19]},
            {"op": "spell", "id": "spell-zero", "learned": [15, 16, 17, 19], "spellIndex": 0},
            {"op": "spell", "id": "spell-two", "learned": [15, 16, 17, 19], "spellIndex": 2},
        ])
        return requests

    def test_save_container_is_not_in_this_clone(self):
        self.assertFalse(self.present, self.present)
        self.assertEqual(self.missing, list(ENGINE))
        self.assertEqual(self.saves, [])

    def test_chapters_reserve_distinct_save_slots(self):
        self.assertGreaterEqual(min(self.switches), 71)
        self.assertEqual(self.switches[story.CLOSED], "引水所委托已结案")
        self.assertEqual(self.variables[story.DECISION], "引水所归档方式")
        self.assertEqual(self.variables[replies.PROGRESS], replies.LABEL)
        for index, name in (
            (dike.LOADED, "接运坡中转床牌已取得"),
            (dike.ARRIVED, "接运坡担架已送达"),
            (dike.LINKED, "三站联络线路已同步"),
        ):
            self.assertEqual(self.switches[index], name)
        self.assertEqual(self.variables[dike.LINK_COUNT], "北堤已通电站数")
        for index in dike.TURN_IDS:
            self.assertIn("转接片", self.variables[index])
        self.assertEqual(self.variables[closure.HELD], "手持时序字模")
        for index in closure.SLOTS:
            self.assertIn("校样台", self.variables[index])
        self.assertEqual(self.variables[bridge.WORK_POS], "检修试车所处轨段")
        for index in (
            story.ACCEPTED, story.CLOSED, mainline.ROUTE_DONE, mainline.SPIKES_OFF,
            sluice.STARTED, sluice.FINISHED, sluice.COPY,
            dike.STARTED, dike.FINISHED, closure.STARTED, closure.FINISHED,
            closure.LANTERN, bridge.STARTED, bridge.FINISHED, bridge.SIDING, bridge.TUBE_FOUND,
        ):
            self.assertIn(index, self.switches)

    def test_plugins_use_the_reserved_ids(self):
        bindings = (
            ("DikeFieldwork.js", "LOADED", dike.LOADED),
            ("DikeFieldwork.js", "ARRIVED", dike.ARRIVED),
            ("DikeFieldwork.js", "LINKED", dike.LINKED),
            ("DikeFieldwork.js", "LINK_COUNT", dike.LINK_COUNT),
            ("DikeFieldwork.js", "LOAD_REGION", dike.LOAD_ZONE),
            ("DikeFieldwork.js", "ARRIVAL_REGION", dike.HIGH_ZONE),
            ("NightLedger.js", "HELD", closure.HELD),
            ("NightLedger.js", "LANTERN", closure.LANTERN),
            ("NightLedger.js", "FIRST_SLOT", closure.SLOTS[0]),
            ("NightBridge.js", "SIDING", bridge.SIDING),
            ("NightBridge.js", "TUBE_FOUND", bridge.TUBE_FOUND),
            ("ArchiveSearchlights.js", "CHAPTER_FINISHED", sluice.FINISHED),
            ("ArchiveSearchlights.js", "HELD_COPY", sluice.COPY),
        )
        for filename, ident, expected in bindings:
            self.assertEqual(js_int(filename, ident), expected, f"{filename} {ident}")
        self.assertTrue(literals("ZeldaActionRPG.js", "Switches").isdisjoint(self.switches))
        self.assertTrue(literals("ZeldaActionRPG.js", "Variables").isdisjoint(self.variables))
        for filename in ("DikeFieldwork.js", "NightLedger.js", "NightBridge.js", "ArchiveSearchlights.js"):
            self.assertTrue(literals(filename, "Switches").isdisjoint(self.switches), filename)
            self.assertTrue(literals(filename, "Variables").isdisjoint(self.variables), filename)

    def test_quest_tracker_reads_the_same_chapter_slots(self):
        def ids(quest):
            return quest_ids(self.quests[quest])

        switches, variables, accept, complete = ids(11)
        self.assertEqual(accept, story.ACCEPTED)
        self.assertEqual(complete, story.CLOSED)
        self.assertEqual(switches, {
            story.ACCEPTED, story.BLED, story.OPENED, story.ROSTER, story.WHEEL, story.CORD,
            story.VERIFIED, story.CLOSED,
        })
        self.assertEqual(variables, set())

        switches, variables, accept, complete = ids(12)
        self.assertEqual((accept, complete), (sluice.STARTED, sluice.FINISHED))
        self.assertEqual(switches, set(range(sluice.STARTED, sluice.COPY + 1)))
        self.assertEqual(variables, {story.DECISION, sluice.HEARING_STEP})

        switches, variables, accept, complete = ids(13)
        self.assertEqual((accept, complete), (dike.STARTED, dike.FINISHED))
        self.assertEqual(switches, set(range(dike.STARTED, dike.SOUTH_LOG + 1)))
        self.assertEqual(variables, {story.DECISION, dike.LINK_COUNT})

        switches, variables, accept, complete = ids(14)
        self.assertEqual((accept, complete), (closure.STARTED, closure.FINISHED))
        self.assertEqual(switches, set(range(closure.STARTED, closure.ORDER_READ + 1)))
        self.assertEqual(variables, {story.DECISION, closure.HELD, *closure.SLOTS})

        switches, variables, accept, complete = ids(15)
        self.assertEqual((accept, complete), (bridge.STARTED, bridge.FINISHED))
        self.assertEqual(switches, set(range(bridge.STARTED, bridge.RULE_READ + 1)))
        self.assertEqual(variables, {story.DECISION, bridge.WORK_POS})

        switches, variables, accept, complete = ids(8)
        self.assertEqual(switches & set(self.switches), {
            story.CLOSED, mainline.ROUTE_DONE, mainline.HEARING_STARTED, mainline.SWORD_GUARD,
            mainline.LAMP_GUARD, mainline.SERVICE_BOLT, mainline.SPIKES_OFF,
        })
        self.assertEqual(variables & set(self.variables), {story.DECISION, mainline.FLOW})
        self.assertEqual({accept, complete, 46, 47, 49, 50}, {43, 52, 46, 47, 49, 50})
        for base_id in (accept, complete, 46, 47, 49, 50, mainline.FINAL_BOSS, mainline.SIDE_WALL):
            self.assertNotIn(base_id, self.switches)

    def test_later_chapters_read_the_saved_route_and_previous_ending(self):
        docket = named(self.maps["guild"], "落闸案案卷")
        public = pages_with_choice(docket, "前往王都覆核庭")
        sealed = pages_with_choice(docket, "前往王都调度转运库")
        self.assertEqual(len(public), 1)
        self.assertEqual(len(sealed), 1)
        self.assertLess(public[0][0], sealed[0][0])
        for page, route in ((public[0][1], mainline.PUBLIC), (sealed[0][1], mainline.SEALED)):
            cond = page["conditions"]
            self.assertEqual(cond["switch1Id"], mainline.FINAL_BOSS)
            self.assertEqual(cond["switch2Id"], story.CLOSED)
            self.assertTrue(cond["switch1Valid"] and cond["switch2Valid"] and cond["variableValid"])
            self.assertEqual((cond["variableId"], cond["variableValue"]), (story.DECISION, route))
        opened = {mainline.FINAL_BOSS: True, story.CLOSED: True}
        self.assertIn("前往王都覆核庭", choice_labels(active_page(
            docket, opened, {story.DECISION: mainline.PUBLIC})["list"]))
        sealed_page = active_page(docket, opened, {story.DECISION: mainline.SEALED})
        self.assertIn("前往王都调度转运库", choice_labels(sealed_page["list"]))
        self.assertNotIn("前往王都覆核庭", choice_labels(sealed_page["list"]))
        parked = active_page(docket, opened, {})
        self.assertFalse(any(cmd["code"] == 102 for cmd in parked["list"]))

        case = named(self.maps["guild"], "北堤案卷")
        for label, route in (("持勘误附页去接运坡", mainline.PUBLIC), ("带三站回条去联络亭", mainline.SEALED)):
            index, page = pages_with_choice(case, label)[0]
            cond = page["conditions"]
            self.assertEqual(cond["switch1Id"], sluice.FINISHED)
            self.assertFalse(cond["switch2Valid"])
            self.assertEqual((cond["variableId"], cond["variableValue"]), (story.DECISION, route))
            params, then, otherwise = branch_at(page["list"], next(
                i for i, cmd in enumerate(page["list"]) if cmd["code"] == 111))
            self.assertEqual(params, [1, replies.PROGRESS, 0, len(replies.PROMPTS[route]), 1])
            self.assertIn(label, choice_labels(then))
            self.assertIn("先去我左边的旧案卷处理新到的回执。", show_text(otherwise))
            self.assertFalse(command111(params, {}, {}))
            self.assertTrue(command111(params, {}, {replies.PROGRESS: len(replies.PROMPTS[route])}))
            self.assertFalse(command111(params, {}, {replies.PROGRESS: len(replies.PROMPTS[route]) - 1}))
            if route == mainline.SEALED:
                sealed_index = index
            else:
                public_index = index
        self.assertLess(public_index, sealed_index)
        old = active_page(case, {sluice.FINISHED: True}, {story.DECISION: mainline.PUBLIC})
        self.assertIn("先去我左边的旧案卷处理新到的回执。", show_text(old["list"]))
        self.assertNotIn(dike.FINISHED, (old["conditions"]["switch1Id"], old["conditions"]["switch2Id"]))

    def test_chapter_five_and_six_keep_public_only_when_the_route_survives(self):
        ward = named(self.maps["ward"], dike.WARD_FOLLOWUP)
        params, public, sealed = decision_branch(active_page(
            ward, {dike.FINISHED: True}, {story.DECISION: mainline.PUBLIC}))
        self.assertEqual(params, [1, story.DECISION, 0, mainline.PUBLIC, 0])
        self.assertIn(closure.PUBLIC_ENTRY, choice_labels(public))
        self.assertIn(closure.SEALED_ENTRY, choice_labels(sealed))
        self.assertNotIn(closure.PUBLIC_ENTRY, choice_labels(sealed))
        self.assertTrue(command111(params, {}, {story.DECISION: mainline.PUBLIC}))
        self.assertFalse(command111(params, {}, {story.DECISION: mainline.SEALED}))
        self.assertFalse(command111(params, {}, {}))
        guild = named(self.maps["guild"], closure.DOCKET)
        waiting = active_page(guild, {dike.FINISHED: True}, {story.DECISION: mainline.PUBLIC})
        self.assertIn("回北堤医棚找夜签", choice_labels(waiting["list"]))
        self.assertNotIn(closure.PUBLIC_ENTRY, choice_labels(waiting["list"]))
        self.assertEqual(waiting["conditions"]["switch1Id"], dike.FINISHED)

        duty = named(self.maps["duty"], closure.DUTY_FOLLOWUP)
        params, public, sealed = decision_branch(active_page(
            duty, {closure.FINISHED: True}, {story.DECISION: mainline.SEALED}))
        self.assertEqual(params, [1, story.DECISION, 0, mainline.PUBLIC, 0])
        self.assertIn(bridge.PUBLIC_ENTRY, choice_labels(public))
        self.assertIn(bridge.SEALED_ENTRY, choice_labels(sealed))
        self.assertFalse(command111(params, {}, {}))
        office = named(self.maps["guild"], bridge.DOCKET)
        waiting = active_page(office, {closure.FINISHED: True}, {story.DECISION: mainline.PUBLIC})
        self.assertIn("回值房找放行单", choice_labels(waiting["list"]))
        self.assertNotIn(bridge.PUBLIC_ENTRY, choice_labels(waiting["list"]))

    def test_map_notes_point_at_the_same_slots_the_plugins_read(self):
        notes = [entry["note"] for entry in self.maps["relay"]["events"] if entry and entry.get("note")]
        for _, variable, _ in self.solution:
            matched = [note for note in notes if re.search(rf"<DikeWire:\d+,{variable}>", note)]
            self.assertEqual(matched, [matched[0]] if matched else [], variable)
        self.assertEqual([variable for _, variable, _ in self.solution], list(dike.TURN_IDS))
        self.assertEqual(script_variables(self.maps["press"]), {closure.HELD, *closure.SLOTS})
        for slot in closure.SLOTS:
            self.assertTrue(any(
                entry and f"<LedgerSlot:{slot}>" in entry.get("note", "")
                for entry in self.maps["press"]["events"]))
        probes = [entry for entry in self.maps["survey"]["events"] if entry and entry["name"].startswith("勘验格")]
        self.assertTrue(probes)
        for entry in probes:
            codes = [cmd for page in entry["pages"] for cmd in page["list"]]
            if "<BridgeTube>" in entry["note"]:
                self.assertFalse(any(cmd["code"] == 123 for cmd in codes))
                self.assertTrue(any(
                    cmd["code"] == 121 and cmd["parameters"][0] == bridge.TUBE_FOUND for cmd in codes))
            else:
                self.assertTrue(any(
                    cmd["code"] == 123 and cmd["parameters"][:2] == ["A", 0] for cmd in codes))
        bridge_plugin = (PLUGINS / "NightBridge.js").read_text(encoding="utf-8")
        self.assertIn("$gameSelfSwitches.value([$gameMap.mapId(), event.eventId(), 'A'])", bridge_plugin)
        spike = named(self.maps["corridor"], "地刺")
        self.assertIn(f"<arpgSpikeOffSwitch:{mainline.SPIKES_OFF}>", spike["note"])
        record = named(self.maps["observatory"], "星象原始记录")
        gated = [page for page in record["pages"] if page["conditions"].get("switch2Valid")]
        self.assertEqual(gated[0]["conditions"]["switch2Id"], 52)
        self.assertNotIn(52, self.switches)
        payout = named(self.maps["guild"], "档案员米拉")
        self.assertTrue(any(
            cmd["code"] == 122 and cmd["parameters"][0] == 10
            for page in payout["pages"] for cmd in page["list"]))
        self.assertNotIn(10, self.variables)

    def test_load_hook_clears_only_the_legacy_guard(self):
        extract = self.results["slice-extract"]["text"]
        legacy = self.results["slice-legacy"]["text"]
        for token in ("$gameSwitches", "$gameVariables", "$gameParty", "$gameSelfSwitches"):
            self.assertNotIn(token, extract)
            self.assertNotIn(token, legacy)
        self.assertIn("restoreLegacyMovement()", extract)
        self.assertIn("_arpgGuardWasFixed === undefined", legacy)
        self.assertIn("setDirectionFix(false)", legacy)
        self.assertIn("moveSpeed() === 6", legacy)
        self.assertIn("setMoveSpeed(4)", legacy)

        stuck = self.results["stuck"]
        self.assertEqual(stuck["player"], {"x": 8, "y": 11, "directionFix": False, "moveSpeed": 4})
        self.assertEqual(stuck["gold"], 137)
        self.assertEqual(stuck["map"]["dashFrames"], 0)
        self.assertEqual(stuck["map"]["dashSteps"], 0)
        self.assertEqual(stuck["map"]["guardWasFixed"], False)
        self.assertEqual(stuck["map"]["guarding"], False)
        self.assertEqual(numbered(stuck["switches"]), {sluice.FINISHED: True})
        self.assertEqual(numbered(stuck["variables"]), {story.DECISION: mainline.PUBLIC})
        self.assertEqual(stuck["switchWrites"], [])

        dash = self.results["dash"]
        self.assertEqual(dash["player"], {"x": 3, "y": 5, "directionFix": False, "moveSpeed": 4})
        self.assertEqual(dash["map"]["dashFrames"], 0)
        self.assertEqual(dash["map"]["dashSteps"], 0)
        self.assertEqual(dash["gold"], 40)

        for name in ("forcing", "vehicle"):
            kept = self.results[name]
            self.assertTrue(kept["player"]["directionFix"], name)
            self.assertEqual(kept["map"]["guardWasFixed"], False)
            self.assertEqual(kept["map"]["dashFrames"], 0)

        postfix = self.results["postfix"]
        self.assertEqual(postfix["player"], {"x": 3, "y": 5, "directionFix": True, "moveSpeed": 6})
        self.assertEqual(postfix["map"]["dashFrames"], 4)
        self.assertEqual(postfix["map"]["dashSteps"], 1)
        self.assertTrue(postfix["map"]["guarding"])

        kept = self.results["chapter"]
        self.assertEqual(numbered(kept["switches"]), {
            sluice.FINISHED: True, dike.STARTED: False, dike.FINISHED: False, closure.FINISHED: True,
        })
        self.assertEqual(numbered(kept["variables"]), {
            story.DECISION: mainline.SEALED, replies.PROGRESS: 0, dike.LINK_COUNT: 2,
        })
        self.assertEqual(kept["selfSwitches"], {"23,8,A": True})
        self.assertEqual(kept["system"], {
            "_questHudVisible": False,
            "_trackedQuestId": 14,
            "_arpgSpellIndex": 2,
            "_arpgHideRadar": True,
            "_versionId": 54780731,
        })
        self.assertEqual(kept["gold"], 137)
        self.assertEqual(kept["player"]["x"], 8)
        self.assertEqual(kept["switchWrites"] + kept["variableWrites"] + kept["selfSwitchWrites"], [])
        self.assertEqual(self.results["no-hero"]["player"]["directionFix"], False)

    def test_legacy_appearance_changes_only_stock_hero_data(self):
        for name in ("$Heroine", "$HeroineV2", "$HeroineLong"):
            got = self.results["walk-" + name]["actor"]
            self.assertEqual(got["characterName"], "$HeroineDusk", name)
            self.assertEqual(got["characterIndex"], 0)
            self.assertEqual(got["faceName"], "People1")
            self.assertEqual(got["profile"], "自定义简介")
        self.assertEqual(self.results["walk-index"]["actor"]["characterName"], "$Heroine")
        self.assertEqual(self.results["walk-custom"]["actor"]["characterName"], "CustomHero")
        self.assertEqual(self.results["walk-other-base"]["actor"]["characterName"], "$Heroine")
        for face in ("Heroine", "HeroineLong"):
            got = self.results["face-" + face]["actor"]
            self.assertEqual((got["faceName"], got["faceIndex"]), ("HeroineDusk", 0))
        self.assertEqual(self.results["face-current"]["actor"]["faceName"], "HeroineDusk")
        self.assertEqual(self.results["face-other"]["actor"]["faceName"], "Heroine")
        self.assertEqual(self.results["face-other"]["actor"]["faceIndex"], 1)
        for index in range(3):
            self.assertEqual(self.results[f"bio-{index}"]["actor"]["profile"], "现行简介")
        self.assertEqual(self.results["profile-custom"]["actor"]["profile"], "不在旧简介列表里")

    def test_map_setup_drops_transient_plugin_state_and_keeps_switches(self):
        zelda = self.results["setup-zelda"]
        self.assertTrue(zelda["player"]["directionFix"])
        self.assertEqual(zelda["player"]["moveSpeed"], 6)
        self.assertEqual(zelda["player"]["x"], 8)
        self.assertEqual(zelda["map"]["dashFrames"], 0)
        self.assertEqual(zelda["map"]["guardWasFixed"], False)
        self.assertFalse(zelda["map"]["guarding"])
        self.assertEqual(zelda["switchWrites"], [])
        self.assertEqual(zelda["variableWrites"], [])
        self.assertEqual(zelda["selfSwitchWrites"], [])

        legacy = self.results["setup-legacy-speed"]
        self.assertFalse(legacy["player"]["directionFix"])
        self.assertEqual(legacy["player"]["moveSpeed"], 6)
        self.assertEqual(legacy["map"]["dashFrames"], 0)

        fieldwork = self.results["setup-dike"]
        self.assertIsNone(fieldwork["map"]["dikeCircuit"])
        self.assertEqual(fieldwork["switchWrites"], [])
        self.assertEqual(fieldwork["variableWrites"], [])
        searchlights = self.results["setup-archive"]
        self.assertEqual(searchlights["map"]["archiveClock"], 0)
        self.assertIsNone(searchlights["map"]["archiveSight"])
        self.assertEqual(searchlights["switchWrites"], [])
        self.assertEqual(searchlights["selfSwitchWrites"], [])

    def test_relay_recomputes_from_saved_turn_variables(self):
        solved = self.results["relay-solved"]
        self.assertEqual(solved["linkedId"], dike.LINKED)
        self.assertEqual(solved["linkCountId"], dike.LINK_COUNT)
        self.assertEqual(solved["count"], 3)
        self.assertTrue(solved["linked"])
        self.assertEqual(solved["linkCount"], 3)
        self.assertEqual(solved["turnWrites"], [])
        for _, variable, turns in self.solution:
            self.assertEqual(numbered(solved["variables"])[variable], turns)
        idle = self.results["relay-zero"]
        self.assertFalse(idle["linked"])
        self.assertLess(idle["count"], 3)
        self.assertEqual(idle["turnWrites"], [])

    def test_system_fields_survive_when_the_save_already_has_them(self):
        missing = self.results["quest-missing"]
        self.assertTrue(missing["visible"])
        self.assertIsNone(missing["tracked"])
        self.assertTrue(missing["system"]["_questHudVisible"])
        hidden = self.results["quest-hidden"]
        self.assertFalse(hidden["visible"])
        self.assertIsNone(hidden["tracked"])
        tracked = self.results["quest-tracked"]
        self.assertTrue(tracked["visible"])
        self.assertEqual(tracked["tracked"], 14)
        self.assertEqual(self.results["spell-missing"]["spellId"], 15)
        self.assertEqual(self.results["spell-zero"]["spellId"], 15)
        self.assertEqual(self.results["spell-two"]["spellId"], 17)


if __name__ == "__main__":
    unittest.main()
