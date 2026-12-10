"""Build Chapter Four and apply the River Replies handoff to the local MV project."""

import json
from pathlib import Path

from build_bell_mainline import PUBLIC, SEALED, add_map_info, decorate, paint, room, switched, teleport
from build_bell_story import DATA, HERO, MIRA, choices, command, event, load, page, reserve, save, se, switch, talk, text, when
from build_river_replies import PROGRESS, PROMPTS, extend
from build_sluice_chapter import FINISHED as SLUICE_CLOSED


STARTED, FINISHED, LOADED, ARRIVED, LINKED, NORTH_LOG, MID_LOG, SOUTH_LOG = range(92, 100)
TURN_IDS = range(15, 20)
LINK_COUNT = 20
RAMP, RELAY, WARD = 16, 17, 18
RAMP_NAME = "北堤·接运坡"
RELAY_NAME = "北堤·三站联络亭"
WARD_NAME = "北堤医棚"
WARD_FOLLOWUP = "医棚夜签旧夹"
QIN = ("医师秦禾", "People1", 5)
YU = ("堤工余舟", "People2", 4)
LOAD_ZONE, HIGH_ZONE = 81, 82
CART_START = (7, 11)


def safe_exit(map_, *, bgs=False):
    fade = [command(246, 1)] if bgs else []
    event(map_, "返回灰橡镇公会", 9, 14,
          page([*fade, *teleport(2, 7, 11, 8)], trigger=1, priority=0, through=True))


def guild_case(map_):
    def entry(route, map_id, label, blocked, brief):
        return when([1, PROGRESS, 0, len(PROMPTS[route]), 1], [
            *talk(MIRA, *brief),
            *choices((label, [switch(STARTED), *teleport(map_id, 9, 12, 8)]), ("稍后出发", [])),
        ], talk(MIRA, *blocked))

    event(
        map_, "北堤案卷", 7, 10,
        page(priority=0, through=True),
        page(entry(
            PUBLIC, RAMP, "持勘误附页去接运坡",
            ("医棚收到的公报还把接令和上岸压成一个时刻。", "先去我左边的旧案卷处理新到的回执。"),
            ("改过的公报到了北堤。余舟愿意开接运坡。", "医棚有三张空床，转运簿却只有三箱药。", "拿这张附页去，看看当晚走的是哪条路。"),
        ), sprite="!Chest", index=2, on=SLUICE_CLOSED, outcome=PUBLIC),
        page(entry(
            SEALED, RELAY, "带三站回条去联络亭",
            ("北、中、南站的回条还没核齐。", "先去我左边的旧案卷处理新到的回执。"),
            ("三站准我们用联络亭核对医棚那晚的记录。", "带上回条。旧线路断着，得在亭里接通。", "露珂的封套留在这里。"),
        ), sprite="!Chest", index=2, on=SLUICE_CLOSED, outcome=SEALED),
        page([
            *text("北堤公开附页", "医棚三名病患经中转台、药索转移。", "公会图上补画了高台接运坡，担架留在坡口。"),
            *talk(MIRA, "余舟今早把接运坡钥匙挂到医棚门内。", "下次夜汛，值班的人一伸手就能拿到。"),
            *choices(("回北堤医棚", teleport(WARD, 9, 12, 8)), ("合上案卷", [])),
        ], sprite="!Chest", index=2, direction=8, on=FINISHED, outcome=PUBLIC),
        page([
            *text("北堤三站回条", "三站各留路线、人数和最后交接时刻。", "病患姓名存于医棚，证人署名继续封存。"),
            *talk(MIRA, "三站约好了，每次交接按人头回一声。", "回条等到第三声才算收完。"),
            *choices(("回北堤医棚", teleport(WARD, 9, 12, 8)), ("合上案卷", [])),
        ], sprite="!Chest", index=2, direction=8, on=FINISHED, outcome=SEALED),
    )


