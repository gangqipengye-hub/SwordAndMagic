"""Play Chapter Three's two investigations in the running MV game."""

import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


def number(game, id_):
    return game.page.evaluate("id => $gameVariables.value(id)", id_)


def position(game):
    return game.page.evaluate("() => [$gamePlayer.x, $gamePlayer.y]")


def run_court(game):
    assert "西侧档桌" in game.interact("覆核证物台")
    assert game.flags(87, 88, 89) == [False, False, False]
    assert "21:02" in game.interact("西档桌·乙六领印簿")
    assert "21:12" in game.interact("东档桌·北站接令条")
    assert "21:27" in game.interact("见证席露珂")
    assert game.flags(87, 88, 89) == [True, True, True]
    assert "找出领印人" in game.interact("覆核证物台", choose="露珂的上岸证词", shot="01-court")
    assert number(game, 13) == 0
    assert "第一项入卷" in game.interact("覆核证物台", choose="乙六领印簿")
    game.page.wait_for_function("() => $gameMap.events().find(e => e.event().name === '入卷灯1')._pageIndex === 1")
    game.save(2)
    game.load(2, 14)
    assert number(game, 13) == 1 and not game.flags(86)[0]
    assert "第二项入卷" in game.interact("覆核证物台", choose="北站接令条")
    result = game.interact("覆核证物台", choose="露珂的上岸证词")
    assert "闸令是我签的" in result and "岑望暂停独签" in result
    assert number(game, 13) == 3 and game.flags(86)[0]
    assert "北站 21:12 接令" in game.interact("覆核证物台")


def clock(game, tick):
    game.page.evaluate("tick => { $gameMap._archiveClock = tick; }", tick)


def walk_to(game, x, y):
    page = game.page
    px, py = position(game)
    assert (px == x) != (py == y)
    key = "ArrowRight" if x > px else "ArrowLeft" if x < px else "ArrowDown" if y > py else "ArrowUp"
    page.keyboard.down(key)
    try:
        page.wait_for_function(
            """([x,y]) => $gamePlayer.x === x && $gamePlayer.y === y ||
                $gameMessage.allText().includes('巡灯扫到你了')""",
            arg=[x, y], timeout=5000,
        )
    finally:
        page.keyboard.up(key)
    page.wait_for_function("() => !$gamePlayer.isMoving()")
    assert position(game) == [x, y], (position(game), [x, y])


def north_room(game):
    # Use known rotation windows for repeatable walking rather than altering collision.
    clock(game, 314)
    walk_to(game, 12, 9)
    clock(game, 201)
    walk_to(game, 12, 5)
    walk_to(game, 15, 5)
    walk_to(game, 15, 4)


def south_room(game):
    clock(game, 201)
    walk_to(game, 15, 5)
    walk_to(game, 12, 5)
    walk_to(game, 12, 9)
    clock(game, 314)
    walk_to(game, 6, 9)
    walk_to(game, 6, 11)


def read_roster(game):
    was_read = game.flags(90)[0]
    walk_to(game, 6, 13)
    clock(game, 1)
    walk_to(game, 6, 9)
    walk_to(game, 3, 9)
    note = game.interact("夜班交接簿")
    assert ("乙六，北室东侧" if was_read else "岑望") in note, note


def run_archive(game):
    page = game.page
    # An Amber warning is visible through the middle room. Stone stops the beams.
    clock(game, 82)
    page.wait_for_function(
        """() => Object.keys($gameMap._archiveSight.warning).length > 0 &&
            SceneManager._scene._spriteset._archiveOverlay.graphicsData.length > 0"""
    )
    assert page.evaluate("() => Object.values($gameMap._archiveSight.active).every(tile => tile[1] < 11)")
    game.shot("02-searchlights")
    read_roster(game)
    assert game.flags(90, 91) == [True, False]
    north_room(game)
    assert "21:10 岑望签发" in game.interact("乙六落闸底联")
    assert game.flags(91)[0]

    clock(game, 0)
    page.evaluate("() => $gamePlayer.locate(13,4)")
    page.wait_for_function("() => $gameMessage.allText().includes('巡灯扫到你了')")
    assert "作废" in game.dialogue() and position(game) == [9, 13]
    assert game.flags(90, 91, 86) == [True, False, False]
    game.save(3)
    game.load(3, 15)
    assert game.flags(90, 91) == [True, False]
    assert "要核准匣号" in game.interact("南侧三联抄送机")

    game.position(9, 13, 8)
    read_roster(game)
    north_room(game)
    game.interact("乙六落闸底联")
    south_room(game)
    walk_to(game, 12, 11)
    assert "三站都回了收讫" in game.interact("南侧三联抄送机", choose="把底联抄给沿河三站", shot="03-dispatch")
    assert game.flags(85, 86, 91) == [True, True, False]
    page.wait_for_function("() => SceneManager._scene._spriteset._archiveOverlay.graphicsData.length === 0")


def play(page, screenshots):
    game = Game(page, screenshots)
    game.opening()
    page.evaluate("""() => {
        const update = Window_Message.prototype.updateShowFast;
        Window_Message.prototype.updateShowFast = function() {
            update.call(this);
            this._showFast = true;
        };
    }""")
    trigger_from(game, 12, 8, 8, "ArrowUp")
    game.check_map(2)
    assert page.evaluate("() => $gameMap.events().find(e => e.event().name === '落闸案案卷').isThrough()")
    page.evaluate("""() => {
        [1,43,53,71,73,74,75,76,77].forEach(id => $gameSwitches.setValue(id,true));
        ConfigManager.alwaysDash = true;
    }""")
    page.wait_for_function("() => $gameMap.events().find(e => e.event().name === '落闸案案卷')._pageIndex === 1")
    assert "先把旧引水所案结了" in game.interact("落闸案案卷")
    page.wait_for_function("() => $gameMap.events().find(e => e.event().name === '档案员米拉')._pageIndex === 2")
    game.save(1)

    for verdict, label, target, finish, summary in (
        ("更正记录，先封存署名", "前往王都调度转运库", 15, run_archive, "证人的签名格空着"),
        ("公开露珂的实名证词", "前往王都覆核庭", 14, run_court, "岑望暂停独签"),
    ):
        game.load(1, 2)
        game.interact("档案员米拉", choose=verdict)
        if target == 15:
            page.evaluate("""() => {
                $gameSystem.onBeforeSave();
                $gameSystem._versionId = 54780728;
                $gameMap._events = $gameMap._events.slice(0,11);
                if (!DataManager.saveGame(5)) throw Error('Could not save a v4.5 fixture');
            }""")
            game.load(5, 2)
        # This older save has won Chapter Two and closed the case, even without the v4.5 detour.
        assert game.flags(53, 78, 79, 85) == [True, True, False, False]
        game.interact("落闸案案卷", choose=label)
        game.check_map(target)
        assert game.flags(85, 86) == [True, False]
        finish(game)
        trigger_from(game, 9, 13, 2, "ArrowDown")
        game.check_map(2)
        ending = game.interact("落闸案案卷", choose="合上案卷")
        assert summary in ending, ending
        game.save(4)
        game.load(4, 2)
        assert game.flags(86) == [True]
        assert summary in game.interact("落闸案案卷", choose="合上案卷")

    print("Chapter Three passed in Edge: evidence, wrong submissions, real archive movement, alert loss, both endings and save reloads.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("game", nargs="?", type=Path, default=Path(__file__).resolve().parents[1] / "game")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    browser_test(play, args.game, args.screenshots)
