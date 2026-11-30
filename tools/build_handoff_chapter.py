"""Build the first post-Night Ledger operation on a separate editable MV copy."""

import argparse
import json
from pathlib import Path

from build_bell_mainline import PUBLIC, SEALED, paint, room, switched, teleport, var_equals
from build_bell_story import DECISION, MIRA, choices, command, event, page, reserve, se, switch, talk, text, when


CLOSED_FIVE = 101
STARTED, FINISHED, NORTH, MID, SOUTH = range(108, 113)
STEP = 26
BALLOTS = (27, 28, 29)
SITES = (NORTH, MID, SOUTH)
YARD, DEPOT = 22, 23
YARD_NAME, DEPOT_NAME = "北堤·换班试场", "北堤·分签驿"
NAME = "天亮前的交接"
DOCKET = "夜签案卷"
CONTINUE = "查看北堤换班"
BOARD = "换班次序板"
BELL = "换班铜铃"
COUNTS = "三站核配台"
ARCHIVE = "本班交割记"
PUBLIC_ENTRY, SEALED_ENTRY = "拿值班牌去试场", "持空回条去分签驿"
PUBLIC_END, SEALED_END = "挂出本班交接牌", "交割三份无名回条"
WAIT = "稍后再去"
MARKER = "<NorthDikeHandoff>"
PAD_NAMES = ("验签蓝砖", "放车青砖", "回报白砖")
PAD_TEXT = (
    ("验签。医棚盖好第二趟的请药签。", "医棚印已核，再去东边的放车青砖。"),
    ("放车。门房照请药签放行。", "接下来去北边的回报白砖。"),
    ("回报。高台收了药，撤离栏仍空着。", "去北墙摇铃，让下一班来签收。"),
)
STATION_NAMES = ("北站回条", "中站回条", "南站回条")
CLUES = (
    "北站回条：中站比南站领得多。",
    "中站回条：北站和中站正好差一包。",
    "南站回条：领三包的不是北站。",
)
ANSWER = (2, 3, 1)
NUMBERS = ("一包", "两包", "三包")
YU = ("堤工余舟", "People2", 4)
QIN = ("医师秦禾", "People1", 5)


def value(variable, n):
    return command(122, variable, variable, 0, 0, n)


def cancel_choice():
    return ("先不改", [])


def require(condition, *lines):
    return when(condition, [*text(*lines), command(115)])


def route_actions(public, sealed):
    # MV event page variable conditions are >=; use exact branches here.
    return when(var_equals(DECISION, PUBLIC), public,
                when(var_equals(DECISION, SEALED), sealed,
                     text("这份案卷没有登记上一章的结案方式。")))


def scene(template, name, bgm):
    result = room(template, name, bgm=bgm)
    result["note"] = MARKER
    paint(result, 0, 0, 0, 18, 14, 1536)
    paint(result, 0, 1, 1, 17, 13, 7040)
    paint(result, 0, 2, 3, 16, 12, 1571)
    paint(result, 0, 8, 13, 10, 14, 1571)
    event(result, "返回灰橡镇公会", 9, 14,
          page(teleport(2, 7, 11, 8), trigger=1, priority=0, through=True))
    return result


