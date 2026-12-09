"""Add Chapter Seven, The Empty Plate in the Rain, to the v4.9 bridge project."""

from build_bell_mainline import PUBLIC, SEALED, add_map_info, paint, switched, teleport, var_equals
from build_bell_story import DECISION, HERO, LUOKE, choices, event, load, page, reserve, save, se, switch, talk, text, when
from build_bridge_chapter import DOCKET, FINISHED as BRIDGE_CLOSED, OFFICE, OFFICE_NAME, SHEN, stone_room
from build_closure_chapter import set_value


PUMP, STATIONS = 25, 26
PUMP_NAME, STATIONS_NAME = "北堤·雨夜分水房", "北堤·雨夜交岗廊"
STARTED, FINISHED, READ_POST, READ_CLOCK, READ_HOOK = range(119, 124)
INTAKE, BYPASS, DELIVERY = range(27, 30)
ENTRY = "沈栖的雨夜值班条"
GUILD_ENTRY = "接续雨夜空牌"
PUBLIC_ENTRY, SEALED_ENTRY = "凭试行公报去分水房", "凭三站会签条去交岗廊"
END_PUBLIC, END_SEALED = "签发双刻放行单", "把空牌交南站验收"
LIN = ("分水工林栎", "People2", 0)
LU = ("西端值守露珂", LUOKE[1], LUOKE[2])
QIN = ("医师秦禾", "People1", 5)
YU = ("老闸工余舟", "People2", 4)


def set_register(id_, value, label):
    return [set_value(id_, value), se("Switch1"), *text(label)]


def entry():
    return [
        *talk(YU, "多摆那只杯子别收。最后过来的人手总是最冷。",
              "你笑什么？我今晚说的是你，明晚就不一定了。"),
        *talk(SHEN, "余舟今晚守南闸。水侧撤路封了，只能从高侧过去。",
              "他带着一根备用顶杆。我叫卫苔先去清点人。"),
        *when(var_equals(DECISION, PUBLIC), [
            *talk(SHEN, "药车停了，我让它停的。桥腰漫水，低棚还有人守药。", "林栎的妹妹在那儿抬药箱。他看不见低棚的水尺。"),
            *talk(QIN, "水轮在给低棚抽水，不能一关了事。", "我留在这儿接低棚的响片。你去分水房，别让桥替我们回答。"),
            *choices((PUBLIC_ENTRY, [switch(STARTED), *teleport(PUMP, 9, 12, 8)]), ("先不出发", [])),
        ]),
        *when(var_equals(DECISION, SEALED), [
            *talk(SHEN, "西端看见前车出去，南站没听见钟，还扣着下一趟。", "他们做得没错。不见对岸确认就开闸，才会再堵一回。"),
            *talk(QIN, "低棚的两只药箱挪不上来。等会儿还得劳烦两站。", "去替露珂送这一刻。我们有递牌的办法，不必拆她的封套。"),
            *choices((SEALED_ENTRY, [switch(STARTED), *teleport(STATIONS, 9, 12, 8)]), ("先不出发", [])),
        ]),
    ]


def close_lines(route):
    if route == PUBLIC:
        return text("北汛桥雨夜双刻放行单", "附两次实测：桥面是否干，低棚水位是否安全。",
                    "以后门房与医棚各留一刻；不再只写一个「准行」。")
    return text("三站雨夜递牌回执", "西端记离桥，中站验空钩，南站才点接车灯。",
                "原证词续封，三站可以只凭时刻与记号停放车辆。")


def connect(office, guild):
    event(office, "余舟多摆的杯子", 6, 10,
          page(text("杯沿擦干了。底下压着一张纸：给最后一个过桥的人。"), tile=162, on=BRIDGE_CLOSED))
    event(office, ENTRY, 11, 10,
          page(priority=0, through=True), page(entry(), tile=162, on=BRIDGE_CLOSED),
          page(close_lines(PUBLIC), tile=162, on=FINISHED, outcome=PUBLIC),
          page(close_lines(SEALED), tile=162, on=FINISHED, outcome=SEALED))
    docket = next((e for e in guild["events"] if e and e["name"] == DOCKET), None)
    if docket is None:
        raise ValueError("The Chapter Six guild docket was not found.")
    # Extend only the existing final choice menu; keep its ID, tile,
    # original route report, and Chapter Six revisit option.
    from build_bridge_chapter import SURVEY, TRIAL

    for route, label, target in ((PUBLIC, "回试车桥看公示", TRIAL),
                                 (SEALED, "回测档间看档匣", SURVEY)):
        ending = next((p for p in docket["pages"] if
                       p["conditions"]["switch1Id"] == BRIDGE_CLOSED and
                       p["conditions"]["variableValid"] and
                       p["conditions"]["variableValue"] == route), None)
        if ending is None:
            raise ValueError("Missing Chapter Six ending page.")
        commands = ending["list"]
        start = next(i for i, c in enumerate(commands) if c["code"] == 102 and label in c["parameters"][0])
        follow = when(switched(FINISHED), close_lines(route), entry())
        commands[start:] = [*choices((label, teleport(target, 9, 12, 8)),
                                    (GUILD_ENTRY, follow), ("合上案卷", [])),
                            commands[-1]]


