"""Build Chapter Three's hearing and archive infiltration as MV maps."""

from build_bell_mainline import FINAL_BOSS, PUBLIC, SEALED, add_map_info, decorate, paint, room, switched, teleport
from build_bell_story import CLOSED as CASE_CLOSED, HERO, LUOKE, MIRA, choices, command, event, load, page, reserve, save, se, switch, talk, text, when


STARTED, FINISHED, SEAL_BOOK, RECEIPT, WITNESS, ROSTER, COPY = range(85, 92)
HEARING_STEP = 13
COURT, ARCHIVE = 14, 15
COURT_NAME = "王都·覆核庭"
ARCHIVE_NAME = "王都·调度转运库"
CEN = ("岑望", "People3", 5)
CLERK = ("庭书记", "People1", 6)

EXHIBITS = (
    ("乙六领印簿", SEAL_BOOK, "到西侧档桌查当夜乙六印的领用记录。"),
    ("北站接令条", RECEIPT, "到东侧档桌查北站收到闸令的时刻。"),
    ("露珂的上岸证词", WITNESS, "到左侧见证席，问露珂几点上岸。"),
)


def leave_for_guild(map_, *, bgs=False):
    fade = [command(246, 1)] if bgs else []
    event(map_, "返回灰橡镇公会", 9, 14,
          page([*fade, *teleport(2, 5, 11, 8)], trigger=1, priority=0, through=True))


def guild_docket(guild):
    def start(id_):
        return [switch(STARTED), *teleport(id_, 9, 12 if id_ == COURT else 13, 8)]

    old_docket = next((entry for entry in guild["events"] if entry and entry["name"] == "落闸案案卷"), None)
    reply_pages = {} if old_docket is None else {
        entry["conditions"]["variableValue"]: entry["list"]
        for entry in old_docket["pages"]
        if entry["conditions"]["switch1Id"] == FINISHED
        and command(108, "SwordAndMagic / RiverReplies v1") in entry["list"]
    }

    event(
        guild, "落闸案案卷", 5, 10,
        page(priority=0, through=True),
        page(talk(MIRA, "王都准许调查落闸令。先把旧引水所案结了。", "等你定好怎么登记证词，我就知道这卷该交给谁。"),
             sprite="!Chest", index=1, on=FINAL_BOSS),
        page([
            *talk(MIRA, "覆核庭拿到了露珂的署名，见证席给她留着。", "去对照领印簿、接令条和她的上岸证词。", "庭上会问，落闸令是谁签的，又是什么时候发的。"),
            *choices(("前往王都覆核庭", start(COURT)), ("稍后出发", [])),
        ], sprite="!Chest", index=1, on=FINAL_BOSS, also=CASE_CLOSED, outcome=PUBLIC),
        page([
            *talk(MIRA, "转运库留着底联。露珂的封套交给我。", "先去看交接簿，认准匣号，再取底联。", "拿到后送去库南的三联抄送机。"),
            *choices(("前往王都调度转运库", start(ARCHIVE)), ("稍后出发", [])),
        ], sprite="!Chest", index=1, on=FINAL_BOSS, also=CASE_CLOSED, outcome=SEALED),
        page([
            *text("公开覆核结果", "签发人岑望。北站于 21:12 接到落闸令。",
                  "缺人的那一栏现为露珂，21:27 上岸。", "岑望暂停独签。沿河三站与见证人可查阅纪要。"),
            *talk(MIRA, "露珂把自己的椅子搬到窗边了。", "她说下次问询，要等最晚那个人说完再散席。"),
            *choices(("回覆核庭查看证物", teleport(COURT, 9, 12, 8)), ("合上案卷", [])),
        ], sprite="!Chest", index=1, direction=8, on=FINISHED, outcome=PUBLIC),
        page([
            *text("沿河三站回报", "三站都已收到岑望署发的旧令与原时刻。", "此后的提前落闸令，三站可各自复核和留档。"),
            *talk(MIRA, "中站送来了第一份复核单。", "证人的签名格空着，留给本人。"),
            *choices(("回转运库查看送达记录", teleport(ARCHIVE, 9, 13, 8)), ("合上案卷", [])),
        ], sprite="!Chest", index=1, direction=8, on=FINISHED, outcome=SEALED),
    )
    if reply_pages:
        docket = guild["events"][old_docket["id"]]
        for entry in docket["pages"]:
            conditions = entry["conditions"]
            if conditions["switch1Id"] == FINISHED and conditions["variableValue"] in reply_pages:
                entry["list"] = reply_pages[conditions["variableValue"]]


