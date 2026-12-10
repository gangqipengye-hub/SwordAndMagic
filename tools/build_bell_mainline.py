"""Connect the Grey Oak verdict to the Chapter Two entrance and archive."""

from build_bell_story import (
    CLOSED as CASE_CLOSED,
    DATA,
    DECISION,
    HERO,
    LUOKE,
    MIRA,
    choices,
    command,
    event,
    load,
    page,
    reserve,
    save,
    se,
    switch,
    talk,
    text,
    when,
)


CHAPTER_TWO = 43
FINAL_BOSS = 53
SIDE_WALL = 48
ROUTE_DONE, HEARING_STARTED, SWORD_GUARD, LAMP_GUARD, SERVICE_BOLT, SPIKES_OFF = range(79, 85)
FLOW = 12
PUBLIC, SEALED = 1, 2
PUBLIC_MAP, SEALED_MAP = 12, 13
PUBLIC_NAME = "王都水门·公验厅"
SEALED_NAME = "王都水门·检修支渠"
CHIEF = ("公会会长", "People1", 4)


def var_equals(id_, value):
    return [1, id_, 0, value, 0]


def switched(id_, on=True):
    return [0, id_, 0 if on else 1]


def verdict(public, sealed):
    return when(switched(CASE_CLOSED), [
        *when(var_equals(DECISION, PUBLIC), public),
        *when(var_equals(DECISION, SEALED), sealed),
    ])


def insert_scene(scene, key, lines, before):
    commands = scene["list"]
    start = command(108, "王都回执·" + key)
    end = command(108, "王都回执·" + key + "结束")
    if start in commands:
        a = commands.index(start)
        b = commands.index(end, a + 1)
        del commands[a:b + 1]
    anchor = next(i for i, entry in enumerate(commands) if before(entry))
    commands[anchor:anchor] = [start, *lines, end]


def teleport(map_id, x, y, direction):
    return [se("Move1", 68), command(201, 0, map_id, x, y, direction, 0)]


def room(template, name, *, bgm, bgs=""):
    return {
        **template,
        "autoplayBgm": True, "autoplayBgs": bool(bgs),
        "bgm": {"name": bgm, "pan": 0, "pitch": 100, "volume": 54},
        "bgs": {"name": bgs, "pan": 0, "pitch": 100, "volume": 38},
        "battleback1Name": "", "battleback2Name": "", "specifyBattleback": False,
        "displayName": name, "width": 19, "height": 15, "note": "",
        "encounterList": [], "events": [None], "data": [0] * (19 * 15 * 6),
    }


def paint(map_, layer, x1, y1, x2, y2, tile):
    w, h = map_["width"], map_["height"]
    for y in range(y1, y2 + 1):
        for x in range(x1, x2 + 1):
            map_["data"][(layer * h + y) * w + x] = tile


def decorate(map_, entries):
    for layer, x, y, tile in entries:
        paint(map_, layer, x, y, x, y, tile)


def return_to_road(map_, *, bgs=False):
    fade = [command(246, 1)] if bgs else []
    event(map_, "返回落日风车古道", 9, 14,
          page([*fade, *teleport(7, 3, 7, 2)], priority=0, trigger=1, through=True))


