/**
 * Offline corner measurement. RPG Maker is not loaded.
 *
 * The clock matches the wall-corner probe: moveByInput runs first, then the
 * real position advances by distancePerFrame. The next step can start only on
 * the frame after the real position lands. The walk starts at tile (5, 5).
 * Up is blocked on (5, 5) and (6, 5), and opens on (7, 5). Right is held
 * first and up is the later key, so the latest key still points at the wall.
 *
 * Usage: node tools/measure_corner_heading.js [path-to-ZeldaActionRPG.js]
 */
"use strict";

const { makeEngine } = require("./action_input_harness");

const RIGHT = 39;
const UP = 38;
const DOWN = 40;
const SHIFT = 16;
const FACE_DOWN = 2;
const FACE_UP = 8;

function paceOf(character) {
    const realMoveSpeed = character.realMoveSpeed();
    const distancePerFrame = Math.pow(2, realMoveSpeed) / 256;
    return { realMoveSpeed, distancePerFrame };
}

function playerMoving() {
    return $gamePlayer._moving > 0;
}

function spriteShift(character) {
    const sprite = Object.create(Sprite_Character.prototype);
    sprite._character = character;
    sprite.x = 0;
    sprite.y = 0;
    sprite.opacity = 255;
    sprite.scale = { x: 1, y: 1 };
    sprite.update();
    return { x: sprite.x, y: sprite.y, scaleX: sprite.scale.x, scaleY: sprite.scale.y };
}

function realFrame() {
    const beforeX = $gamePlayer._realX;
    const beforeY = $gamePlayer._realY;
    Graphics.frameCount++;
    $gameMap.update(true);
    $gamePlayer.moveByInput();
    Scene_Map.prototype.updateScene.call({});
    if ($gamePlayer._moving > 0) {
        const distance = paceOf($gamePlayer).distancePerFrame;
        const player = $gamePlayer;
        if (player.x < player._realX) player._realX = Math.max(player._realX - distance, player.x);
        if (player.x > player._realX) player._realX = Math.min(player._realX + distance, player.x);
        if (player.y < player._realY) player._realY = Math.max(player._realY - distance, player.y);
        if (player.y > player._realY) player._realY = Math.min(player._realY + distance, player.y);
        if (player._realX === player.x && player._realY === player.y) player._moving = 0;
    }
    Input.update();
    return $gamePlayer._realX !== beforeX || $gamePlayer._realY !== beforeY;
}

function prepWalk(engine) {
    engine.reset();
    ConfigManager.alwaysDash = false;
    $gameMap._arpgDashFrames = 0;
    $gameMap._arpgDashSteps = 0;
    $gameMap._arpgDashCd = 0;
    $gameMap._arpgGuarding = false;
    $gameMap._arpgGuardFrames = 0;
    $gameMap._arpgHitstop = 0;
    $gameMap._arpgHitstopFrozen = false;
    $gameMap._arpgLungeFrames = 0;
    $gamePlayer._moveRouteForcing = false;
    $gamePlayer._moving = 0;
    $gamePlayer._moveSpeed = 4;
    $gamePlayer._realX = $gamePlayer.x;
    $gamePlayer._realY = $gamePlayer.y;
    $gameTemp.clearDestination();
}

function blockTile(x, y, direction) {
    $gameMap._walls.add(x + "," + y + "," + direction);
}

function sampleFrame() {
    const beforeX = $gamePlayer._realX;
    const beforeY = $gamePlayer._realY;
    realFrame();
    const sprite = spriteShift($gamePlayer);
    return {
        x: $gamePlayer.x,
        y: $gamePlayer.y,
        realX: $gamePlayer._realX,
        realY: $gamePlayer._realY,
        dx: $gamePlayer._realX - beforeX,
        dy: $gamePlayer._realY - beforeY,
        moving: playerMoving(),
        facing: $gamePlayer.direction(),
        input: $gamePlayer.getInputDirection(),
        sprite,
    };
}

