"""Build Chapter Nine: the next shift's second handle, after the morning ferry."""

from build_bell_mainline import PUBLIC, SEALED, add_map_info, switched, teleport, var_equals
from build_bell_story import DECISION, LUOKE, choices, event, load, page, reserve, save, se, switch, talk, text, when
from build_bridge_chapter import stone_room
from build_closure_chapter import set_value
from build_first_ferry import END as FERRY_CLOSED, HEARING, HEARING_NAME, LANDING, LANDING_NAME


REVIEW, CABINET = 29, 30
REVIEW_NAME, CABINET_NAME = "北堤·交班复验棚", "北堤·交班暗柜"
STARTED, READ_SIGN, READ_NOTE, READ_REACH, END = range(129, 134)
MEASURE, FAULT, METHOD = range(33, 36)
PUBLIC_ENTRY, SEALED_ENTRY = "带署名页去复验棚", "带技术页去暗柜"
PUBLIC_END, SEALED_END = "把第二手柄贴上交班牌", "把技术页挂上二号钩"
QIN = ("医师秦禾", "People1", 5)
LIN = ("分水工林栎", "People2", 0)
WEST = ("西栈值守卫苔", "People2", 2)
LU = ("西端值守露珂", LUOKE[1], LUOKE[2])


def note_action(flag, *lines, tile=162):
    return page([*text(*lines), switch(flag)], tile=tile)


def finish(label, lines, alternate):
    return choices((label, [se("Book2"), switch(END), *lines]), (alternate, []))


def receipt(route):
    if route == PUBLIC:
        return text("交班第二手柄",
                    "07:02 外侧差半臂。石槽被冲，不把人留在闸内。",
                    "交班牌写第二手柄。卫苔的名字仍在她签过的那页上。",
                    "余舟没有从南闸外侧过来。")
    return text("交班技术页",
                "05:48 落闸。石槽冲毁。外侧差半臂。人名不在此页。",
                "二号钩挂技术页。卫苔的那页仍在她手里。",
                "余舟没有从南闸外侧过来。")


def return_gate(area, target):
    event(area, "返回灰橡镇公会", 9, 14,
          page(teleport(target, 9, 12, 8), trigger=1, priority=0, through=True))


def cup(room):
    event(room, "原桌角的杯子", 8, 5, page(text(
        "杯还在原桌角。底下仍是那句：给最后一个过桥的人。",
        "人已经过去了。纸条不改。"), tile=162))


def attach(hearing, landing):
    for area, route, name, label, target, detail in (
        (hearing, PUBLIC, "交班待贴的第二手柄单", PUBLIC_ENTRY, REVIEW,
         "06:40 下一班到岗。南闸手柄还在内侧。把卫苔签过的那页拿去复验。"),
        (landing, SEALED, "交班待挂的技术页", SEALED_ENTRY, CABINET,
         "石槽失效要报。人名和最后那句不进公报。去暗柜，只挂技术页。"),
    ):
        event(area, name, 8, 11,
              page(priority=0, through=True),
              page(when(var_equals(DECISION, route),
                        [*text(detail), *choices((label, [switch(STARTED), *teleport(target, 9, 12, 8)]),
                                                ("先不出发", []))]), tile=162, on=FERRY_CLOSED),
              page(receipt(route), tile=162, on=END))


