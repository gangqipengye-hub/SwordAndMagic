"""Exercise sword inputs against forest enemies in RPG Maker MV."""

import argparse
from pathlib import Path

from playtest_bell_story import Game, browser_test


COMBAT_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const map = $gameMap;
    const player = $gamePlayer;
    const hero = $gameParty.leader();
    if (map.mapId() !== 4) throw Error('Expected the forest battle map');
    const enemies = map.events().filter(e => e.isArpgEnemy());
    const target = map.event(5);
    const decoy = map.event(6);
    if (!enemies.includes(target) || !enemies.includes(decoy)) {
        throw Error('Both original forest slimes must be active');
    }
    const originalEnemies = enemies.map(event => ({
        event, x: event.x, y: event.y, state: Object.assign({}, event._arpg)
    }));
    const originalHealth = new Map(originalEnemies.map(({event, state}) => [event, state.mhp]));
    const damage = event => originalHealth.get(event) - (event._arpg ? event._arpg.hp : 0);
    const empty = (x, y) => !map.eventsXy(x, y).length;
    let start;
    for (let y = 4; y < map.height() - 3 && !start; y++) {
        for (let x = 3; x < map.width() - 6 && !start; x++) {
            if ([0, 1, 2, 3].every(i => empty(x + i, y) && empty(x + i, y + 1)) &&
                empty(x + 2, y - 1) && player.canPass(x, y, 6) && player.canPass(x + 1, y, 6) &&
                player.canPass(x + 2, y, 2) && player.canPass(x + 2, y, 6)) {
                start = [x, y];
            }
        }
    }
    if (!start) throw Error('No open forest lane for the directional hit check');
    const [x, y] = start;
    const down = 40, right = 39, up = 38, sword = 74, dodge = 16, space = 32;
    let ticks, attacks, seen;
    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
            ticks++;
            for (const slash of map._arpgSlashes) {
                if (!seen.has(slash.uid)) {
                    seen.add(slash.uid);
                    attacks.push({
                        kind: slash.kind, dir: slash.dir, tick: ticks,
                        dodging: map._arpgDashFrames > 0, x: player._realX - x,
                        hurt: damage(target), decoyHurt: damage(decoy)
                    });
                }
            }
        }
    }
    function key(code, hold) {
        document.dispatchEvent(new KeyboardEvent(hold ? 'keydown' : 'keyup', {
            keyCode: code, which: code, bubbles: true
        }));
    }
    function tap(code) {
        key(code, true); frame(); key(code, false); frame();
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
    function reset() {
        Input.clear();
        ConfigManager.alwaysDash = false;
        map._arpgPickups.length = 0;
        for (const {event, state} of originalEnemies) {
            event._erased = false;
            $gameSwitches.setValue(state.killSwitch, false);
        }
        map.refresh();
        for (const {event, x, y, state} of originalEnemies) {
            event.locate(x, y);
            // Keep encounter positions fixed while using the actual enemies and damage code.
            event._arpg = Object.assign({}, state, { hp: state.mhp, stunTimer: 600 });
        }
        player.locate(x, y);
        player.setDirection(6);
        hero.setHp(hero.mhp - 1); // Disable the full-health sword-beam follow-up.
        frame(50);
        ticks = 0;
        attacks = [];
        seen.clear();
    }
    function recovery() {
        for (let i = 0; map._arpgSwordCd > 7 && i < 45; i++) frame();
        if (map._arpgSwordCd !== 7) throw Error('Sword cooldown did not reach test window');
    }
    ticks = 0;
    attacks = [];
    seen = new Set();
    const result = {map: map.mapId(), enemyIds: [target.eventId(), decoy.eventId()]};

    reset();
    target.locate(x + 1, y);
    tap(sword);
    result.idle = attacks.slice();

    reset();
    target.locate(x + 1, y);
    key(sword, true); key(sword, false); frame();
    result.shortTap = attacks.slice();

    reset();
    target.locate(x + 1, y + 1);
    decoy.locate(x + 1, y - 1);
    key(right, true);
    frame(4);
    key(right, false);
    key(down, true); key(sword, true); frame();
    key(down, false); key(sword, false); frame();
    result.turnAndStrike = attacks.slice();

    function landing(attackKey) {
        reset();
        // The intended slime is south of the landing tile. A second slime is
        // north of the travel lane, inside the old east-facing swing.
        target.locate(x + 2, y + 1);
        decoy.locate(x + 2, y - 1);
        tap(dodge);
        tap(down);
        tap(attackKey);
        const earlyCount = attacks.length;
        frame(25);
        return {earlyCount, attacks: attacks.slice(), landed: [player.x - x, player.y - y]};
    }
    result.landing = landing(sword);
    result.spaceLanding = landing(space);

    reset();
    tap(sword);
    recovery();
    tap(sword);
    const recovering = attacks.length;
    frame(25);
    result.recovery = {recovering, attacks: attacks.length};

    reset();
    tap(sword);
    tap(sword);
    frame(45);
    result.tooEarly = attacks.length;

    reset();
    tap(dodge);
    tap(sword);
    window.dispatchEvent(new Event('blur'));
    frame(35);
    result.blur = attacks.length;

    reset();
    target.locate(x + 1, y);
    key(sword, true);
    frame(32);
    const charging = map._arpgChargeFrames;
    key(sword, false);
    frame();
    result.charge = {charging, attacks: attacks.slice()};

    reset();
    let corner;
    for (let cy = 4; cy < map.height() - 3 && !corner; cy++) {
        for (let cx = 4; cx < map.width() - 3 && !corner; cx++) {
            if ([-2, -1, 0, 1].every(i => empty(cx + i, cy)) && empty(cx + 1, cy - 1) &&
                !player.isMapPassable(cx, cy, 8) && player.canPass(cx, cy, 6) &&
                player.canPass(cx + 1, cy, 8) && player.canPass(cx - 2, cy, 6) &&
                player.canPass(cx - 1, cy, 6) &&
                !map.eventsXy(cx, cy - 1).length) {
                corner = [cx, cy];
            }
        }
    }
    if (!corner) throw Error('No forest bend for the moving-enemy check');
    const [cx, cy] = corner;
    player.locate(cx, cy);
    player.setDirection(6);
    target.locate(cx - 2, cy);
    target._arpg.stunTimer = 0;
    target._arpg.moveCd = 0;
    key(right, true); key(up, true); frame();
    const slide = [player.x - cx, player.y - cy, player.direction()];
    frame(tileFrames());
    key(right, false); key(up, false);
    const cornerExit = [player.x - cx, player.y - cy, player.direction()];
    result.pursuit = {slide, cornerExit, enemyMoved: target.x !== cx - 2 || target.y !== cy};

    reset();
    const camp = map.event(21);
    player.locate(camp.x, camp.y + 1);
    player.setDirection(8);
    tap(space);
    frame(8);
    result.campfire = {
        interacted: $gameMessage.allText().includes('森林营火'), attacks: attacks.length
    };

    Input.clear();
    return result;
}"""


def assert_baseline(result):
    assert result["map"] == 4 and result["enemyIds"] == [5, 6], result
    assert result["idle"][0]["hurt"] > 0 and result["shortTap"] == [], result
    assert result["landing"]["earlyCount"] == 1, result
    hit = result["landing"]["attacks"][0]
    assert hit["dodging"] and hit["dir"] == 6 and hit["x"] < 2, result
    assert hit["decoyHurt"] > 0, result
    assert result["recovery"] == {"recovering": 1, "attacks": 1}, result
    assert result["pursuit"]["enemyMoved"] and result["pursuit"]["cornerExit"] == [1, -1, 8], result
    assert result["turnAndStrike"][0]["dir"] == 6 and result["turnAndStrike"][0]["decoyHurt"] > 0, result
    assert result["campfire"] == {"interacted": True, "attacks": 0}, result


def assert_fixed(result):
    assert result["map"] == 4 and result["enemyIds"] == [5, 6], result
    for name in ("idle", "shortTap"):
        assert len(result[name]) == 1, result
        hit = result[name][0]
        assert (hit["tick"], hit["dir"], hit["dodging"]) == (1, 6, False), result
        assert hit["hurt"] > 0 and hit["decoyHurt"] == 0, result
    assert len(result["turnAndStrike"]) == 1, result
    turn = result["turnAndStrike"][0]
    assert (turn["tick"], turn["dir"], turn["dodging"]) == (5, 2, False), result
    assert 0 < turn["x"] < 1 and turn["hurt"] > 0 and turn["decoyHurt"] == 0, result
    for name in ("landing", "spaceLanding"):
        move = result[name]
        assert move["earlyCount"] == 0 and len(move["attacks"]) == 1, result
        hit = move["attacks"][0]
        assert (hit["dir"], hit["dodging"], hit["x"]) == (2, False, 2), result
        assert hit["hurt"] > 0 and hit["decoyHurt"] == 0, result
        assert move["landed"] == [2, 0], result
    assert result["recovery"] == {"recovering": 1, "attacks": 2}, result
    assert result["tooEarly"] == 1 and result["blur"] == 0, result
    charge = result["charge"]
    assert charge["charging"] >= 26, result
    assert [hit["kind"] for hit in charge["attacks"]] == ["normal", "spin"], result
    assert charge["attacks"][1]["hurt"] > charge["attacks"][0]["hurt"], result
    assert result["pursuit"] == {"slide": [1, 0, 8], "cornerExit": [1, -1, 8], "enemyMoved": True}, result
    assert result["campfire"] == {"interacted": True, "attacks": 0}, result


def measure(directory):
    result = {}

    def play(page, _shots):
        game = Game(page, None)
        game.opening()
        page.evaluate("""() => $gamePlayer.reserveTransfer(4, 3, 10, 6, 0)""")
        game.check_map(4)
        page.wait_for_function("""() => SceneManager._scene.isActive() &&
            SceneManager._scene._fadeDuration === 0 && $gamePlayer.canMove() &&
            !$gameMap.isEventRunning() && !$gameMessage.isBusy()""")
        result.update(page.evaluate(COMBAT_TRIAL))

    browser_test(play, directory, None)
    print(directory, result, flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path, help="unmodified v4.9.7 www or game")
    args = parser.parse_args()
    if args.baseline:
        assert_baseline(measure(args.baseline))
    assert_fixed(measure(args.game))
    print("Passed sword timing, roll landing, actual enemy damage, and charge regressions.")


if __name__ == "__main__":
    main()
