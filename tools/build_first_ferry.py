"""Build Chapter Eight: the first morning ferry, after the Chapter Seven ending."""

from build_bell_mainline import PUBLIC, SEALED, add_map_info, switched, teleport, var_equals
from build_bell_story import DECISION, choices, event, load, page, reserve, save, se, switch, talk, text, when
from build_bridge_chapter import stone_room
from build_closure_chapter import set_value
from build_watch_chapter import FINISHED as WATCH_CLOSED, PUMP, STATIONS, PUMP_NAME, STATIONS_NAME

HEARING, LANDING = 27, 28
HEARING_NAME, LANDING_NAME = "北堤·晨渡公验台", "北堤·晨渡交接栈"
ACCEPTED, TIDE_NOTE, SHED_NOTE, END, TESTED_GATE = range(124, 129)
HOUR, TICKET, CRATE = range(30, 33)
PUBLIC_ENTRY, SEALED_ENTRY = "带双刻单去晨渡公验", "带递牌回执去晨渡栈"
PUBLIC_END, SEALED_END = "把实测更正贴在渡牌上", "收下两站无名确认"
QIN = ("医师秦禾", "People1", 5)
LIN = ("分水工林栎", "People2", 0)
WEST = ("西栈值守卫苔", "People2", 2)
YU = ("老闸工余舟", "People2", 4)


def note_action(flag, *lines, tile=162):
    return page([*text(*lines), switch(flag)], tile=tile)


def finish(label, lines, alternate):
    return choices((label, [se("Book2"), switch(END), *lines]), (alternate, []))


def receipt(route):
    if route == PUBLIC:
        return text("晨渡公开更正", "05:18 停渡保低棚；05:26 实测解除。",
                    "一联留渡牌，一联留低棚。两处都留错记的划痕。",
                    "南闸撤离经过由卫苔实名签见证。余舟没有回来。")
    return text("晨渡无名验收", "东站先收急箱，西站后补常箱；双点一短为本班验记。",
                "两站各留验记，原证词继续封存。",
                "卫苔接了南闸。她自己的那页证词可由她自己公开。")


def gate_trial(room):
    brace = text("模型顶杆撑住横梁。这样两只手都能空出来。")
    drop = [se("Switch1"), *text("你手一放，没撑的闸板立刻落下。"), switch(TESTED_GATE)]
    event(room, "余舟留的手闸模型", 7, 7,
          page([*text("小木闸上盖着余舟的纸条：撑竖杆的石槽若被冲掉，闸得由内侧的人一直拉住。",
                      "别猜松手会怎样。先把手柄抬起来试一次。"),
                *choices(("用顶杆试撑", brace), ("抬起再松手", drop), ("先不试", []))], tile=484))


def keeper_loss(route):
    common = [
        *talk(WEST, "水把顶杆底下的石槽冲掉了。余舟在内侧拉闸，让我贴着高墙过去。",
              "我喊他松手来追。他说我还差半步。等我过去，外头的人够不到手柄。"),
        *talk(QIN, "他们从下游把他送到医棚。卫苔，他没有撑过来。"),
        *text("卫苔把两只手放在余舟留的杯子上。她是最后一个过来的。"),
    ]
    if route == PUBLIC:
        return [*common, *talk(WEST, "我愿意签名。写清是余舟让我先走，也写清顶杆为什么撑不住。",
                               "不能把下一班的命也挂在一只手上。")]
    return [*common, *talk(WEST, "先把石槽坏了这件事报出去。我的名字和他说的话，我想自己留一晚。",
                            "等我想讲的时候，别替我把那一句写成别的。"),
            *text("秦禾把经过和人名分成两页。卫苔拿走自己的那一页。")]


def attach(pump, stations):
    for area, route, name, label, target, detail in (
        (pump, PUBLIC, "清晨待复的双刻单", PUBLIC_ENTRY, HEARING,
         "低棚挪出来的药箱要走短渡。新渡牌却只有一格，抄成了桥房漏签。"),
        (stations, SEALED, "清晨待发的双点空牌", SEALED_ENTRY, LANDING,
         "桥能通车，棚下台阶却断了。去河边的短渡，把两箱药分送接应栈。"),
    ):
        event(area, name, 8, 11,
              page(priority=0, through=True),
              page(when(var_equals(DECISION, route),
                        [*text(detail), *choices((label, [switch(ACCEPTED), *teleport(target, 9, 12, 8)]),
                                                ("先不出发", []))]), tile=162, on=WATCH_CLOSED),
              page(receipt(route), tile=162, on=END))


