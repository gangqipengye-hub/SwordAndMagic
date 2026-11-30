"""Check movement when Shift, guard release and mouse input land on the same frames."""

import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


TRANSITION_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const player = $gamePlayer;
    const map = $gameMap;
    const leftShift = {keyCode: 16, code: 'ShiftLeft', location: 1};
    const rightShift = {keyCode: 16, code: 'ShiftRight', location: 2};
    const down = {keyCode: 40, code: 'ArrowDown'};
    const guard = {keyCode: 76, code: 'KeyL'};

    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function key(pressed, details, repeat = false) {
        document.dispatchEvent(new KeyboardEvent(pressed ? 'keydown' : 'keyup', {
            bubbles: true, repeat: repeat, which: details.keyCode,
            keyCode: details.keyCode, code: details.code, location: details.location || 0
        }));
    }
    function pressShift() {
        key(true, leftShift);
        frame();
        key(false, leftShift);
        frame();
    }
    function quickShift() {
        key(true, leftShift);
        key(false, leftShift);
        frame();
    }
    function open(x, y, direction) {
        return player.canPass(x, y, direction) &&
               !map.eventsXy(map.roundXWithDirection(x, direction),
                             map.roundYWithDirection(y, direction)).length;
    }

    let lane;
    for (let y = 2; y < map.height() - 2 && !lane; y++) {
        for (let x = 2; x < map.width() - 5; x++) {
            if (!map.eventsXy(x, y).length && open(x, y, 2) &&
                [0, 1, 2, 3].every(offset => open(x + offset, y, 6)) &&
                open(x + 2, y, 2) && open(x + 2, y + 1, 6) && open(x + 3, y + 1, 6)) {
                lane = [x, y];
                break;
            }
        }
    }
    if (!lane) throw Error('Guild has no open lane for dodge and mouse checks');
    const [x, y] = lane;
    const offset = () => [player.x - x, player.y - y];
    const state = () => [player.x - x, player.y - y, player.direction()];
    ConfigManager.alwaysDash = false;

    function begin() {
        Input.clear();
        $gameTemp.clearDestination();
        frame(65);
        player.locate(x, y);
        player.setDirection(6);
        frame();
    }
    function waitForCooldown(expected) {
        for (let i = 0; map._arpgDashCd > expected && i < 65; i++) frame();
        if (map._arpgDashCd !== expected || player.isMoving()) {
            throw Error('Expected an idle player with ' + expected + ' remaining cooldown frames');
        }
    }
    function finish() {
        frame(55);
        if (player.isMoving() || map._arpgDashCd) throw Error('Movement did not settle');
        return offset();
    }

    begin();
    quickShift();
    const quickDodge = finish();

    begin();
    pressShift();
    waitForCooldown(7);
    quickShift();
    const quickBufferedDodge = finish();

    begin();
    pressShift();
    waitForCooldown(7);
    pressShift();
    // This is the destination written by Scene_Map.processMapTouch after a click.
    $gameTemp.setDestination(x + 2, y + 1);
    const clickAfterQueue = finish();

    begin();
    $gameTemp.setDestination(x, y + 1);
    pressShift();
    const shiftOverridesClick = finish();

    begin();
    pressShift();
    waitForCooldown(25);
    // Hold the old click on the current tile long enough for MV to reissue it.
    TouchInput._mousePressed = true;
    TouchInput._onTrigger(($gameMap.adjustX(x + 2) + 0.5) * $gameMap.tileWidth(),
                          ($gameMap.adjustY(y) + 0.5) * $gameMap.tileHeight());
    waitForCooldown(7);
    pressShift();
    waitForCooldown(1);
    frame();
    TouchInput.clear();
    const heldPointer = finish();

    begin();
    key(true, leftShift);
    frame();
    key(true, rightShift);
    frame();
    key(false, rightShift);
    frame(45);
    key(true, leftShift, true);
    frame();
    const overlappingShift = finish();
    key(false, leftShift);
    frame();

    begin();
    key(true, guard);
    frame(2);
    if (!map._arpgGuarding || !player.isDirectionFixed()) throw Error('Guard did not engage');
    key(false, guard);
    key(true, down);
    frame();
    const guardReleaseFirstFrame = state();
    key(false, down);
    finish();
    const guardReleaseFinished = state();

    return {quickDodge, quickBufferedDodge, clickAfterQueue, shiftOverridesClick,
            heldPointer, overlappingShift, guardReleaseFirstFrame, guardReleaseFinished};
}"""


def assert_fixed(result):
    assert result["quickDodge"] == [2, 0], result
    assert result["quickBufferedDodge"] == [4, 0], result
    assert result["clickAfterQueue"] == [2, 1], result
    assert result["shiftOverridesClick"] == [2, 0], result
    assert result["heldPointer"] == [4, 0], result
    assert result["overlappingShift"] == [2, 0], result
    assert result["guardReleaseFirstFrame"] == [0, 1, 2], result
    assert result["guardReleaseFinished"] == [0, 1, 2], result


def assert_baseline(result):
    assert result["quickDodge"] == [0, 0], result
    assert result["quickBufferedDodge"] == [2, 0], result
    assert result["clickAfterQueue"] == [4, 1], result
    assert result["shiftOverridesClick"] == [2, 0], result
    assert result["heldPointer"] == [4, 0], result
    assert result["overlappingShift"] == [4, 0], result
    assert result["guardReleaseFirstFrame"] == [0, 1, 6], result
    assert result["guardReleaseFinished"] == [0, 1, 6], result


def measure(directory):
    result = {}

    def play(page, _):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, "ArrowUp")
        game.check_map(2)
        page.wait_for_function("""() => SceneManager._scene.isActive() &&
            $gamePlayer.canMove() && !$gamePlayer.isMoving() && !$gameMap.isEventRunning()""")
        result.update(page.evaluate(TRANSITION_TRIAL))

    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path, help="v4.9.6 project or www directory")
    args = parser.parse_args()
    if args.baseline:
        assert_baseline(measure(args.baseline))
    assert_fixed(measure(args.game))
    print("Passed dodge input edges, mouse priority, and facing on guard release.")


if __name__ == "__main__":
    main()
