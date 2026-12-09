"""Build the Chapter Five printing room, rubbings archive, and duty room."""

from build_bell_mainline import PUBLIC, SEALED, add_map_info, decorate, paint, room, switched, teleport, var_equals
from build_bell_story import DATA, DECISION, HERO, MIRA, choices, command, event, load, page, reserve, save, se, switch, talk, text, when
from build_north_dike import FINISHED as DIKE_CLOSED, WARD, WARD_FOLLOWUP, enable_plugin, safe_exit
from build_sluice_chapter import CEN


STARTED, FINISHED, PRINTED, LANTERN, TRACE_NORTH, TRACE_MIDDLE, TRACE_SOUTH, ORDER_READ = range(100, 108)
HELD = 21
SLOTS = tuple(range(22, 26))
PRESS, RECORDS, DUTY = 19, 20, 21
PRESS_NAME = "王都·公报校印间"
RECORDS_NAME = "王都·值房副库"
DUTY_NAME = "北堤·夜班值房"
DUTY_FOLLOWUP = "第二趟药车放行单"
DOCKET = "夜签案卷"
PRINTER = ("校印员苏絮", "People2", 1)
KEEPER = ("保管员何弦", "People2", 3)
GUILD_WARD = teleport(WARD, 9, 11, 8)
PUBLIC_ENTRY = "持公开附页去校印间"
SEALED_ENTRY = "持三站回条去值房副库"
PUBLIC_END = "把补写经过登上公报"
SEALED_END = "把补写经过交三站各存"


def set_value(id_, value):
    return command(122, id_, id_, 0, 0, value)


def entries():
    return when(
        var_equals(DECISION, PUBLIC),
        [*text("府署已收下公开附页。凭回执可进公报校印间。"),
         *choices((PUBLIC_ENTRY, teleport(PRESS, 9, 12, 8)), ("稍后出发", []))],
        [*text("三站回条准许查阅值房副库。封套仍存公会。"),
         *choices((SEALED_ENTRY, teleport(RECORDS, 9, 12, 8)), ("稍后出发", []))],
    )


def ward_and_guild(ward, guild):
    event(
        ward, WARD_FOLLOWUP, 6, 9,
        page(priority=0, through=True),
        page([
            *text("旧夹里留着高台医棚的催药半联。", "21:29，秦禾请发第二趟药车。收条编号乙六。"),
            *text("夹里只剩催签，药车的放行正联去了值房。"),
            switch(STARTED),
            *entries(),
        ], tile=243, on=DIKE_CLOSED),
    )
    event(
        guild, DOCKET, 8, 10,
        page(priority=0, through=True),
        page([
            *talk(MIRA, "秦禾留了一个装催药签的旧夹。", "到医棚左侧的矮柜，把那页翻出来。"),
            *choices(("回北堤医棚找夜签", GUILD_WARD), ("稍后再去", [])),
        ], tile=162, on=DIKE_CLOSED),
        page(entries(), tile=162, on=STARTED, also=DIKE_CLOSED),
        page([
            *text("府署公报补写勘误", "岑望于 21:30 在签发前核对栏补写「人员已清」。",
                  "夜药凭医棚请药签放行。清场实刻单列。"),
            *talk(MIRA, "公报把两栏分开了。高台留了张空药签。"),
            *choices(("回校印间看公报", teleport(PRESS, 9, 12, 8)), ("合上案卷", [])),
        ], tile=162, on=FINISHED, outcome=PUBLIC),
        page([
            *text("三站各存的补写核验", "补写人岑望。21:30 销卷，21:34 放药。",
                  "三站保管拓印，医棚凭人数、药量直接递夜签。"),
            *talk(MIRA, "三站各收一份。换班时要把核验联交到手。"),
            *choices(("回值房副库看签收", teleport(RECORDS, 9, 12, 8)), ("合上案卷", [])),
        ], tile=162, on=FINISHED, outcome=SEALED),
    )


