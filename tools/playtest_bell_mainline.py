"""Play the two verdict paths and the original entrance in RPG Maker MV."""

import argparse
from pathlib import Path

from playtest_bell_story import Game, browser_test


def walk(game, x, y, direction, key):
    game.position(x, y, direction)
    game.key(key)


def trigger_from(game, x, y, direction, key):
    game.position(x, y, direction)
    page = game.page
    map_id = page.evaluate("() => $gameMap.mapId()")
    page.wait_for_function("() => $gamePlayer.canMove() && !$gamePlayer.isMoving()")
    page.keyboard.down(key)
    try:
        page.wait_for_function(
            """id => $gameMap.mapId() !== id || $gamePlayer.isTransferring() || $gameMessage.isBusy()""",
            arg=map_id, timeout=4500,
        )
    except Exception:
        print(page.evaluate("""() => ({
            map: $gameMap.mapId(), player: [$gamePlayer.x,$gamePlayer.y,$gamePlayer.direction()],
            event: $gameMap._interpreter.eventId(), text: $gameMessage.allText(),
            loading: Graphics._errorPrinter && Graphics._errorPrinter.textContent
        })"""))
        raise
    finally:
        page.keyboard.up(key)


def arrive_at_ruins(game, destination):
    trigger_from(game, 9, 13, 2, "ArrowDown")
    game.check_map(1)
    trigger_from(game, 1, 15, 4, "ArrowLeft")
    game.check_map(7)
    trigger_from(game, 3, 6, 8, "ArrowUp")
    if destination != 8:
        game.page.wait_for_function("() => $gameMessage.isBusy()")
        game.dialogue()
    game.check_map(destination)


def can_pass(game, x, y, direction):
    return game.page.evaluate("([x,y,d]) => $gamePlayer.canPass(x,y,d)", [x, y, direction])


def strike_guard(game, name, switch):
    page = game.page
    for _ in range(18):
        if game.flags(switch)[0]:
            return
        page.wait_for_function("() => $gameMap._arpgSwordCd === 0")
        page.evaluate(
            """name => {
                const guard = $gameMap.events().find(e => e.event().name === name);
                const moves = [[0,1,8],[1,0,4],[-1,0,6],[0,-1,2]];
                const close = moves.find(([dx,dy,d]) => {
                    const x=guard.x+dx, y=guard.y+dy;
                    return $gameMap.isValid(x,y) && $gamePlayer.isMapPassable(x,y,d) &&
                        !$gamePlayer.isCollidedWithCharacters(x,y);
                });
                if (!close) throw Error('No adjacent floor for ' + name);
                $gamePlayer.locate(guard.x+close[0],guard.y+close[1]);
                $gamePlayer.setDirection(close[2]);
            }""",
            name,
        )
        game.key("j")
    assert game.flags(switch)[0], f"Combat did not defeat {name}"


def public_route(game):
    arrive_at_ruins(game, 12)
    assert "停职书" in game.interact("公验见证人露珂")
    assert "公验台递交回执" in game.interact("公验铜门")
    assert "守档卫兵" in game.interact("正门公验台")
    assert game.flags(80, 81, 82, 79) == [True, False, False, False]
    assert game.page.evaluate("() => $gameMap.events().filter(e => e.isArpgEnemy()).length") == 2
    game.position(9, 8, 8)
    game.shot("01-public-hearing")
    strike_guard(game, "守档剑卫", 81)
    assert "卫兵在厅内" in game.interact("公验铜门")
    strike_guard(game, "守档巡灯", 82)
    assert "公验检修柄" in game.interact("公验铜门")
    game.check_map(8)
    assert game.flags(79, 48, 84) == [True, False, False]
    assert game.page.evaluate("() => [$gamePlayer.x,$gamePlayer.y]") == [12, 16]
    assert game.page.evaluate("() => $gameMap.events().filter(e => e.isArpgSpike()).length") == 4
    game.interact("公验检修柄")
    assert game.flags(84) == [True]
    assert game.page.evaluate("() => $gameMap.events().filter(e => e.isArpgSpike()).length") == 0
    assert game.page.evaluate("() => $gameMap.events().filter(e => e._arpgSpike).every(e => e.getArpgSpikeState() === 'idle')")


