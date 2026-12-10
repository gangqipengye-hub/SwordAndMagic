"""Verify mobile touch controls, movement feel, combat cadence, and tap diagnostics."""

import argparse
import functools
import json
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, Handler


TOUCH_TRIAL = r"""() => {
    const scene = SceneManager._scene;
    const map = $gameMap;
    const player = $gamePlayer;
    const hero = $gameParty.leader();
    const layer = document.getElementById('arpg-touch-layer');
    const stick = document.getElementById('arpg-touch-stick');
    const knob = document.getElementById('arpg-touch-knob');
    const btnAtk = document.getElementById('arpg-btn-atk');
    const btnGuard = document.getElementById('arpg-btn-guard');
    const btnMagic = document.getElementById('arpg-btn-magic');
    const btnDash = document.getElementById('arpg-btn-dash');
    const btnAct = document.getElementById('arpg-btn-act');
    if (!layer || !stick || !knob || !btnAtk || !btnGuard || !btnMagic || !btnDash || !btnAct) {
        throw Error('Missing #arpg-touch-layer or expected touch control elements');
    }

    const activeTouches = new Map();
    let nextTouchId = 1;
    function makeTouch(target, x, y, id) {
        return new Touch({
            identifier: id,
            target: target,
            clientX: x,
            clientY: y,
            pageX: x,
            pageY: y,
            screenX: x,
            screenY: y,
            radiusX: 12,
            radiusY: 12,
            force: 1
        });
    }
    function dispatchTouch(el, type, changed) {
        const all = Array.from(activeTouches.values());
        const targetTouches = all.filter(t => t.target === el);
        el.dispatchEvent(new TouchEvent(type, {
            touches: all,
            targetTouches: targetTouches,
            changedTouches: changed,
            bubbles: true,
            cancelable: true
        }));
    }
    function touchDown(el, x, y) {
        const id = nextTouchId++;
        const t = makeTouch(el, x, y, id);
        activeTouches.set(id, t);
        dispatchTouch(el, 'touchstart', [t]);
        return id;
    }
    function touchMove(id, el, x, y) {
        const t = makeTouch(el, x, y, id);
        activeTouches.set(id, t);
        dispatchTouch(el, 'touchmove', [t]);
    }
    function touchUp(id, el, x, y) {
        const prev = activeTouches.get(id);
        const t = makeTouch(el, x !== undefined ? x : prev.clientX, y !== undefined ? y : prev.clientY, id);
        activeTouches.delete(id);
        dispatchTouch(el, 'touchend', [t]);
    }
    function releaseAllTouches() {
        for (const [id, t] of Array.from(activeTouches.entries())) {
            touchUp(id, t.target, t.clientX, t.clientY);
        }
    }
    function centerOf(el) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) throw Error('Control has zero rect: ' + el.id);
        return [r.left + r.width / 2, r.top + r.height / 2];
    }
    function stickPoint(dxRatio, dyRatio) {
        const r = stick.getBoundingClientRect();
        return [r.left + r.width / 2 + r.width * dxRatio, r.top + r.height / 2 + r.height * dyRatio];
    }
    function dirRatio(dir) {
        if (dir === 2) return [0, 0.32];
        if (dir === 4) return [-0.32, 0];
        if (dir === 6) return [0.32, 0];
        if (dir === 8) return [0, -0.32];
        return [0, 0];
    }

    function frame(count = 1) {
        for (let i = 0; i < count; i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    function empty(x, y) {
        return map.isValid(x, y) && map.eventsXy(x, y).length === 0;
    }
    function next(x, y, d) {
        return [map.roundXWithDirection(x, d), map.roundYWithDirection(y, d)];
    }
    function open(x, y, d) {
        return player.canPass(x, y, d) && empty(...next(x, y, d));
    }

    let lane;
    for (let y = 2; y < map.height() - 2 && !lane; y++) {
        for (let x = 3; x < map.width() - 4; x++) {
            if ([-1, 0, 1, 2, 3].every(o => empty(x + o, y)) &&
                    [-1, 0, 1, 2].every(o => player.canPass(x + o, y, 6) && player.canPass(x + o, y, 4))) {
                lane = [x, y];
                break;
            }
        }
    }
    if (!lane) throw Error('Guild lacks open lane for touch tests');
    const [sx, sy] = lane;

    // syncExternalInputEdges checks ['down', 'left', 'right', 'up'] in order;
    // picking a corner where straight precedes turn ensures simultaneous diagonal
    // push puts turn last in heldDirections so turn is the primary heading.
    const scanOrder = [2, 4, 6, 8];
    let corner = null;
    for (let y = 2; y < map.height() - 2 && !corner; y++) {
        for (let x = 2; x < map.width() - 2 && !corner; x++) {
            if (!empty(x, y)) continue;
            for (const turn of [8, 6, 4]) {
                const sides = turn === 2 || turn === 8 ? [4, 6] : [2, 8];
                for (const straight of sides) {
                    if (scanOrder.indexOf(straight) < scanOrder.indexOf(turn) &&
                            !player.isMapPassable(x, y, turn) &&
                            open(x, y, straight) &&
                            open(...next(x, y, straight), turn)) {
                        corner = [x, y, turn, straight];
                        break;
                    }
                }
            }
        }
    }
    if (!corner) throw Error('Guild lacks corner for diagonal touch slide');

    function resetAt(x, y, dir = 6) {
        releaseAllTouches();
        Input.clear();
        $gameTemp.clearDestination();
        ConfigManager.alwaysDash = false;
        frame(35);
        player.locate(x, y);
        player.setDirection(dir);
        frame(2);
    }

    const result = {
        touchEnabled: Boolean(window._arpgTouchEnabled),
        layerDisplay: getComputedStyle(layer).display,
        screenSize: [SceneManager._screenWidth, SceneManager._screenHeight],
        viewport: [window.innerWidth, window.innerHeight]
    };

    // 1a. Virtual stick 1-tile walk pace & snap
    resetAt(sx, sy, 6);
    const stepPerFrame = player.distancePerFrame();
    const stickId1 = touchDown(stick, ...stickPoint(0.32, 0));
    const knobActive = knob.style.transform !== 'translate(-50%, -50%)';
    frame(1);
    touchUp(stickId1, stick, ...stickPoint(0.32, 0));
    let walkFrames = 1;
    let maxFrameDelta = Math.hypot(player._realX - sx, player._realY - sy);
    let prevRx = player._realX;
    let prevRy = player._realY;
    while (player.isMoving() && walkFrames < 60) {
        frame(1);
        walkFrames++;
        const d = Math.hypot(player._realX - prevRx, player._realY - prevRy);
        if (d > maxFrameDelta) maxFrameDelta = d;
        prevRx = player._realX;
        prevRy = player._realY;
    }
    result.walk = {
        walkFrames,
        stepPerFrame,
        maxFrameDelta,
        knobActive,
        offset: [player.x - sx, player.y - sy],
        exactSnap: player._realX === player.x && player._realY === player.y
    };

    // 1b. Virtual stick diagonal wall slide (no backward yank, no abnormal speedup)
    const [cx, cy, turn, straight] = corner;
    resetAt(cx, cy, straight);
    const [rStraightX, rStraightY] = dirRatio(straight);
    const [rTurnX, rTurnY] = dirRatio(turn);
    const diagDx = (rStraightX + rTurnX) * 0.85;
    const diagDy = (rStraightY + rTurnY) * 0.85;
    const stickDiagId = touchDown(stick, ...stickPoint(diagDx, diagDy));
    let minStraightProj = 0;
    let maxSlideDelta = 0;
    let wallClip = false;
    let prevSlideX = player._realX;
    let prevSlideY = player._realY;
    const [sVecX, sVecY] = [rStraightX > 0 ? 1 : (rStraightX < 0 ? -1 : 0), rStraightY > 0 ? 1 : (rStraightY < 0 ? -1 : 0)];
    const [tVecX, tVecY] = [rTurnX > 0 ? 1 : (rTurnX < 0 ? -1 : 0), rTurnY > 0 ? 1 : (rTurnY < 0 ? -1 : 0)];
    let slideCheckPos = null;
    for (let f = 1; f <= 48; f++) {
        frame(1);
        const stepDelta = Math.hypot(player._realX - prevSlideX, player._realY - prevSlideY);
        if (stepDelta > maxSlideDelta) maxSlideDelta = stepDelta;
        if (f <= 24) {
            const projStraight = (player._realX - cx) * sVecX + (player._realY - cy) * sVecY;
            const projTurn = (player._realX - cx) * tVecX + (player._realY - cy) * tVecY;
            if (projStraight < minStraightProj) minStraightProj = projStraight;
            if (Math.abs(projTurn) > 1e-8) wallClip = true;
            if (f === 24) slideCheckPos = [player.x, player.y];
        }
        prevSlideX = player._realX;
        prevSlideY = player._realY;
    }
    touchUp(stickDiagId, stick, ...stickPoint(diagDx, diagDy));
    const expectedSlide = next(cx, cy, straight);
    const expectedCornerExit = next(expectedSlide[0], expectedSlide[1], turn);
    result.wallSlide = {
        corner,
        slideCheckPos,
        expectedSlide,
        endPos: [player.x, player.y],
        expectedCornerExit,
        minStraightProj,
        maxSlideDelta,
        stepPerFrame,
        wallClip
    };

    // 2. <= 6 frames walking reversal returns to origin tile
    resetAt(sx, sy, 6);
    const revId = touchDown(stick, ...stickPoint(0.32, 0));
    frame(4);
    const midTile = [player.x - sx, player.y - sy];
    touchMove(revId, stick, ...stickPoint(-0.32, 0));
    frame(1);
    const afterReverse = {
        tile: [player.x - sx, player.y - sy],
        dir: player.direction(),
        steer: player._arpgStrideSteer
    };
    touchUp(revId, stick, ...stickPoint(-0.32, 0));
    let returnFrames = 1;
    while (player.isMoving() && returnFrames < 30) {
        frame(1);
        returnFrames++;
    }
    result.reversal = {
        midTile,
        afterReverse,
        returnFrames,
        finalTile: [player.x - sx, player.y - sy],
        exactSnap: player._realX === player.x && player._realY === player.y
    };

    // 3. Three taps on #arpg-btn-atk produce swingDir: 1 -> -1 -> 1
    resetAt(sx, sy, 6);
    hero.setHp(hero.mhp - 1);
    map._arpgComboTimer = 0;
    map._arpgSwingBeat = 0;
    map._arpgSwordCd = 0;
    const seenSlashes = new Set(map._arpgSlashes.map(s => s.uid));
    const comboSwings = [];
    const [atkX, atkY] = centerOf(btnAtk);
    for (let k = 0; k < 3; k++) {
        for (let w = 0; map._arpgSwordCd > 0 && w < 30; w++) frame(1);
        const aid = touchDown(btnAtk, atkX, atkY);
        const activeOnDown = btnAtk.classList.contains('active');
        frame(1);
        touchUp(aid, btnAtk, atkX, atkY);
        frame(1);
        for (const s of map._arpgSlashes) {
            if (!seenSlashes.has(s.uid)) {
                seenSlashes.add(s.uid);
                comboSwings.push({ swingDir: s.swingDir, maxLife: s.maxLife, activeOnDown });
            }
        }
    }
    result.swordCombo = comboSwings;

    // 4. Holding #arpg-btn-guard while moving turns immediately to input/threat direction and guards
    resetAt(sx, sy, 6);
    const gStickId = touchDown(stick, ...stickPoint(0.32, 0));
    frame(3);
    const movingBeforeGuard = player.isMoving();
    const dirBeforeGuard = player.direction();
    touchMove(gStickId, stick, ...stickPoint(-0.32, 0));
    const [guardX, guardY] = centerOf(btnGuard);
    const guardId = touchDown(btnGuard, guardX, guardY);
    frame(1);
    const guardImmediate = {
        movingBeforeGuard,
        dirBeforeGuard,
        guarding: map._arpgGuarding,
        directionFixed: player.isDirectionFixed(),
        dirAfterGuard: player.direction(),
        guardFrames: map._arpgGuardFrames
    };
    touchUp(guardId, btnGuard, guardX, guardY);
    touchUp(gStickId, stick, ...stickPoint(-0.32, 0));
    frame(1);
    guardImmediate.releasedCleanly = !map._arpgGuarding && !player.isDirectionFixed();
    for (let w = 0; player.isMoving() && w < 40; w++) frame(1);
    result.movingGuard = guardImmediate;

    // 5. #arpg-btn-dash followed by #arpg-btn-atk triggers DODGE_SLASH
    resetAt(sx, sy, 6);
    for (let w = 0; (map._arpgDashCd > 0 || map._arpgSwordCd > 0) && w < 45; w++) frame(1);
    const [dashX, dashY] = centerOf(btnDash);
    const dashId = touchDown(btnDash, dashX, dashY);
    frame(1);
    const dashStarted = map._arpgDashFrames > 0;
    touchUp(dashId, btnDash, dashX, dashY);
    const atkDashId = touchDown(btnAtk, atkX, atkY);
    frame(1);
    const dodgeSlashQueued = Boolean($gameTemp._arpgDodgeSlash);
    touchUp(atkDashId, btnAtk, atkX, atkY);
    let dodgeSlashInfo = null;
    for (let w = 0; w < 35 && !dodgeSlashInfo; w++) {
        frame(1);
        for (const s of map._arpgSlashes) {
            if (!seenSlashes.has(s.uid)) {
                seenSlashes.add(s.uid);
                dodgeSlashInfo = { swingDir: s.swingDir, maxLife: s.maxLife, dashing: map._arpgDashFrames > 0 };
            }
        }
    }
    result.dodgeSlash = { dashStarted, dodgeSlashQueued, slash: dodgeSlashInfo };

    // 6. Single-frame tap diagnosis on #arpg-btn-magic (same render frame touchstart + touchend)
    resetAt(sx, sy, 6);
    hero.setMp(hero.mmp);
    map._arpgMagicCd = 0;
    map._arpgProjectiles.length = 0;
    const spell = $gameSystem.getCurrentArpgSpell();
    const [magX, magY] = centerOf(btnMagic);
    const mpBeforeSame = hero.mp;
    const magId1 = touchDown(btnMagic, magX, magY);
    const stateAfterTouchstart = Boolean(Input.isPressed('arpgMagic'));
    touchUp(magId1, btnMagic, magX, magY);
    const stateAfterTouchend = Boolean(Input.isPressed('arpgMagic'));
    SceneManager.updateInputData();
    const triggeredNextFrameSame = Boolean(Input.isTriggered('arpgMagic'));
    scene.update();
    Graphics.frameCount++;
    const sameFrameFired = map._arpgMagicCd > 0 || map._arpgProjectiles.length > 0 || hero.mp < mpBeforeSame;

    // Control: 1-frame hold on #arpg-btn-magic DOES trigger Input.isTriggered('arpgMagic')
    const mpBeforeHold = hero.mp;
    const magId2 = touchDown(btnMagic, magX, magY);
    SceneManager.updateInputData();
    const triggeredNextFrameHold = Boolean(Input.isTriggered('arpgMagic'));
    scene.update();
    Graphics.frameCount++;
    touchUp(magId2, btnMagic, magX, magY);
    frame(1);
    const holdFrameFired = map._arpgMagicCd > 0 || map._arpgProjectiles.length > 0 || hero.mp < mpBeforeHold;

    // Same-frame vs 1-frame tap check on #arpg-btn-act
    const [actX, actY] = centerOf(btnAct);
    const actId1 = touchDown(btnAct, actX, actY);
    touchUp(actId1, btnAct, actX, actY);
    SceneManager.updateInputData();
    const actTriggeredSameFrame = Boolean(Input.isTriggered('arpgInteract'));
    scene.update();
    Graphics.frameCount++;

    result.singleFrameTapDiagnosis = {
        spellId: spell ? spell.id : null,
        sameFrameTap: {
            stateAfterTouchstart,
            stateAfterTouchend,
            triggeredNextFrame: triggeredNextFrameSame,
            firedMagic: sameFrameFired
        },
        oneFrameHoldControl: {
            triggeredNextFrame: triggeredNextFrameHold,
            firedMagic: holdFrameFired
        },
        actButtonSameFrameTriggered: actTriggeredSameFrame
    };

    releaseAllTouches();
    Input.clear();
    return result;
}"""