def require_exhibits():
    commands = []
    for _, id_, hint in EXHIBITS:
        commands.extend(when(switched(id_, False), [*talk(CLERK, hint), command(115)]))
    return commands


def examine(required, order, right, wrong):
    options = [(EXHIBITS[i][0], right if i == required else talk(CLERK, wrong)) for i in order]
    return choices(*options)


def court_map(template):
    court = room(template, COURT_NAME, bgm="Dungeon2")
    paint(court, 0, 0, 0, 18, 14, 1536)
    paint(court, 0, 1, 1, 17, 13, 7040)
    paint(court, 0, 2, 3, 16, 12, 1568)
    paint(court, 0, 8, 3, 10, 14, 1572)
    paint(court, 0, 6, 4, 12, 5, 1589)
    paint(court, 4, 2, 3, 2, 12, 5)
    decorate(court, (
        (3, 3, 3, 188), (2, 3, 4, 196), (3, 15, 3, 188), (2, 15, 4, 196),
        (2, 3, 8, 226), (2, 15, 8, 227), (2, 3, 11, 238), (2, 15, 11, 239),
        (3, 7, 3, 87), (2, 7, 4, 95), (3, 11, 3, 87), (2, 11, 4, 95),
    ))
    leave_for_guild(court)

    book = ["乙六领印簿", "21:02 调度岑望领印。21:36 岑望还印。", "两栏有他的签押，期间没有移交。"]
    receiver = ["北站接令条", "钟机在 21:12 打孔，收到乙六号落闸令。", "21:30 是府里重誊成卷的时刻。"]
    witness = talk(LUOKE, "我最后上岸。北站给我的回条是 21:27。", "他们问我为什么没敲撤离钟。", "我说，水道里还留着两个人。")
    for title, x, y, id_, value in (
        ("西档桌·乙六领印簿", 5, 7, SEAL_BOOK, text(*book)),
        ("东档桌·北站接令条", 13, 7, RECEIPT, text(*receiver)),
    ):
        event(court, title, x, y, page([se("Book1"), switch(id_), *value], tile=145),
              page(value, tile=145, on=id_))
    event(court, "见证席露珂", 6, 10,
          page([switch(WITNESS), *witness], sprite=LUOKE[1], index=LUOKE[2], fixed=False),
          page(witness, sprite=LUOKE[1], index=LUOKE[2], fixed=False, on=WITNESS),
          page(talk(LUOKE, "我签的是刚才在庭上说的话。", "我把自己的上岸回条也留在这里。"),
               sprite=LUOKE[1], index=LUOKE[2], fixed=False, on=FINISHED))

    event(court, "前任调度岑望", 12, 10,
          page(talk(CEN, "文书排得齐，就容易以为人也都排齐了。", "去覆核席吧，我在那里答话。"),
               sprite=CEN[1], index=CEN[2], fixed=False),
          page(talk(CEN, "我写了两次时刻。", "下一次复核，我把北堤的值守簿也交上来。"),
               sprite=CEN[1], index=CEN[2], fixed=False, on=FINISHED))
    event(court, "庭书记", 11, 5,
          page(talk(CLERK, "到证物台依次核对三项。", "哪一项可入卷，台上就亮一盏灯。"),
               sprite=CLERK[1], index=CLERK[2], fixed=False))

    first = [
        *require_exhibits(),
        *talk(CEN, "乙六是轮值印。那晚谁在柜前，谁都能盖。"),
        *talk(CLERK, "请出示证物，先证明谁领过这枚印。"),
        *examine(0, (2, 0, 1), [
            se("Switch1"), command(122, HEARING_STEP, HEARING_STEP, 0, 0, 1),
            *talk(CLERK, "21:02 到 21:36，乙六都由岑望保管。", "第一项入卷。再查接令时间。"),
        ], "这份只能证明岸边的事。找出领印人的签押。"),
    ]
    second = [
        *talk(CEN, "即使是我签的，卷宗写的是 21:30。", "那时清场回条已经送到了。"),
        *talk(CLERK, "请找出闸令实际传到北站的时刻。"),
        *examine(1, (1, 2, 0), [
            se("Switch1"), command(122, HEARING_STEP, HEARING_STEP, 0, 0, 2),
            *talk(CLERK, "钟机打孔 21:12。", "卷宗晚了十八分钟。第二项入卷。"),
        ], "这里没有北站收件的机械打孔。"),
    ]
    third = [
        *talk(CEN, "那时我手里的名册写着两名修闸工。", "两个回条都齐了，我按名册发的令。"),
        *talk(CLERK, "请出示最后一人上岸的证物。"),
        *examine(2, (0, 1, 2), [
            *talk(LUOKE, "我带着 21:27 的上岸回条。", "把这一行连着我的名字，一起念。"),
            *talk(CEN, "北堤在渗。再晚一刻，医棚就会进水。", "闸令是我签的。", "后来补写「人员已清」的人也是我。"),
            *talk(HERO, "把这两句话都写进纪要。", "还要写上最后一个人，几点才踩到岸上。"),
            command(122, HEARING_STEP, HEARING_STEP, 0, 0, 3), switch(FINISHED), se("Book1", 78),
            *text("第三章　落闸人", "岑望暂停独签。公开纪要已经送往公会和沿河三站。"),
        ], "要说明当时水道里还有谁。拿出上岸回条。"),
    ]
    event(court, "覆核证物台", 9, 5,
          page(first, tile=177),
          page(second, tile=177, outcome=1, variable_id=HEARING_STEP),
          page(third, tile=177, outcome=2, variable_id=HEARING_STEP),
          page(text("公开纪要", "乙六领用人为岑望。北站 21:12 接令。", "露珂于 21:27 上岸。"), tile=177, on=FINISHED))

    for admitted, x in enumerate((8, 9, 10), 1):
        # These indicators show the number of admitted exhibits on the court bench.
        event(court, "入卷灯" + str(admitted), x, 4,
              page(sprite="!Switch1", index=4, priority=0, through=True),
              page(sprite="!Switch1", index=6, priority=0, through=True,
                   outcome=admitted, variable_id=HEARING_STEP))
    return court


