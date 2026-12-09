"""Build the Grey Oak investigation as editable RPG Maker MV events."""

import json
from pathlib import Path


DATA = Path(__file__).resolve().parents[1] / "game" / "data"
MAP_ID = 11
MAP_NAME = "灰橡镇·旧引水所"
ACCEPTED, BLED, OPENED, ROSTER, WHEEL, CORD, VERIFIED, CLOSED = range(71, 79)
DECISION = 11
MIRA = ("米拉", "People1", 7)
LUOKE = ("露珂", "People4", 3)
HERO = (r"\N[1]", "HeroineDusk", 0)


def command(code, *parameters, indent=0):
    return {"code": code, "indent": indent, "parameters": list(parameters)}


def block(commands):
    return [{**entry, "indent": entry["indent"] + 1} for entry in commands] + [command(0, indent=1)]


def text(*lines, face="", face_index=0):
    return [command(101, face, face_index, 0, 2), *[command(401, line) for line in lines]]


def talk(speaker, *lines):
    name, face, index = speaker
    return text(r"\C[14]" + name + r"\C[0]", *lines, face=face, face_index=index)


def choices(*options):
    labels = [label for label, _ in options]
    result = [command(102, labels, -2, 0, 2, 0)]
    for index, (label, actions) in enumerate(options):
        result.extend([command(402, index, label), *block(actions)])
    return result + [command(404)]


def when(condition, actions, otherwise=None):
    result = [command(111, *condition), *block(actions)]
    if otherwise is not None:
        result.extend([command(411), *block(otherwise)])
    return result + [command(412)]


def switch(id_, on=True):
    return command(121, id_, id_, 0 if on else 1)


def se(name, volume=65, pitch=100):
    return command(250, {"name": name, "volume": volume, "pitch": pitch, "pan": 0})


def page(actions=(), *, sprite="", index=0, tile=0, direction=2, on=None, also=None,
         outcome=None, variable_id=DECISION, priority=1, trigger=0, through=False, fixed=True):
    return {
        "conditions": {
            "actorId": 1, "actorValid": False, "itemId": 1, "itemValid": False,
            "selfSwitchCh": "A", "selfSwitchValid": False, "switch1Id": on or 1,
            "switch1Valid": on is not None, "switch2Id": also or 1, "switch2Valid": also is not None,
            "variableId": variable_id, "variableValid": outcome is not None, "variableValue": outcome or 0,
        },
        "directionFix": fixed,
        "image": {"tileId": tile, "characterName": sprite, "direction": direction,
                  "pattern": 1, "characterIndex": index},
        "list": [*actions, command(0)],
        "moveFrequency": 3,
        "moveRoute": {"list": [{"code": 0, "parameters": []}], "repeat": True, "skippable": False, "wait": False},
        "moveSpeed": 3, "moveType": 0, "priorityType": priority, "stepAnime": False,
        "through": through, "trigger": trigger, "walkAnime": True,
    }


def event(map_, name, x, y, *pages, note=""):
    events = map_["events"]
    existing = next((entry for entry in events if entry and entry["name"] == name), None)
    id_ = existing["id"] if existing else len(events)
    if any(entry and (entry["x"], entry["y"]) == (x, y) and entry["id"] != id_ for entry in events):
        raise ValueError(f"{name} shares its tile with another event")
    entry = {"id": id_, "name": name, "note": note, "pages": list(pages), "x": x, "y": y}
    if existing:
        events[id_] = entry
    else:
        events.append(entry)


def rewrite(event_, lines):
    messages = [entry for entry in event_["pages"][0]["list"] if entry["code"] == 401]
    if len(messages) < len(lines):
        raise ValueError(f"Unexpected dialogue in {event_['name']}")
    for entry, line in zip(messages, lines):
        entry["parameters"][0] = line


