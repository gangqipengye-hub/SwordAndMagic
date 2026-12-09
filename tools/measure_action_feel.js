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
 * Dodge, shield, and turn/stop use the same stub, but a step lasts as many
 * frames as RPG Maker MV's distancePerFrame. The harness itself still settles
 * a step in one frame so the input regression stays on that clock. Releasing
 * a direction therefore has a partial step to finish, and a second tap can
 * sit in _arpgTurnDirection until that step lands.
 *
 * A roll into a wall is a Shift press while the facing tile is blocked.
 * Guard pace is realMoveSpeed while L is held. The shield shove is the catch
 * #7 writes on a block that is past the 12-frame parry window: kick frames,
 * the 2-frame stop, and the sprite offset. Tile knockback from applyHeroDamage
 * is reported separately.
 *
 * Usage:
 *   node tools/measure_action_feel.js [path-to-ZeldaActionRPG.js]
 *   node tools/measure_action_feel.js --revisions
 *
 * --revisions measures origin/main and the plugin from PR #1, #2, #7, and #11
 * in separate processes. It does not change the plugin in this worktree.
 */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { makeEngine } = require("./action_input_harness");

const ROOT = path.join(__dirname, "..");
const RIGHT = 39;
const DOWN = 40;
const SHIFT = 16;
const GUARD = 76;

