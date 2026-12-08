"""Frame-step keyboard inputs in the running MV map to verify action responsiveness."""

import argparse
from pathlib import Path

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test


# A single synchronous evaluation keeps OS scheduling and Edge rendering speed
# from shifting a tap into a different movement frame.
INPUT_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const map = $gameMap;
    const player = $gamePlayer;
    const result = {};
    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function key(type, code) {
        document.dispatchEvent(new KeyboardEvent(type, {keyCode: code, which: code, bubbles: true}));
    }
    function tap(code) {
        key('keydown', code);
        frame();
        key('keyup', code);
        frame();
    }
    // Find an empty L-shaped path for walking and a straight lane for dodging.
    function empty(x, y) { return !map.eventsXy(x, y).length; }
    function open(x, y, d) {
        return player.canPass(x, y, d) &&
               empty(map.roundXWithDirection(x, d), map.roundYWithDirection(y, d));
    }
    let start;
    for (let y = 2; y < map.height() - 2 && !start; y++) {
        for (let x = 2; x < map.width() - 4; x++) {
            if (empty(x, y) && open(x, y, 6) && open(x + 1, y, 2) &&
                open(x + 1, y, 6) && open(x + 2, y, 2) && open(x + 2, y, 6)) {
                start = [x, y];
                break;
            }
        }
    }
    if (!start) throw Error('Guild has no empty movement test lane');
    const [sx, sy] = start;
    ConfigManager.alwaysDash = false;
    player.locate(sx, sy);
    player.setDirection(6);
    frame(50);

    key('keydown', 39);
    frame();
    key('keyup', 39);
    let walkFrames = 1;
    while (player.isMoving() && walkFrames < 60) {
        frame();
        walkFrames++;
    }
    result.walkFrames = walkFrames;
    frame(20);
    result.stop = [player.x - sx, player.y - sy];

    // Release Right while still inside the current step. Tap Down near its end.
    player.locate(sx, sy);
    key('keydown', 39);
    frame();
    key('keyup', 39);
    for (let i = 0; player.isMoving() &&
             (player.x - player._realX) / player.distancePerFrame() > 4 && i < 30; i++) frame();
    result.turnLead = Math.ceil((player.x - player._realX) / player.distancePerFrame());
    tap(40);
    frame(35);
    result.corner = [player.x - sx, player.y - sy];

    player.locate(sx, sy);
    player.setDirection(8);
    key('keydown', 76);
    frame();
    key('keydown', 39);
    frame();
    key('keydown', 16);
    frame();
    result.dodge = map._arpgDashDir;
    key('keyup', 76);
    key('keyup', 39);
    frame(55);
    result.lockedAfterDodge = player.isDirectionFixed();
    result.travel = [player.x - sx, player.y - sy];
    result.shiftRuns = player.isDashButtonPressed();
    key('keyup', 16);
    frame();
    // Guard may have frozen facing on the previous dodge; a free step must turn normally.
    player.locate(sx, sy);
    tap(39);
    frame(35);
    result.faceAfterDodge = player.direction();

    player.locate(sx, sy);
    // Start the simultaneous-input trial independently of v4.9's stuck shield.
    player.setDirectionFix(false);
    player.setDirection(8);
    const previousSpeed = player.moveSpeed();
    player.setMoveSpeed(5);
    // Shift and a fresh direction enter the same MV input update.
    key('keydown', 16);
    key('keydown', 68);
    frame();
    key('keyup', 16);
    key('keyup', 68);
    let dashFrames = 1;
    while ((player.isMoving() || map._arpgDashFrames > 0) && dashFrames < 60) {
        frame();
        dashFrames++;
    }
    result.sameFrameDash = [player.x - sx, player.y - sy];
    result.dashFrames = dashFrames;
    result.speedAfterDodge = player.moveSpeed();
    player.setMoveSpeed(previousSpeed);
    frame(50);

    player.locate(sx, sy);
    player.setDirection(6);
    tap(16);
    for (let i = 0; player.x < sx + 2 && i < 16; i++) frame();
    result.dodgeTurnInFlight = player.x === sx + 2 && player.isMoving();
    tap(83);
    result.turnedMidRoll = player.y !== sy;
    frame(55);
    result.exitFromDodge = [player.x - sx, player.y - sy];

    // Tap Down during the first roll tile, then release both keys before landing.
    player.locate(sx, sy);
    player.setDirection(6);
    tap(16);
    result.earlyTurnInFlight = player.x === sx + 1 && player.isMoving();
    tap(83);
    result.earlyTurnSteeredRoll = player.y !== sy;
    frame(55);
    result.earlyDodgeExit = [player.x - sx, player.y - sy];

    // Pressing the roll direction again supersedes an earlier queued exit.
    player.locate(sx, sy);
    player.setDirection(6);
    tap(16);
    tap(83);
    tap(68);
    frame(55);
    result.cancelQueuedExit = [player.x - sx, player.y - sy];

    // Alt-Tab clears a queued walking turn without interrupting the active step.
    player.locate(sx, sy);
    key('keydown', 39);
    frame();
    key('keyup', 39);
    for (let i = 0; player.isMoving() &&
             (player.x - player._realX) / player.distancePerFrame() > 4 && i < 30; i++) frame();
    tap(40);
    result.walkInFlightOnBlur = player.isMoving();
    window.dispatchEvent(new Event('blur'));
    frame(55);
    result.walkAfterBlur = [player.x - sx, player.y - sy];

    // The dodge still finishes both tiles, but the pre-blur turn must be discarded.
    player.locate(sx, sy);
    player.setDirection(6);
    tap(16);
    tap(83);
    result.dodgeInFlightOnBlur = map._arpgDashFrames > 0 && player.x < sx + 2;
    window.dispatchEvent(new Event('blur'));
    frame(55);
    result.dodgeAfterBlur = [player.x - sx, player.y - sy];

    // Isolate the collision check from events by trying a blocked tile-map edge.
    let wall;
    for (let y = 1; y < map.height() - 1 && !wall; y++) {
        for (let x = 1; x < map.width() - 1 && !wall; x++) {
            if (!empty(x, y)) continue;
            for (const d of [2, 4, 6, 8]) {
                if (open(x, y, 10 - d) && !player.isMapPassable(x, y, d)) {
                    wall = [x, y, d];
                    break;
                }
            }
        }
    }
    if (!wall) throw Error('Guild has no empty wall test position');
    player.locate(wall[0], wall[1]);
    player.setDirection(wall[2]);
    tap(16);
    result.wallCooldown = map._arpgDashCd;
    frame(55);
    result.wallPassed = !player.pos(wall[0], wall[1]);
    ConfigManager.alwaysDash = true;
    key('keydown', 16);
    frame(55);
    result.shiftSlowsAlwaysDash = !player.isDashButtonPressed();
    key('keyup', 16);
    frame();
    return result;
}"""


def measure(directory):
    result = {}

    def play(page, _):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, "ArrowUp")
        game.check_map(2)
        page.wait_for_function("""() => SceneManager._scene.isActive() && $gamePlayer.canMove() &&
            !$gamePlayer.isMoving() && !$gameMap.isEventRunning() && !$gameMessage.isBusy() &&
            !SceneManager.isSceneChanging()""")
        result.update(page.evaluate(INPUT_TRIAL))

    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", nargs="?", type=Path, default=Path(__file__).resolve().parents[1] / "game")
    parser.add_argument("--baseline", type=Path, help="also measure an original v4.9 game or www")
    parser.add_argument("--previous", type=Path, help="original v4.9.2 to reproduce the early-roll dropped input")
    parser.add_argument("--focus-baseline", type=Path, help="original v4.9.4 to reproduce a queued turn surviving blur")
    args = parser.parse_args()
    if args.baseline:
        original = measure(args.baseline)
        assert original["corner"] == [1, 0], original
    if args.previous:
        previous = measure(args.previous)
        assert previous["earlyTurnInFlight"] and previous["earlyDodgeExit"] == [2, 0], previous
    if args.focus_baseline:
        original = measure(args.focus_baseline)
        assert original["walkInFlightOnBlur"] and original["dodgeInFlightOnBlur"], original
        assert original["walkAfterBlur"] == [1, 1] and original["dodgeAfterBlur"] == [2, 1], original
    fixed = measure(args.game)
    assert fixed["stop"] == [1, 0], fixed
    # Speed 4 finishes a tile in 16 frames. The retuned walk is deliberately slower.
    assert 22 <= fixed["walkFrames"] <= 32, fixed
    assert fixed["corner"] == [1, 1], fixed
    assert fixed["dodge"] == 6 and not fixed["lockedAfterDodge"], fixed
    assert fixed["travel"][0] >= 2 and fixed["travel"][1] == 0, fixed
    assert fixed["faceAfterDodge"] == 6 and not fixed["wallPassed"], fixed
    assert fixed["sameFrameDash"] == [2, 0] and fixed["speedAfterDodge"] == 5, fixed
    assert fixed["dodgeTurnInFlight"] and not fixed["turnedMidRoll"], fixed
    assert fixed["exitFromDodge"] == [2, 1], fixed
    assert fixed["earlyTurnInFlight"] and not fixed["earlyTurnSteeredRoll"], fixed
    assert fixed["earlyDodgeExit"] == [2, 1] and fixed["cancelQueuedExit"] == [2, 0], fixed
    assert fixed["walkInFlightOnBlur"] and fixed["dodgeInFlightOnBlur"], fixed
    assert fixed["walkAfterBlur"] == [1, 0] and fixed["dodgeAfterBlur"] == [2, 0], fixed
    assert fixed["wallCooldown"] == 0, fixed
    assert not fixed["shiftRuns"] and not fixed["shiftSlowsAlwaysDash"], fixed
    print("Passed single-step stop, buffered corner, directional dodge, wall collision, guard release, sprint settings and focus-loss cleanup.")


if __name__ == "__main__":
    main()
