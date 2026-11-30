"""Exercise the Chapter Five routes, including a completed v4.7 save fixture."""

import argparse
from itertools import groupby
from pathlib import Path

from build_bell_mainline import PUBLIC, SEALED
from build_closure_chapter import (
    DOCKET, DUTY, FINISHED, HELD, LANTERN, ORDER_READ, PRESS, PRINTED, PUBLIC_END, PUBLIC_ENTRY,
    RECORDS, SEALED_END, SEALED_ENTRY, SLOTS, STARTED, TRACE_NORTH, TRACE_MIDDLE, TRACE_SOUTH,
    WARD, WARD_FOLLOWUP,
)
from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test
from playtest_north_dike import value, walk


DIRECT = {2: (0, 1), 4: (-1, 0), 6: (1, 0), 8: (0, -1)}


def walk_to(game, x, y):
    path = game.page.evaluate("""([goalX, goalY]) => {
        const start = [$gamePlayer.x, $gamePlayer.y, []];
        const queue = [start];
        const seen = new Set([start.slice(0, 2).join(',')]);
        for (let i = 0; i < queue.length; i++) {
            const [x, y, path] = queue[i];
            if (x === goalX && y === goalY) return path;
            for (const dir of [2, 4, 6, 8]) {
                const nx = $gameMap.roundXWithDirection(x, dir);
                const ny = $gameMap.roundYWithDirection(y, dir);
                const key = [nx, ny].join(',');
                if (!seen.has(key) && $gamePlayer.canPass(x, y, dir)) {
                    queue.push([nx, ny, path.concat([[dir, nx, ny]])]);
                    seen.add(key);
                }
            }
        }
        return null;
    }""", [x, y])
    assert path is not None, f"Could not walk to ({x}, {y})"
    for _, steps in groupby(path, key=lambda step: step[0]):
        _, last_x, last_y = list(steps)[-1]
        walk(game, last_x, last_y)


def face_from(game, x, y, direction):
    dx, dy = DIRECT[direction]
    walk_to(game, x - dx, y - dy)
    walk(game, x, y)
    assert game.page.evaluate("() => $gamePlayer.direction()") == direction


def plates(game):
    return game.page.evaluate("ids => ids.map(id => $gameVariables.value(id))", [HELD, *SLOTS])


def adjust_slot(game, number, expected):
    face_from(game, (6, 8, 10, 12)[number - 1], 7, 8)
    page = game.page
    page.keyboard.down("e")
    try:
        page.wait_for_function(
            "([ids, values]) => ids.every((id,i) => $gameVariables.value(id) === values[i])",
            arg=[[HELD, *SLOTS], expected], timeout=6000,
        )
    finally:
        page.keyboard.up("e")
    page.wait_for_function("() => !$gameMap.isEventRunning() && !Input._previousState.arpgInteract")


def print_proof(game):
    assert "先带上排过的校样" in game.interact("值房前门")
    assert "四格齐了" in game.interact("手摇校印机")
    game.interact("三副担架字模")
    assert "手里还有" in game.interact("北站钟孔字模")
    assert plates(game) == [2, 0, 0, 0, 0]
    game.interact("三副担架字模")
    assert plates(game) == [0, 0, 0, 0, 0]
    game.interact("三副担架字模")
    game.save(3)
    game.load(3, PRESS)
    assert plates(game) == [2, 0, 0, 0, 0]
    adjust_slot(game, 1, [0, 2, 0, 0, 0])
    assert "已在校样台" in game.interact("三副担架字模")
    for label, number, layout in (
        ("北站钟孔字模", 2, [0, 2, 1, 0, 0]),
        ("上岸回条字模", 3, [0, 2, 1, 3, 0]),
        ("销卷补写字模", 4, [0, 2, 1, 3, 4]),
    ):
        assert "取起字模" in game.interact(label), label
        adjust_slot(game, number, layout)
    assert "第 1 格的时刻排错了" in game.interact("手摇校印机")
    assert plates(game) == [0, 2, 1, 3, 4] and game.flags(PRINTED) == [False]
    adjust_slot(game, 2, [1, 2, 0, 3, 4])
    adjust_slot(game, 1, [2, 1, 0, 3, 4])
    adjust_slot(game, 2, [0, 1, 2, 3, 4])
    assert "乙六销卷的印号" in game.interact("手摇校印机")
    assert game.flags(PRINTED) == [True]
    game.shot("02-print-proof")
    game.interact("值房前门")
    game.check_map(DUTY)


def rub(game, x, y, direction, name, flag, button="e", shot=None):
    face_from(game, x, y, direction)
    page = game.page
    page.wait_for_function(
        """name => {
            const target = $gamePlayer.ledgerTraceTarget();
            return target && target.event().name === name;
        }""", arg=name, timeout=6000,
    )
    if shot:
        game.shot(shot)
    game.key(button)
    lines = game.dialogue()
    assert game.flags(flag) == [True], lines
    return lines