def ramp_map(template):
    ramp = room(template, RAMP_NAME, bgm="Dungeon2")
    ramp["note"] = "<DikeDrill>"
    paint(ramp, 0, 0, 0, 18, 14, 1536)
    paint(ramp, 0, 1, 1, 17, 13, 7040)
    paint(ramp, 0, 3, 2, 16, 5, 1568)
    paint(ramp, 0, 4, 7, 14, 8, 1572)
    paint(ramp, 0, 2, 10, 16, 13, 1571)
    paint(ramp, 0, 7, 6, 7, 6, 1543)
    paint(ramp, 0, 11, 9, 12, 9, 1543)
    # A blind pocket lets the player reach the south side of a cart at the second bend.
    paint(ramp, 0, 7, 9, 8, 9, 1572)
    paint(ramp, 0, 7, 10, 8, 10, 7040)
    paint(ramp, 0, 8, 14, 10, 14, 1571)
    paint(ramp, 1, 11, 8, 11, 8, 1629)
    paint(ramp, 1, 14, 4, 14, 4, 1631)
    paint(ramp, 5, 11, 8, 11, 8, LOAD_ZONE)
    paint(ramp, 5, 14, 4, 14, 4, HIGH_ZONE)
    decorate(ramp, (
        (2, 3, 2, 226), (2, 16, 2, 238), (2, 16, 5, 230),
        (2, 2, 10, 230), (2, 16, 11, 239), (2, 3, 13, 226),
        (2, 6, 2, 227),
    ))
    safe_exit(ramp)
    event(ramp, "堤工余舟", 4, 11,
          page(talk(YU, "公报的时刻改对了，我认这张附页。",
                    "低坡那晚断了，只能沿中转台折上高台。",
                    "空担架先上中转格，再上高台格。折向写在坡边路图上。"),
               sprite=YU[1], index=YU[2], fixed=False),
          page(talk(YU, "空担架推得过来，当夜的人就是这么接走的。",
                    "中转台记录了三张床。去高台门找秦禾。"),
               sprite=YU[1], index=YU[2], fixed=False, on=ARRIVED))
    event(ramp, "接运坡路图", 9, 10,
          page(text("朝担架走，能从身后推它。卡住可面向担架按 E 归位。",
                    "南段沿右口往东推，再北推入中转格。",
                    "中段向西推到左列。从左边窄格绕到车后，北推上高台巷，再东推入高台格。"), tile=145))
    event(ramp, "空担架", *CART_START,
          page([
              *text("空担架可以送回出发线。已记下的床牌保留。"),
              *choices(("把空担架归位", [se("Move1"), command(203, 0, 0, *CART_START, 2)]), ("继续推演", [])),
          ], tile=398),
          page(text("空担架已经送到。三张床牌都对上了。"), tile=398, on=ARRIVED),
          note="<DikeCart>")
    event(ramp, "高台医棚门", 13, 3,
          page(text("先把空担架推过中转格，再送到高台格。"), sprite="!Door1", index=6),
          page([
              *text("床牌箱有三块木牌，对应三副担架。", "接运记录。最后一副担架于 21:24 到高台。"),
              *teleport(WARD, 9, 12, 8),
          ], sprite="!Door1", index=6, on=ARRIVED))
    return ramp


