"""Exercise River Replies and both playable Chapter Four routes in MV."""

import argparse
from pathlib import Path

from build_river_replies import OPEN, PROGRESS, PROMPTS, PUBLIC, SEALED
from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


DOCKET = "落闸案案卷"
DIKE = "北堤医棚案卷"


def value(game, id_):
    return game.page.evaluate("id => $gameVariables.value(id)", id_)


def walk(game, x, y):
    page = game.page
    px, py = page.evaluate("() => [$gamePlayer.x,$gamePlayer.y]")
    assert (px == x) != (py == y), ((px, py), (x, y))
    key = "ArrowRight" if x > px else "ArrowLeft" if x < px else "ArrowDown" if y > py else "ArrowUp"
    page.keyboard.down(key)
    try:
        page.wait_for_function("([x,y]) => $gamePlayer.x === x && $gamePlayer.y === y",
                               arg=[x, y], timeout=5500)
    finally:
        page.keyboard.up(key)
    page.wait_for_function("() => !$gamePlayer.isMoving()")


def cart_position(game):
    return game.page.evaluate("""() => {
        const cart = $gameMap.events().find(e => e.event().name === '空担架');
        return [cart.x, cart.y];
    }""")


def ready_replies(game, route):
    assert "旧案卷处理新到的回执" in game.interact(DIKE)
    prompts = PROMPTS[route]
    wrong_answer = prompts[0][2][(prompts[0][3] + 1) % 3]
    game.interact(DOCKET, choose=[OPEN, wrong_answer])
    assert value(game, PROGRESS) == 0
    for i, (_, _, labels, answer, message, _) in enumerate(prompts, 1):
        outcome = game.interact(DOCKET, choose=[OPEN, labels[answer]])
        assert message in outcome and value(game, PROGRESS) == i
        if i == 1:
            game.save(2)
            game.load(2, 2)
            assert value(game, PROGRESS) == 1
    assert ("公开公报已勘误" if route == PUBLIC else "三站核验已齐") in game.interact(DOCKET, choose=[OPEN])


def ramp(game):
    assert "先把空担架推过中转格" in game.interact("高台医棚门")
    game.position(7, 12, 8)
    game.key("ArrowUp")
    assert cart_position(game) == [7, 11]
    game.position(6, 11, 6)
    walk(game, 7, 11)
    assert cart_position(game) == [8, 11]
    game.interact("空担架", choose="把空担架归位")
    assert cart_position(game) == [7, 11] and game.flags(94, 95) == [False, False]
    game.position(6, 11, 6)
    walk(game, 10, 11)
    assert cart_position(game) == [11, 11]
    walk(game, 10, 12)
    walk(game, 11, 12)
    walk(game, 11, 9)
    game.page.wait_for_function("() => $gameSwitches.value(94)")
    assert cart_position(game) == [11, 8] and not game.flags(95)[0]
    game.shot("01-ramp-transfer")
    game.save(3)
    game.load(3, 16)
    assert cart_position(game) == [11, 8] and game.flags(94, 95) == [True, False]
    walk(game, 12, 9)
    walk(game, 12, 8)
    walk(game, 8, 8)
    assert cart_position(game) == [7, 8]
    walk(game, 8, 9)
    walk(game, 7, 9)
    walk(game, 7, 5)
    walk(game, 6, 5)
    walk(game, 6, 4)
    walk(game, 13, 4)
    game.page.wait_for_function("() => $gameSwitches.value(95)")
    assert cart_position(game) == [14, 4]
    assert "最后一副担架于 21:24" in game.interact("高台医棚门")
    game.check_map(18)


def rotate(game, label, variable):
    page = game.page
    before = value(game, variable)
    page.evaluate("""name => {
        const joint = $gameMap.events().find(e => e.event().name === name);
        $gamePlayer.locate(joint.x, joint.y + 1);
        $gamePlayer.setDirection(8);
        if ($gamePlayer.findInteractiveEventInFront() !== joint) throw Error('Joint cannot be reached: ' + name);
    }""", label)
    page.keyboard.down("e")
    try:
        page.wait_for_function("([id,before]) => $gameVariables.value(id) === before + 1",
                               arg=[variable, before], timeout=6000)
    finally:
        page.keyboard.up("e")
    page.wait_for_timeout(90)


