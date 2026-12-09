/**
 * Offline walk of one slowed tile: frames, per-frame displacement, and pixels.
 *
 * RPG Maker is not loaded. ZeldaActionRPG.js is evaluated against the engine
 * step: distancePerFrame is 2^realMoveSpeed / 256, and updateMove adds that
 * until the real position equals the tile. "Before" is that equality test.
 * "After" is the plugin's updateMove, which lands when only float dust remains.
 *
 * Usage: node tools/test_walk_tile_arrival.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const TILE = 48;
const SCAN_FROM = -256;
const SCAN_TO = 256;
const DIRS = [
    { name: "right", axis: "x", sign: 1 },
    { name: "left", axis: "x", sign: -1 },
    { name: "down", axis: "y", sign: 1 },
    { name: "up", axis: "y", sign: -1 },
];

function installEngine() {
    function type(name) {
        const ctor = function() {};
        global[name] = ctor;
        return ctor;
    }

    global.PluginManager = { parameters() { return {}; } };
    global.Input = {
        keyMapper: {},
        clear() {},
        _onKeyDown() {},
        _onKeyUp() {},
        isPressed() { return false; },
    };
    global.$gameTemp = null;
    global.$gameMap = {
        _arpgDashFrames: 0,
        _arpgGuarding: false,
        _arpgInvincible: 0,
        _arpgLungeFrames: 0,
    };
    global.$gamePlayer = null;

    function Game_CharacterBase() {}
    Game_CharacterBase.prototype.distancePerFrame = function() {
        return Math.pow(2, this.realMoveSpeed()) / 256;
    };
    Game_CharacterBase.prototype.realMoveSpeed = function() {
        return (this._moveSpeed == null ? 4 : this._moveSpeed) + (this.isDashing() ? 1 : 0);
    };
    Game_CharacterBase.prototype.isMoving = function() {
        return this._realX !== this._x || this._realY !== this._y;
    };
    Game_CharacterBase.prototype.isDashing = function() { return false; };
    Game_CharacterBase.prototype.isInVehicle = function() { return false; };
    Game_CharacterBase.prototype.refreshBushDepth = function() {
        this._bushRefreshes = (this._bushRefreshes || 0) + 1;
    };
    // MV updateMove. Arrival is exact equality with the target tile.
    Game_CharacterBase.prototype.updateMove = function() {
        const distance = this.distancePerFrame();
        if (this._x < this._realX) this._realX = Math.max(this._realX - distance, this._x);
        if (this._x > this._realX) this._realX = Math.min(this._realX + distance, this._x);
        if (this._y < this._realY) this._realY = Math.max(this._realY - distance, this._y);
        if (this._y > this._realY) this._realY = Math.min(this._realY + distance, this._y);
        if (!this.isMoving()) this.refreshBushDepth();
    };
    global.Game_CharacterBase = Game_CharacterBase;

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    global.Game_Player = Game_Player;

    for (const name of [
        "Game_System", "Game_Event", "Game_Map", "Game_Temp", "Scene_Map",
        "Sprite_Character", "Spriteset_Map", "Window_Base", "Window_Message",
    ]) type(name);

    Sprite_Character.prototype.update = function() {
        this._baseX = Math.round(this._character._realX * TILE + TILE / 2);
        this._baseY = Math.round(this._character._realY * TILE + TILE);
        this.x = this._baseX;
        this.y = this._baseY;
        this.opacity = 255;
        if (!this.scale) this.scale = { x: 1, y: 1 };
    };
}

function loadPlugin() {
    const file = path.join(__dirname, "..", "game", "js", "plugins", "ZeldaActionRPG.js");
    const code = fs.readFileSync(file, "utf8");
    vm.runInThisContext(code, { filename: file });
}

function makePlayer(mode) {
    const player = Object.create(Game_Player.prototype);
    player._moveSpeed = 4;
    player._x = 0;
    player._y = 0;
    player._realX = 0;
    player._realY = 0;
    player._alwaysDash = mode === "dash";
    player.isDashing = function() {
        return this._alwaysDash && this.isMoving() && !this.isInVehicle();
    };
    $gameMap._arpgDashFrames = mode === "dodge" ? 1 : 0;
    $gameMap._arpgGuarding = mode === "guard";
    $gameMap._arpgLungeFrames = 0;
    $gameMap._arpgInvincible = 0;
    $gamePlayer = player;
    return player;
}

function place(player, axis, start, sign) {
    const target = start + sign;
    if (axis === "x") {
        player._x = target;
        player._y = start;
        player._realX = start;
        player._realY = start;
    } else {
        player._x = start;
        player._y = target;
        player._realX = start;
        player._realY = start;
    }
}

function engineStep(player) {
    const distance = player.distancePerFrame();
    if (player._x < player._realX) player._realX = Math.max(player._realX - distance, player._x);
    if (player._x > player._realX) player._realX = Math.min(player._realX + distance, player._x);
    if (player._y < player._realY) player._realY = Math.max(player._realY - distance, player._y);
    if (player._y > player._realY) player._realY = Math.min(player._realY + distance, player._y);
}

function cross(player, axis, start, sign, advance) {
    place(player, axis, start, sign);
    const steps = [];
    const pixels = [];
    let frames = 0;
    let prevX = player._realX;
    let prevY = player._realY;
    let prevPixel = Math.round(player._realX * TILE) + Math.round(player._realY * TILE);
    while ((player._realX !== player._x || player._realY !== player._y) && frames < 80) {
        advance(player);
        const dx = player._realX - prevX;
        const dy = player._realY - prevY;
        const pixel = Math.round(player._realX * TILE) + Math.round(player._realY * TILE);
        steps.push(axis === "x" ? dx : dy);
        pixels.push(pixel - prevPixel);
        prevX = player._realX;
        prevY = player._realY;
        prevPixel = pixel;
        frames++;
    }
    return {
        frames,
        arrived: player._realX === player._x && player._realY === player._y,
        steps,
        pixels,
        minStep: steps.length ? Math.min.apply(null, steps.map(Math.abs)) : 0,
        maxStep: steps.length ? Math.max.apply(null, steps.map(Math.abs)) : 0,
        lastStep: steps.length ? Math.abs(steps[steps.length - 1]) : 0,
    };
}

function summarize(samples) {
    const groups = new Map();
    samples.forEach(function(sample) {
        const key = sample.direction + ":" + sample.frames;
        if (!groups.has(key)) {
            groups.set(key, {
                direction: sample.direction,
                frames: sample.frames,
                count: 0,
                minLast: Infinity,
                maxLast: 0,
            });
        }
        const group = groups.get(key);
        group.count++;
        if (sample.lastStep < group.minLast) group.minLast = sample.lastStep;
        if (sample.lastStep > group.maxLast) group.maxLast = sample.lastStep;
    });
    return Array.from(groups.values()).sort(function(a, b) {
        if (a.direction < b.direction) return -1;
        if (a.direction > b.direction) return 1;
        return a.frames - b.frames;
    });
}

function scan(player, advance) {
    const samples = [];
    for (let start = SCAN_FROM; start <= SCAN_TO; start++) {
        DIRS.forEach(function(dir) {
            const tile = cross(player, dir.axis, start, dir.sign, advance);
            samples.push({
                direction: dir.name,
                start,
                frames: tile.frames,
                arrived: tile.arrived,
                lastStep: tile.lastStep,
                minStep: tile.minStep,
                maxStep: tile.maxStep,
                pixels: tile.pixels,
                steps: tile.steps,
            });
        });
    }
    return samples;
}

function example(samples, direction, start) {
    const found = samples.find(function(sample) {
        return sample.direction === direction && sample.start === start;
    });
    return {
        direction,
        start,
        frames: found.frames,
        arrived: found.arrived,
        lastStep: found.lastStep,
        minStep: found.minStep,
        maxStep: found.maxStep,
        steps: found.steps,
        pixels: found.pixels,
    };
}

function chain(player, direction, tiles, advance) {
    const dir = DIRS.find(function(item) { return item.name === direction; });
    const frames = [];
    let cursor = 5;
    player._x = 5;
    player._y = 5;
    player._realX = 5;
    player._realY = 5;
    for (let i = 0; i < tiles; i++) {
        const tile = cross(player, dir.axis, cursor, dir.sign, advance);
        frames.push({ start: cursor, frames: tile.frames, lastStep: tile.lastStep, pixels: tile.pixels });
        cursor += dir.sign;
    }
    return frames;
}

function powerSwap(samples) {
    const marks = [1, 2, 4, 8, 16, 32];
    const rows = [];
    marks.forEach(function(mark) {
        [mark, -mark].forEach(function(start) {
            const right = samples.find(function(sample) {
                return sample.direction === "right" && sample.start === start;
            });
            const left = samples.find(function(sample) {
                return sample.direction === "left" && sample.start === start;
            });
            rows.push({
                start,
                right: right.frames,
                left: left.frames,
                swapped: right.frames !== left.frames,
            });
        });
    });
    return rows;
}

function spriteTrace(player) {
    const sprite = Object.create(Sprite_Character.prototype);
    sprite._character = player;
    sprite.scale = { x: 1, y: 1 };
    const offsets = [];
    const deltas = [];
    place(player, "x", 8, 1);
    sprite.update();
    offsets.push({ x: sprite.x - sprite._baseX, y: sprite.y - sprite._baseY });
    let previous = sprite.x;
    while (player._realX !== player._x && deltas.length < 40) {
        player.updateMove();
        sprite.update();
        offsets.push({ x: sprite.x - sprite._baseX, y: sprite.y - sprite._baseY });
        deltas.push(sprite.x - previous);
        previous = sprite.x;
    }
    return { offsets, deltas, scaleX: sprite.scale.x, scaleY: sprite.scale.y };
}

function pace(player) {
    place(player, "x", 0, 1);
    return {
        realMoveSpeed: player.realMoveSpeed(),
        distancePerFrame: player.distancePerFrame(),
    };
}

function assertReport(report, failures) {
    function fail(message) { failures.push(message); }

    const nominal = 1 / 24;
    report.after.samples.forEach(function(sample) {
        if (sample.frames !== 24 || !sample.arrived) {
            fail(sample.direction + " from " + sample.start + " took " + sample.frames + " frames");
        }
        if (sample.minStep < nominal * 0.75 || sample.maxStep > nominal * 1.25) {
            fail(sample.direction + " from " + sample.start + " step " + sample.minStep + ".." + sample.maxStep);
        }
        const expectedPixel = sample.direction === "left" || sample.direction === "up" ? -2 : 2;
        if (sample.pixels.some(function(pixel) { return pixel !== expectedPixel; })) {
            fail(sample.direction + " from " + sample.start + " pixels " + sample.pixels.join(","));
        }
    });

    const beforeBug = report.before.examples.rightFrom8;
    if (beforeBug.frames !== 25 || beforeBug.lastStep > 1e-9 || beforeBug.pixels[beforeBug.pixels.length - 1] !== 0) {
        fail("expected the unsnapped walk from x=8 to pause on frame 25, got " + JSON.stringify({
            frames: beforeBug.frames,
            lastStep: beforeBug.lastStep,
            lastPixel: beforeBug.pixels[beforeBug.pixels.length - 1],
        }));
    }
    if (report.before.examples.rightFrom16.frames !== 24) {
        fail("expected the unsnapped walk from x=16 to take 24 frames");
    }

    report.guard.after.forEach(function(sample, index) {
        const prior = report.guard.before[index];
        if (sample.frames !== prior.frames || sample.frames < 40) {
            fail("guard frame count changed: " + prior.frames + " -> " + sample.frames);
        }
        if (sample.lastStep < report.guard.distancePerFrame * 0.5) {
            fail("guard last step collapsed to " + sample.lastStep);
        }
    });

    report.dodge.after.forEach(function(sample, index) {
        const prior = report.dodge.before[index];
        if (sample.frames !== 4 || prior.frames !== 4) {
            fail("dodge frames " + prior.frames + " -> " + sample.frames);
        }
        const expectedPixel = sample.direction === "left" || sample.direction === "up" ? -12 : 12;
        if (sample.pixels.some(function(pixel) { return pixel !== expectedPixel; })) {
            fail("dodge pixels changed on " + sample.direction);
        }
    });

    report.alwaysDash.after.forEach(function(sample) {
        if (sample.frames !== 12) fail("always-dash " + sample.direction + " from " + sample.start + " took " + sample.frames);
        const step = 1 / 12;
        if (sample.minStep < step * 0.75 || sample.maxStep > step * 1.25) {
            fail("always-dash step " + sample.minStep + ".." + sample.maxStep);
        }
    });

    if (report.sprite.offsets.some(function(offset) { return offset.x !== 0 || offset.y !== 0; })) {
        fail("sprite offset during the arrival tile: " + JSON.stringify(report.sprite.offsets));
    }
    if (report.sprite.deltas.length !== 24 || report.sprite.deltas.some(function(delta) { return delta !== 2; })) {
        fail("sprite x deltas " + report.sprite.deltas.join(","));
    }
    if (report.sprite.scaleX !== 1 || report.sprite.scaleY !== 1) fail("sprite scale changed");
    if (!(report.pace.distancePerFrame > 1 / 25 && report.pace.distancePerFrame < 1 / 16)) {
        fail("walk distance is no longer the slowed step: " + report.pace.distancePerFrame);
    }
}

function main() {
    installEngine();
    loadPlugin();
    const player = makePlayer("walk");
    const walkPace = pace(player);
    const beforeSamples = scan(player, engineStep);
    const afterSamples = scan(player, function(actor) { actor.updateMove(); });
    const report = {
        pace: walkPace,
        scan: { from: SCAN_FROM, to: SCAN_TO },
        before: {
            groups: summarize(beforeSamples),
            powerSwap: powerSwap(beforeSamples),
            chainFrom5: {
                right: chain(player, "right", 20, engineStep).map(function(tile) { return tile.frames; }),
                left: chain(player, "left", 20, engineStep).map(function(tile) { return tile.frames; }),
                down: chain(player, "down", 20, engineStep).map(function(tile) { return tile.frames; }),
                up: chain(player, "up", 20, engineStep).map(function(tile) { return tile.frames; }),
            },
            examples: {
                rightFrom8: example(beforeSamples, "right", 8),
                rightFrom16: example(beforeSamples, "right", 16),
                leftFrom8: example(beforeSamples, "left", 8),
                leftFrom16: example(beforeSamples, "left", 16),
                downFrom8: example(beforeSamples, "down", 8),
                upFrom16: example(beforeSamples, "up", 16),
            },
        },
        after: {
            groups: summarize(afterSamples),
            powerSwap: powerSwap(afterSamples),
            chainFrom5: {
                right: chain(player, "right", 20, function(actor) { actor.updateMove(); }).map(function(tile) { return tile.frames; }),
                left: chain(player, "left", 20, function(actor) { actor.updateMove(); }).map(function(tile) { return tile.frames; }),
                down: chain(player, "down", 20, function(actor) { actor.updateMove(); }).map(function(tile) { return tile.frames; }),
                up: chain(player, "up", 20, function(actor) { actor.updateMove(); }).map(function(tile) { return tile.frames; }),
            },
            examples: {
                rightFrom8: example(afterSamples, "right", 8),
                rightFrom16: example(afterSamples, "right", 16),
                leftFrom8: example(afterSamples, "left", 8),
                leftFrom16: example(afterSamples, "left", 16),
                downFrom8: example(afterSamples, "down", 8),
                upFrom16: example(afterSamples, "up", 16),
            },
        },
    };
    // The scan above is large. Keep per-frame lists only on the examples.
    report.after.samples = afterSamples.map(function(sample) {
        return {
            direction: sample.direction,
            start: sample.start,
            frames: sample.frames,
            arrived: sample.arrived,
            minStep: sample.minStep,
            maxStep: sample.maxStep,
            pixels: sample.pixels,
        };
    });

    const guard = makePlayer("guard");
    const guardPace = pace(guard);
    const guardStarts = [5, 8, 15, 16, -8, 32];
    report.guard = {
        distancePerFrame: guardPace.distancePerFrame,
        realMoveSpeed: guardPace.realMoveSpeed,
        before: [],
        after: [],
    };
    guardStarts.forEach(function(start) {
        DIRS.forEach(function(dir) {
            const prior = cross(guard, dir.axis, start, dir.sign, engineStep);
            const fixed = cross(guard, dir.axis, start, dir.sign, function(actor) { actor.updateMove(); });
            report.guard.before.push({ direction: dir.name, start, frames: prior.frames, lastStep: prior.lastStep });
            report.guard.after.push({ direction: dir.name, start, frames: fixed.frames, lastStep: fixed.lastStep });
        });
    });

    const dodge = makePlayer("dodge");
    report.dodge = { before: [], after: [] };
    DIRS.forEach(function(dir) {
        [5, 8, 16].forEach(function(start) {
            const prior = cross(dodge, dir.axis, start, dir.sign, engineStep);
            const fixed = cross(dodge, dir.axis, start, dir.sign, function(actor) { actor.updateMove(); });
            report.dodge.before.push({ direction: dir.name, start, frames: prior.frames, pixels: prior.pixels });
            report.dodge.after.push({ direction: dir.name, start, frames: fixed.frames, pixels: fixed.pixels });
        });
    });

    const dash = makePlayer("dash");
    const dashSamplesBefore = [];
    const dashSamplesAfter = [];
    for (let start = -32; start <= 40; start++) {
        DIRS.forEach(function(dir) {
            const prior = cross(dash, dir.axis, start, dir.sign, engineStep);
            const fixed = cross(dash, dir.axis, start, dir.sign, function(actor) { actor.updateMove(); });
            dashSamplesBefore.push({ direction: dir.name, start, frames: prior.frames, lastStep: prior.lastStep });
            dashSamplesAfter.push({
                direction: dir.name,
                start,
                frames: fixed.frames,
                minStep: fixed.minStep,
                maxStep: fixed.maxStep,
                lastStep: fixed.lastStep,
            });
        });
    }
    report.alwaysDash = {
        before: summarize(dashSamplesBefore),
        after: dashSamplesAfter,
    };

    report.sprite = spriteTrace(makePlayer("walk"));

    const failures = [];
    assertReport(report, failures);
    delete report.after.samples;
    report.ok = failures.length === 0;
    report.failures = failures;
    process.stdout.write(JSON.stringify(report) + "\n");
    if (failures.length) {
        console.error(failures.join("\n"));
        process.exit(1);
    }
}

main();