def archive_map(template):
    archive = room(template, ARCHIVE_NAME, bgm="Dungeon1", bgs="Drips")
    archive["note"] = "<ArchiveScans>"
    paint(archive, 0, 0, 0, 18, 14, 1536)
    paint(archive, 0, 1, 1, 17, 13, 7040)
    paint(archive, 0, 2, 2, 16, 5, 1568)
    paint(archive, 0, 2, 7, 16, 9, 1572)
    paint(archive, 0, 2, 11, 16, 13, 1571)
    paint(archive, 0, 12, 6, 12, 6, 1543)
    paint(archive, 0, 6, 10, 6, 10, 1543)
    paint(archive, 0, 8, 14, 10, 14, 1571)
    paint(archive, 4, 2, 2, 2, 5, 5)
    decorate(archive, (
        (2, 3, 2, 226), (2, 6, 2, 239), (2, 15, 2, 227),
        (2, 4, 7, 238), (2, 14, 7, 227),
        (2, 3, 11, 231), (2, 15, 11, 239),
    ))
    leave_for_guild(archive, bgs=True)

    event(archive, "南侧维护图", 8, 12,
          page(text("红格是巡灯当前照到的位置。琥珀格是下一扫。", "先从西口进中层查交接簿，再由东口往北取底联。", "抄件带回南侧，交给三联抄送机。"), tile=145))
    for title, x, y, phase in (("中层巡灯", 9, 8, 0), ("北档巡灯", 12, 4, 47)):
        event(archive, title, x, y, page(sprite="!Switch1", index=3, fixed=False),
              page(sprite="!Switch1", index=2, on=FINISHED), note=f"<ArchiveWatch:{phase}>")

    event(archive, "夜班交接簿", 3, 8,
          page([switch(ROSTER), se("Book1"),
                *text("乙六号领印人：当值调度岑望。21:02 签领。", "当夜落闸底联转入北室东侧的乙六号匣。")], tile=145),
          page(text("交接簿写明了匣号。乙六，北室东侧。"), tile=145, on=ROSTER))
    event(archive, "乙六落闸底联", 15, 3,
          page(text("一排印匣外侧只刻了序号。先核对中层交接簿。"),
               sprite="!Chest", index=0),
          page([
              se("Book1", 72), switch(COPY),
              *text("乙六落闸底联", "21:10 岑望签发。北站钟机 21:12 接令。", "「北堤医棚告急，先落内闸。」"),
              *text("「人员已清」是 21:30 补上去的。", "带抄件回南侧。巡灯扫到会让底联作废。"),
          ], sprite="!Chest", index=0, on=ROSTER),
          page(text("底联抄好了。走原路回南侧的抄送机。"),
               sprite="!Chest", index=0, direction=8, on=COPY),
          page(text("三处抄件已经送达。原始底联仍留在匣里。"),
               sprite="!Chest", index=0, direction=8, on=FINISHED))

    event(archive, "南侧三联抄送机", 12, 12,
          page(text("可同时向上、中、下游三站抄送。", "上纸前要核准匣号和门令原时刻。"),
               sprite="!Switch1", index=3),
          page([
              *talk(HERO, "签发人的名字和发令时刻上报。", "证人的那一栏，留在她自己的封套里。"),
              *choices(
                  ("把底联抄给沿河三站", [
                      se("Book1", 78), switch(FINISHED), switch(COPY, False),
                      *text("第三章　落闸人", "三站都回了收讫。岑望签发的原令已分别存档。", "此后的提前落闸令，三站可各自核查原时刻。"),
                  ]),
                  ("再核对一次", []),
              ),
          ], sprite="!Switch1", index=3, on=COPY),
          page(text("送达回条已收齐。上站、中站、下站。"),
               sprite="!Switch1", index=2, on=FINISHED))
    return archive