def guild_event(guild):
    public_retry = teleport(YARD, 9, 12, 8)
    sealed_retry = teleport(DEPOT, 9, 12, 8)
    entry = route_actions(
        [*talk(MIRA, "门房用了新夜签，第一次换班得有人从头走一遍。"),
         *choices((PUBLIC_ENTRY, [switch(STARTED), *public_retry]), (WAIT, []))],
        [*talk(MIRA, "三站第一次用无名回条领夜药。总数对了，分给谁还没对上。"),
         *choices((SEALED_ENTRY, [switch(STARTED), *sealed_retry]), (WAIT, []))],
    )
    result = route_actions(
        [*text("北堤公开交接牌", "医棚验签、门房放车、高台收药。三栏分记。"),
         *choices(("重读试场交接牌", public_retry), ("合上案卷", []))],
        [*text("北堤三站无名交割", "北站两包、中站三包、南站一包。", "回条只记包数，不列病患姓名。"),
         *choices(("重查分签驿回条", sealed_retry), ("合上案卷", []))],
    )
    docket, = (entry_ for entry_ in guild["events"] if entry_ and entry_["name"] == DOCKET)
    for page_ in docket["pages"][-2:]:
        flags = page_["conditions"]
        if not flags["switch1Valid"] or flags["switch1Id"] != CLOSED_FIVE:
            raise ValueError("Unexpected v4.8 outcome page")
        commands = page_["list"]
        start, = (i for i, cmd in enumerate(commands) if cmd["code"] == 102 and cmd["indent"] == 0)
        labels = commands[start]["parameters"][0]
        end, = (i for i in range(start + 1, len(commands))
                if commands[i]["code"] == 404 and commands[i]["indent"] == 0)
        if labels[-1] == CONTINUE:
            # Replace exactly this builder's final branch, not the existing v4.8 choices.
            old, = (i for i in range(start + 1, end) if commands[i] == command(402, len(labels)-1, CONTINUE))
            if commands[old+1] != command(108, MARKER, indent=1):
                raise ValueError("Existing continuation choice is not owned by this builder")
            del commands[old:end]
            end = old
            labels.pop()
        if len(labels) != 2 or labels[-1] != "合上案卷":
            raise ValueError("Unexpected choices in the v4.8 outcome page")
        branch = [command(108, MARKER), *when(switched(FINISHED), result, entry)]
        labels.append(CONTINUE)
        commands[end:end] = [command(402, len(labels)-1, CONTINUE),
                             *[{**cmd, "indent": cmd["indent"] + 1} for cmd in branch],
                             command(0, indent=1)]


def yard(template):
    m = scene(template, YARD_NAME, "GreyoakTown")
    event(m, BOARD, 9, 10,
          page(talk(YU, "按蓝、青、白的顺序踩三块砖，不用按 E。",
                    "走错只记录漏了哪一站，踏过的正确步骤保留。",
                    "走齐三站再去北墙摇铃。"), tile=145))
    for i, (name, lines, (x, y), tile) in enumerate(zip(
            PAD_NAMES, PAD_TEXT, ((6, 10), (12, 8), (9, 5)), (1568, 1572, 1543))):
        paint(m, 0, x, y, x, y, tile)
        event(m, name, x, y,
              page(when(var_equals(STEP, i), [value(STEP, i + 1), se("Switch1"), *text(*lines)],
                        text(f"{name}还不能走。先踏：{PAD_NAMES[i - 1]}。") if i else []),
                   trigger=1, priority=0, through=True),
              page(priority=0, through=True, variable_id=STEP, outcome=i + 1))
    event(m, BELL, 9, 3,
          page(text("铃绳挂着。验签、放车、回报都要走过。"), sprite="!Switch1", index=2),
          page([
              *require([1, STEP, 0, 3, 5], "交接步数不合，不能签收。"),
              *talk(YU, "这次门房没往撤离栏写「已清」。", "下一班看的是我们刚刚走过的三步。"),
              *choices((PUBLIC_END, [switch(FINISHED), se("Book2"),
                                     *text("天亮前的交接", "公开交接牌挂上北墙，下一班逐栏接手。")]),
                       ("先不摇铃", [])),
          ], sprite="!Switch1", index=2, on=STARTED, outcome=3, variable_id=STEP),
          page(text("北堤公开交接牌", "验签、放车、回报各占一栏。"),
               sprite="!Switch1", index=3, on=FINISHED))
    return m