def meter():
    # At intake 4, bypass 2 leaves 2 for the bridge. Other settings fail
    # the bridge-depth constraint, the low-shed constraint, or both.
    return when(var_equals(INTAKE, 1),
                when(var_equals(BYPASS, 1), text("总水四格，低棚二格，桥道二格。两边均在线内。"),
                     text("总水四格，低棚一格，桥道三格。桥道积水，先别放车。")),
                when(var_equals(BYPASS, 1), text("总水五格，低棚二格，桥道三格。桥道积水。"),
                     text("总水五格，低棚一格，桥道四格。桥道积水。")))


def pump_room(template):
    room = stone_room(template, PUMP_NAME, bgm="Town2")
    paint(room, 0, 4, 7, 14, 7, 1572)
    event(room, "两只碗", 6, 11,
          page(text("两只倒扣的碗。小的碗沿磕掉了一角。", "碗底压着一句：你再说不饿，我连你的也吃了。"), tile=162),
          page(text("小碗翻过来了。大碗挪到炉边，还温着。"), tile=162, on=FINISHED))
    event(room, "分水工林栎", 10, 11,
          page(talk(LIN, "小碗别放炉沿。那是我妹的。她嫌我把粥熬得能砌墙。",
                    "水轮抽棚底的积水；闸关小了，水轮先罢工。",
                    "看铭牌。总闸管多少水，岔闸管水往哪去。"),
               sprite=LIN[1], index=LIN[2], fixed=False),
          page(talk(LIN, "她说粥凉了没关系，叫我别把盐当糖。", "明天低棚自己报数。我把小碗送过去，顺便听她骂。"),
               sprite=LIN[1], index=LIN[2], fixed=False, on=FINISHED))
    event(room, "水尺铭牌", 9, 6, page(text(
        "水轮至少吃四格，总闸不能再小。",
        "低棚的支渠最多受两格，桥道超过两格就漫上走道。",
        "两条合起来，才是总闸上记的格数。"), tile=162))
    event(room, "进水总闸", 6, 8,
          page(choices(("四格·稳轮", set_register(INTAKE, 1, "总闸落在四格。")),
                       ("五格·急转", set_register(INTAKE, 0, "总闸落在五格。")), ("不动", [])), tile=163),
          page(text("总闸停在四格，留作下班验尺。"), tile=163, on=FINISHED))
    event(room, "低棚岔闸", 12, 8,
          page(choices(("低棚二格", set_register(BYPASS, 1, "岔闸分给低棚两格。")),
                       ("低棚一格", set_register(BYPASS, 0, "岔闸分给低棚一格。")),
                       ("低棚三格", set_register(BYPASS, 2, "岔闸分给低棚三格。")), ("不动", [])), tile=163),
          page(text("岔闸停在二格，留作下班验尺。"), tile=163, on=FINISHED))
    gauges = when(var_equals(BYPASS, 2),
                  when(var_equals(INTAKE, 1), text("总水四格，低棚三格，桥道一格。低棚水过了警线。"),
                       text("总水五格，低棚三格，桥道二格。桥道合格，低棚过线。")),
                  meter())
    event(room, "双刻水尺", 9, 8, page(gauges, tile=162))
    end = [se("Book2"), *talk(HERO, "桥道干，不等于低棚安全。以后要留两次实刻。"),
           *text("传话孔响了两下。低棚接到安全回报。"),
           *talk(LIN, "她每次喊吃饭都敲两下。我还以为她只会催我。", "我签桥道这一刻。她那一刻，让她自己签。"),
           switch(FINISHED), *close_lines(PUBLIC)]
    event(room, "雨夜放行柄", 9, 4,
          page(when(var_equals(INTAKE, 1),
                    when(var_equals(BYPASS, 1),
                         choices((END_PUBLIC, end), ("继续验尺", [])),
                         [*gauges, *text("林栎把手按在门档上，等两边都合格。")]),
                    [*gauges, *text("林栎把手按在门档上，等两边都合格。")]), tile=163),
          page(close_lines(PUBLIC), tile=162, on=FINISHED))
    return room