function motion(frame) {
    return Math.abs(frame.dx) + Math.abs(frame.dy);
}

function measureOpening(engine) {
    prepWalk(engine);
    blockTile(5, 5, FACE_UP);
    blockTile(6, 5, FACE_UP);
    engine.press(RIGHT);
    engine.press(UP);
    const steps = [];
    const slideFrames = [];
    let zeroMotionFrames = 0;
    let simultaneousFrames = 0;
    let frames = 0;
    let countOpeningGap = false;
    let framesAfterOpeningUntilUp = null;
    while (frames < 200) {
        const frame = sampleFrame();
        frames++;
        if (motion(frame) === 0) zeroMotionFrames++;
        if (frame.dx !== 0 && frame.dy !== 0) simultaneousFrames++;
        if (frame.dx !== 0 && frame.y === 5) {
            slideFrames.push({ facing: frame.facing, input: frame.input, sprite: frame.sprite });
        }
        const settled = !frame.moving && frame.realX === frame.x && frame.realY === frame.y;
        if (settled && (frame.x !== 5 || frame.y !== 5)) {
            const previous = steps[steps.length - 1];
            if (!previous || previous.tile[0] !== frame.x || previous.tile[1] !== frame.y) {
                steps.push({
                    tile: [frame.x, frame.y],
                    facing: frame.facing,
                    input: frame.input,
                });
            }
        }
        if (!countOpeningGap && framesAfterOpeningUntilUp == null && settled && frame.x === 7 && frame.y === 5) {
            countOpeningGap = true;
        } else if (countOpeningGap) {
            framesAfterOpeningUntilUp = (framesAfterOpeningUntilUp || 0) + 1;
            if (frame.dy < 0) countOpeningGap = false;
        }
        if (steps.length && steps[steps.length - 1].tile[1] === 4) break;
    }
    engine.release(RIGHT);
    engine.release(UP);
    const mismatched = slideFrames.filter(function(frame) {
        return frame.facing !== frame.input;
    });
    return {
        steps,
        frames,
        zeroMotionFrames,
        simultaneousFrames,
        framesAfterOpeningUntilUp,
        overshot: steps.some(function(step) { return step.tile[0] > 7; }),
        slideFrames: slideFrames.length,
        slideFacingMismatch: mismatched.length,
        slideSpriteMoved: slideFrames.some(function(frame) {
            return frame.sprite.x !== 0 || frame.sprite.y !== 0;
        }),
    };
}

function measureSlideFromStand(engine) {
    prepWalk(engine);
    blockTile(5, 5, FACE_UP);
    engine.press(RIGHT);
    engine.press(UP);
    const frame = sampleFrame();
    engine.release(RIGHT);
    engine.release(UP);
    return {
        movedOnFirstFrame: motion(frame) > 0,
        dx: frame.dx,
        dy: frame.dy,
        facing: frame.facing,
        input: frame.input,
        tile: [frame.x, frame.y],
        sprite: frame.sprite,
    };
}

function measureWallStop(engine) {
    prepWalk(engine);
    blockTile(5, 5, FACE_UP);
    engine.press(UP);
    const frames = [];
    for (let i = 0; i < 8; i++) frames.push(sampleFrame());
    engine.release(UP);
    return {
        facing: frames[0].facing,
        input: frames[0].input,
        tiles: [frames[7].x - 5, frames[7].y - 5],
        zeroMotionFrames: frames.filter(function(frame) { return motion(frame) === 0; }).length,
    };
}

function measureSideAfterWall(engine) {
    prepWalk(engine);
    blockTile(5, 5, FACE_UP);
    engine.press(UP);
    const stuck = sampleFrame();
    engine.press(RIGHT);
    const frame = sampleFrame();
    engine.release(UP);
    engine.release(RIGHT);
    return {
        stuckFacing: stuck.facing,
        stuckDelta: motion(stuck),
        facing: frame.facing,
        input: frame.input,
        dx: frame.dx,
        dy: frame.dy,
    };
}