def assert_touch_results(res):
    assert res["touchEnabled"] is True, res
    assert res["layerDisplay"] == "block", res
    assert res["screenSize"][0] > 816, res

    walk = res["walk"]
    assert walk["knobActive"] is True, walk
    assert walk["walkFrames"] == 24, walk
    assert abs(walk["stepPerFrame"] - 1 / 24) < 1e-9, walk
    assert walk["maxFrameDelta"] <= walk["stepPerFrame"] + 1e-9, walk
    assert walk["offset"] == [1, 0], walk
    assert walk["exactSnap"] is True, walk

    slide = res["wallSlide"]
    assert slide["slideCheckPos"] == slide["expectedSlide"], slide
    assert slide["endPos"] == slide["expectedCornerExit"], slide
    assert slide["minStraightProj"] >= -1e-9, slide
    assert slide["maxSlideDelta"] <= slide["stepPerFrame"] + 1e-9, slide
    assert slide["wallClip"] is False, slide

    rev = res["reversal"]
    assert rev["midTile"] == [1, 0], rev
    assert rev["afterReverse"]["tile"] == [0, 0], rev
    assert rev["afterReverse"]["dir"] == 4, rev
    assert rev["afterReverse"]["steer"] == "return", rev
    assert rev["returnFrames"] <= 6, rev
    assert rev["finalTile"] == [0, 0] and rev["exactSnap"] is True, rev

    combo = res["swordCombo"]
    assert len(combo) == 3, combo
    assert all(c["activeOnDown"] for c in combo), combo
    assert [c["swingDir"] for c in combo] == [1, -1, 1], combo

    guard = res["movingGuard"]
    assert guard["movingBeforeGuard"] is True and guard["dirBeforeGuard"] == 6, guard
    assert guard["guarding"] is True and guard["directionFixed"] is True, guard
    assert guard["dirAfterGuard"] == 4 and guard["guardFrames"] >= 1, guard
    assert guard["releasedCleanly"] is True, guard

    ds = res["dodgeSlash"]
    assert ds["dashStarted"] is True and ds["dodgeSlashQueued"] is True, ds
    assert ds["slash"] is not None, ds
    assert ds["slash"]["maxLife"] == 10 and ds["slash"]["swingDir"] == 1, ds

    diag = res["singleFrameTapDiagnosis"]
    assert diag["oneFrameHoldControl"]["triggeredNextFrame"] is True, diag
    assert diag["oneFrameHoldControl"]["firedMagic"] is True, diag