def press_floor(template):
    workshop = room(template, PRESS_NAME, bgm="Town1")
    workshop["tilesetId"] = 3
    workshop["note"] = "<LedgerPress>"
    paint(workshop, 0, 0, 0, 18, 14, 1536)
    paint(workshop, 0, 1, 1, 17, 13, 7040)
    paint(workshop, 0, 2, 3, 16, 12, 3200)
    paint(workshop, 0, 8, 13, 10, 14, 3200)
    paint(workshop, 1, 7, 7, 11, 7, 4064)
    decorate(workshop, ((2, 3, 3, 134), (2, 15, 3, 142), (2, 6, 3, 129),
                        (2, 12, 3, 129), (2, 3, 11, 96), (2, 15, 11, 104),
                        (1, 6, 7, 4080), (1, 12, 7, 4088), (2, 9, 9, 100)))
    safe_exit(workshop)
    event(workshop, "校印员苏絮", 10, 11,
          page(talk(PRINTER, "旧公报把清场栏印在了闸令前头。",
                    "四块字模按实刻排。排好到中间试印。",
                    "手里一次拿一块。在格前按 E 放下或交换。"),
               sprite=PRINTER[1], index=PRINTER[2], fixed=False),
          page(talk(PRINTER, "那一格明明是夜里后补的，却印在了最前头。",
                    "带着校样出北门。岑望在值房里等问话。"),
               sprite=PRINTER[1], index=PRINTER[2], fixed=False, on=PRINTED))
    event(workshop, "校印室挂样", 7, 11,
          page(text("从左到右排事情发生时刻，共四格。", "在同一个字模柜按 E 可以归还手中的字模。",
                    "格里已有字模时，按 E 会和你手里的交换。"), tile=162))

    plates = (
        (3, "上岸回条字模", 4, 8, "21:27，最后一人上岸。"),
        (1, "北站钟孔字模", 4, 10, "21:12，北站钟机打孔接令。"),
        (4, "销卷补写字模", 14, 8, "21:30，补写「人员已清」。"),
        (2, "三副担架字模", 14, 10, "21:24，高台收到第三副担架。"),
    )
    for id_, name, x, y, line in plates:
        used = " || ".join(f"$gameVariables.value({slot}) === {id_}" for slot in SLOTS)
        event(
            workshop, name, x, y,
            page([
                *when(var_equals(HELD, id_), [set_value(HELD, 0), se("Book1"),
                                             *text("字模归柜。"), command(115)]),
                *when([12, used], [*text("这块字模已在校样台上。", line), command(115)]),
                *when(var_equals(HELD, 0),
                      [set_value(HELD, id_), se("Book1"), *text("取起字模。", line)],
                      text("手里还有一块字模。先放回柜里或带去校样台。")),
            ], tile=64),
            page(text(line, "字模已留在定稿的校样台。"), tile=64, on=PRINTED),
            note=f"<LedgerType:{id_}>",
        )

    for i, (x, id_) in enumerate(zip((6, 8, 10, 12), SLOTS), 1):
        event(
            workshop, f"校样格{i}", x, 6,
            page(when(
                [12, f"!$gameVariables.value({HELD}) && !$gameVariables.value({id_})"],
                text("这是空格。去两侧字模柜取一块来。"),
                [command(355, f"var plate = $gameVariables.value({HELD});"),
                 command(655, f"$gameVariables.setValue({HELD}, $gameVariables.value({id_}));"),
                 command(655, f"$gameVariables.setValue({id_}, plate);"), se("Switch1", 58)],
            ), tile=100),
            page(text("校样已定稿。字模按原位留存。"), tile=100, on=PRINTED),
            note=f"<LedgerSlot:{id_}>",
        )

    proofs = []
    for id_ in SLOTS:
        proofs.extend(when(var_equals(id_, 0), [*text("四格齐了才能试印。两侧柜子都有字模。"), command(115)]))
    for number, id_ in enumerate(SLOTS, 1):
        proofs.extend(when(
            [1, id_, 0, number, 5],
            [se("Cancel1"), *text(f"第 {number} 格的时刻排错了。按早到晚复核。", "字模还在台上，可以交换。"),
             command(115)],
        ))
    event(
        workshop, "手摇校印机", 9, 9,
        page([
            *proofs, switch(PRINTED), se("Book2", 78),
            *text("校样顺过来了。补写在最后，旧公报里却排在最前。", "纸背还有乙六销卷的印号，另一联发给了门房。"),
            *text("从北门去值房，核对高台药车的放行单。"),
        ], sprite="!Switch1", index=3),
        page(text("21:12 接令，21:24 第三副担架到高台。",
                  "21:27 最后一人上岸，21:30 岑望补写。"), sprite="!Switch1", index=3, on=PRINTED),
        page(text("府署公报补写勘误", "夜药依医棚请药签放行，清场栏另记实刻。"),
             sprite="!Switch1", index=3, on=FINISHED),
    )
    event(workshop, "值房前门", 9, 3,
          page(text("校印间的北门。先带上排过的校样。"), sprite="!Door1", index=6),
          page(teleport(DUTY, 9, 12, 8), sprite="!Door1", index=6, on=PRINTED))
    return workshop