function measureEarlyTurn(engine) {
    prepWalk(engine);
    engine.press(RIGHT);
    sampleFrame();
    engine.release(RIGHT);
    engine.press(DOWN);
    const frames = [];
    while (frames.length < 90) {
        frames.push(sampleFrame());
        if (frames[frames.length - 1].facing === FACE_DOWN) break;
    }
    engine.release(DOWN);
    const changeAt = frames.findIndex(function(frame) { return frame.facing === FACE_DOWN; });
    return {
        oldFacingFrames: changeAt,
        firstFacing: frames[0].facing,
        applyFacing: frames[changeAt].facing,
    };
}

function measureChain(engine) {
    prepWalk(engine);
    engine.press(RIGHT);
    const framesPerTile = [];
    let tileFrames = [];
    let emptyFramesBetweenTiles = 0;
    let awaitingNext = false;
    let shortFrames = 0;
    let maxSprite = 0;
    const distance = paceOf($gamePlayer).distancePerFrame;
    while (framesPerTile.length < 20) {
        const frame = sampleFrame();
        const delta = motion(frame);
        tileFrames.push(frame);
        maxSprite = Math.max(maxSprite, Math.abs(frame.sprite.x), Math.abs(frame.sprite.y));
        if (delta > 0 && delta < distance * 0.75) shortFrames++;
        if (awaitingNext) {
            if (delta === 0) emptyFramesBetweenTiles++;
            else awaitingNext = false;
        }
        const arrived = !frame.moving && frame.realX === frame.x && frame.realY === frame.y &&
            (frame.x !== 5 || frame.y !== 5);
        if (arrived) {
            framesPerTile.push(tileFrames.length);
            tileFrames = [];
            if (framesPerTile.length < 4) awaitingNext = true;
        }
        if (framesPerTile.length + tileFrames.length > 800) throw new Error("held walk did not finish");
    }
    engine.release(RIGHT);
    return { framesPerTile, emptyFramesBetweenTiles, shortFrames, maxSprite, distancePerFrame: distance };
}

function measureDash(engine) {
    engine.reset();
    engine.wall(FACE_UP);
    engine.press(RIGHT);
    engine.press(UP);
    engine.press(SHIFT);
    engine.frame();
    const along = {
        dir: $gameMap._arpgDashDir,
        pose: [$gamePlayer.x, $gamePlayer.y, $gamePlayer.direction()],
        dashing: $gameMap._arpgDashFrames > 0,
    };
    engine.release(RIGHT);
    engine.release(UP);
    engine.release(SHIFT);
    engine.reset();
    engine.wall(FACE_UP);
    engine.press(UP);
    engine.press(SHIFT);
    engine.frame();
    const blocked = {
        dashing: $gameMap._arpgDashFrames > 0,
        pose: [$gamePlayer.x, $gamePlayer.y, $gamePlayer.direction()],
    };
    engine.release(UP);
    engine.release(SHIFT);
    return { along, blocked };
}

function measure(pluginFile) {
    const engine = makeEngine(pluginFile);
    engine.reset();
    const pace = paceOf($gamePlayer);
    return {
        distancePerFrame: pace.distancePerFrame,
        opening: measureOpening(engine),
        slide: measureSlideFromStand(engine),
        wall: measureWallStop(engine),
        side: measureSideAfterWall(engine),
        earlyTurn: measureEarlyTurn(engine),
        chain: measureChain(engine),
        dash: measureDash(engine),
    };
}

if (require.main === module) {
    try {
        process.stdout.write(JSON.stringify(measure(process.argv[2])));
    } catch (error) {
        console.error(error && error.stack || error);
        process.exit(1);
    }
}

module.exports = { measure };