def public_hall(template):
    hall = room(template, PUBLIC_NAME, bgm="Dungeon2")
    paint(hall, 0, 0, 0, 18, 14, 1536)
    paint(hall, 0, 1, 1, 17, 13, 7040)
    paint(hall, 0, 2, 3, 16, 11, 1568)
    paint(hall, 0, 8, 2, 10, 13, 1572)
    paint(hall, 0, 6, 12, 12, 13, 1568)
    paint(hall, 0, 8, 14, 10, 14, 1572)
    paint(hall, 0, 1, 3, 17, 3, 7040)
    paint(hall, 0, 9, 3, 9, 3, 1572)
    paint(hall, 4, 2, 3, 2, 11, 5)
    decorate(hall, (
        (3, 3, 3, 188), (2, 3, 4, 196), (3, 15, 3, 188), (2, 15, 4, 196),
        (3, 2, 8, 87), (2, 2, 9, 95), (3, 16, 8, 87), (2, 16, 9, 95),
        (2, 5, 3, 226), (2, 13, 3, 227), (2, 6, 7, 238), (2, 12, 7, 239),
        (2, 5, 11, 230), (2, 13, 11, 231),
    ))
    return_to_road(hall)

    event(hall, "公验见证人露珂", 6, 10,
          page(talk(LUOKE, "你贴的那张纸送到了这里。", "王都给我留了一个见证席，也给我开了停职书。",
                    "我会坐在这里。你把回执递进公验台。"),
               sprite=LUOKE[1], index=LUOKE[2], fixed=False),
          page(talk(LUOKE, "你到了回廊，就拉公验检修柄。", "巡检时停地刺是公验人的权利。", "我的名字刻上去了，你替我用一次。"),
               sprite=LUOKE[1], index=LUOKE[2], on=SWORD_GUARD, also=LAMP_GUARD, fixed=False))

    event(hall, "正门公验台", 9, 10,
          page([
              *text("公验台对上了两份回执的署名。", "铜片翻到另一面，刻着「私断警钟，待核」。"),
              *talk(LUOKE, "它只认那份处罚书。"),
              *talk(HERO, "我来拦住守档卫兵。你坐好，把话说完。"),
              se("Bell2", 78, 86), switch(HEARING_STARTED),
          ], tile=177),
          page(text("公验进行中。守档卫兵还卡着北门。"), tile=177, on=HEARING_STARTED),
          page(text("铜片已经翻回正面。见证人的名字留在台上。"),
               tile=177, on=SWORD_GUARD, also=LAMP_GUARD))

    for name, x, y, id_, off, sprites, index in (
        ("守档剑卫", 6, 5, 13, SWORD_GUARD, "Monster", 5),
        ("守档巡灯", 12, 5, 14, LAMP_GUARD, "Evil", 0),
    ):
        event(hall, name, x, y,
              page(priority=0, through=True),
              page(sprite=sprites, index=index, on=HEARING_STARTED, fixed=False),
              page(priority=0, through=True, on=off),
              note=f"<arpgEnemy:{id_}><arpgKillSwitch:{off}>")

    one_bolt = text("还有守档卫兵在厅内。北门还有一枚铜闩。")
    two_bolts = text("北门扣着两枚铜闩。还有守档卫兵在厅内。")
    event(hall, "公验铜门", 9, 3,
          page(text("北门扣着两枚铜闩。去公验台递交回执。"), sprite="!Door1", index=6),
          page([
              *when(switched(SWORD_GUARD, False), [
                  *when(switched(LAMP_GUARD, False), two_bolts, one_bolt),
              ], [
                  *when(switched(LAMP_GUARD), two_bolts, one_bolt),
              ]),
          ], sprite="!Door1", index=6, on=HEARING_STARTED),
          page([
              *talk(LUOKE, "那晚我扶住回水轮，三个人都上了岸。", "这是我在公验席说的第三遍。"),
              *text("铜门认下了这份证词。公验检修柄也已解锁。"),
              switch(ROUTE_DONE), *teleport(8, 12, 16, 8),
          ], sprite="!Door1", index=6, on=SWORD_GUARD, also=LAMP_GUARD))
    return hall


def service_channels(template):
    channels = room(template, SEALED_NAME, bgm="Dungeon1", bgs="Drips")
    paint(channels, 0, 0, 0, 18, 14, 1536)
    paint(channels, 0, 1, 1, 17, 13, 7040)
    paint(channels, 0, 2, 2, 8, 5, 1568)
    paint(channels, 0, 10, 2, 16, 5, 1568)
    paint(channels, 0, 1, 6, 17, 7, 2048)
    paint(channels, 0, 2, 8, 16, 12, 1571)
    paint(channels, 0, 8, 13, 10, 14, 1571)
    for x in (5, 13):
        paint(channels, 0, x, 6, x, 7, 1543)
        decorate(channels, (
            (2, x - 1, 6, 112), (2, x + 1, 6, 116),
            (2, x - 1, 7, 120), (2, x + 1, 7, 124),
        ))
    decorate(channels, (
        (2, 3, 3, 239), (2, 7, 3, 226), (2, 11, 3, 227),
        (2, 15, 3, 238), (2, 3, 9, 230), (2, 15, 9, 230),
        (2, 4, 11, 238), (2, 14, 11, 239),
    ))
    return_to_road(channels, bgs=True)

    event(channels, "露珂的检修图", 7, 11,
          page([
              *text("露珂的检修图", "有人把两道桥画在同一条管路上。", "水流进哪边，那边的过水栅就会压下。"),
              *text("先到西室拔开插销，再回来换水。", "东室的盖板通往王都的铭牌密室。", "图右下角只标了一行工号。"),
          ], tile=145))

    event(channels, "支渠分水轮", 9, 10,
          page([
              *when(var_equals(FLOW, 0), text("两段栅都压着。分水轮能腾出一边的通道。")),
              *when(var_equals(FLOW, 1), text("水正在流向东槽。西桥可以通行。")),
              *when(var_equals(FLOW, 2), text("水正在流向西槽。东桥可以通行。")),
              *choices(
                  ("引水向东，抬西桥栅", [
                      se("Water3", 66, 88), command(122, FLOW, FLOW, 0, 0, 1),
                      *text("西栅升起，东槽压紧。"),
                  ]),
                  ("引水向西，抬东桥栅", [
                      se("Water3", 66, 96), command(122, FLOW, FLOW, 0, 0, 2),
                      *text("东栅升起，西槽压紧。"),
                  ]),
              ),
          ], sprite="!Switch1", index=3))

    west_closed = text("西栅被水压顶住。让水流向东槽才能过去。")
    event(channels, "西桥过水栅", 5, 7,
          page(west_closed, sprite="!Door1", index=6),
          page(through=True, priority=0, outcome=1, variable_id=FLOW),
          page(west_closed, sprite="!Door1", index=6, outcome=2, variable_id=FLOW))
    event(channels, "东桥过水栅", 13, 7,
          page(text("东栅被水压顶住。让水流向西槽才能过去。"), sprite="!Door1", index=6),
          page(through=True, priority=0, outcome=2, variable_id=FLOW))

    event(channels, "西室检修插销", 5, 4,
          page([se("Switch1"), switch(SERVICE_BOLT),
                *text("西室插销拔开了。东室盖板已经松动。", "回去转分水轮，就能从东边出去。")],
               sprite="!Switch1", index=0),
          page(text("插销已经拔开。"), sprite="!Switch1", index=2, direction=6, on=SERVICE_BOLT))
    event(channels, "东室检修盖板", 13, 3,
          page(text("盖板的插销连在对岸。先到西室把它拔开。"), sprite="!Door1", index=6),
          page([
              *text("从内侧推开石板，铭牌密室就在前面。", "石板重新卡进导轨，回廊现在也能从这里通过。"),
              se("Door2", 73), switch(SIDE_WALL), switch(ROUTE_DONE), command(246, 1),
              *teleport(8, 21, 11, 4),
          ], sprite="!Door1", index=6, on=SERVICE_BOLT))
    return channels