def enable_searchlights(root=None):
    from build_north_dike import enable_plugin
    return enable_plugin("ArchiveSearchlights", "落闸案转运库巡灯", root)


def build():
    system = load("System.json")
    old = (system["switches"][:], system["variables"][:])
    for id_, name in (
        (STARTED, "第三章落闸案已接取"), (FINISHED, "第三章落闸案已结案"),
        (SEAL_BOOK, "覆核领印簿已核对"), (RECEIPT, "覆核接令条已核对"),
        (WITNESS, "覆核上岸证词已核对"), (ROSTER, "转运库交接簿已核对"),
        (COPY, "转运库底联携带中"),
    ):
        reserve(system["switches"], id_, name)
    reserve(system["variables"], HEARING_STEP, "覆核庭已入卷证物数")
    infos = load("MapInfos.json")
    add_map_info(infos, COURT, COURT_NAME, parent_id=2)
    add_map_info(infos, ARCHIVE, ARCHIVE_NAME, parent_id=2)
    guild, template = load("Map002.json"), load("Map008.json")
    guild_docket(guild)
    files = {
        "Map002.json": guild, "MapInfos.json": infos,
        "Map014.json": court_map(template), "Map015.json": archive_map(template),
    }
    changed = ["plugins.js"] if enable_searchlights() else []
    changed.extend(name for name, value in files.items() if save(name, value))
    if changed or old != (system["switches"], system["variables"]):
        system["versionId"] += 1
        if save("System.json", system):
            changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Three files are up to date.")


if __name__ == "__main__":
    build()
