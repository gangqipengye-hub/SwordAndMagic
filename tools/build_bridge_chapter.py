"""Build Chapter Six's rail trial, three-station survey, and night rules hearing."""

from build_bell_mainline import PUBLIC, SEALED, add_map_info, decorate, paint, room, switched, teleport, var_equals
from build_bell_story import DECISION, HERO, MIRA, choices, command, event, load, page, reserve, save, se, switch, talk, text, when
from build_closure_chapter import DUTY, DUTY_FOLLOWUP, FINISHED as NIGHT_CLOSED, set_value
from build_north_dike import enable_plugin, safe_exit


STARTED, FINISHED, SIDING, LEDGER_REFUSAL, CARD_MODE, TRIAL_DONE, NORTH, MIDDLE, SOUTH, TUBE_FOUND, RULE_READ = range(108, 119)
WORK_POS = 26
TRIAL, SURVEY, OFFICE = 22, 23, 24
TRIAL_NAME = "北堤·试车桥"
SURVEY_NAME = "北堤·桥底测档间"
OFFICE_NAME = "北堤·桥运值房"
DOCKET = "桥运夜规案卷"
PUBLIC_ENTRY = "持公报勘误去试车桥"
SEALED_ENTRY = "持三站存档去桥底测档"
PUBLIC_END = "把桥牌试行写入公报"
SEALED_END = "让三站会签通行条"
GUARD = ("桥房值守卫苔", "People2", 2)
SHEN = ("桥运官沈栖", "People3", 6)
COLUMNS, ROWS = "甲乙丙丁", "一二三四"


def entries():
    return when(
        var_equals(DECISION, PUBLIC),
        [*text("府署凭公报勘误准了实车试行。桥房备了两辆空车。"),
         *choices((PUBLIC_ENTRY, teleport(TRIAL, 9, 12, 8)), ("稍后出发", []))],
        [*text("三站存档准许勘查旧桥底。各站都留过一份测记。"),
         *choices((SEALED_ENTRY, teleport(SURVEY, 9, 12, 8)), ("稍后出发", []))],
    )


def attach_case(duty, guild):
    event(
        duty, DUTY_FOLLOWUP, 12, 9,
        page(priority=0, through=True),
        page([
            *text("21:34，第二趟药车过北汛桥。核乙六已销。",
                  "准行栏引「单桥临规」第七款。正本归桥运署。"),
            *text("药签已经另立，桥房的放行夹还压着这条旧规。"),
            switch(STARTED), *entries(),
        ], tile=162, on=NIGHT_CLOSED),
    )
    event(
        guild, DOCKET, 10, 10,
        page(priority=0, through=True),
        page([
            *talk(MIRA, "第二趟药车的放行单还在夜班值房。", "去右桌下方看看，它引了哪条桥规。"),
            *choices(("回值房找放行单", teleport(DUTY, 9, 11, 8)), ("稍后再去", [])),
        ], tile=162, on=NIGHT_CLOSED),
        page(entries(), tile=162, on=STARTED, also=NIGHT_CLOSED),
        page([
            *text("北汛桥试行公报", "试车时旧卷仍挂复核，药车凭桥牌通过。", "桥房签实占用，案卷原样留待复核。"),
            *choices(("回试车桥看公示", teleport(TRIAL, 9, 12, 8)), ("合上案卷", [])),
        ], tile=162, on=FINISHED, outcome=PUBLIC),
        page([
            *text("三站会签通行条", "原临规、续签单和会签条随三站存档。", "一端出桥、一端接应，两边桥房签空再放车。"),
            *choices(("回测档间看档匣", teleport(SURVEY, 9, 12, 8)), ("合上案卷", [])),
        ], tile=162, on=FINISHED, outcome=SEALED),
    )