def take_rubbings(game):
    page = game.page
    assert "北站夹纸" in game.interact("值房侧门")
    face_from(game, 4, 5, 6)
    assert page.evaluate("() => !$gamePlayer.ledgerTraceTarget()")
    game.interact("侧照灯")
    assert game.flags(LANTERN) == [True]
    assert "从西侧隔两格照" in game.interact("北站夹纸")
    assert game.flags(TRACE_NORTH, TRACE_MIDDLE, TRACE_SOUTH) == [False] * 3
    face_from(game, 4, 5, 8)
    assert page.evaluate("() => !$gamePlayer.ledgerTraceTarget()")
    assert "末笔反挑" in rub(game, 13, 8, 8, "中站领印底纸", TRACE_MIDDLE, shot="03-side-light")
    game.save(3)
    game.load(3, RECORDS)
    assert game.flags(LANTERN, TRACE_NORTH, TRACE_MIDDLE, TRACE_SOUTH) == [True, False, True, False]
    assert "签发前核对" in rub(game, 4, 5, 6, "北站夹纸", TRACE_NORTH, button="Enter")
    assert "南站销卷片" in game.interact("值房侧门")
    assert "21:34" in rub(game, 10, 10, 4, "南站销卷片", TRACE_SOUTH)
    game.interact("值房侧门")
    game.check_map(DUTY)


def old_dike_save(game, route):
    game.page.evaluate("""route => {
        const shared = [1,43,53,78,85,86,92,93];
        const fieldwork = route === 1 ? [94,95] : [96,97,98,99];
        shared.concat(fieldwork).forEach(id => $gameSwitches.setValue(id, true));
        $gameVariables.setValue(11, route);
        $gameVariables.setValue(14, route === 1 ? 2 : 3);
        $gameSystem.onBeforeSave();
        $gameSystem._versionId = 54780732;
        $gameMap._events = $gameMap._events.slice(0,13);
        if (!DataManager.saveGame(2)) throw Error('Could not save the v4.7 fixture');
    }""", route)
    game.load(2, 2)
    assert game.flags(93, STARTED, FINISHED) == [True, False, False]


def play(page, shots):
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
    assert page.evaluate("name => $gameMap.events().find(e => e.event().name === name).isThrough()", DOCKET)
    game.save(1)
    for route, entry, location, exercise, decision, archive in (
        (PUBLIC, PUBLIC_ENTRY, PRESS, print_proof, PUBLIC_END, "府署公报补写勘误"),
        (SEALED, SEALED_ENTRY, RECORDS, take_rubbings, SEALED_END, "三站各存的补写核验"),
    ):
        game.load(1, 2)
        old_dike_save(game, route)
        game.interact(DOCKET, choose="回北堤医棚找夜签")
        game.check_map(WARD)
        clue = game.interact(WARD_FOLLOWUP, choose="稍后出发")
        assert "21:29" in clue and game.flags(STARTED, FINISHED) == [True, False]
        game.interact(WARD_FOLLOWUP, choose=entry)
        game.check_map(location)
        exercise(game)
        assert "你先读" in game.interact("前任调度岑望")
        assert "21:34" in game.interact("高台补药签")
        assert game.flags(ORDER_READ) == [True]
        game.interact("前任调度岑望", choose="先看看值房记录")
        assert game.flags(FINISHED) == [False]
        account = game.interact("前任调度岑望", choose=decision, shot=f"04-duty-{route}")
        assert "那行是我在 21:30 添的" in account
        assert "才肯把药车往高台放" in account and "想让提前落闸" in account
        assert game.flags(FINISHED) == [True]
        trigger_from(game, 9, 13, 2, "ArrowDown")
        game.check_map(2)
        assert archive in game.interact(DOCKET, choose="合上案卷")
        game.save(4)
        game.load(4, 2)
        assert archive in game.interact(DOCKET, choose="合上案卷")
        if route == PUBLIC:
            game.interact(DOCKET, choose="回校印间看公报")
            game.check_map(PRESS)
            assert archive in game.interact("手摇校印机")
        else:
            game.interact(DOCKET, choose="回值房副库看签收")
            game.check_map(RECORDS)
            assert "均已收讫" in game.interact("三站互证匣")
        print(f"Chapter Five route {route} passed.")
    print("Chapter Five passed: v4.7 save fixture, movable type, directional light, and both lasting outcomes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("game", nargs="?", type=Path, default=Path(__file__).resolve().parents[1] / "game")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    browser_test(play, args.game, args.screenshots)