def records_floor(template):
    records = room(template, RECORDS_NAME, bgm="Dungeon2", bgs="Night")
    records["note"] = "<LedgerRubbings>"
    paint(records, 0, 0, 0, 18, 14, 1536)
    paint(records, 0, 1, 1, 17, 13, 7040)
    paint(records, 0, 3, 3, 15, 12, 1571)
    paint(records, 0, 8, 13, 10, 14, 1571)
    paint(records, 0, 8, 4, 10, 5, 7040)
    paint(records, 0, 6, 7, 10, 7, 7040)
    paint(records, 0, 4, 5, 5, 5, 1572)
    paint(records, 0, 13, 7, 13, 8, 1572)
    paint(records, 0, 9, 10, 10, 10, 1572)
    decorate(records, ((2, 3, 3, 226), (2, 3, 9, 238), (2, 15, 11, 239),
                       (2, 15, 4, 230), (2, 11, 4, 95), (2, 11, 11, 227)))
    safe_exit(records, bgs=True)
    event(records, "保管员何弦", 5, 11,
          page(talk(KEEPER, "三站都签了，我才打开这三只柜。",
                    "取灯，从蓝石那一侧退两格，朝折痕照。",
                    "纸面有亮圈就按 E。纸留在柜上，带走拓印。"),
               sprite=KEEPER[1], index=KEEPER[2], fixed=False))
    event(records, "侧照灯", 7, 11,
          page([switch(LANTERN), se("Switch1"), *text("提起侧照灯。光沿面向照过去，书架会挡光。")],
               sprite="!Switch1", index=2),
          page(text("侧照灯随身。面向柜纸，沿蓝石那侧隔两格照。"),
               sprite="!Switch1", index=3, on=LANTERN))

    for (id_, name, x, y, direction, hint, lines) in (
        (TRACE_NORTH, "北站夹纸", 6, 5, 6, "纸的西边有折痕。从西侧隔两格照。", (
            "北站拓印。补写落在「签发前核对」一栏。",
            "末尾压着一枚乙六小签，左边少一横。",
        )),
        (TRACE_MIDDLE, "中站领印底纸", 13, 6, 8, "这张从下沿折起。从南侧隔两格照。", (
            "中站拓印。领印簿的号和左边缺横都相合。",
            "末笔反挑，和岑望签收那一页的笔样相同。",
        )),
        (TRACE_SOUTH, "南站销卷片", 8, 10, 4, "纸条从右边压住。从东侧隔两格照。", (
            "南站拓印。21:30 乙六销卷。",
            "21:34 第二趟药车放行，去北堤高台。",
        )),
    ):
        event(
            records, name, x, y,
            page(when(
                [12, "$gamePlayer.ledgerTraceTarget() === this.character(0)"],
                [switch(id_), se("Book1", 75), *text(*lines)],
                text(hint),
            ), tile=145),
            page(text(*lines), tile=145, on=id_), note=f"<LedgerTrace:{direction}>",
        )

    needs = []
    for id_, name in ((TRACE_NORTH, "北站夹纸"), (TRACE_MIDDLE, "中站领印底纸"), (TRACE_SOUTH, "南站销卷片")):
        needs.extend(when(switched(id_, False), [*text(f"还要从{name}上取一份拓印。"), command(115)]))
    event(records, "值房侧门", 13, 3,
          page([*needs, command(246, 1), *teleport(DUTY, 9, 12, 8)], sprite="!Door1", index=6))
    event(records, "三站互证匣", 15, 9,
          page(text("三站各自保管一份核验联。都盖收讫才算交割。"), tile=243),
          page(text("北站、中站、南站均已收讫。", "拓印归三站，证人和病患的姓名各归原处。"),
               tile=243, on=FINISHED))
    return records