def guild_events(guild):
    def clerk(actions, **kwargs):
        return page(actions, sprite=MIRA[1], index=MIRA[2], fixed=False, **kwargs)

    accepted = [
        switch(ACCEPTED), se("Book1"),
        *talk(MIRA, "旧引水所的铁梯就在我左手边。", "里面还能听见回水声。先看看压力表。"),
    ]
    public_report = [
        command(122, DECISION, DECISION, 0, 0, 1),
        *talk(MIRA, "好。旧报告和新证词并排贴。", "我既然抄过那份旧的，也会在新的上面署名。"),
    ]
    sealed_report = [
        command(122, DECISION, DECISION, 0, 0, 2),
        *talk(MIRA, "我会公开更正人数。她的名字封进内档。", "封条留两枚，一枚给她。以后由她来拆。"),
    ]
    close_case = [
        switch(CLOSED), command(122, 10, 10, 1, 0, 1), command(125, 0, 0, 80),
        command(126, 1, 0, 0, 1), se("Item1"),
        *text("委托完成　那晚没有钟声", "公会支付 80 G，并附上一瓶初级治疗药。"),
    ]
    event(
        guild, "档案员米拉", 6, 10,
        clerk([
            *talk(MIRA, "这张字条在公会退过三次。", "退回的理由都一样：查无第三人。"),
            *talk(MIRA, "洪水那晚，两名修闸工从旧引水所出来。", "我照着会长递来的底稿誊了名册。", "第三行上还有墨，人名却没了。"),
            *talk(HERO, "你想请我去找那个名字？"),
            *talk(MIRA, "我想请你去看一眼，再决定该信谁。"),
            *choices(("接下字条", accepted), ("稍后再说", [])),
        ]),
        clerk(talk(MIRA, "从我左手边的铁梯下去。", "找到线索后，在里面问问守闸的人。"), on=ACCEPTED),
        clerk([
            *talk(MIRA, "回水轮有人扶，钟绳也是人为割断的。", "够了。第三个人当晚在岗。"),
            *talk(MIRA, "实名可以跟旧报告一起公开。", "也可以先更正人数，把署名交她保管。", "她让你来定。"),
            *choices(("公开露珂的实名证词", public_report), ("更正记录，先封存署名", sealed_report)),
            *when([1, DECISION, 0, 1, 1], close_case),
        ], on=VERIFIED),
        clerk(talk(MIRA, "两份报告都贴出去了。", "早上有人来找露珂，说他欠她一声谢谢。"), on=CLOSED),
        clerk(talk(MIRA, "公告已经改成三人。署名还在她手里。", "她来过一趟，亲手把第二道封条盖好了。"), on=CLOSED, outcome=2),
    )
    event(
        guild, "旧引水所铁梯", 3, 11,
        page(text("铁梯通往旧引水所。钥匙由档案员米拉保管。"), sprite="!Door1", index=6),
        page([
            se("Move1"), command(201, 0, MAP_ID, 9, 12, 8, 0),
        ], sprite="!Door1", index=6, on=ACCEPTED),
    )
    event(
        guild, "更正公告", 6, 8,
        page(priority=0, through=True),
        page(text("旧引水所事故记录更正", "当晚三人值班，三人均已上岸。", "公开证词署名：露珂。誊录更正：米拉。"),
             sprite="!Other1", index=3, on=CLOSED),
        page(text("旧引水所事故记录更正", "当晚三人值班，三人均已上岸。", "证词已入档。守闸员可自行补录姓名。"),
             sprite="!Other1", index=3, on=CLOSED, outcome=2),
    )