def relay_map(template):
    relay = room(template, RELAY_NAME, bgm="Dungeon1", bgs="Drips")
    relay["note"] = "<DikeRelay>"
    paint(relay, 0, 0, 0, 18, 14, 1536)
    paint(relay, 0, 1, 1, 17, 13, 7040)
    paint(relay, 0, 2, 3, 16, 12, 1571)
    paint(relay, 0, 4, 4, 12, 10, 1572)
    paint(relay, 0, 7, 13, 11, 14, 1571)
    decorate(relay, (
        (2, 3, 3, 238), (2, 15, 4, 226), (2, 15, 9, 239),
        (2, 3, 11, 230), (2, 3, 7, 95),
    ))
    safe_exit(relay, bgs=True)
    event(relay, "联络亭配线图", 9, 11,
          page(text("转接片按 E 顺时针转一格。相邻两端对齐，线才接通。",
                    "从左下方电源起：左下弯片两次，下横一次，南侧分线三次，右下弯一次，上侧分线一次。",
                    "三站灯亮后线路锁定。维护门按北站、中站、南站的顺序收原记。"), tile=145))
    event(relay, "联络亭电源", 5, 10,
          page(text("电源向北送电。顺着接合的两端，找下一片转接片。")), note="<DikeWire:1><DikeSource>")
    for (name, x, y, mask), var in zip((
        ("左下弯片", 5, 8, 9), ("下横接片", 7, 8, 5), ("南侧分线片", 9, 8, 7),
        ("右下弯片", 11, 8, 12), ("上侧分线片", 9, 6, 14),
    ), TURN_IDS):
        event(relay, name, x, y,
              page([command(122, var, var, 1, 0, 1), se("Switch1", 55)]),
              page(text("三站已接通，这片线路已锁定。"), on=LINKED), note=f"<DikeWire:{mask},{var}>")
    for name, x, y, mask, id_, lines in (
        ("北站原记", 9, 4, 4, NORTH_LOG, (
            "21:12 北站接令。回水涌到低坡，木栈道断裂。",
            "巡堤人看见余舟在中转台接过第一副担架。",
        )),
        ("中站原记", 7, 6, 2, MID_LOG, (
            "中站货索出过「三箱药」。船工抄的是货牌。",
            "原单边上还钉着三块床号牌。",
        )),
        ("南站原记", 11, 6, 4, SOUTH_LOG, (
            "21:24 第三副担架到高台。南站报到三人。",
            "医棚床号交还医师，公报只誊成送达三箱。",
        )),
    ):
        event(relay, name, x, y,
              page(text("接收灯还没同步。先把三站线路接通。")),
              page([se("Book1", 58), switch(id_), *text(*lines)], on=LINKED),
              page(text(*lines), on=id_), note=f"<DikeWire:{mask}><DikeStation>")
    needs_logs = []
    for id_, hint in (
        (NORTH_LOG, "先取北站原记，确认低坡什么时候断。"),
        (MID_LOG, "还要中站原记，核对三箱药的货牌。"),
        (SOUTH_LOG, "最后取南站原记，核对第三副担架到达时刻。"),
    ):
        needs_logs.extend(when(switched(id_, False), [*text(hint), command(115)]))
    event(relay, "医棚维护门", 13, 3,
          page([*needs_logs,
                *text("三份原记对上了。医棚主事在下一个房间。"),
                command(246, 1), *teleport(WARD, 9, 12, 8)], sprite="!Door1", index=6))
    return relay


def ward_map(template):
    ward = room(template, WARD_NAME, bgm="GreyoakTown")
    paint(ward, 0, 0, 0, 18, 14, 1536)
    paint(ward, 0, 3, 1, 15, 13, 7040)
    paint(ward, 0, 4, 3, 14, 12, 1568)
    paint(ward, 0, 8, 6, 10, 14, 1571)
    for x in (5, 9, 13):
        paint(ward, 2, x, 4, x, 4, 390)
        paint(ward, 2, x, 5, x, 5, 398)
    decorate(ward, (
        (3, 4, 3, 87), (2, 4, 4, 95), (3, 14, 3, 87), (2, 14, 4, 95),
        (2, 4, 8, 226), (2, 14, 8, 227), (2, 4, 11, 238), (2, 14, 11, 239),
    ))
    safe_exit(ward)
    event(ward, "三张空床的便签", 6, 6,
          page(text("床一、床二、床三。用过的床牌留在架上。", "当夜病患移到高台，床上还盖着原来的被子。"), tile=145))
    event(ward, "货索交接单", 12, 6,
          page(text("21:24，三副担架到高台。抄送单改记为三箱药。", "21:27，露珂离开旧引水所，在北站登记上岸。"), tile=145))

    account = [
        *talk(QIN, "北站一接令，回水就顶上低坡。木栈道断了。",
              "棚里还有三个离不开担架的人。夜签只放货车。"),
        *talk(QIN, "我把三副担架写成三箱药。",
              "余舟在中转台接走第一副，船工用药索吊上高台。",
              "到 21:24，这里的三张床才空。"),
        *talk(HERO, "岑望保住了北堤的梁。",
              "三个人是你们沿着药索，一副一副接出去的。"),
        *talk(QIN, "后来写「人员已清」的人，没来过这三张床。",
              "去补那行记录。接了几个，就写几个。"),
    ]
    public = [
        *account,
        *choices(
            ("把接运坡写进公开附页", [
                se("Book1", 76), switch(FINISHED),
                *text("第四章　那晚的三副担架",
                      "公报补入撤离路线和三名病患的交接时刻。",
                      "医棚公布床号，担架和高台钥匙归值夜人交接。"),
            ]),
            ("先看看医棚记录", []),
        ),
    ]
    sealed = [
        *account,
        *choices(
            ("请三站分别补齐交接记录", [
                se("Book1", 76), switch(FINISHED),
                *text("第四章　那晚的三副担架",
                      "北、中、南站各保存路线、人数和最后交接时刻。",
                      "值班人逐站核对担架数，姓名留在医棚。"),
            ]),
            ("先看看医棚记录", []),
        ),
    ]
    event(ward, "医师秦禾", 9, 7,
          page(public, sprite=QIN[1], index=QIN[2], outcome=PUBLIC, fixed=False),
          page(sealed, sprite=QIN[1], index=QIN[2], outcome=SEALED, fixed=False),
          page(talk(QIN, "接运坡写进了公报。那三副担架摆在门口。",
                    "以后换班，钥匙递给下一个值夜的人。"),
               sprite=QIN[1], index=QIN[2], on=FINISHED, outcome=PUBLIC, fixed=False),
          page(talk(QIN, "三站今早试了一遍交接。每站数完都回一声。",
                    "我听到第三声，才把床牌收起来。"),
               sprite=QIN[1], index=QIN[2], on=FINISHED, outcome=SEALED, fixed=False))
    return ward