def stone_room(template, name, *, bgm, bgs=""):
    area = room(template, name, bgm=bgm, bgs=bgs)
    paint(area, 0, 0, 0, 18, 14, 1536)
    paint(area, 0, 1, 1, 17, 13, 7040)
    paint(area, 0, 3, 3, 15, 12, 1571)
    paint(area, 0, 8, 13, 10, 14, 1571)
    safe_exit(area, bgs=bool(bgs))
    return area


def roll(cart, direction, distance):
    moves = [command(37), command(29, 4), *[command(direction) for _ in range(distance)], command(38), command(0)]
    return command(205, cart, {"list": moves, "repeat": False, "skippable": False, "wait": True})


def trial_floor(template):
    track = stone_room(template, TRIAL_NAME, bgm="Town2")
    track["note"] = "<NightBridgeTrial>"
    paint(track, 0, 4, 7, 14, 7, 1568)
    paint(track, 0, 7, 7, 11, 7, 1572)
    paint(track, 0, 9, 5, 9, 6, 1568)
    decorate(track, ((2, 3, 3, 226), (2, 15, 4, 230), (2, 3, 11, 238),
                     (2, 15, 11, 239), (2, 8, 4, 95), (2, 10, 4, 95)))
    worker = len(track["events"])
    event(track, "检修试车", 9, 7,
          page(text("压舱用的空检修车。用桥南的调车轮移动。"), tile=484), note="<BridgeVehicle:检修车>")
    medicine = len(track["events"])
    event(track, "试装药车", 14, 7,
          page(text("空药车，门档抬起后会过桥。"), tile=485), note="<BridgeVehicle:药车>")
    event(track, "进场车位定位", 1, 1,
          page([
              *when(var_equals(WORK_POS, 1), [command(203, worker, 0, 7, 7, 2)]),
              *when(var_equals(WORK_POS, 2), [command(203, worker, 0, 9, 5, 2)]),
              *when(switched(TRIAL_DONE), [command(203, medicine, 0, 5, 7, 2)]),
              command(214),
          ], trigger=3, priority=0, through=True))
    event(track, "桥房值守卫苔", 6, 12,
          page(talk(GUARD, "医棚的药签已经能收。过桥还得等门档。",
                    "蓝石是窄桥。用调车轮送检修车进北边避让湾。",
                    "再试东边放行杆，记一下旧闸还扣着什么。"),
               sprite=GUARD[1], index=GUARD[2], fixed=False),
          page(talk(GUARD, "那份检修卷还挂着，桥上这辆药车已过了。", "沈栖在北边值房。带着两次试行记录去找她。"),
               sprite=GUARD[1], index=GUARD[2], fixed=False, on=TRIAL_DONE))
    event(track, "单桥试行图", 8, 11,
          page(text("中间扳柄选直轨或北侧避让湾。左轮送车，再摇就回岔口。",
                    "右杆放药车。旧闸拒放后，可到凭据夹换用桥牌。"), tile=145))
    event(track, "轨岔扳柄", 9, 10,
          page([switch(SIDING), se("Switch1"), *text("轨岔拨向北侧避让湾。")], sprite="!Switch1", index=2),
          page([switch(SIDING, False), se("Switch1"), *text("轨岔拨回直轨。")], sprite="!Switch1", index=3, on=SIDING),
          page(text("试车已停。两辆车留在到达的位置。"), sprite="!Switch1", index=3, on=TRIAL_DONE))
    event(track, "检修车调车轮", 5, 10,
          page([
              *when(var_equals(WORK_POS, 1), [se("Move2"), roll(worker, 3, 2), set_value(WORK_POS, 0),
                                              *text("检修车回到轨岔。"), command(115)]),
              *when(var_equals(WORK_POS, 2), [se("Move2"), roll(worker, 1, 2), set_value(WORK_POS, 0),
                                              *text("检修车开回窄桥。"), command(115)]),
              *when(switched(SIDING), [se("Move2"), roll(worker, 4, 2), set_value(WORK_POS, 2),
                                       *text("检修车停进北湾。窄桥已经空了。")],
                    [se("Move2"), roll(worker, 2, 2), set_value(WORK_POS, 1),
                     *text("检修车向西挪了两格，还占着窄桥。")]),
          ], sprite="!Switch1", index=0),
          page(text("检修车留在避让湾。"), sprite="!Switch1", index=0, on=TRIAL_DONE))
    event(track, "放行凭据夹", 11, 10,
          page(text("先试一遍旧闸，记录窄桥已空时门档的反应。"), tile=145),
          page([switch(CARD_MODE), se("Book1"), *text("换上「桥面空」木牌。门档改看实际车位。")], tile=145, on=LEDGER_REFUSAL),
          page(text("凭据夹插的是「桥面空」木牌。旧卷仍挂复核。"), tile=145, on=CARD_MODE))
    event(track, "药车放行杆", 13, 10,
          page([
              *when([1, WORK_POS, 0, 2, 5],
                    [se("Cancel1"), *text("检修车还在窄桥。门档落着。"), command(115)]),
              *when(switched(CARD_MODE, False),
                    [switch(LEDGER_REFUSAL), se("Cancel1"),
                     *text("桥上空了。旧闸仍扣车，检修卷挂复核。", "拒放记录已留。去凭据夹换桥牌。"), command(115)]),
              se("Switch1"), roll(medicine, 2, 9), switch(TRIAL_DONE),
              *text("药车已经过桥。检修卷的复核栏仍亮着。", "北边值房可以查临规续签单。"),
          ], sprite="!Switch1", index=2),
          page(text("药车已经过桥。旧卷仍留在复核夹里。"), sprite="!Switch1", index=3, on=TRIAL_DONE))
    event(track, "桥运值房门", 13, 3,
          page(text("值房等着旧闸和桥牌的两次试行记录。"), sprite="!Door1", index=6),
          page(teleport(OFFICE, 9, 12, 8), sprite="!Door1", index=6, on=TRIAL_DONE))
    event(track, "试行公示", 5, 4,
          page(text("这里留给盖过章的试行记录。"), tile=145),
          page(text("北汛桥试行公报", "两端按桥面占用挂木牌，争议案卷另行复核。"),
               tile=145, on=FINISHED))
    return track