def depot(template):
    m = scene(template, DEPOT_NAME, "Dungeon1")
    event(m, "无名回条样张", 9, 10,
          page(talk(QIN, "只有六包。三站分别领一、二、三包。",
                    "先读三份回条，再按回条选包数。选错可以改。",
                    "医棚留自己的名单，驿站不抄。"), tile=145))
    for label, line, flag, ballot, (x, y) in zip(
            STATION_NAMES, CLUES, SITES, BALLOTS, ((5, 8), (9, 6), (13, 8))):
        choose = choices(*[(option, [value(ballot, n), se("Book1"),
                                   *text(f"{label}暂记：{option}。")])
                           for n, option in enumerate(NUMBERS, 1)], cancel_choice())
        event(m, label, x, y,
              page([switch(flag), *text(line, rf"本站草稿：\V[{ballot}] 包（0 为未填）。"), *choose], tile=145),
              page(text(line, "该站已签收，不再改动交割联。"), tile=145, on=FINISHED))
    checks = [require(switched(flag, False), f"还有一张没读：{label}。") for flag, label in zip(SITES, STATION_NAMES)]
    checks += [require([1, ballot, 0, 0, 0], f"{label}还没填包数。") for ballot, label in zip(BALLOTS, STATION_NAMES)]
    checks += [require([1, ballot, 0, n, 5], "三站的包数和回条对不上。", "原来的选择都保留，回各站修改即可。")
               for ballot, n in zip(BALLOTS, ANSWER)]
    event(m, COUNTS, 9, 3,
          page([
              *[command_ for check in checks for command_ in check],
              *talk(QIN, "北站两包，中站三包，南站一包。六包齐。", "三张交割联都没有名字。"),
              *choices((SEALED_END, [switch(FINISHED), se("Book2"),
                                      *text("天亮前的交接", "三站各留一联，只签各自收到的包数。")]),
                       ("先留作草稿", [])),
          ], tile=243),
          page(text("北堤三站无名交割", "北站两包、中站三包、南站一包。"),
               tile=243, on=FINISHED))
    event(m, ARCHIVE, 13, 4,
          page(text("正式交割后，才在这里留本班记载。"), tile=162),
          page(text("三站都签收了。各存自己的联，姓名留在医棚。"), tile=162, on=FINISHED))
    return m


def read_data(data, name):
    return json.loads((data / name).read_text(encoding="utf-8-sig"))


def stage(project):
    if not (project / "Game.rpgproject").is_file():
        raise ValueError("Use a separate editable RPG Maker MV copy with Game.rpgproject")
    data = project / "data"
    system, infos, guild, template = (read_data(data, name) for name in
                                    ("System.json", "MapInfos.json", "Map002.json", "Map017.json"))
    if (len(system["switches"]) <= CLOSED_FIVE or system["switches"][CLOSED_FIVE] != "第五章夜签已结案"
            or not any(e and e["name"] == "夜签案卷" for e in guild["events"])
            or not (data / "Map021.json").is_file() or template["displayName"] != "北堤·三站联络亭"):
        raise ValueError("Expected an integrated v4.8 base; run build_closure_chapter.py on the copy first")
    for id_, label in ((STARTED, "第六章北堤交接已接取"), (FINISHED, "第六章北堤交接完成"),
                       (NORTH, "交接北站回条已读"), (MID, "交接中站回条已读"), (SOUTH, "交接南站回条已读")):
        reserve(system["switches"], id_, label)
    for id_, label in zip((STEP, *BALLOTS), ("公开交接步数", "北站拟领包数", "中站拟领包数", "南站拟领包数")):
        reserve(system["variables"], id_, label)
    for id_, name in ((YARD, YARD_NAME), (DEPOT, DEPOT_NAME)):
        filename = f"Map{id_:03d}.json"
        present = (data / filename).exists()
        if present and read_data(data, filename).get("note") != MARKER:
            raise ValueError(f"{filename} already belongs to another map")
        infos.extend([None] * max(0, id_ + 1 - len(infos)))
        if infos[id_]:
            if not present or infos[id_]["name"] != name:
                raise ValueError(f"Map list entry {id_} already belongs to another map")
        else:
            infos[id_] = {"id": id_, "expanded": False, "name": name,
                          "order": max((m["order"] for m in infos if m), default=0) + 1,
                          "parentId": 2, "scrollX": 456, "scrollY": 360}
    guild_event(guild)
    files = {f"Map{YARD:03d}.json": yard(template), f"Map{DEPOT:03d}.json": depot(template),
             "MapInfos.json": infos, "Map002.json": guild}
    changed = {name: new for name, new in files.items()
               if not (data / name).exists() or read_data(data, name) != new}
    if changed or read_data(data, "System.json") != system:
        system["versionId"] += 1
        changed["System.json"] = system
    return data, changed


def build(project, *, apply=False):
    data, changed = stage(project)
    if apply:
        for name, content in changed.items():
            destination = data / name
            temporary = destination.with_suffix(".handoff.tmp")
            with temporary.open("x", encoding="utf-8") as file:
                json.dump(content, file, ensure_ascii=False, separators=(",", ":"))
            temporary.replace(destination)
    return list(changed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path, help="Path to a separate editable game copy")
    parser.add_argument("--apply", action="store_true", help="Write the new map and event data to that copy")
    args = parser.parse_args()
    result = build(args.project, apply=args.apply)
    print(("Updated: " if args.apply else "Dry run; would update: ") + (", ".join(result) or "nothing"))