function framesForOneTile(distance) {
    // Same stop as MV updateMove: one addition per frame, done only when the
    // real position is exactly the target. Multiplying the step by N can land
    // on 1 while N additions are still one ulp short, so the last frame counts.
    // This counter starts at 0. A step that starts on another integer tile can
    // land one frame sooner when N additions are exactly 1. Turn and guard
    // steps below start at the harness tile, (5, 5).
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

function paceOf(character) {
    const realMoveSpeed = character.realMoveSpeed();
    const usesPluginDistance = typeof character.distancePerFrame === "function";
    const distancePerFrame = usesPluginDistance
        ? character.distancePerFrame()
        : Math.pow(2, realMoveSpeed) / 256;
    return {
        realMoveSpeed,
        distancePerFrame,
        framesPerTile: framesForOneTile(distancePerFrame),
        distanceSource: usesPluginDistance ? "plugin" : "rpg-maker-mv",
    };
}

function measureWalk() {
    $gameMap._arpgDashFrames = 0;
    $gameMap._arpgGuarding = false;
    $gamePlayer._moveRouteForcing = false;
    $gamePlayer._moving = 0;
    $gamePlayer._moveSpeed = 4;
    ConfigManager.alwaysDash = false;
    $gameTemp.clearDestination();
    return Object.assign({ authoredMoveSpeed: 4 }, paceOf($gamePlayer));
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

function playerMoving() {
    return $gamePlayer._moving > 0;
}

function measureRoll(engine, intoWall) {
    engine.reset();
    ConfigManager.alwaysDash = false;
    if (intoWall) engine.wall(6);
    const origin = snap($gamePlayer);
    engine.press(RIGHT);
    engine.press(SHIFT);
    let motionFrames = realFrame() ? 1 : 0;
    const cooldown = $gameMap._arpgDashCd || 0;
    const started = ($gameMap._arpgDashFrames || 0) > 0;
    // Drop the keys once the roll has been accepted. A held direction would
    // walk another tile after the dash flag clears, and that step is not the roll.
    engine.release(RIGHT);
    engine.release(SHIFT);
    let frames = 1;
    while (started && frames < 90 && (playerMoving() || $gameMap._arpgDashFrames > 0)) {
        if (realFrame()) motionFrames++;
        frames++;
    }
    const tiles = delta(origin, snap($gamePlayer));
    return {
        tiles,
        tilesTraveled: Math.abs(tiles[0]) + Math.abs(tiles[1]),
        dashFrames: started ? frames : 0,
        motionFrames: started ? motionFrames : 0,
        cooldown,
        started,
        settled: !playerMoving() && !($gameMap._arpgDashFrames > 0),
    };
}

function measureDodge(engine) {
    const open = measureRoll(engine, false);
    const wall = measureRoll(engine, true);
    return {
        tiles: open.tiles,
        tilesTraveled: open.tilesTraveled,
        dashFrames: open.dashFrames,
        motionFrames: open.motionFrames,
        cooldown: open.cooldown,
        settled: open.settled,
        wallRollStarts: wall.started,
        wallTiles: wall.tiles,
        wallCooldown: wall.cooldown,
    };
}

function measureShield(engine) {
    engine.reset();
    ConfigManager.alwaysDash = false;
    const walk = paceOf($gamePlayer);
    engine.press(GUARD);
    realFrame();
    const guard = paceOf($gamePlayer);
    const guarding = !!$gameMap._arpgGuarding;
    const stepOrigin = snap($gamePlayer);
    engine.press(RIGHT);
    let stepFrames = 0;
    while (stepFrames < 90) {
        realFrame();
        stepFrames++;
        if (!playerMoving()) break;
    }
    const stepTiles = delta(stepOrigin, snap($gamePlayer));
    engine.release(RIGHT);

    engine.reset();
    ConfigManager.alwaysDash = false;
    engine.press(GUARD);
    let guardFrames = 0;
    while (guardFrames < 20) {
        realFrame();
        guardFrames = $gameMap._arpgGuardFrames || 0;
        if (guardFrames > 12) break;
    }
    const foe = engine.spawnEnemy($gamePlayer.x + 1, $gamePlayer.y);
    const hpBefore = engine.actor.hp;
    const before = snap($gamePlayer);
    const random = Math.random;
    Math.random = function() { return 0.5; };
    let blockError = null;
    try {
        $gameMap.hurtHeroByEnemy(foe);
    } catch (error) {
        blockError = String(error && error.message || error);
    } finally {
        Math.random = random;
    }
    const kickFrames = $gameMap._arpgShieldKick || 0;
    const catchStopFrames = $gameMap._arpgHitstop || 0;
    const sprite = blockError ? { x: 0, y: 0 } : spriteShift($gamePlayer);
    const tile = delta(before, snap($gamePlayer));
    engine.release(GUARD);
    return {
        guarding,
        guardSlowsMovement: guarding && guard.realMoveSpeed < walk.realMoveSpeed && guard.framesPerTile > walk.framesPerTile,
        walkSpeed: walk.realMoveSpeed,
        guardSpeed: guard.realMoveSpeed,
        walkFramesPerTile: walk.framesPerTile,
        guardFramesPerTile: guard.framesPerTile,
        guardDistancePerFrame: guard.distancePerFrame,
        guardStepFrames: stepFrames,
        guardStepTiles: stepTiles,
        block: {
            error: blockError,
            guardFrames,
            isParry: guardFrames <= 12,
            hpLost: hpBefore - engine.actor.hp,
            tile,
            kickFrames,
            catchStopFrames,
            kickX: $gameMap._arpgShieldKickX || 0,
            kickY: $gameMap._arpgShieldKickY || 0,
            spriteX: sprite.x,
            spriteY: sprite.y,
            // #7's catch: a multi-frame shove and a short stop, drawn on the sprite.
            shove: kickFrames > 0 && catchStopFrames > 0 && (sprite.x !== 0 || sprite.y !== 0),
        },
    };
}

function measureRelease(engine) {
    engine.reset();
    ConfigManager.alwaysDash = false;
    const origin = snap($gamePlayer);
    engine.press(RIGHT);
    realFrame();
    const partial = playerMoving() && $gamePlayer._realX !== $gamePlayer.x;
    engine.release(RIGHT);
    let stepFrames = 1;
    while (playerMoving() && stepFrames < 90) {
        realFrame();
        stepFrames++;
    }
    const landed = snap($gamePlayer);
    realFrame();
    const after = snap($gamePlayer);
    const tiles = delta(origin, landed);
    return {
        partial,
        releaseFinishesStep: partial && tiles[0] === 1 && tiles[1] === 0 && landed.realX === landed.x && landed.realY === landed.y,
        stepOrigin: [origin.x, origin.y],
        stepTiles: tiles,
        stepFrames,
        continuedAfterRelease: after.x !== landed.x || after.y !== landed.y,
    };
}

function measureQueuedTurn(engine) {
    engine.reset();
    ConfigManager.alwaysDash = false;
    const origin = snap($gamePlayer);
    engine.press(RIGHT);
    realFrame();
    engine.press(DOWN);
    realFrame();
    engine.release(DOWN);
    engine.release(RIGHT);
    realFrame();
    const queuedDirection = $gameTemp._arpgTurnDirection || 0;
    const facingDuringStep = $gamePlayer.direction();
    const stillOnFirstStep = playerMoving() && $gamePlayer.y === origin.y;
    const spriteLead = spriteShift($gamePlayer);
    let safety = 0;
    while (safety < 90) {
        const landed = !playerMoving() && $gamePlayer.x === origin.x + 1 && $gamePlayer.y === origin.y + 1;
        if (landed) break;
        realFrame();
        safety++;
    }
    const end = snap($gamePlayer);
    return {
        queuedTurnKept: stillOnFirstStep && queuedDirection === 2 && facingDuringStep === 6,
        queuedDirection,
        facingDuringStep,
        turnApplied: end.x === origin.x + 1 && end.y === origin.y + 1 && $gamePlayer.direction() === 2 && !playerMoving(),
        turnTiles: delta(origin, end),
        facingAfterTurn: $gamePlayer.direction(),
        spriteLeadX: spriteLead.x,
        spriteLeadY: spriteLead.y,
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
        dodge: measureDodge(engine),
        shield: measureShield(engine),
        turn: {
            release: measureRelease(engine),
            queued: measureQueuedTurn(engine),
        },
    };
}

const REVISIONS = [
    { label: "main", pr: null, branch: "main" },
    { label: "pr1", pr: 1, branch: "cursor/slower-walk-stronger-hits-287f" },
    { label: "pr2", pr: 2, branch: "cursor/slower-hero-pace-5e02" },
    { label: "pr7", pr: 7, branch: "cursor/combat-operation-feel-1189" },
    { label: "pr11", pr: 11, branch: "cursor/enemy-ai-windup-hit" },
];

function resolveRef(branch) {
    for (const candidate of ["origin/" + branch, branch]) {
        const check = spawnSync("git", ["rev-parse", "--verify", "--quiet", candidate], { cwd: ROOT, encoding: "utf8" });
        if (check.status === 0) return candidate;
    }
    throw new Error("git ref not found: " + branch);
}

function measureRevisions() {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sam-feel-"));
    const revisions = [];
    try {
        for (const revision of REVISIONS) {
            const ref = resolveRef(revision.branch);
            const shown = spawnSync("git", ["show", ref + ":game/js/plugins/ZeldaActionRPG.js"], {
                cwd: ROOT,
                encoding: "utf8",
                maxBuffer: 8 * 1024 * 1024,
            });
            if (shown.status !== 0) {
                throw new Error(shown.stderr || ("git show failed for " + ref));
            }
            const pluginFile = path.join(directory, revision.label + ".js");
            fs.writeFileSync(pluginFile, shown.stdout);
            const child = spawnSync(process.execPath, [__filename, pluginFile], {
                cwd: ROOT,
                encoding: "utf8",
                maxBuffer: 8 * 1024 * 1024,
            });
            if (child.status !== 0) {
                throw new Error(child.stderr || child.stdout || (revision.label + " exited " + child.status));
            }
            revisions.push({
                label: revision.label,
                pr: revision.pr,
                ref,
                result: JSON.parse(child.stdout),
            });
        }
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
    return { revisions };
}

try {
    const arg = process.argv[2];
    const report = arg === "--revisions" ? measureRevisions() : measure(arg);
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
} catch (error) {
    console.error(error && error.stack || error);
    process.exit(1);
}