def survey_floor(template):
    survey = stone_room(template, SURVEY_NAME, bgm="Dungeon2", bgs="Drips")
    survey["note"] = "<NightBridgeSurvey>"
    paint(survey, 0, 5, 4, 13, 10, 1568)
    decorate(survey, ((2, 3, 3, 226), (2, 15, 4, 230), (2, 3, 11, 238), (2, 15, 11, 239)))
    event(survey, "旧桥勘验说明", 9, 11,
          page(text("上北下南，甲到丁是四列，一到四是四排。",
                    "查左上、右上、右下的三站测记。站上圆钉按 E 敲。",
                    "斜撑下的砖有铜边。空格敲过会留下粉笔记号。"), tile=145))
    for id_, name, x, y, lines in (
        (NORTH, "北站补筑图", 4, 5, ("北站图。第一排和第四排已经整面砌实。", "能藏档匣的排位在二或三。")),
        (MIDDLE, "中站领盖簿", 14, 5, ("中站簿。乙、丁两列换过可取下的旧铁盖。", "甲和丙的铁盖都浇进了桥墩。")),
        (SOUTH, "南站斜撑记", 14, 10, ("南站记。藏匣顺桥底斜撑放下。", "从左上到右下，只有铜边格压着斜撑。")),
    ):
        event(survey, name, x, y, page([switch(id_), se("Book1"), *text(*lines)], tile=145))

    from_here = [12, "$gamePlayer.pos(this.character(0).x, this.character(0).y)"]
    needs_notes = []
    for id_ in (NORTH, MIDDLE, SOUTH):
        needs_notes.extend(when(switched(id_, False),
                                [*text("先核对三站各存的测记，再勘验桥砖。"), command(115)]))
    for row, row_name in enumerate(ROWS, 1):
        for column, col_name in enumerate(COLUMNS, 1):
            name = col_name + row_name
            matched = sum((row in (2, 3), column in (2, 4), column == row))
            tap = [se("Knock", 63, 76), command(123, "A", 0),
                   *text(f"{name}下面是实砖。和三份测记对上 {matched} 份。", "留个粉笔点，接着查。")]
            after = "临规原稿已取出。铜边砖的测记还在。"
            if matched == 3:
                tap = [se("Open1", 68), switch(TUBE_FOUND),
                       *text(f"{name}下面有回响。掀掉铁盖，取出测档匣。", "封条上是桥运官沈栖签发的单桥临规原稿。"),
                       *text("原稿写着「上一号销卷，下一号才可上桥」。",
                             "纸边夹着避让湾验收后的续签凭条。")]
                after = "测档匣原位。三站可用这份正本继续核对。"
            event(
                survey, "勘验格" + name, 4 + 2 * column, 2 + 2 * row,
                page(when(from_here, [*needs_notes, *tap], text("走到有圆钉的格上，再按 E 敲。")),
                     priority=0, through=True),
                page(text(after), priority=0, through=True, on=TUBE_FOUND),
                note=(f"<BridgeProbe:{name}>" + ("<BridgeCopper>" if column == row else "") +
                      ("<BridgeTube>" if matched == 3 else "")),
            )
    event(survey, "桥运值房侧门", 13, 3,
          page(text("先取出临规原稿，值房才收这次三站会勘。"), sprite="!Door1", index=6),
          page([command(246, 1), *teleport(OFFICE, 9, 12, 8)], sprite="!Door1", index=6, on=TUBE_FOUND))
    event(survey, "三站通行收讫", 4, 12,
          page(text("三站会签条还空着。"), tile=145),
          page(text("北站核对原稿。中站挂空牌到交岗钩上。南站收过桥实刻。", "新通行条已经分存。"),
               tile=145, on=FINISHED))
    return survey