def enable_plugin(name="DikeFieldwork", description="北堤担架推演与三站联络线路", root=None):
    js = (Path(root) if root is not None else DATA.parent) / "js"
    if not (js / "plugins" / (name + ".js")).is_file():
        raise FileNotFoundError(f"Copy the {name} plugin into the editable game first")
    manifest = js / "plugins.js"
    source = manifest.read_text(encoding="utf-8-sig")
    begin, end = source.index("[", source.index("var $plugins")), source.rindex("]") + 1
    plugins = json.loads(source[begin:end])
    item = next((entry for entry in plugins if entry["name"] == name), None)
    if item and item["status"]:
        return False
    if item:
        item["status"] = True
    else:
        plugins.append({"name": name, "status": True, "description": description,
                        "parameters": {}})
    manifest.write_text(source[:begin] + "[\n" + ",\n".join(
        json.dumps(entry, ensure_ascii=False, separators=(",", ":")) for entry in plugins
    ) + "\n]" + source[end:], encoding="utf-8")
    return True


def build():
    template = load("Map008.json")
    system, guild, infos = load("System.json"), load("Map002.json"), load("MapInfos.json")
    old_labels = (system["switches"][:], system["variables"][:])
    extend(guild, system)
    for id_, label in (
        (STARTED, "第四章北堤医棚调查已接取"), (FINISHED, "第四章北堤医棚已结案"),
        (LOADED, "接运坡中转床牌已取得"), (ARRIVED, "接运坡担架已送达"),
        (LINKED, "三站联络线路已同步"), (NORTH_LOG, "北站医棚原记已收到"),
        (MID_LOG, "中站医棚原记已收到"), (SOUTH_LOG, "南站医棚原记已收到"),
    ):
        reserve(system["switches"], id_, label)
    for i, id_ in enumerate(TURN_IDS, 1):
        reserve(system["variables"], id_, f"北堤转接片{i}转动次数")
    reserve(system["variables"], LINK_COUNT, "北堤已通电站数")
    for id_, name in ((RAMP, RAMP_NAME), (RELAY, RELAY_NAME), (WARD, WARD_NAME)):
        add_map_info(infos, id_, name, parent_id=2)
    guild_case(guild)
    ward = ward_map(template)
    ward_file = f"Map{WARD:03}.json"
    if (DATA / ward_file).is_file():
        followup = next((e for e in load(ward_file)["events"] if e and e["name"] == WARD_FOLLOWUP), None)
        if followup:
            event(ward, WARD_FOLLOWUP, followup["x"], followup["y"], *followup["pages"], note=followup["note"])
    files = {
        "Map002.json": guild, "MapInfos.json": infos, "Map016.json": ramp_map(template),
        "Map017.json": relay_map(template), ward_file: ward,
    }
    changed = ["plugins.js"] if enable_plugin() else []
    changed.extend(name for name, value in files.items() if save(name, value))
    if changed or old_labels != (system["switches"], system["variables"]):
        system["versionId"] += 1
        if save("System.json", system):
            changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Chapter Four files are up to date.")


if __name__ == "__main__":
    build()
