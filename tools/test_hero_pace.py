"""Lock the hero's free-roam pace and the frame windows the playtests derive from it.

RPG Maker MV moves one tile per stride. distance per frame is 2^speed / 256, and the
last step is clamped so a fractional speed still lands on the tile. These checks
reproduce that accumulator. They do not boot the MV runtime.
"""

import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "game" / "js" / "plugins" / "ZeldaActionRPG.js"

# v4.9.9 free-roam paces: walk 4 (16 frames) and Always Dash 5 (8 frames).
OLD_WALK_FRAMES = 16
OLD_RUN_FRAMES = 8
DASH_COOLDOWN = 34
DASH_BUFFER = 6


def source():
    return PLUGIN.read_text(encoding="utf-8")


def declared(text, name):
    match = re.search(rf"var {name} = pluginNumber\(params\['(\w+)'\], ([0-9.]+)\)", text)
    assert match, name
    return match.group(1), float(match.group(2))


def header_default(text, param):
    block = re.search(rf"@param {param}\b(.*?)(?:@param |\* @help)", text, re.S)
    assert block, param
    found = re.search(r"@default ([0-9.]+)", block.group(1))
    assert found, param
    return float(found.group(1))


def frames_per_tile(speed):
    """How many Game_CharacterBase.updateMove calls finish one tile."""
    step = 2 ** speed / 256
    progress = 0.0
    frames = 0
    while progress < 1 - 1e-12:
        progress = min(progress + step, 1.0)
        frames += 1
    return frames


def playtest_frames(speed):
    """The helper inlined in the browser playtests."""
    step = 2 ** speed / 256
    return math.ceil((1 - 1e-8) / step)


def advance(speed, frames, progress=0.0, moving=False, tile=0, hold=True):
    """One MV frame: start a stride when idle and a direction is held, then step."""
    step = 2 ** speed / 256
    for _ in range(frames):
        if not moving:
            if not hold:
                continue
            tile += 1
            progress = 0.0
            moving = True
        progress = min(progress + step, 1.0)
        if progress >= 1 - 1e-12:
            moving = False
            progress = 0.0
    return tile, progress, moving


def test_defaults_match_the_plugin_header():
    text = source()
    speeds = {}
    for name in ("HERO_WALK_SPEED", "HERO_RUN_SPEED", "HERO_GUARD_SPEED", "HERO_DODGE_SPEED"):
        param, fallback = declared(text, name)
        assert header_default(text, param) == fallback, (name, param)
        speeds[name] = fallback
    assert speeds == {
        "HERO_WALK_SPEED": 3.4,
        "HERO_RUN_SPEED": 4,
        "HERO_GUARD_SPEED": 2.7,
        "HERO_DODGE_SPEED": 6,
    }, speeds


def test_walk_is_obviously_slower_and_run_stays_quicker():
    walk = frames_per_tile(3.4)
    run = frames_per_tile(4)
    guard = frames_per_tile(2.7)
    dodge = frames_per_tile(6)
    assert walk == 25, walk
    assert run == OLD_WALK_FRAMES, run
    assert guard == 40, guard
    assert dodge == 4, dodge
    assert walk >= OLD_WALK_FRAMES + 8
    assert OLD_RUN_FRAMES < run < walk
    assert guard > walk
    # A two-tile roll still ends before the cooldown's input-buffer window.
    assert 2 * dodge < DASH_COOLDOWN - DASH_BUFFER


def test_playtest_window_matches_the_engine_step():
    for speed in (3.4, 4, 2.7, 6):
        assert playtest_frames(speed) == frames_per_tile(speed)


def test_reversal_window_starts_the_next_tile_only():
    """movement_chords waits framesPerTile after the opening frame, twice."""
    speed = 3.4
    step = playtest_frames(speed)
    tile, progress, moving = advance(speed, 1)
    assert (tile, moving) == (1, True)
    tile, progress, moving = advance(speed, step, progress, moving, tile)
    assert tile == 2 and moving and 0 < progress < 1
    tile, progress, moving = advance(speed, step, progress, moving, tile)
    assert tile == 3 and moving and progress < 1


def test_alias_hold_stays_on_the_same_second_tile():
    """direction_aliases holds for framesPerTile + 6, plus one extra frame when both keys overlap."""
    step = playtest_frames(3.4)

    def offset(frames):
        tile, _, _ = advance(3.4, frames)
        return tile

    alone = offset(1 + step + 6)
    mixed = offset(2 + step + 6)
    assert alone == mixed > 1


def test_action_feel_corner_settles_inside_its_existing_window():
    """The corner tap in playtest_action_feel still reaches the side tile within 35 frames."""
    speed = 3.4
    step_size = 2 ** speed / 256
    progress = step_size  # the opening frame already stepped
    waited = 0
    while progress < 1 and (1 - progress) / step_size > 4 and waited < 30:
        progress = min(progress + step_size, 1.0)
        waited += 1
    assert waited < 30
    # tap() is two frames, then frame(35). Count strides started from here.
    frames_left = 2 + 35
    strides = 1 if progress < 1 else 0
    for _ in range(frames_left):
        if progress >= 1 - 1e-12:
            strides += 1
            progress = 0.0
        progress = min(progress + step_size, 1.0)
    assert strides >= 2


def test_buffered_turn_starts_on_the_landing_frame():
    """earlyTurn spends one frame, a two-frame tap, then framesPerTile - 2."""
    speed = 3.4
    step = playtest_frames(speed)
    tile, progress, moving = advance(speed, 1 + 2 + max(1, step - 2))
    assert tile == 2 and moving
    # Keys are released before the settle window, so the side step finishes and stops.
    tile, progress, moving = advance(speed, step + 4, progress, moving, tile, hold=False)
    assert tile == 2 and not moving and progress == 0


def test_routes_keep_their_own_speed():
    text = source()
    body = text.split("Game_Player.prototype.realMoveSpeed = function()", 1)[1]
    body = body.split("var _Scene_Map_updateScene", 1)[0]
    route = body.find("isMoveRouteForcing()")
    pace = body.find("HERO_WALK_SPEED")
    assert 0 <= route < pace
    assert "isInVehicle()" in body
    assert "HERO_DODGE_SPEED" in body and "HERO_GUARD_SPEED" in body


if __name__ == "__main__":
    test_defaults_match_the_plugin_header()
    test_walk_is_obviously_slower_and_run_stays_quicker()
    test_playtest_window_matches_the_engine_step()
    test_reversal_window_starts_the_next_tile_only()
    test_alias_hold_stays_on_the_same_second_tile()
    test_action_feel_corner_settles_inside_its_existing_window()
    test_buffered_turn_starts_on_the_landing_frame()
    test_routes_keep_their_own_speed()
    print(
        "Passed hero pace: walk 25 frames, run 16, guard 40, dodge 4; "
        "buffered stride windows still meet the next tile."
    )
