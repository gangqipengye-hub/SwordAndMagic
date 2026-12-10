"""Check held turns around map corners and collisions in the running MV game.

A held side still slides along the wall. Facing stays on the later key, which
points at the wall, until the opening itself is the step.
"""

import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


FIELD_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const map = $gameMap;
    const player = $gamePlayer;
    const keys = {2: 40, 4: 37, 6: 39, 8: 38};
    const directions = [2, 4, 6, 8];

    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function down(direction) {
        const key = keys[direction];
        document.dispatchEvent(new KeyboardEvent('keydown', {keyCode: key, which: key, bubbles: true}));
    }
    function next(x, y, direction) {
        return [map.roundXWithDirection(x, direction), map.roundYWithDirection(y, direction)];
    }
    function clear(x, y) {
        return map.isValid(x, y) && map.eventsXy(x, y).length === 0;
    }
    function open(x, y, direction) {
        return player.canPass(x, y, direction) && clear(...next(x, y, direction));
    }
    function lateral(direction) {
        return direction === 2 || direction === 8 ? [4, 6] : [2, 8];
    }
    function find(predicate) {
        for (let y = 2; y < map.height() - 2; y++) {
            for (let x = 2; x < map.width() - 2; x++) {
                if (!clear(x, y)) continue;
                for (const turn of directions) {
                    for (const straight of lateral(turn)) {
                        if (predicate(x, y, turn, straight)) return [x, y, turn, straight];
                    }
                }
            }
        }
        throw Error('Guild layout lacks the required movement fixture');
    }
    function outcome(fixture) {
        return [player.x - fixture[0], player.y - fixture[1], player.direction()];
    }
    function reset(fixture) {
        Input.clear();
        $gameTemp.clearDestination();
        frame(45);
        player.locate(fixture[0], fixture[1]);
        player.setDirection(fixture[3]);
        frame();
    }
    function heldChange(fixture, count) {
        reset(fixture);
        down(fixture[3]);
        down(fixture[2]);
        frame(count);
        return outcome(fixture);
    }
    function blocked(fixture) {
        return [0, 0, fixture[2]];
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
    function stepResult(fixture, move, turn) {
        const [x, y] = fixture;
        let [nx, ny] = next(x, y, move);
        if (turn) [nx, ny] = next(nx, ny, turn);
        return [nx - x, ny - y, turn || move];
    }
    function slideFacing(step, facing) {
        return [step[0], step[1], facing];
    }

    ConfigManager.alwaysDash = false;
    frame();
    const stepFrames = tileFrames();
    const corner = find((x, y, turn, straight) =>
        !player.isMapPassable(x, y, turn) && open(x, y, straight) && open(...next(x, y, straight), turn));
    const slide = heldChange(corner, 1);
    frame(stepFrames);
    const around = outcome(corner);

    reset(corner);
    down(corner[2]);
    frame(18);
    const single = outcome(corner);

    const opposite = find((x, y, turn) =>
        !player.isMapPassable(x, y, turn) && open(x, y, 10 - turn));
    reset(opposite);
    down(10 - opposite[2]);
    down(opposite[2]);
    frame(18);
    const reversal = outcome(opposite);

    const twoSides = find((x, y, turn, straight) =>
        !player.isMapPassable(x, y, turn) && open(x, y, straight) && open(x, y, 10 - straight));
    reset(twoSides);
    down(10 - twoSides[3]);
    down(twoSides[3]);
    down(twoSides[2]);
    frame();
    const recentLateral = outcome(twoSides);

    const obstacle = find((x, y, turn, straight) =>
        player.isMapPassable(x, y, turn) &&
        !player.canPass(x, y, turn) &&
        map.eventsXyNt(...next(x, y, turn)).some(event => event.isNormalPriority() && event._trigger === 0) &&
        open(x, y, straight));
    const solidEvent = heldChange(obstacle, 3);
    Input.clear();
    return {
        slide, around, single, reversal, recentLateral, solidEvent,
        targets: {
            slide: slideFacing(stepResult(corner, corner[3]), corner[2]),
            around: stepResult(corner, corner[3], corner[2]),
            single: blocked(corner),
            reversal: blocked(opposite),
            recentLateral: slideFacing(stepResult(twoSides, twoSides[3]), twoSides[2]),
            solidEvent: blocked(obstacle)
        }
    };
}"""


def measure(directory):
    result = {}

    def play(page, _):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, "ArrowUp")
        game.check_map(2)
        page.wait_for_function("""() => SceneManager._scene.isActive() &&
            $gamePlayer.canMove() && !$gamePlayer.isMoving() &&
            !$gameMap.isEventRunning() && !$gameMessage.isBusy()""")
        result.update(page.evaluate(FIELD_TRIAL))

    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def assert_fixed(result):
    for name, expected in result["targets"].items():
        assert result[name] == expected, (name, result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path, help="v4.9.6 build to reproduce the corner stall")
    args = parser.parse_args()
    if args.baseline:
        older = measure(args.baseline)
        assert older["slide"] == older["around"] == older["single"], older
        assert older["recentLateral"] != older["targets"]["recentLateral"], older
    assert_fixed(measure(args.game))
    print("Passed held corner turns, lateral priority, and map/event collision.")


if __name__ == "__main__":
    main()
