"""Check a deliberate second Shift press on the last frames of dodge recovery."""

import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


# Step the running game synchronously so the test can target the boundary
# between the last accepted input frame and one frame too early.
CHECK = r"""() => {
    const scene = SceneManager._scene;
    const player = $gamePlayer;
    const map = $gameMap;

    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function key(type, code) {
        document.dispatchEvent(new KeyboardEvent(type, {
            keyCode: code, which: code, bubbles: true
        }));
    }
    function tap(code) {
        key('keydown', code);
        frame();
        key('keyup', code);
        frame();
    }
    function open(x, y, direction) {
        return player.canPass(x, y, direction) &&
               !map.eventsXy(map.roundXWithDirection(x, direction),
                             map.roundYWithDirection(y, direction)).length;
    }

    let lane;
    for (let y = 2; y < map.height() - 3 && !lane; y++) {
        for (let x = 2; x < map.width() - 5; x++) {
            if (!map.eventsXy(x, y).length &&
                [0, 1, 2, 3].every(offset => open(x + offset, y, 6)) &&
                [0, 1].every(offset => open(x + 2, y + offset, 2))) {
                lane = [x, y];
                break;
            }
        }
    }
    if (!lane) throw Error('Guild has no open lane for back-to-back dodges');
    const [x, y] = lane;
    ConfigManager.alwaysDash = false;

    function begin() {
        Input.clear();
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
    function position() {
        return [player.x - x, player.y - y];
    }
    function finish() {
        frame(50);
        const end = position();
        if (player.isMoving() || map._arpgDashCd) throw Error('Dodge did not settle');
        return end;
    }

    begin();
    tap(16);
    waitForCooldown(7);
    const first = position();
    tap(16); // Map update decrements to six before the player reads the key.
    player.setDirection(2);
    const beforeReady = position();
    waitForCooldown(1);
    frame();
    const recovery = map._arpgDashCd;
    const buffered = finish();

    begin();
    tap(16);
    waitForCooldown(8);
    tap(16);
    const tooEarly = finish();

    begin();
    key('keydown', 16);
    frame(85);
    key('keyup', 16);
    const held = finish();

    begin();
    tap(16);
    waitForCooldown(7);
    tap(16);
    waitForCooldown(1);
    key('keydown', 40);
    frame();
    key('keyup', 40);
    const redirected = finish();

    begin();
    tap(16);
    waitForCooldown(7);
    tap(16);
    window.dispatchEvent(new Event('blur'));
    const blurred = finish();

    begin();
    tap(16);
    waitForCooldown(7);
    tap(16);
    $gameMessage.add('等一下。');
    frame();
    if (!$gameMessage.isBusy()) throw Error('Dialogue did not block movement');
    scene._messageWindow.terminateMessage();
    const afterDialogue = finish();

    return {first, beforeReady, recovery, buffered, tooEarly, held,
            redirected, blurred, afterDialogue};
}"""


def measure(directory):
    result = {}

    def play(page, _):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, "ArrowUp")
        game.check_map(2)
        page.wait_for_function("""() => SceneManager._scene.isActive() &&
            $gamePlayer.canMove() && !$gamePlayer.isMoving() && !$gameMap.isEventRunning()""")
        result.update(page.evaluate(CHECK))

    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path,
                        help="v4.9.5 project or www to reproduce the swallowed second dodge")
    args = parser.parse_args()
    if args.baseline:
        baseline = measure(args.baseline)
        assert baseline["first"] == baseline["buffered"] == [2, 0], baseline
        assert baseline["recovery"] == 0, baseline
    result = measure(args.game)
    assert result["first"] == result["beforeReady"] == [2, 0], result
    assert result["buffered"] == [4, 0] and result["recovery"] > 0, result
    assert result["redirected"] == [2, 2], result
    for case in ("tooEarly", "held", "blurred", "afterDialogue"):
        assert result[case] == [2, 0], result
    print("Passed dodge buffer boundary, direction priority, and cancellation.")


if __name__ == "__main__":
    main()