def road_entrance(road):
    arrival = next(e for e in road["events"] if e and e["name"] == "进入王都遗迹")
    route = [
        *when(switched(ROUTE_DONE), [
            *when(var_equals(DECISION, SEALED), [*teleport(8, 21, 11, 4), command(115)]),
        ], [
            *verdict(
                [*text("档案台传来钟讯，公验见证人已经入席。"), *teleport(PUBLIC_MAP, 9, 12, 8), command(115)],
                [*text("署名封套内的检修图，指向水门底下的支渠。"), *teleport(SEALED_MAP, 9, 12, 8), command(115)],
            ),
        ]),
    ]
    insert_scene(arrival["pages"][0], "古道分流", route, lambda entry: entry["code"] == 250)


def guild_scenes(guild):
    chief = next(e for e in guild["events"] if e and e["name"] == "公会会长")
    briefing = verdict(
        talk(CHIEF, "带署名的更正已经送到王都。", "他们叫露珂去正门公验，信回得比她想的快。", "古道尽头见她，带上这份回执。"),
        talk(CHIEF, "米拉寄去的公文只更正了人数。", "露珂把检修图夹进封套，图上写了出入口。", "到古道尽头再拆封。"),
    )
    insert_scene(chief["pages"][3], "会长出发前", briefing, lambda entry: entry["code"] == 102)
    insert_scene(chief["pages"][4], "会长补告知",
                 when(switched(ROUTE_DONE, False), briefing), lambda entry: entry["code"] == 0)
    for entry in chief["pages"][5]["list"]:
        if entry["code"] == 401 and entry["parameters"] == ["全章节主线圆满制霸！感谢游玩与热爱！"]:
            entry["parameters"] = ["第二章结束。到米拉桌边可以继续调查落闸令。"]
    event(guild, "王都归档回执", 12, 10,
          page(priority=0, through=True),
          page([
              *text("王都归档回执", "洪水调查准予覆核。公验见证人：露珂。", "已传唤原落闸令的签发人。"),
              *talk(MIRA, "她知道下一次问询在哪天。", "今早她叫我留出两张椅子，一张给自己。"),
              *text("落闸案的案卷在米拉桌边。"),
          ], sprite="!Other1", index=3, on=ROUTE_DONE, also=FINAL_BOSS, outcome=PUBLIC),
          page([
              *text("王都归档回执", "洪水调查准予覆核。证词附卷，署名由当事人保管。", "令沿河各站按最后一人的上岸记录复验。"),
              *talk(MIRA, "维修队拿走了公开的时间表。", "露珂说等他们把钟修好，她回来看看。"),
              *text("落闸案的案卷在米拉桌边。"),
          ], sprite="!Other1", index=3, on=ROUTE_DONE, also=FINAL_BOSS, outcome=SEALED))


