"""Exercise the new chapter in Windows Edge with a synthetic post-v4.8 state."""

import argparse
from pathlib import Path

import build_handoff_chapter as H
from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test
from playtest_closure_chapter import walk_to


def state(game):
    return game.page.evaluate(
        "ids => ids.map(id => $gameVariables.value(id))", [H.STEP, *H.BALLOTS])


def public(game):
    assert "要走过" in game.interact(H.BELL)
    game.position(9, 12, 8)
    walk_to(game, 12, 8)
    assert "先踏" in game.dialogue() and state(game)[0] == 0
    walk_to(game, 6, 10)
    assert "验签" in game.dialogue() and state(game)[0] == 1
    game.save(3)
    game.load(3, H.YARD)
    assert state(game)[0] == 1
    walk_to(game, 12, 8)
    assert "放车" in game.dialogue() and state(game)[0] == 2
    walk_to(game, 9, 5)
    assert "回报" in game.dialogue() and state(game)[0] == 3
    game.interact(H.BELL, choose="先不摇铃")
    assert game.flags(H.FINISHED) == [False]
    game.interact(H.BELL, choose=H.PUBLIC_END)
    assert "北堤公开交接牌" in game.interact(H.BELL)


def sealed(game):
    assert "还有一张没读" in game.interact(H.COUNTS)
    game.interact(H.STATION_NAMES[0], choose=H.NUMBERS[1])
    game.interact(H.STATION_NAMES[1], choose=H.NUMBERS[1])
    game.interact(H.STATION_NAMES[1], choose="cancel")
    assert state(game)[2] == 2
    game.interact(H.STATION_NAMES[2], choose="先不改")
    assert "没填包数" in game.interact(H.COUNTS)
    game.interact(H.STATION_NAMES[2], choose=H.NUMBERS[0])
    assert "对不上" in game.interact(H.COUNTS)
    game.save(3)
    game.load(3, H.DEPOT)
    assert state(game) == [0, 2, 2, 1]
    game.interact(H.STATION_NAMES[1], choose=H.NUMBERS[2])
    game.interact(H.COUNTS, choose="先留作草稿")
    assert game.flags(H.FINISHED) == [False]
    game.interact(H.COUNTS, choose=H.SEALED_END)
    assert "姓名留在医棚" in game.interact(H.ARCHIVE)


def play(page, shots, route):
    game = Game(page, shots)
    game.opening()
    page.evaluate("""() => {
        const fast = Window_Message.prototype.updateShowFast;
        Window_Message.prototype.updateShowFast = function () {
            fast.call(this);
            this._showFast = true;
        };
        ConfigManager.alwaysDash = true;
    }""")
    trigger_from(game, 12, 8, 8, "ArrowUp")
    game.check_map(2)
    page.evaluate("""route => {
        [1,43,53,78,85,86,92,93,100,101].forEach(id => $gameSwitches.setValue(id, true));
        $gameVariables.setValue(11, route);
    }""", route)
    page.wait_for_function("""name => {
        const e = $gameMap.events().find(e => e.event().name === name);
        return e && e._pageIndex >= 3;
    }""", arg=H.DOCKET)
    game.interact(H.DOCKET, choose=[H.CONTINUE, H.WAIT])
    assert game.flags(H.STARTED, H.FINISHED) == [False, False]
    if route == H.PUBLIC:
        entry, map_id, run, ending, revisit = H.PUBLIC_ENTRY, H.YARD, public, "北堤公开交接牌", "重读试场交接牌"
    else:
        entry, map_id, run, ending, revisit = H.SEALED_ENTRY, H.DEPOT, sealed, "北堤三站无名交割", "重查分签驿回条"
    game.interact(H.DOCKET, choose=[H.CONTINUE, entry])
    game.check_map(map_id)
    run(game)
    assert game.flags(H.STARTED, H.FINISHED) == [True, True]
    trigger_from(game, 9, 13, 2, "ArrowDown")
    game.check_map(2)
    assert ending in game.interact(H.DOCKET, choose=[H.CONTINUE, "合上案卷"])
    game.save(4)
    game.load(4, 2)
    assert ending in game.interact(H.DOCKET, choose=[H.CONTINUE, revisit])
    game.check_map(map_id)
    assert ending in game.interact(H.BELL if route == H.PUBLIC else H.COUNTS)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    args = parser.parse_args()
    for route in (H.PUBLIC, H.SEALED):
        browser_test(lambda page, shots: play(page, shots, route), args.game, None)