def waterworks(template):
    w, h = 19, 15
    map_ = {
        **template,
        "autoplayBgm": True, "autoplayBgs": True,
        "bgm": {"name": "Dungeon2", "pan": 0, "pitch": 100, "volume": 47},
        "bgs": {"name": "Drips", "pan": 0, "pitch": 100, "volume": 36},
        "battleback1Name": "", "battleback2Name": "", "specifyBattleback": False,
        "width": w, "height": h, "displayName": MAP_NAME, "note": "",
        "encounterList": [], "events": [None], "data": [0] * (w * h * 6),
    }

    def tile(layer, x, y, id_):
        map_["data"][layer * w * h + y * w + x] = id_

    for y in range(h):
        for x in range(w):
            id_ = 1536
            if 1 <= x <= 17 and (1 <= y <= 2 or y == 13):
                id_ = 7040
            elif x in (1, 17) and (3 <= y <= 6 or 9 <= y <= 12):
                id_ = 7040
            elif 2 <= x <= 16 and 3 <= y <= 6:
                id_ = 1568
            elif 2 <= x <= 16 and 9 <= y <= 12:
                id_ = 1571
            elif 1 <= x <= 17 and 7 <= y <= 8:
                id_ = 2048
            if x == 9 and 7 <= y <= 8:
                id_ = 1543
            if 8 <= x <= 10 and 13 <= y <= 14:
                id_ = 1568
            tile(0, x, y, id_)
    for y in (3, 4, 5, 6, 9, 10, 11, 12):
        tile(4, 2, y, 5)
    for x, y, tile_id in (
        (3, 3, 239), (4, 3, 226), (14, 3, 227), (15, 3, 238),
        (3, 6, 231), (15, 6, 230), (2, 9, 227), (16, 9, 226),
        (2, 11, 238), (3, 12, 226), (15, 12, 231), (16, 11, 239),
        (8, 7, 112), (10, 7, 116), (8, 8, 120), (10, 8, 124),
    ):
        tile(2, x, y, tile_id)

    event(
        map_, "返回公会", 9, 14,
        page([command(246, 1), se("Move1"), command(201, 0, 2, 4, 11, 6, 0)],
             priority=0, trigger=1, through=True),
    )
    event(
        map_, "旧检修规程", 7, 11,
        page(text("旧检修规程", "进水未断，先把压力放走。", "听见气流从西侧排出，再闭东侧进水阀。"), tile=145),
    )
    event(
        map_, "压力表", 9, 10,
        page(text("表针顶在红刻线。进水管还在抖。"), sprite="!Switch1", index=4),
        page(text("表针回到了黄刻线。西侧泄压口正在排气。"), sprite="!Switch1", index=5, on=BLED),
        page(text("表针停在绿刻线。检修门升起，可以通过。"), sprite="!Switch1", index=6, on=OPENED),
    )
    event(
        map_, "西阀·泄压", 4, 10,
        page([se("Switch1"), switch(BLED), *text("西阀转开。管子里传出断断续续的气声。")],
             sprite="!Switch1", index=1),
        page(text("西阀开着。空气从阀口稳定排出。"),
             sprite="!Switch1", index=2, direction=6, on=BLED),
    )
    event(
        map_, "东阀·进水", 14, 10,
        page([
            se("Water1", 76, 88), command(224, [226, 132, 110, 103], 20, False),
            *text("东阀猛地回弹。水压还顶在门上。", "要先找一条能泄压的管路。"),
        ], sprite="!Switch1", index=0),
        page([
            se("Door2", 77, 94), switch(OPENED),
            *text("东阀关紧。桥上的检修门升了起来。"),
        ], sprite="!Switch1", index=1, on=BLED),
        page(text("东阀已经关紧。"), sprite="!Switch1", index=2, direction=6, on=OPENED),
    )
    event(
        map_, "检修门", 9, 7,
        page(text("水压抵住了检修门。近旁管路接着东西两只阀。"), sprite="!Door1", index=6),
        page(priority=0, through=True, on=OPENED),
    )

    for name, x, y, graphic, id_, lines in (
        ("划掉的名册", 5, 4, 145, ROSTER, ("名册写道：两名修闸工上岸，无其他人员在岗。", "还有一行被刀尖刮过。最后一个字是「珂」。")),
        ("回水轮", 9, 5, 95, WHEEL, ("老回水轮少了一根卡销。松手，轮子就会回弹。", "磨亮的握柄上，有一圈指节留下的深印。")),
        ("齐断的钟绳", 13, 4, 234, CORD, ("钟绳切口很平，断在能伸手够到的位置。", "旁边的铜牌写着：闻钟即落闸。")),
    ):
        event(
            map_, name, x, y,
            page([se("Book1", 55), switch(id_), *text(*lines)], tile=graphic),
            page(text(*lines), tile=graphic, on=id_),
        )

    missing = []
    for id_, hint in (
        (ROSTER, "柜上的名册还在。看看当晚到底写了几个人。"),
        (WHEEL, "你试着看一下回水轮。松手之后，它会怎样？"),
        (CORD, "钟绳垂在右边。断口能告诉你那晚出了什么事。"),
    ):
        missing.extend(when([0, id_, 1], [*talk(LUOKE, hint), command(115)]))

    proof = [
        switch(VERIFIED),
        *talk(LUOKE, "我一直扶着。那两个人从回水道爬出去。", "钟一响，外面的人就会落闸。", "我只好先割钟绳，再回去按住轮子。"),
        *talk(HERO, "所以名册上少的那个人，是你。"),
        *talk(LUOKE, "水退后我去还钥匙。会长问谁给我的。", "我说，是你给我的。", "第二天，名册上就没我了。"),
        *talk(LUOKE, "昨晚我托值夜人把几张字条带出门。", "回公会后，米拉会问你怎么登记。", "我的名字可以写。也可以等我哪天自己签。"),
        *text("向公会档案员米拉交付证词。"),
    ]
    event(
        map_, "守闸员露珂", 11, 3,
        page([
            *missing,
            *talk(LUOKE, "你都看过了。说说看，那晚回水道怎么开的？"),
            *choices(
                ("洪水把回水轮顶开了", talk(LUOKE, "水向关门的方向推。轮子一松手就会回去。")),
                ("有人一直扳住回水轮", proof),
                ("两名值班员提前撤走了", talk(LUOKE, "可名册原有第三行。钟绳的刀口也还在。")),
            ),
        ], sprite=LUOKE[1], index=LUOKE[2], fixed=False),
        page(talk(LUOKE, "回去吧。替我告诉米拉，那两个人都上岸了。"),
             sprite=LUOKE[1], index=LUOKE[2], on=VERIFIED, fixed=False),
        page(talk(LUOKE, "那两个修闸工让人捎话，问我什么时候回镇上。", "我说等水声小一点。今天就挺小。"),
             sprite=LUOKE[1], index=LUOKE[2], on=CLOSED, fixed=False),
        page(talk(LUOKE, "米拉把第二枚封条给了我。", "我把笔洗干净了。想签的时候，就签。"),
             sprite=LUOKE[1], index=LUOKE[2], on=CLOSED, outcome=2, fixed=False),
    )
    return map_


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8-sig"))