def corridor_scenes(corridor):
    spikes = [e for e in corridor["events"] if e and "<arpgSpike:" in e["note"]]
    for e in spikes:
        tag = f"<arpgSpikeOffSwitch:{SPIKES_OFF}>"
        if tag not in e["note"]:
            e["note"] += tag
    event(corridor, "公验检修柄", 13, 15,
          page(priority=0, through=True),
          page([
              *text("铜牌上添了露珂的签名，回廊进入公验检修。"),
              se("Switch1", 72), switch(SPIKES_OFF),
              *text("四处地刺都收进了石缝。", "金星和蓝月石板仍负责打开北殿门。"),
          ], sprite="!Switch1", index=1, on=ROUTE_DONE, outcome=PUBLIC),
          page(text("检修柄锁在停针位。回廊地刺已隔离。"),
               sprite="!Switch1", index=2, direction=6, on=SPIKES_OFF, outcome=PUBLIC),
          page(priority=0, through=True, on=ROUTE_DONE, outcome=SEALED))


def star_archive(observatory):
    event(observatory, "星象原始记录", 11, 5,
          page(priority=0, through=True),
          page(verdict(
              text("星象原始记录", "落闸令先于最后一人上岸。公验台收进了反对书。", "见证人一栏写着露珂。"),
              text("星象原始记录", "落闸令先于最后一人上岸。", "两张时间表可以公开，封套依旧留给证人。"),
          ), tile=177, on=ROUTE_DONE, also=52))


def finale(throne):
    ending = next(e for e in throne["events"] if e and e["name"] == "第二章终幕与片尾")
    insert_scene(ending["pages"][1], "王座归档", when(switched(ROUTE_DONE), verdict(
        [
            *talk(HERO, "王座里也留着一张落闸令。", "露珂拦下的那道命令，原来是从这里发出去的。"),
            *text("给公会的回执随当夜的底稿送出。", "在王都的复核席上，露珂有一个写着名字的位置。"),
        ],
        [
            *talk(HERO, "王座里也留着一张落闸令。", "我把它和上岸时间抄在一张纸上。"),
            *text("公会收到王都回执。各站须拿着两张记录重查落闸时间。", "露珂的署名随拆封权一同交还本人。"),
        ],
    )), lambda entry: entry["code"] == 101 and entry["parameters"][0] == "")


def add_map_info(infos, id_, name, parent_id=7):
    filename = f"Map{id_:03d}.json"
    if (DATA / filename).exists() and load(filename)["displayName"] != name:
        raise ValueError(f"{filename} is already in use")
    if id_ >= len(infos):
        infos.extend([None] * (id_ + 1 - len(infos)))
    if infos[id_] is None:
        infos[id_] = {"id": id_, "expanded": False, "name": name,
                      "order": 1 + max(m["order"] for m in infos if m),
                      "parentId": parent_id, "scrollX": 456, "scrollY": 360}
    elif infos[id_]["name"] != name:
        raise ValueError(f"Map list entry {id_} is already in use")


def build():
    system = load("System.json")
    old_labels = (system["switches"][:], system["variables"][:])
    for id_, label in (
        (ROUTE_DONE, "王都水门分支已通行"), (HEARING_STARTED, "公验已递交回执"),
        (SWORD_GUARD, "公验剑卫已击败"), (LAMP_GUARD, "公验巡灯已击败"),
        (SERVICE_BOLT, "支渠西室插销已开启"), (SPIKES_OFF, "回廊地刺已停用"),
    ):
        reserve(system["switches"], id_, label)
    reserve(system["variables"], FLOW, "王都支渠分水方向")

    infos = load("MapInfos.json")
    add_map_info(infos, PUBLIC_MAP, PUBLIC_NAME)
    add_map_info(infos, SEALED_MAP, SEALED_NAME)
    guild, road, corridor, observatory, throne = [
        load(f"Map{id_:03d}.json") for id_ in (2, 7, 8, 9, 10)
    ]
    public = public_hall(corridor)
    sealed = service_channels(corridor)
    guild_scenes(guild)
    road_entrance(road)
    corridor_scenes(corridor)
    star_archive(observatory)
    finale(throne)
    files = {
        "Map002.json": guild, "Map007.json": road, "Map008.json": corridor,
        "Map009.json": observatory, "Map010.json": throne, "Map012.json": public,
        "Map013.json": sealed, "MapInfos.json": infos,
    }
    changed = [name for name, value in files.items() if save(name, value)]
    if changed or old_labels != (system["switches"], system["variables"]):
        system["versionId"] += 1
        if save("System.json", system):
            changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Mainline files are up to date.")


if __name__ == "__main__":
    build()