def office_floor(template):
    office = room(template, OFFICE_NAME, bgm="Town2")
    office["tilesetId"] = 3
    paint(office, 0, 0, 0, 18, 14, 1536)
    paint(office, 0, 2, 1, 16, 13, 7040)
    paint(office, 0, 4, 3, 14, 12, 3200)
    paint(office, 0, 8, 13, 10, 14, 3200)
    for x, tile in ((8, 4080), (9, 4064), (10, 4088)):
        paint(office, 1, x, 9, x, 14, tile)
    decorate(office, ((2, 4, 4, 134), (2, 14, 4, 142), (2, 8, 4, 129), (2, 10, 4, 129),
                      (1, 8, 8, 4098), (1, 9, 8, 4084), (1, 10, 8, 4100)))
    safe_exit(office)
    event(office, "单桥堵车簿", 6, 7,
          page(text("六年前北汛桥冲垮半边，两班门房各放一辆车。",
                    "两车持同号底联，在桥腰顶住。药到换班才送进去。"), tile=162))
    event(office, "夜规续签单", 12, 7,
          page([switch(RULE_READ), se("Book1"), *text(
              "避让湾验收在前。次季续签单仍抄临规第七款。",
              "签发和续签的落款都是桥运官沈栖。",
          )], tile=163))
    account = [
        *when(var_equals(DECISION, PUBLIC),
              talk(HERO, "检修卷挂着，药车靠桥牌过去了。", "旧闸为什么只认销卷？"),
              talk(HERO, "三站原稿印的是你的章，续签也有同一个落款。", "桥修好后，怎么还留着那一款？")),
        *talk(SHEN, "头一年的规矩是我定的，续签也是我。",
              "那年只剩一个车道。两头门房拿同号放了车。",
              "两辆车卡到天亮，药在桥这头放了一夜。"),
        *talk(SHEN, "我让两边共用一张底联。来车走完就销号。",
              "见上一号码销了，另一头才敢抬门档。"),
        *talk(HERO, "现在一卷先管桥上的车，又管要复核的人。",
              "乙六挂着，医棚的药签也得等。"),
        *talk(SHEN, "避让湾修好那年，两头都缺人记新簿。",
              "我签了续期，省得门房交班再对一次车位。",
              "这次省下的工夫，全让等药的人付了。"),
        *talk(SHEN, "让我再签一次。写清谁在两头看桥。"),
    ]
    event(
        office, "桥运官沈栖", 9, 6,
        page(talk(SHEN, "右桌压着续签单。你先看哪年验收、谁签的。"),
             sprite=SHEN[1], index=SHEN[2], fixed=False),
        page([
            *account,
            *when(
                var_equals(DECISION, PUBLIC),
                choices((PUBLIC_END, [
                    se("Book2", 75), switch(FINISHED),
                    *text("第六章　桥上有车", "桥房试行按实际占用抬档，案卷另行复核。",
                          "试行记录和沈栖的签名一起登出。"),
                ]), ("先再核对续签", [])),
                choices((SEALED_END, [
                    se("Book2", 75), switch(FINISHED),
                    *text("第六章　桥上有车", "出桥一端记离桥，接应一端验空牌，再放下一车。",
                          "旧稿与会签条由三站各存一份。"),
                ]), ("先再核对续签", [])),
            ),
        ], sprite=SHEN[1], index=SHEN[2], fixed=False, on=RULE_READ),
        page(talk(SHEN, "桥班写车到哪一格，档房写哪卷要复核。", "我到西头值一班，照新规记下第一辆药车离桥的实刻。"),
             sprite=SHEN[1], index=SHEN[2], fixed=False, on=FINISHED, outcome=PUBLIC),
        page(talk(SHEN, "我把自己的两次落款都交给三站了。",
                  "换岗先交空牌，两边看过才抬下一趟。"),
             sprite=SHEN[1], index=SHEN[2], fixed=False, on=FINISHED, outcome=SEALED),
    )
    return office