def return_gate(area, target):
    event(area, "返回灰橡镇公会", 9, 14,
          page(teleport(target, 9, 12, 8), trigger=1, priority=0, through=True))


def hearing(template):
    room = stone_room(template, HEARING_NAME, bgm="Town2")
    return_gate(room, PUMP)
    gate_trial(room)
    event(room, "桥房原水尺", 4, 7, note_action(
        TIDE_NOTE, "05:12 桥道已低于警线。05:18 桥道仍合格。",
        "这一联只能证明桥道能过，不证明低棚安全。"))
    event(room, "低棚留底单", 14, 7, note_action(
        SHED_NOTE, "05:18 水触红线，低棚叫停。05:26 回落，低棚销警。",
        "低棚抄的是实测时刻，不是门房补签时刻。"))
    event(room, "渡牌背面的小字", 6, 11, page(text(
        "旧牌只给桥房留一个签格。抄牌的人找不到低棚那栏，只好写作漏签。",
        "秦禾拿小碗压住昨夜那联：别用这张空牌把她的字换掉。"), tile=162))
    reasons = choices(
        ("桥房漏签", [set_value(TICKET, 1), *text("理由暂写：桥房漏签。")]),
        ("低棚触线", [set_value(TICKET, 2), *text("理由暂写：低棚触线。")]),
        ("无须停渡", [set_value(TICKET, 3), *text("理由暂写：无须停渡。")]),
        ("先不填", []))
    hours = choices(
        ("05:12", [set_value(HOUR, 1), *text("拟记解除 05:12。")]),
        ("05:18", [set_value(HOUR, 2), *text("拟记解除 05:18。")]),
        ("05:26", [set_value(HOUR, 3), *text("拟记解除 05:26。")]),
        ("先不填", []))
    event(room, "渡牌停渡栏", 6, 9, page(reasons, tile=163),
          page(receipt(PUBLIC), tile=162, on=END))
    event(room, "渡牌解除栏", 12, 9, page(hours, tile=163),
          page(receipt(PUBLIC), tile=162, on=END))
    review = when(var_equals(TICKET, 2),
        when(var_equals(HOUR, 3),
             finish(PUBLIC_END, [*talk(QIN, "把误抄的字划掉，别撕。", "昨夜林栎的妹妹先喊停。她不在这里，不代表可以替她签。"),
                                *talk(LIN, "我来还碗。她说下班前还想喝一口。", "这回我会在窗外敲两下，等她回答再进去。"),
                                 *keeper_loss(PUBLIC), *receipt(PUBLIC)], "再核对"),
             text("低棚触线写对了。解除得看低棚销警，而不是桥道先干。")),
        text("这次停渡是谁看到哪一道警线？先把停渡的原因写对。"))
    event(room, "秦禾的公验桌", 9, 5,
          page(when(switched(TIDE_NOTE),
                    when(switched(SHED_NOTE), when(switched(TESTED_GATE), review, text("先试余舟留的手闸模型。")), text("缺低棚实测。去东面木牌读留底单。")),
                    text("缺桥道实测。去西面查原水尺。")), tile=162),
          page(receipt(PUBLIC), tile=162, on=END))
    return room