def public_room(template):
    room = stone_room(template, REVIEW_NAME, bgm="Town2")
    return_gate(room, HEARING)
    cup(room)
    event(room, "卫苔署名页", 4, 7, note_action(
        READ_SIGN, "06:10 卫苔签。余舟让她先走。",
        "石槽被水冲掉，内侧一松手，闸就落。"))
    event(room, "下游收条", 14, 7, note_action(
        READ_NOTE, "05:51 下游送到医棚。人没有从南闸外侧过来。",
        "杯子还在值房。这一条不写他过闸。"))

    def measured(value, line):
        return [set_value(MEASURE, value), switch(READ_REACH), *text(line)]

    event(room, "外侧够手尺", 6, 9, page(choices(
        ("够得到手柄", measured(1, "拟记：够得到手柄。")),
        ("差半臂", measured(2, "拟记：差半臂。")),
        ("差一整步", measured(3, "拟记：差一整步。")),
        ("先不量", [])), tile=163),
          page(receipt(PUBLIC), tile=162, on=END))
    event(room, "交班牌失效栏", 6, 11, page(choices(
        ("有人没跟上", [set_value(FAULT, 1), *text("失效项暂写：有人没跟上。")]),
        ("石槽被冲", [set_value(FAULT, 2), *text("失效项暂写：石槽被冲。")]),
        ("顶杆太短", [set_value(FAULT, 3), *text("失效项暂写：顶杆太短。")]),
        ("先不填", [])), tile=163),
          page(receipt(PUBLIC), tile=162, on=END))
    event(room, "交班牌办法栏", 12, 9, page(choices(
        ("内侧再留一人", [set_value(METHOD, 1), *text("办法暂写：内侧再留一人。")]),
        ("外侧加第二手柄", [set_value(METHOD, 2), *text("办法暂写：外侧加第二手柄。")]),
        ("把顶杆加长", [set_value(METHOD, 3), *text("办法暂写：把顶杆加长。")]),
        ("先不填", [])), tile=163),
          page(receipt(PUBLIC), tile=162, on=END))
    close = [
        *text("卫苔把两只手从杯上拿开，按在交班牌上。"),
        *talk(QIN, "第二手柄写在牌上。闸内不再留人。"),
        *talk(WEST, "我的名字已经在上面。", "下一班看的是第二只手柄，不是再找一个肯留下的人。"),
        *talk(LIN, "碗我带来了。她还在低棚，没换班。", "窗上敲了两下。我在外面等她应。不过去替她答。"),
        *receipt(PUBLIC),
    ]
    review = when(
        var_equals(MEASURE, 2),
        when(var_equals(FAULT, 2),
             when(var_equals(METHOD, 2),
                  finish(PUBLIC_END, close, "再核对"),
                  text("下一班要的是外侧第二只手柄。先改办法栏。")),
             text("停的是石槽，不是人慢，也不是杆短。先改失效项。")),
        text("外侧差的是半臂。先把够手尺改对。"))
    event(room, "秦禾的交班桌", 9, 5,
          page(when(switched(READ_SIGN),
                    when(switched(READ_NOTE),
                         when(switched(READ_REACH), review, text("先去南墙量外侧够手。")),
                         text("缺下游收条。去东面读医棚留下的那条。")),
                    text("缺卫苔署名页。去西面读她签过的那页。")), tile=162),
          page(receipt(PUBLIC), tile=162, on=END))
    event(room, "分水工林栎", 4, 10,
          page(talk(LIN, "她还在低棚。我在这等。"), sprite=LIN[1], index=LIN[2], fixed=False),
          page(talk(LIN, "窗上敲了两下。我在外面等她应。不过去替她答。"),
               sprite=LIN[1], index=LIN[2], fixed=False, on=END))
    event(room, "西栈值守卫苔", 14, 10,
          page(talk(WEST, "先读西边那页。我签过了，别替我再签一次。"),
               sprite=WEST[1], index=WEST[2], fixed=False),
          page(talk(WEST, "我的名字已经在上面。", "下一班看的是第二只手柄，不是再找一个肯留下的人。"),
               sprite=WEST[1], index=WEST[2], fixed=False, on=END))
    return room


