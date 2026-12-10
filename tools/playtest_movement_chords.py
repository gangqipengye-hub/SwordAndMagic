"""Verify keyboard direction priority and early turns in a running MV map."""
import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


CHORD_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const map = $gameMap;
    const player = $gamePlayer;
    const right = 39, left = 37, down = 40, a = 65, d = 68, shift = 16;
    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function key(code, held) {
        document.dispatchEvent(new KeyboardEvent(held ? 'keydown' : 'keyup', {
            keyCode: code, which: code, bubbles: true
        }));
    }
    function tap(code) {
        key(code, true);
        frame();
        key(code, false);
        frame();
    }
    function tileFrames() {
        const step = player.distancePerFrame();
        let remain = 1, frames = 0;
        while (remain > 1e-8 && frames < 120) {
            remain = Math.max(0, remain - step);
            frames++;
        }
        return frames;
    }
    function empty(x, y) {
        return !map.eventsXy(x, y).length;
    }
    let start;
    for (let y = 2; y < map.height() - 2 && !start; y++) {
        for (let x = 3; x < map.width() - 3; x++) {
            if ([-2, -1, 0, 1, 2, 3].every(offset => empty(x + offset, y)) &&
                    [-2, -1, 0, 1, 2].every(offset => player.canPass(x + offset, y, 6) && player.canPass(x + offset, y, 4)) &&
                    player.canPass(x, y, 2) && empty(x, y + 1)) {
                start = [x, y];
                break;
            }
        }
    }
    if (!start) throw Error('Guild has no empty movement test lane');
    const [x, y] = start;
    const position = () => [player.x - x, player.y - y, player.direction()];
    const result = {};
    ConfigManager.alwaysDash = false;
    frame();
    const stepFrames = tileFrames();
    function reset() {
        Input.clear();
        frame(45);
        player.locate(x, y);
        player.setDirection(6);
        frame();
    }

    result.reversals = [];
    for (const [forward, reverse] of [[right, a], [d, left]]) {
        reset();
        key(forward, true);
        frame();
        key(reverse, true);
        frame(stepFrames);
        result.reversals.push(position());
        key(reverse, false);
        frame(stepFrames);
        result.reversals.push(position());
        key(forward, false);
    }

    function chord(first, next) {
        reset();
        key(first, true);
        key(next, true);
        frame();
        const chosen = player.getInputDirection();
        key(next, false);
        frame();
        return [chosen, player.getInputDirection()];
    }
    result.cornerPriority = [chord(right, down), chord(down, right)];

    reset();
    key(right, true);
    frame();
    key(down, true);
    frame();
    key(d, true);
    frame();
    const extraAlias = player.getInputDirection();
    key(right, false);
    frame();
    const survivingAlias = player.getInputDirection();
    key(down, false);
    frame();
    result.aliasPriority = [extraAlias, survivingAlias, player.getInputDirection()];

    function earlyTurn(keepHeld, cancel) {
        reset();
        key(right, true);
        frame();
        if (!keepHeld) key(right, false);
        tap(down);
        if (cancel) tap(right);
        frame(14);
        key(right, false);
        frame(30);
        return position();
    }
    result.earlyTurn = earlyTurn(false, false);
    result.earlyTurnWithHeldKey = earlyTurn(true, false);
    result.cancelTurn = earlyTurn(false, true);

    reset();
    key(right, true);
    frame();
    key(a, true);
    key(shift, true);
    frame();
    const dodgeDirection = map._arpgDashDir;
    key(right, false);
    key(a, false);
    key(shift, false);
    frame(35);
    result.reverseDodge = [dodgeDirection, ...position()];
    return result;
}"""


def measure(directory):
    result = {}
    def play(page, _shots):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, "ArrowUp")
        game.check_map(2)
        page.wait_for_function("""() => SceneManager._scene.isActive() &&
            $gamePlayer.canMove() && !$gamePlayer.isMoving() &&
            !$gameMap.isEventRunning() && !$gameMessage.isBusy() &&
            !SceneManager.isSceneChanging()""")
        result.update(page.evaluate(CHORD_TRIAL))
    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def assert_fixed(result):
    # A reverse pressed one frame into the tile folds back immediately, so the
    # held reverse key spends the rest of that wait walking the other way.
    assert result["reversals"] == [[-1, 0, 4], [0, 0, 6]] * 2, result
    assert result["cornerPriority"] == [[2, 6], [6, 2]], result
    assert result["aliasPriority"] == [2, 2, 6], result
    # Down tapped one frame into a right step gives that step back, then steps down.
    assert result["earlyTurn"] == result["earlyTurnWithHeldKey"] == [0, 1, 2], result
    assert result["cancelTurn"] == [1, 0, 6], result
    assert result["reverseDodge"] == [4, -1, 0, 4], result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path)
    options = parser.parse_args()
    if options.baseline:
        old = measure(options.baseline)
        assert old["reversals"][0] == [1, 0, 6] and old["reverseDodge"] == [6, 3, 0, 6], old
        assert old["earlyTurn"] == [1, 0, 6] and old["earlyTurnWithHeldKey"] == [2, 0, 6], old
    assert_fixed(measure(options.game))
    print("Passed directional overlap, alias priority, early turns, cancellation and reverse dodge.")