def duty_floor(template):
    duty = room(template, DUTY_NAME, bgm="GreyoakTown")
    duty["tilesetId"] = 3
    paint(duty, 0, 0, 0, 18, 14, 1536)
    paint(duty, 0, 2, 1, 16, 13, 7040)
    paint(duty, 0, 4, 3, 14, 12, 3200)
    paint(duty, 0, 8, 13, 10, 14, 3200)
    for x, tile in ((8, 4080), (9, 4064), (10, 4088)):
        paint(duty, 1, x, 9, x, 14, tile)
    decorate(duty, ((2, 4, 4, 134), (2, 14, 4, 142), (2, 4, 11, 96), (2, 14, 11, 104),
                    (2, 8, 4, 129), (2, 10, 4, 129), (1, 8, 8, 4098), (1, 9, 8, 4084), (1, 10, 8, 4100)))
    safe_exit(duty)
    event(duty, "夜班封卷条", 6, 7,
          page(text("急令未销卷，门房只收催签，不放次车。", "货签改记载人，押运和值守须留候会勘。"),
               tile=162))
    event(duty, "高台补药签", 12, 7,
          page([switch(ORDER_READ), se("Book1"), *text(
              "21:29，高台催发第二趟药。三人需加药。",
              "门房附记。见乙六销卷，21:34 次车放行。",
          )], tile=163))

    interview = [
        *when(
            var_equals(DECISION, PUBLIC),
            talk(HERO, "你在覆核庭认过那一笔。校样上还有乙六销卷。", "拿着这张纸，门房后来放了什么？"),
            talk(HERO, "三站原纸都压着乙六，反挑那一笔是你的。", "南站写着销卷。你用哪句话销的？"),
        ),
        *talk(CEN, "「人员已清」。落在原令的签发前核对栏。", "那行是我在 21:30 添的。"),
        *talk(CEN, "秦禾把人带上了高台。药还差第二趟。", "按夜规，改货签就要留人等会勘。",
              "门房看见销卷，才肯把药车往高台放。"),
        *talk(HERO, "药车过了。原令看着像是先清场，再发令。", "这两件事得分别写清。"),
        *talk(CEN, "那晚我也想让提前落闸这件事过去。", "越急，越觉得把格填满就算交代。"),
        *talk(CEN, "第二趟药我找秦禾核过。实发三份。", "补写的人这里，写我的名字。"),
    ]
    event(
        duty, "前任调度岑望", 9, 6,
        page([
            *talk(CEN, "我把见过的那张药签压在右桌。你先读。"),
        ], sprite=CEN[1], index=CEN[2], fixed=False),
        page([
            *interview,
            *when(
                var_equals(DECISION, PUBLIC),
                choices((PUBLIC_END, [
                    se("Book2", 76), switch(FINISHED),
                    *text("第五章　夜签空栏", "补记的落款、接令时刻和放药时刻刊入公报。",
                          "门房换用单独的夜药签，撤离栏留给实报。"),
                ]), ("先看看值房记录", [])),
                choices((SEALED_END, [
                    se("Book2", 76), switch(FINISHED),
                    *text("第五章　夜签空栏", "三站各存签押拓印与放行实刻。",
                          "夜药签由医棚递交，只列人数和实际药量。"),
                ]), ("先看看值房记录", [])),
            ),
        ], sprite=CEN[1], index=CEN[2], fixed=False, on=ORDER_READ),
        page(talk(CEN, "清场栏留着。最后一人几时上岸，就写几时。", "夜药签去医棚盖章，门房照单放车。"),
             sprite=CEN[1], index=CEN[2], fixed=False, on=FINISHED, outcome=PUBLIC),
        page(talk(CEN, "北站的拓印到了。中站、南站也分别签收了。",
                  "新的药签留人数和药量。三站各自核一遍。"),
             sprite=CEN[1], index=CEN[2], fixed=False, on=FINISHED, outcome=SEALED),
    )
    return duty


def build():
    template = load("Map008.json")
    system, infos = load("System.json"), load("MapInfos.json")
    guild, ward = load("Map002.json"), load(f"Map{WARD:03}.json")
    before = (system["switches"][:], system["variables"][:])
    for id_, label in (
        (STARTED, "第五章夜签已接取"), (FINISHED, "第五章夜签已结案"), (PRINTED, "夜签时序校样已印"),
        (LANTERN, "夜签侧照灯已领取"), (TRACE_NORTH, "北站签栏拓印已取"), (TRACE_MIDDLE, "中站笔样拓印已取"),
        (TRACE_SOUTH, "南站销卷拓印已取"), (ORDER_READ, "高台补药签已核对"),
    ):
        reserve(system["switches"], id_, label)
    reserve(system["variables"], HELD, "手持时序字模")
    for number, id_ in enumerate(SLOTS, 1):
        reserve(system["variables"], id_, f"校样台时序格{number}")
    for id_, name in ((PRESS, PRESS_NAME), (RECORDS, RECORDS_NAME), (DUTY, DUTY_NAME)):
        add_map_info(infos, id_, name, parent_id=2)
    ward_and_guild(ward, guild)
    duty = duty_floor(template)
    duty_file = f"Map{DUTY:03}.json"
    if (DATA / duty_file).is_file():
        followup = next((e for e in load(duty_file)["events"] if e and e["name"] == DUTY_FOLLOWUP), None)
        if followup:
            event(duty, DUTY_FOLLOWUP, followup["x"], followup["y"], *followup["pages"], note=followup["note"])
    files = {
        "Map002.json": guild, "MapInfos.json": infos, f"Map{WARD:03}.json": ward,
        f"Map{PRESS:03}.json": press_floor(template), f"Map{RECORDS:03}.json": records_floor(template),
        duty_file: duty,
    }
    changed = ["plugins.js"] if enable_plugin("NightLedger", "夜签空栏的校样与侧照调查") else []
    changed.extend(name for name, value in files.items() if save(name, value))
    if changed or before != (system["switches"], system["variables"]):
        system["versionId"] += 1
        save("System.json", system)
        changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Five files are up to date.")


if __name__ == "__main__":
    build()