def sealed_room(template):
    room = stone_room(template, CABINET_NAME, bgm="Town2")
    return_gate(room, LANDING)
    cup(room)
    event(room, "南墙技术页", 4, 7, note_action(
        READ_SIGN, "05:48 南闸落。顶杆下的石槽被冲掉。外侧差半臂。",
        "人名不在此页。"))
    event(room, "三钩木牌", 14, 7, note_action(
        READ_NOTE, "一号夹人名页，不挂公示。二号挂技术页。三号是空杯签。",
        "杯子留值房，不随纸走。"))
    event(room, "页边够手复记", 12, 7, note_action(
        READ_REACH, "页边只抄：差半臂。",
        "不抄姓名，也不抄余舟最后那句。"))

    def sheet(name, x, y, kind, label):
        take = [set_value(MEASURE, kind), *text("取走" + label + "。")]
        held = "技术页在二号钩上。" if kind == 2 else "这一页留在原夹。交班钩不收它。"
        event(room, name, x, y,
              page(when(var_equals(FAULT, 2), text(held),
                        when(var_equals(MEASURE, 0),
                             when(switched(READ_SIGN),
                                  when(switched(READ_NOTE),
                                       when(switched(READ_REACH), take, text("先读页边的够手复记。")),
                                       text("先看三钩木牌。")),
                                  text("先读南墙的技术页。")),
                             text("一次只能取一页。西侧有归页夹。"))), tile=484),
              page(text("本班已交接完毕。"), tile=484, on=END))

    sheet("人名页", 5, 10, 1, "人名页")
    sheet("技术页抄件", 8, 10, 2, "技术页")
    sheet("空杯签", 11, 10, 3, "空杯签")
    event(room, "归页夹", 6, 11,
          page(when(var_equals(MEASURE, 0), text("手上没有要归还的页。"),
                    choices(("先把页放回去", [set_value(MEASURE, 0), *text("原夹恢复可取。")]),
                            ("继续带着", []))), tile=163),
          page(text("本班已交接完毕。"), tile=163, on=END))
    close = [
        set_value(MEASURE, 0), set_value(FAULT, 2),
        *text("卫苔把两只手从杯上拿开，把她那页按回原夹。"),
        *talk(QIN, "技术页上钩。人名那页不在我这边。"),
        *talk(WEST, "石槽坏了，这一页给他们。", "我的名字和他那句，还在我这页上。"),
        *talk(LU, "我哥教我进门先敲两下。这一班我用这个记号接页。", "页上没有姓名。封套还是封的。"),
        *receipt(SEALED),
    ]
    event(room, "二号交班钩", 9, 6,
          page(when(switched(READ_SIGN),
                    when(switched(READ_NOTE),
                         when(switched(READ_REACH),
                              when(var_equals(MEASURE, 2),
                                   finish(SEALED_END, close, "先不挂"),
                                   text("二号钩只收技术页。页还在你手上。")),
                              text("先读页边的够手复记。")),
                         text("先看三钩木牌。")),
                    text("先读南墙的技术页。")), tile=162),
          page(receipt(SEALED), tile=162, on=END))
    for name, x in (("一号钩", 4), ("三号钩", 14)):
        event(room, name, x, 6,
              page(when(var_equals(MEASURE, 0), text("手上没有页。"),
                        text("这一钩不收交班页。页还在你手上。")), tile=162),
              page(receipt(SEALED), tile=162, on=END))
    event(room, "西栈值守卫苔", 14, 10,
          page(talk(WEST, "人名那页在我手里。钩上不要它。"),
               sprite=WEST[1], index=WEST[2], fixed=False),
          page(talk(WEST, "石槽坏了，这一页给他们。", "我的名字和他那句，还在我这页上。"),
               sprite=WEST[1], index=WEST[2], fixed=False, on=END))
    event(room, "西端值守露珂", 4, 11,
          page(talk(LU, "我来接页。先看钩，别看姓名。"),
               sprite=LU[1], index=LU[2], fixed=False),
          page(talk(LU, "我哥教我进门先敲两下。这一班我用这个记号接页。", "页上没有姓名。封套还是封的。"),
               sprite=LU[1], index=LU[2], fixed=False, on=END))
    return room


def build():
    system, infos = load("System.json"), load("MapInfos.json")
    hearing = load(f"Map{HEARING:03d}.json")
    landing = load(f"Map{LANDING:03d}.json")
    template = load("Map008.json")
    if (hearing["displayName"], landing["displayName"]) != (HEARING_NAME, LANDING_NAME):
        raise ValueError("The expected Chapter Eight layouts are absent.")
    if len(system["switches"]) <= FERRY_CLOSED or system["switches"][FERRY_CLOSED] != "第八章晨渡已结案":
        raise ValueError("Apply Chapter Eight first.")
    before = system["switches"][:], system["variables"][:]
    for id_, name in ((STARTED, "第九章交班已出发"), (READ_SIGN, "第九章已读首份凭据"),
                      (READ_NOTE, "第九章已读次份凭据"), (READ_REACH, "第九章已复核够手"),
                      (END, "第九章交班已结案")):
        reserve(system["switches"], id_, name)
    for id_, name in ((MEASURE, "交班够手或所取页"), (FAULT, "交班失效项或挂钩"), (METHOD, "交班办法")):
        reserve(system["variables"], id_, name)
    for id_, label in ((REVIEW, REVIEW_NAME), (CABINET, CABINET_NAME)):
        add_map_info(infos, id_, label, parent_id=2)
    attach(hearing, landing)
    values = {"MapInfos.json": infos, f"Map{HEARING:03d}.json": hearing, f"Map{LANDING:03d}.json": landing,
              f"Map{REVIEW:03d}.json": public_room(template), f"Map{CABINET:03d}.json": sealed_room(template)}
    changed = [name for name, value in values.items() if save(name, value)]
    if changed or before != (system["switches"], system["variables"]):
        system["versionId"] += 1
        save("System.json", system)
        changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Nine files are up to date.")


if __name__ == "__main__":
    build()