def save(name, content):
    file = DATA / name
    if file.exists() and load(name) == content:
        return False
    temporary = file.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(file)
    return True


def reserve(labels, index, name):
    if index >= len(labels):
        labels.extend([""] * (index + 1 - len(labels)))
    if labels[index] not in ("", None, name):
        raise ValueError(f"Already in use: {index} {labels[index]}")
    labels[index] = name


def build():
    town = load("Map001.json")
    guild = load("Map002.json")
    system = load("System.json")
    infos = load("MapInfos.json")
    story_filename = f"Map{MAP_ID:03d}.json"
    if (DATA / story_filename).is_file() and load(story_filename)["displayName"] != MAP_NAME:
        raise ValueError(f"{story_filename} is already in use")

    prologue = next(e for e in town["events"] if e and e["name"] == "开场序章")
    rewrite(prologue, (
        r"\C[5]\N[1]\C[0]",
        "裂隙合上了。脚边这张字条还沾着河泥。",
        "「两个人回来了。第三个也活着。」",
        r"\C[5]\N[1]\C[0]",
        "封蜡上刻着橡树。北面的公会也挂着橡树。",
        "先问问写信的是谁，再找回去的路。",
    ))
    town_guide = next(e for e in town["events"] if e and e["name"] == "镇民向导")
    rewrite(town_guide, (
        "镇民：",
        "找公会？往北走，认那两面旗。",
        "要查旧名字，就找左手边的米拉。",
        "她认得没人敢往新名册上写的人。",
    ))
    guild_events(guild)
    if len(infos) <= MAP_ID:
        infos.extend([None] * (MAP_ID + 1 - len(infos)))
    if infos[MAP_ID] is None:
        order = 1 + max(m["order"] for m in infos if m)
        infos[MAP_ID] = {"id": MAP_ID, "expanded": False, "name": MAP_NAME,
                         "order": order, "parentId": 2, "scrollX": 456, "scrollY": 360}
    elif infos[MAP_ID]["name"] != MAP_NAME:
        raise ValueError(f"Map list entry {MAP_ID} is already in use")

    old_labels = (system["switches"][:], system["variables"][:])
    for id_, label in zip(
        range(71, 79),
        ("引水所委托已接取", "引水所西阀已泄压", "引水所检修门开启", "引水所读过名册",
         "引水所查过回水轮", "引水所查过钟绳", "引水所证词已取得", "引水所委托已结案"),
    ):
        reserve(system["switches"], id_, label)
    reserve(system["variables"], DECISION, "引水所归档方式")

    files = {
        "Map001.json": town, "Map002.json": guild, "MapInfos.json": infos,
        story_filename: waterworks(load("Map008.json")),
    }
    changed = [name for name, value in files.items() if save(name, value)]
    if changed or old_labels != (system["switches"], system["variables"]):
        system["versionId"] += 1
        if save("System.json", system):
            changed.append("System.json")
    print("Updated: " + ", ".join(changed) if changed else "Story files are up to date.")


if __name__ == "__main__":
    build()