def build():
    template = load("Map008.json")
    system, infos = load("System.json"), load("MapInfos.json")
    duty, guild = load(f"Map{DUTY:03}.json"), load("Map002.json")
    before = (system["switches"][:], system["variables"][:])
    for id_, label in (
        (STARTED, "第六章桥规已接取"), (FINISHED, "第六章桥规已结案"), (SIDING, "试车轨岔朝避让湾"),
        (LEDGER_REFUSAL, "已经记录旧闸拒放"), (CARD_MODE, "放行夹已换桥牌"),
        (TRIAL_DONE, "桥牌试运药车已通过"), (NORTH, "北站补筑图已读"), (MIDDLE, "中站领盖簿已读"),
        (SOUTH, "南站斜撑记已读"), (TUBE_FOUND, "旧桥测档匣已取"), (RULE_READ, "桥规续签单已读"),
    ):
        reserve(system["switches"], id_, label)
    reserve(system["variables"], WORK_POS, "检修试车所处轨段")
    for id_, name in ((TRIAL, TRIAL_NAME), (SURVEY, SURVEY_NAME), (OFFICE, OFFICE_NAME)):
        add_map_info(infos, id_, name, parent_id=2)
    attach_case(duty, guild)
    files = {
        "Map002.json": guild, "MapInfos.json": infos, f"Map{DUTY:03}.json": duty,
        f"Map{TRIAL:03}.json": trial_floor(template), f"Map{SURVEY:03}.json": survey_floor(template),
        f"Map{OFFICE:03}.json": office_floor(template),
    }
    changed = ["plugins.js"] if enable_plugin("NightBridge", "桥规试车轨道和勘验记号") else []
    changed.extend(name for name, value in files.items() if save(name, value))
    if changed or before != (system["switches"], system["variables"]):
        system["versionId"] += 1
        save("System.json", system)
        changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Six files are up to date.")


if __name__ == "__main__":
    build()