def relay(game):
    page = game.page
    page.wait_for_function("() => SceneManager._scene._spriteset._dikeWires.graphicsData.length > 0")
    assert game.flags(96, 97, 98, 99) == [False] * 4
    assert "还没同步" in game.interact("北站原记")
    assert "先取北站原记" in game.interact("医棚维护门")
    for label, id_, turns in (
        ("左下弯片", 15, 2), ("下横接片", 16, 1), ("南侧分线片", 17, 3), ("右下弯片", 18, 1),
    ):
        for _ in range(turns):
            rotate(game, label, id_)
    page.wait_for_function("() => $gameVariables.value(20) === 2")
    assert game.flags(96) == [False]
    assert page.evaluate("() => $gameMap._dikeCircuit.nodes.find(n => n.x === 9 && n.y === 4).powered") is False
    game.save(3)
    game.load(3, 17)
    assert value(game, 20) == 2 and value(game, 17) == 3
    rotate(game, "上侧分线片", 19)
    page.wait_for_function("() => $gameSwitches.value(96) && $gameVariables.value(20) === 3")
    assert page.evaluate("() => $gameMap._dikeCircuit.nodes.filter(n => n.station && n.powered).length") == 3
    assert "线路已锁定" in game.interact("南侧分线片")
    game.shot("02-relay-lit")
    assert "木栈道断裂" in game.interact("北站原记")
    assert "三块床号牌" in game.interact("中站原记")
    assert "核对第三副担架" in game.interact("医棚维护门")
    assert "21:24" in game.interact("南站原记")
    assert "三份原记对上了" in game.interact("医棚维护门")
    game.check_map(18)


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
    assert page.evaluate("() => $gameMap.events().find(e => e.event().name === '北堤医棚案卷').isThrough()")
    game.save(1)

    for route, start, location, exercise, final_choice, ending in (
        (PUBLIC, "持勘误附页去接运坡", 16, ramp, "把接运坡写进公开附页", "北堤公开附页"),
        (SEALED, "带三站回条去联络亭", 17, relay, "请三站分别补齐交接记录", "北堤三站回条"),
    ):
        game.load(1, 2)
        page.evaluate("""route => {
            [1,43,53,78,85,86].forEach(id => $gameSwitches.setValue(id, true));
            $gameVariables.setValue(11, route);
        }""", route)
        page.wait_for_function("() => !$gameMap.events().find(e => e.event().name === '北堤医棚案卷').isThrough()")
        page.evaluate("""() => {
            $gameSystem.onBeforeSave();
            $gameSystem._versionId = 54780731;
            $gameMap._events = $gameMap._events.slice(0,12);
            if (!DataManager.saveGame(5)) throw Error('Could not save the v4.6 fixture');
        }""")
        game.load(5, 2)
        assert game.flags(86, 92, 93) == [True, False, False]
        ready_replies(game, route)
        game.interact(DIKE, choose=start)
        game.check_map(location)
        assert game.flags(92, 93) == [True, False]
        exercise(game)
        assert "露珂离开旧引水所" in game.interact("货索交接单")
        account = game.interact("医师秦禾", choose=final_choice, shot="03-ward")
        assert "三副担架写成三箱药" in account and "21:24" in account, account
        assert game.flags(93) == [True]
        trigger_from(game, 9, 13, 2, "ArrowDown")
        game.check_map(2)
        assert ending in game.interact(DIKE, choose="合上案卷")
        game.save(4)
        game.load(4, 2)
        assert ending in game.interact(DIKE, choose="合上案卷")
    print("River Replies and Chapter Four passed: wrong-answer retry, native cart movement, relay network, both endings and save/load.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("game", nargs="?", type=Path, default=Path(__file__).resolve().parents[1] / "game")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    browser_test(play, args.game, args.screenshots)