def play_touch(game_dir, screenshots=None):
    if screenshots:
        screenshots.mkdir(parents=True, exist_ok=True)
    errors = []
    handler = functools.partial(Handler, directory=str(game_dir.resolve()))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = p.chromium.launch(
                channel="msedge",
                headless=True,
                args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
            )
            page = browser.new_page(viewport={"width": 844, "height": 390}, has_touch=True)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on(
                "response",
                lambda response: errors.append(f"HTTP {response.status} {response.url}")
                if response.status >= 400
                else None,
            )
            page.goto(f"http://127.0.0.1:{server.server_port}/index.html?touch=1", wait_until="domcontentloaded")
            game = Game(page, screenshots)
            game.opening()
            page.wait_for_function(
                "() => { const l = document.getElementById('arpg-touch-layer'); return l && getComputedStyle(l).display === 'block'; }"
            )
            trigger_from(game, 12, 8, 8, "ArrowUp")
            game.check_map(2)
            page.wait_for_function(
                """() => SceneManager._scene.isActive() &&
                    $gamePlayer.canMove() && !$gamePlayer.isMoving() &&
                    !$gameMap.isEventRunning() && !$gameMessage.isBusy() &&
                    (() => { const l = document.getElementById('arpg-touch-layer'); return l && getComputedStyle(l).display === 'block'; })()"""
            )
            # Also verify #arpg-btn-act 1-frame touch triggers an interactive event on Map 2
            act_trigger = page.evaluate(
                """() => {
                    const ev = $gameMap.events().find(e => e && !e._erased && e.list && e.list().some(c => c.code === 101));
                    if (!ev) return { skipped: true };
                    const p = $gamePlayer;
                    const candidates = [[ev.x, ev.y + 1, 8], [ev.x, ev.y - 1, 2], [ev.x - 1, ev.y, 6], [ev.x + 1, ev.y, 4]];
                    const spot = candidates.find(([x, y, d]) => $gameMap.isValid(x, y) && !$gameMap.eventsXy(x, y).length);
                    if (!spot) return { skipped: true };
                    p.locate(spot[0], spot[1]);
                    p.setDirection(spot[2]);
                    if (p.findInteractiveEventInFront() !== ev) return { skipped: true };
                    const btnAct = document.getElementById('arpg-btn-act');
                    const r = btnAct.getBoundingClientRect();
                    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
                    const t = new Touch({ identifier: 99, target: btnAct, clientX: cx, clientY: cy, pageX: cx, pageY: cy });
                    btnAct.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true }));
                    SceneManager.updateInputData();
                    SceneManager._scene.update();
                    Graphics.frameCount++;
                    btnAct.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t], bubbles: true, cancelable: true }));
                    return {
                        skipped: false,
                        triggered: $gameMap.isEventRunning() || $gameMessage.isBusy(),
                        layerHiddenDuringEvent: getComputedStyle(document.getElementById('arpg-touch-layer')).display === 'none'
                    };
                }"""
            )
            if not act_trigger.get("skipped"):
                assert act_trigger["triggered"] is True, act_trigger
                assert act_trigger["layerHiddenDuringEvent"] is True, act_trigger
                game.dialogue()
                page.wait_for_function(
                    "() => { const l = document.getElementById('arpg-touch-layer'); return l && getComputedStyle(l).display === 'block'; }"
                )

            res = page.evaluate(TOUCH_TRIAL)
            res["actButton1FrameTrigger"] = act_trigger
            print(json.dumps(res, ensure_ascii=False), flush=True)
            assert_touch_results(res)

            diag = res["singleFrameTapDiagnosis"]["sameFrameTap"]
            if not diag["triggeredNextFrame"] and not diag["firedMagic"]:
                print(
                    "DIAGNOSIS: Same-frame touchstart+touchend on #arpg-btn-magic is LOST "
                    "(Input._currentState['arpgMagic'] goes true->false before SceneManager.updateInputData() "
                    "calls Input.update(), so Input.isTriggered('arpgMagic') is false on the next MV frame).",
                    flush=True,
                )
            else:
                print(
                    "DIAGNOSIS: Same-frame touchstart+touchend on #arpg-btn-magic WAS preserved "
                    f"(triggeredNextFrame={diag['triggeredNextFrame']}, firedMagic={diag['firedMagic']}).",
                    flush=True,
                )
            assert not errors, errors
            browser.close()
        finally:
            server.shutdown()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    play_touch(args.game, args.screenshots)
    print("Passed touch controls: 844x390 ?touch=1 layer, stick walk/slide/reversal, 3-hit cadence, moving guard, dodge slash, and tap diagnosis.")


if __name__ == "__main__":
    main()