def sealed_route(game):
    arrive_at_ruins(game, 13)
    assert not can_pass(game, 5, 8, 8) and not can_pass(game, 13, 8, 8)
    assert "工号" in game.interact("露珂的检修图")
    game.interact("支渠分水轮", choose="引水向西，抬东桥栅")
    assert not can_pass(game, 5, 8, 8) and can_pass(game, 13, 8, 8)
    walk(game, 13, 7, 8, "ArrowUp")
    game.page.wait_for_function("() => $gamePlayer.y === 6 && !$gamePlayer.isMoving()")
    assert "先到西室" in game.interact("东室检修盖板")
    assert game.flags(79, 83) == [False, False]

    game.interact("支渠分水轮", choose="引水向东，抬西桥栅", shot="02-service-channels")
    assert can_pass(game, 5, 8, 8) and not can_pass(game, 13, 8, 8)
    walk(game, 5, 8, 8, "ArrowUp")
    game.page.wait_for_function("() => $gamePlayer.y === 7 && !$gamePlayer.isMoving()")
    assert "插销拔开了" in game.interact("西室检修插销")
    game.save(3)
    game.load(3, 13)
    assert game.flags(83) == [True]
    assert game.page.evaluate("() => $gameVariables.value(12)") == 1
    game.interact("支渠分水轮", choose="引水向西，抬东桥栅")
    game.interact("东室检修盖板")
    game.check_map(8)
    assert game.page.evaluate("() => [$gamePlayer.x,$gamePlayer.y]") == [21, 11]
    assert game.flags(79, 48, 84) == [True, True, False]
    assert game.page.evaluate("() => $gameMap.events().filter(e => e.isArpgSpike()).length") == 4
    assert can_pass(game, 19, 11, 4), "The opened side wall still blocks the corridor"
    assert game.page.evaluate("() => $gameMap.events().find(e => e.event().name === '公验检修柄').isThrough()")
    game.shot("03-plaque-room")
    assert "王室铭牌" in game.interact("密室宝箱·王室铭牌")
    assert game.page.evaluate("() => $gameParty.numItems($dataItems[17])") == 1


def finish_chapter(game, public):
    assert not can_pass(game, 12, 9, 8)
    for x in (9, 15):
        walk(game, x, 15, 8, "ArrowUp")
        game.page.wait_for_function("() => $gameMessage.isBusy()")
        game.dialogue()
    assert game.flags(49, 50) == [True, True]
    assert can_pass(game, 12, 9, 8)
    trigger_from(game, 12, 4, 8, "ArrowUp")
    game.check_map(9)
    game.page.evaluate("() => $gameSwitches.setValue(52, true)")
    game.page.wait_for_function("() => $gameMap.events().find(e => e.event().name === '星象原始记录')._pageIndex === 1")
    archive = game.interact("星象原始记录")
    assert ("见证人一栏" if public else "封套依旧留给证人") in archive, archive
    trigger_from(game, 9, 4, 8, "ArrowUp")
    game.check_map(10)
    game.dialogue()
    game.page.evaluate("() => $gameSwitches.setValue(53, true)")
    game.page.wait_for_function("() => $gameMessage.isBusy()")
    ending = game.dialogue(choose="跳过片尾")
    assert ("写着名字的位置" if public else "拆封权一同交还本人") in ending, ending
    game.interact("凯旋回城传送阵", choose="直接传回冒险者公会领奖")
    game.check_map(2)
    labels = ("公验见证人：露珂", "署名由当事人保管")
    receipt = game.interact("王都归档回执")
    assert labels[0 if public else 1] in receipt and labels[1 if public else 0] not in receipt
    game.save(4)
    game.load(4, 2)
    assert labels[0 if public else 1] in game.interact("王都归档回执")


def play(page, screenshots):
    game = Game(page, screenshots)
    game.opening()
    trigger_from(game, 12, 8, 8, "ArrowUp")
    game.check_map(2)

    # Start at the end of the mine chapter with the evidence gathered.
    page.evaluate("""() => {
        [1,2,3,4,5,6,7,10,11,71,72,73,74,75,76,77].forEach(id => $gameSwitches.setValue(id,true));
        const hero = $gameParty.leader();
        hero.changeLevel(6, false);
        $gameParty.gainItem($dataWeapons[6], 1);
        hero.changeEquipById(1, 6);
        hero.recoverAll();
    }""")
    page.wait_for_function("() => $gameMap.events().find(e => e.event().name === '档案员米拉')._pageIndex === 2")
    game.save(1)
    game.interact("公会会长", choose="暂不存档直接出发")
    assert game.flags(43) == [True]
    arrive_at_ruins(game, 8)
    assert game.flags(79, 84) == [False, False], "The default route should work without a verdict"

    for public, verdict in (
        (True, "公开露珂的实名证词"),
        (False, "更正记录，先封存署名"),
    ):
        game.load(1, 2)
        assert game.flags(71, 77, 78) == [True, True, False]
        game.interact("档案员米拉", choose=verdict)
        assert game.flags(78) == [True]
        if not public:
            # A released v4.4 save already has the decision, but lacks the new receipt event.
            page.evaluate("""() => {
                $gameSystem.onBeforeSave();
                $gameSystem._versionId = 54780726;
                $gameMap._events = $gameMap._events.slice(0,10);
                if (!DataManager.saveGame(5)) throw Error('Could not save the v4.4 fixture');
            }""")
            game.load(5, 2)
            assert page.evaluate("() => $gameVariables.value(11)") == 2
        briefing = game.interact("公会会长", choose="暂不存档直接出发")
        assert ("正门公验" if public else "检修图夹进封套") in briefing, briefing
        if public:
            public_route(game)
        else:
            sealed_route(game)
        finish_chapter(game, public)
    print("Both verdicts passed the chapter entrance, distinct gameplay, finale, receipt and save checks.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("game", nargs="?", type=Path, default=Path(__file__).resolve().parents[1] / "game")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    browser_test(play, args.game, args.screenshots)
