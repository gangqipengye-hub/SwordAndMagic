/**
 * Measure normal walking pace and the feedback of one connected sword hit.
 *
 * RPG Maker is not loaded. ZeldaActionRPG.js is evaluated with the same engine
 * stub as tools/action_input_harness.js. MV moves a tile by
 * distancePerFrame = 2^realMoveSpeed / 256 each frame until the real position
 * reaches the target. This plugin replaces realMoveSpeed and does not replace
 * distancePerFrame, so the frame count uses that engine distance with the
 * speed the plugin returns for a normal walk (authored speed 4, not dodging,
 * not guarding, Always Dash off).
 *
 * The sword measurement places a foe one tile ahead and calls
 * performHeroSwordAttack. Hitstop, shake, and recoil are the values that call
 * leaves behind. Frozen frames are how many later map updates skip events
 * while hitstop is still counting down.
 *
 * Usage: node tools/measure_action_feel.js [path-to-ZeldaActionRPG.js]
 */
"use strict";

const { makeEngine } = require("./action_input_harness");

function framesForOneTile(distance) {
    // Same stop as MV updateMove: one addition per frame, done only when the
    // real position is exactly the target. Multiplying the step by N can land
    // on 1 while N additions are still one ulp short, so the last frame counts.
    let real = 0;
    const target = 1;
    let frames = 0;
    while (real !== target) {
        if (!(distance > 0)) return frames;
        real = real < target ? Math.min(real + distance, target) : Math.max(real - distance, target);
        frames++;
        if (frames > 10000) break;
    }
    return frames;
}

function snap(character) {
    return {
        x: character.x,
        y: character.y,
        realX: character._realX,
        realY: character._realY,
    };
}

function delta(before, after) {
    return [after.x - before.x, after.y - before.y];
}

function realDelta(before, after) {
    return [after.realX - before.realX, after.realY - before.realY];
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

function measureWalk() {
    $gameMap._arpgDashFrames = 0;
    $gameMap._arpgGuarding = false;
    $gamePlayer._moveRouteForcing = false;
    $gamePlayer._moving = 0;
    $gamePlayer._moveSpeed = 4;
    ConfigManager.alwaysDash = false;
    $gameTemp.clearDestination();
    const realMoveSpeed = $gamePlayer.realMoveSpeed();
    const usesPluginDistance = typeof $gamePlayer.distancePerFrame === "function";
    const distancePerFrame = usesPluginDistance
        ? $gamePlayer.distancePerFrame()
        : Math.pow(2, realMoveSpeed) / 256;
    return {
        authoredMoveSpeed: 4,
        realMoveSpeed,
        distancePerFrame,
        framesPerTile: framesForOneTile(distancePerFrame),
        distanceSource: usesPluginDistance ? "plugin" : "rpg-maker-mv",
    };
}

function frozenFrames(trace) {
    let frozen = 0;
    for (let i = 0; i < 40; i++) {
        const stopBefore = $gameMap._arpgHitstop || 0;
        const mark = trace.order.length;
        $gameMap.update(true);
        const eventsRan = trace.order.slice(mark).indexOf("events") !== -1;
        if (stopBefore > 0 && !eventsRan) frozen++;
        else break;
    }
    return frozen;
}

function measureSword(engine) {
    const foe = engine.spawnEnemy($gamePlayer.x + 1, $gamePlayer.y);
    const playerBefore = snap($gamePlayer);
    const enemyBefore = snap(foe);
    const shakeMark = engine.shakes.length;
    $gameMap.performHeroSwordAttack();
    const playerAfter = snap($gamePlayer);
    const enemyAfter = snap(foe);
    const playerTile = delta(playerBefore, playerAfter);
    const enemyTile = delta(enemyBefore, enemyAfter);
    const playerReal = realDelta(playerBefore, playerAfter);
    const enemyReal = realDelta(enemyBefore, enemyAfter);
    const recoilFrames = foe._arpg.recoil || 0;
    const hitRecoilFrames = foe._arpg.hitRecoil || 0;
    const moved = (pair) => pair[0] !== 0 || pair[1] !== 0;
    // Map updates spend hitstop and shake. Read the impact before that.
    const impact = {
        connected: foe._arpg.hp < foe._arpg.mhp,
        hitstopFrames: $gameMap._arpgHitstop || 0,
        shakeFrames: $gameMap._arpgShakeFrames || 0,
        shakeMagnitude: $gameMap._arpgShakeMag || 0,
        screenShake: engine.shakes.slice(shakeMark),
        playerRecoils: moved(playerTile) || moved(playerReal),
        playerLungeFrames: $gameMap._arpgLungeFrames || 0,
        playerLungeScale: $gameMap._arpgLungeScale == null ? null : $gameMap._arpgLungeScale,
        playerSprite: spriteShift($gamePlayer),
        playerTile,
        playerReal,
        enemyRecoils: moved(enemyTile) || moved(enemyReal) || recoilFrames > 0 || hitRecoilFrames > 0,
        enemyTile,
        enemyReal,
        enemySprite: spriteShift(foe),
        enemyRecoilFrames: recoilFrames,
        enemyHitRecoilFrames: hitRecoilFrames,
        enemyStunFrames: foe._arpg.stunTimer || 0,
        enemyHitStunFrames: foe._arpg.hitStun || 0,
        enemyDirection: foe.direction(),
    };
    impact.frozenFrames = frozenFrames(engine.trace);
    return impact;
}

function probeEnemyDirection(engine) {
    engine.reset();
    const aimed = engine.enemyHere();
    aimed.setDirection(8);
    const facing = aimed.direction();
    engine.reset();
    const contact = engine.enemyHere();
    const facingBeforeContact = contact.direction();
    engine.frame();
    return {
        assigned: 8,
        facing,
        contactTick: "ok",
        facingBeforeContact,
        facingAfterContact: contact.direction(),
    };
}

function measure(pluginFile) {
    const engine = makeEngine(pluginFile);
    engine.reset();
    const walk = measureWalk();
    engine.reset();
    const swordHit = measureSword(engine);
    const enemySetDirection = probeEnemyDirection(engine);
    return {
        plugin: engine.pluginPath,
        walk,
        swordHit,
        enemySetDirection,
    };
}

try {
    process.stdout.write(JSON.stringify(measure(process.argv[2]), null, 2) + "\n");
} catch (error) {
    console.error(error && error.stack || error);
    process.exit(1);
}