def landing(template):
    room = stone_room(template, LANDING_NAME, bgm="Town2")
    return_gate(room, STATIONS)
    gate_trial(room)
    event(room, "双点木牌", 6, 11, note_action(
        TIDE_NOTE, "两点跟一短：本班。单长线：昨日退回。",
        "东站急箱先到，西站接常箱。一次只能抬一箱。"))
    event(room, "医棚发箱簿", 12, 11, note_action(
        SHED_NOTE, "急箱蓝绳，东站接后转给等药的低棚。灰箱给西站补库。",
        "短渡只有一副担架滑槽，两头签收互相锁定。发箱簿不写递手人名。"))
    for name, x, index, label in (("蓝绳急箱", 5, 8, 1), ("灰绳常箱", 8, 9, 2)):
        color = "蓝绳" if label == 1 else "灰绳"
        take = [set_value(CRATE, label), *text("背起" + color + "箱。")]
        event(room, name, x, index,
              page(when(var_equals(TICKET, label),
                        text("这个箱次序已经验过。"),
                        when(var_equals(CRATE, 0),
                             when(switched(TIDE_NOTE),
                                  when(switched(SHED_NOTE), take, text("先核对发箱簿辨箱。")),
                                  text("先认本班的交接牌。")),
                             text("一次只能带一箱。南侧有归箱台。"))), tile=484),
              page(text("本班已交接完毕。"), tile=484, on=END))
    event(room, "归箱台", 9, 11,
          page(when(var_equals(CRATE, 0), text("手上没有要归还的箱。"),
                    choices(("先把箱放回去", [set_value(CRATE, 0), *text("原箱位恢复可取。")]),
                            ("继续带着", []))), tile=163))
    east = choices(
        ("验两点一短", [set_value(CRATE, 0), set_value(TICKET, 1),
                     *text("东站收到蓝绳急箱。回执盖两点一短。",
                           "对岸有人敲两下船板。箱没开封，人也没被叫出名字。")]),
        ("验单长线", text("那张牌是昨日退回的。箱仍在你手上。")),
        ("先不交", []))
    event(room, "东站收急箱", 14, 6,
          page(when(var_equals(TICKET, 0),
                    when(var_equals(CRATE, 1), east, text("东站只等蓝绳急箱。")),
                    text("急箱已经签收。西站接常箱。")), tile=162),
          page(receipt(SEALED), tile=162, on=END))
    west = [set_value(CRATE, 0), set_value(TICKET, 2),
            *talk(WEST, "名单留在原柜。我们只对箱次和验记。"),
            *text("露珂在岸边吃完冷粥。装灰箱的船靠上来，她抬手，也敲了两下。"),
            *keeper_loss(SEALED), *receipt(SEALED)]
    event(room, "西站收常箱", 4, 5,
          page(when(var_equals(TICKET, 1),
                    when(var_equals(CRATE, 2),
                         when(switched(TESTED_GATE), finish(SEALED_END, west, "先不交"), text("先试余舟留的手闸模型。")),
                         text("急箱回执到了。西站只接灰绳常箱。")),
                    text("先等东站确认急箱。常箱退回不会丢。")), tile=162),
          page(receipt(SEALED), tile=162, on=END))
    return room


def build():
    system, infos = load("System.json"), load("MapInfos.json")
    pump, stations, template = load(f"Map{PUMP:03d}.json"), load(f"Map{STATIONS:03d}.json"), load("Map008.json")
    if (pump["displayName"], stations["displayName"]) != (PUMP_NAME, STATIONS_NAME):
        raise ValueError("The expected Chapter Seven layouts are absent.")
    if len(system["switches"]) <= WATCH_CLOSED or system["switches"][WATCH_CLOSED] != "第七章雨夜已结案":
        raise ValueError("Apply Chapter Seven first.")
    before = system["switches"][:], system["variables"][:]
    for id_, name in ((ACCEPTED, "第八章晨渡已出发"), (TIDE_NOTE, "第八章已读首份凭据"),
                      (SHED_NOTE, "第八章已读次份凭据"), (END, "第八章晨渡已结案"),
                      (TESTED_GATE, "第八章实测手闸模型")):
        reserve(system["switches"], id_, name)
    for id_, name in ((HOUR, "晨渡解除刻"), (TICKET, "晨渡更正理由或交箱进度"), (CRATE, "晨渡携带箱")):
        reserve(system["variables"], id_, name)
    for id_, label in ((HEARING, HEARING_NAME), (LANDING, LANDING_NAME)):
        add_map_info(infos, id_, label, parent_id=2)
    attach(pump, stations)
    values = {"MapInfos.json": infos, f"Map{PUMP:03d}.json": pump, f"Map{STATIONS:03d}.json": stations,
              f"Map{HEARING:03d}.json": hearing(template), f"Map{LANDING:03d}.json": landing(template)}
    changed = [name for name, value in values.items() if save(name, value)]
    if changed or before != (system["switches"], system["variables"]):
        system["versionId"] += 1
        save("System.json", system)
        changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Eight files are up to date.")


if __name__ == "__main__":
    build()