def courier_room(template):
    room = stone_room(template, STATIONS_NAME, bgm="Town2")
    paint(room, 0, 4, 7, 14, 7, 1572)
    event(room, "交岗告示", 6, 11, page([
        *text("雨大不响钟：先在西端抄实刻，再找中站空钩验记号。",
              "南站见实刻和验钩记号才点灯。姓名不写上牌。"),
        switch(READ_POST)], tile=162))
    event(room, "西端滴漏", 4, 8, page([
        *text("纸背抄了三刻：21:34 为准行，21:41 为离桥，21:43 为回棚。"),
        switch(READ_CLOCK)], tile=162))
    event(room, "中站挂钩", 9, 5, page([
        *text("一号钩是回库，三号钩是待修。二号钩空，牌孔印是双点。",
              "两点只是说我收到了，不等于你可以替我抬门档。"),
        switch(READ_HOOK)], tile=162))
    west = choices(
        ("抄 21:34 准行", text("这刻是车出发前签的，不能当离桥。")),
        ("抄 21:41 离桥", [set_value(DELIVERY, 1), se("Book1"), *talk(LU, "我哥叫我进门先敲两下。不是催，是让他知道我回来了。",
                  "我用这个记号值班。下一站验钩，不验姓名。")]),
        ("抄 21:43 回棚", text("这刻是卸药后签的，不能当离桥。")), ("先不抄", []))
    event(room, "西端值守露珂", 4, 6,
          page(when(var_equals(DELIVERY, 0),
                    when(switched(READ_POST),
                         when(switched(READ_CLOCK), west, text("先去我下边的滴漏读原纸。")),
                         text("先看南侧的交岗告示。我只交离桥刻。")),
                    talk(LU, "你抄的是 21:41。没有名字，只有离桥实刻。")),
               sprite=LU[1], index=LU[2], fixed=False),
          page(talk(LU, "南站回了两点。我以为只有家里有人会等这一下。", "我留下来值这一班。封套还是封的。"),
               sprite=LU[1], index=LU[2], fixed=False, on=FINISHED))
    middle = choices(
        ("挂一号", text("一号是回库，空牌不能在这里验证。")),
        ("挂二号", [set_value(DELIVERY, 2), se("Book1"), *text("中站拓出双点，与你的离桥刻装成一联。")]),
        ("挂三号", text("三号还夹着待修签，不能据此抬档。")), ("先不挂", []))
    event(room, "中站验牌桌", 9, 7,
          page(when(var_equals(DELIVERY, 0), text("没有西端离桥刻，不能从中站发起。"),
                    when(var_equals(DELIVERY, 1),
                         when(switched(READ_HOOK), middle, text("先看北侧挂钩的印记。")),
                         text("双点已经验过，带上这联到东侧南站信灯。"))), tile=162))
    end = [se("Book2"), *text("南站接车灯亮了。进桥的药车收到的是时刻和钩印。",
                             "远处亮了两短闪。露珂没开封套，把吃了一半的粥端回窗边。"),
           switch(FINISHED), *close_lines(SEALED)]
    event(room, "南站接车灯", 14, 7,
          page(when(var_equals(DELIVERY, 2),
                    choices((END_SEALED, end), ("先复查记录", [])),
                    text("灯不能点。须同时交离桥实刻和中站验钩记号。")), tile=163),
          page(close_lines(SEALED), tile=142, on=FINISHED))
    return room


def build():
    system, infos = load("System.json"), load("MapInfos.json")
    guild, office, template = load("Map002.json"), load(f"Map{OFFICE:03d}.json"), load("Map008.json")
    if (office["displayName"] != OFFICE_NAME or len(system["switches"]) <= BRIDGE_CLOSED or
            system["switches"][BRIDGE_CLOSED] != "第六章桥规已结案"):
        raise ValueError("Apply the official Chapter Six bridge build first.")
    before = system["switches"][:], system["variables"][:]
    for id_, name in [(STARTED, "第七章雨夜已出发"), (FINISHED, "第七章雨夜已结案"),
                      (READ_POST, "已读雨夜交岗告示"), (READ_CLOCK, "已读西端滴漏"), (READ_HOOK, "已读中站挂钩")]:
        reserve(system["switches"], id_, name)
    for id_, name in [(INTAKE, "雨夜总闸"), (BYPASS, "雨夜低棚岔闸"), (DELIVERY, "雨夜递牌进度")]:
        reserve(system["variables"], id_, name)
    for id_, name in [(PUMP, PUMP_NAME), (STATIONS, STATIONS_NAME)]:
        add_map_info(infos, id_, name, parent_id=2)
    connect(office, guild)
    files = {"Map002.json": guild, f"Map{OFFICE:03d}.json": office, "MapInfos.json": infos,
             f"Map{PUMP:03d}.json": pump_room(template), f"Map{STATIONS:03d}.json": courier_room(template)}
    changed = [name for name, value in files.items() if save(name, value)]
    if changed or before != (system["switches"], system["variables"]):
        system["versionId"] += 1
        save("System.json", system)
        changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Seven files are up to date.")


if __name__ == "__main__":
    build()
