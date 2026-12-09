/**
 * Offline integration test for mid-stride dodge cancel.
 * Verifies reverse mid-stride dodge, early/late perpendicular dodge,
 * wall collision & v4.9.9 wall-slide compatibility, v4.9.8 buffered sword
 * after dodge, guard-walk dodge cancel, and 24-frame walk / zero sprite offset.
 *
 * Usage: node tools/test_midstride_dodge.js [path-to-ZeldaActionRPG.js]
 */
"use strict";

const fs = require("fs");
const path = require("path");

const LEFT = 37;
const UP = 38;
const RIGHT = 39;
const DOWN = 40;
const SHIFT = 16;
const A = 65;
const ATTACK_J = 74;
const GUARD_L = 76;

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function nearly(a, b, eps) {
    return Math.abs(a - b) <= (eps == null ? 1e-9 : eps);
}

function createHarness(pluginFile) {
    const pluginPath = pluginFile || path.join(__dirname, "..", "game", "js", "plugins", "ZeldaActionRPG.js");

    function stepCoord(x, y, direction) {
        if (direction === 2) return [x, y + 1];
        if (direction === 4) return [x - 1, y];
        if (direction === 6) return [x + 1, y];
        if (direction === 8) return [x, y - 1];
        return [x, y];
    }

    const Input = {
        keyMapper: {
            13: "ok", 16: "shift", 32: "ok",
            37: "left", 38: "up", 39: "right", 40: "down",
        },
        _currentState: {},
        _previousState: {},
        clear() { this._currentState = {}; this._previousState = {}; },
        isPressed(name) { return !!this._currentState[name]; },
        isTriggered(name) { return !!this._currentState[name] && !this._previousState[name]; },
        update() { this._previousState = Object.assign({}, this._currentState); },
        _onKeyDown(ev) { const n = this.keyMapper[ev.keyCode]; if (n) this._currentState[n] = true; },
        _onKeyUp(ev) { const n = this.keyMapper[ev.keyCode]; if (n) this._currentState[n] = false; },
    };

    const TouchInput = {
        isPressed() { return false; },
        isTriggered() { return false; },
        clear() {},
    };

    function Game_Temp() {}
    Game_Temp.prototype.setDestination = function(x, y) { this._dx = x; this._dy = y; this._valid = true; };
    Game_Temp.prototype.isDestinationValid = function() { return !!this._valid; };
    Game_Temp.prototype.clearDestination = function() { this._valid = false; };

    function Game_CharacterBase() {}
    Game_CharacterBase.prototype.locate = function(x, y) {
        this._x = x; this._y = y; this._realX = x; this._realY = y;
    };
    Game_CharacterBase.prototype.isMoving = function() { return this._realX !== this._x || this._realY !== this._y; };
    Game_CharacterBase.prototype.isDirectionFixed = function() { return !!this._directionFix; };
    Game_CharacterBase.prototype.setDirectionFix = function(f) { this._directionFix = !!f; };
    Game_CharacterBase.prototype.direction = function() { return this._direction || 2; };
    Game_CharacterBase.prototype.setDirection = function(d) { if (!this.isDirectionFixed() && d) this._direction = d; };
    Game_CharacterBase.prototype.reverseDir = function(d) { return 10 - d; };
    Game_CharacterBase.prototype.isThrough = function() { return false; };
    Game_CharacterBase.prototype.isDebugThrough = function() { return false; };
    Game_CharacterBase.prototype.setMovementSuccess = function(ok) { this._movementSuccess = !!ok; };
    Game_CharacterBase.prototype.isMovementSucceeded = function() { return !!this._movementSuccess; };
    Game_CharacterBase.prototype.isDashing = function() { return false; };
    Game_CharacterBase.prototype.isInVehicle = function() { return false; };
    Game_CharacterBase.prototype.realMoveSpeed = function() {
        return (this._moveSpeed == null ? 4 : this._moveSpeed) + (this.isDashing() ? 1 : 0);
    };
    Game_CharacterBase.prototype.distancePerFrame = function() {
        return Math.pow(2, this.realMoveSpeed()) / 256;
    };
    Game_CharacterBase.prototype.updateMove = function() {
        const step = this.distancePerFrame();
        if (this._x < this._realX) this._realX = Math.max(this._realX - step, this._x);
        if (this._x > this._realX) this._realX = Math.min(this._realX + step, this._x);
        if (this._y < this._realY) this._realY = Math.max(this._realY - step, this._y);
        if (this._y > this._realY) this._realY = Math.min(this._realY + step, this._y);
        if (!this.isMoving()) this.refreshBushDepth();
    };
    Game_CharacterBase.prototype.refreshBushDepth = function() {};
    Game_CharacterBase.prototype.canPass = function(x, y, direction) {
        if (!this.isMapPassable(x, y, direction)) return false;
        const next = stepCoord(x, y, direction);
        return !$gameMap.eventsXyNt(next[0], next[1]).some((e) => e !== this && e.isNormalPriority());
    };
    Game_CharacterBase.prototype.isMapPassable = function(x, y, direction) {
        return !$gameMap._walls.has(x + "," + y + "," + direction);
    };
    Game_CharacterBase.prototype.moveStraight = function(direction) {
        this.setMovementSuccess(this.canPass(this._x, this._y, direction));
        if (this.isMovementSucceeded()) {
            this.setDirection(direction);
            this._x = $gameMap.roundXWithDirection(this._x, direction);
            this._y = $gameMap.roundYWithDirection(this._y, direction);
            this._realX = $gameMap.xWithDirection(this._x, this.reverseDir(direction));
            this._realY = $gameMap.yWithDirection(this._y, this.reverseDir(direction));
        } else {
            this.setDirection(direction);
        }
    };
    Object.defineProperty(Game_CharacterBase.prototype, "x", {
        get() { return this._x; },
        set(v) { this._x = v; },
        configurable: true,
    });
    Object.defineProperty(Game_CharacterBase.prototype, "y", {
        get() { return this._y; },
        set(v) { this._y = v; },
        configurable: true,
    });

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    Game_Player.prototype.canMove = function() { return this._canMove !== false; };
    Game_Player.prototype.isTransferring = function() { return false; };
    Game_Player.prototype.getInputDirection = function() { return 0; };
    Game_Player.prototype.moveByInput = function() {};
    Game_Player.prototype.executeMove = function(d) { this.moveStraight(d); };
    Game_Player.prototype.setMoveSpeed = function(s) { this._moveSpeed = s; };
    Game_Player.prototype.moveSpeed = function() { return this._moveSpeed == null ? 4 : this._moveSpeed; };
    Game_Player.prototype.isMoveRouteForcing = function() { return !!this._moveRouteForcing; };
    Game_Player.prototype.isDashButtonPressed = function() { return !!ConfigManager.alwaysDash; };
    Game_Player.prototype.isDashing = function() {
        return this.isMoving() && !this.isInVehicle() && !$gameMap.isDashDisabled() &&
            (this.isDashButtonPressed() || $gameTemp.isDestinationValid());
    };
    Game_Player.prototype.update = function(sceneActive) {
        if (sceneActive) this.moveByInput();
        if (this.isMoving()) this.updateMove();
    };
    Game_Player.prototype.triggerButtonAction = function() { return false; };
    Game_Player.prototype.reserveTransfer = function() {};

    function Game_Event() {}
    Game_Event.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Event.prototype.constructor = Game_Event;
    Game_Event.prototype.isNormalPriority = function() { return this._priorityType === 1; };
    Game_Event.prototype.isTriggerIn = function(t) { return t.indexOf(this._trigger) >= 0; };
    Game_Event.prototype.page = function() { return this._page || null; };
    Game_Event.prototype.start = function() {};
    Game_Event.prototype.refresh = function() {};
    Game_Event.prototype.eventId = function() { return this._eventId || 0; };
    Game_Event.prototype.setMoveSpeed = function(s) { this._moveSpeed = s; };
    Game_Event.prototype.setupPage = function() {};
    Game_Event.prototype.updateSelfMovement = function() {};
    Game_Event.prototype.update = function() {
        if (this.isMoving()) this.updateMove();
        else this.updateSelfMovement();
    };

    const trace = { slashes: [], spins: [], dashes: [] };

    function Game_Map() {}
    Game_Map.prototype.setup = function(mapId) {
        this._mapId = mapId;
        this._events = [];
        this._walls = new Set();
    };
    Game_Map.prototype.update = function() {
        this.events().forEach((e) => { if (e && !e._erased) e.update(); });
    };
    Game_Map.prototype.isEventRunning = function() { return !!this._eventRunning; };
    Game_Map.prototype.mapId = function() { return this._mapId || 0; };
    Game_Map.prototype.events = function() { return this._events || []; };
    Game_Map.prototype.eventsXy = function(x, y) {
        return this.events().filter((e) => e && !e._erased && e.x === x && e.y === y);
    };
    Game_Map.prototype.eventsXyNt = function(x, y) { return this.eventsXy(x, y); };
    Game_Map.prototype.roundXWithDirection = function(x, d) { return stepCoord(x, 0, d)[0]; };
    Game_Map.prototype.roundYWithDirection = function(y, d) { return stepCoord(0, y, d)[1]; };
    Game_Map.prototype.xWithDirection = function(x, d) { return stepCoord(x, 0, d)[0]; };
    Game_Map.prototype.yWithDirection = function(y, d) { return stepCoord(0, y, d)[1]; };
    Game_Map.prototype.roundX = function(x) { return x; };
    Game_Map.prototype.roundY = function(y) { return y; };
    Game_Map.prototype.isValid = function() { return true; };
    Game_Map.prototype.isCounter = function() { return false; };
    Game_Map.prototype.checkPassage = function() { return true; };
    Game_Map.prototype.deltaX = function(x1, x2) { return x1 - x2; };
    Game_Map.prototype.deltaY = function(y1, y2) { return y1 - y2; };
    Game_Map.prototype.isDashDisabled = function() { return false; };
    Game_Map.prototype.tileWidth = function() { return 48; };
    Game_Map.prototype.tileHeight = function() { return 48; };
    Game_Map.prototype.event = function(id) { return this._events[id] || null; };

    function Game_System() {}
    Game_System.prototype.initialize = function() {};
    function Window_Base() {}
    Window_Base.prototype.initialize = function() {};
    Window_Base.prototype.update = function() {};
    Window_Base.prototype.drawActorFace = function() {};
    function Scene_Map() {}
    Scene_Map.prototype.start = function() {};
    Scene_Map.prototype.updateScene = function() {};
    Scene_Map.prototype.createAllWindows = function() {};
    Scene_Map.prototype.createLowerLayer = function() {};

    function Sprite_Character() {}
    Sprite_Character.prototype.update = function() {
        this.x = 0;
        this.y = 0;
        this._blend = [0, 0, 0, 0];
    };
    Sprite_Character.prototype.setBlendColor = function(c) { this._blend = c; };
    function Spriteset_Map() {}
    Spriteset_Map.prototype.createLowerLayer = function() {};
    Spriteset_Map.prototype.update = function() {};
    Spriteset_Map.prototype.updatePosition = function() {
        this.x = 0;
        this.y = 0;
    };

    const actor = {
        hp: 60, mhp: 100, mp: 20, mmp: 40, def: 10, mdf: 10, atk: 18,
        name() { return "试炼"; }, level: 1,
        weapons() { return [{ id: 1, traits: [] }]; },
        armors() { return [{ etypeId: 2, name: "木盾", note: "<shieldBlock:75>", iconIndex: 128 }]; },
        gainHp(v) { this.hp = Math.max(0, Math.min(this.mhp, this.hp + v)); },
        gainMp(v) { this.mp = Math.max(0, Math.min(this.mmp, this.mp + v)); },
        gainExp() {},
        setHp(v) { this.hp = v; },
        setMp(v) { this.mp = v; },
    };

    global.Input = Input;
    global.TouchInput = TouchInput;
    global.Game_Temp = Game_Temp;
    global.Game_CharacterBase = Game_CharacterBase;
    global.Game_Character = Game_CharacterBase;
    global.Game_Player = Game_Player;
    global.Game_Event = Game_Event;
    global.Game_Map = Game_Map;
    global.Game_System = Game_System;
    global.Window_Base = Window_Base;
    global.Scene_Map = Scene_Map;
    global.Sprite_Character = Sprite_Character;
    global.Spriteset_Map = Spriteset_Map;
    global.PluginManager = { parameters() { return {}; } };
    global.ConfigManager = { alwaysDash: false };
    global.AudioManager = { playSe() {} };
    global.ImageManager = {
        loadSystem() { return { isReady() { return true; }, width: 48, height: 48 }; },
        loadFace() { return { isReady() { return true; } }; },
        loadPicture() { return { isReady() { return true; } }; },
        reservePicture() { return { isReady() { return true; } }; },
    };
    global.SceneManager = { isSceneChanging() { return false; } };
    global.Graphics = { frameCount: 0 };
    global.$gameTemp = new Game_Temp();
    global.$gamePlayer = Object.create(Game_Player.prototype);
    global.$gameMap = Object.create(Game_Map.prototype);
    global.$gameSystem = Object.create(Game_System.prototype);
    global.$gameScreen = { startTint() {}, startShake() {}, startFlash() {} };
    global.$gameSelfSwitches = { value() { return false; }, setValue() {} };
    global.$dataItems = [];
    global.$dataMap = { width: 20, height: 15, data: [] };
    global.$gameMessage = {
        _busy: false, isBusy() { return this._busy; }, add() {},
        setFaceImage() {}, faceName() { return ""; }, faceIndex() { return 0; },
    };
    global.$gameParty = { leader() { return actor; }, gainGold() {}, gainItem() {} };
    global.$dataArmors = [];
    global.$gameSwitches = { _v: {}, value(id) { return !!this._v[id]; }, setValue(id, v) { this._v[id] = !!v; } };
    global.$gameVariables = { _v: {}, value(id) { return this._v[id] || 0; }, setValue(id, v) { this._v[id] = v; } };

    eval(fs.readFileSync(pluginPath, "utf8"));

    const origDash = Game_Map.prototype.performHeroDash;
    Game_Map.prototype.performHeroDash = function() {
        const res = origDash.apply(this, arguments);
        if (this._arpgDashFrames === 1) {
            trace.dashes.push({
                dir: this._arpgDashDir,
                steps: this._arpgDashSteps,
                invincible: this._arpgInvincible,
                facing: $gamePlayer.direction(),
                logical: [$gamePlayer.x, $gamePlayer.y],
                real: [$gamePlayer._realX, $gamePlayer._realY],
            });
        }
        return res;
    };

    const origSlash = Game_Map.prototype.performHeroSwordAttack;
    Game_Map.prototype.performHeroSwordAttack = function() {
        trace.slashes.push({
            frame: Graphics.frameCount,
            dir: $gamePlayer.direction(),
            dashing: this._arpgDashFrames > 0,
            x: $gamePlayer.x,
            y: $gamePlayer.y,
        });
        return origSlash.apply(this, arguments);
    };

    const origSpin = Game_Map.prototype.performHeroSpinAttack;
    Game_Map.prototype.performHeroSpinAttack = function() {
        trace.spins.push({
            frame: Graphics.frameCount,
            dir: $gamePlayer.direction(),
            dashing: this._arpgDashFrames > 0,
        });
        return origSpin.apply(this, arguments);
    };

    function press(code) { Input._onKeyDown({ keyCode: code, location: 0, repeat: false }); }
    function release(code) { Input._onKeyUp({ keyCode: code, location: 0, repeat: false }); }
    function releaseAll() {
        [LEFT, UP, RIGHT, DOWN, SHIFT, A, ATTACK_J, GUARD_L].forEach(release);
    }
    function tick() {
        Graphics.frameCount++;
        const x0 = $gamePlayer._realX;
        const y0 = $gamePlayer._realY;
        $gameMap.update(true);
        $gamePlayer.update(true);
        Scene_Map.prototype.updateScene.call({});
        Input.update();
        return {
            dx: $gamePlayer._realX - x0,
            dy: $gamePlayer._realY - y0,
            x: $gamePlayer.x,
            y: $gamePlayer.y,
            realX: $gamePlayer._realX,
            realY: $gamePlayer._realY,
            facing: $gamePlayer.direction(),
            dashing: $gameMap._arpgDashFrames > 0,
            dashFrames: $gameMap._arpgDashFrames,
            dashDir: $gameMap._arpgDashDir,
            invincible: $gameMap._arpgInvincible,
        };
    }
    function reset(x, y) {
        actor.hp = 60;
        $gameMessage._busy = false;
        $gameMap._eventRunning = false;
        Input.clear();
        TouchInput.clear();
        $gameMap.setup(2);
        $gamePlayer.locate(x == null ? 5 : x, y == null ? 5 : y);
        $gamePlayer._canMove = true;
        $gamePlayer._moveRouteForcing = false;
        $gamePlayer._moveSpeed = 4;
        $gamePlayer.setDirectionFix(false);
        $gamePlayer.setDirection(6);
        ConfigManager.alwaysDash = false;
        Scene_Map.prototype.start.call({});
        $gameMap._arpgDashCd = 0;
        $gameMap._arpgDashFrames = 0;
        $gameMap._arpgDashSteps = 0;
        $gameMap._arpgInvincible = 0;
        $gameMap._arpgSwordCd = 0;
        $gameMap._arpgHitstop = 0;
        $gameMap._arpgHitstopFrozen = false;
        trace.slashes.length = 0;
        trace.spins.length = 0;
        trace.dashes.length = 0;
    }
    function spriteOf(ch) {
        const sp = Object.create(Sprite_Character.prototype);
        sp._character = ch;
        sp.x = 0; sp.y = 0; sp.opacity = 255; sp.scale = { x: 1, y: 1 };
        sp.update();
        return sp;
    }
    return { press, release, releaseAll, tick, reset, spriteOf, trace, actor };
}

function walkFrames(h, dirKey, count) {
    h.press(dirKey);
    for (let i = 0; i < count; i++) h.tick();
}

function testReverseMidstrideDodge(h) {
    // 1. Walk 1 frame right then A + Shift (matches playtest_movement_chords reverseDodge)
    h.reset(5, 5);
    walkFrames(h, RIGHT, 1);
    const startX1 = $gamePlayer._realX;
    h.press(A);
    h.press(SHIFT);
    const f0_1 = h.tick();
    assert(f0_1.dashDir === 4 && f0_1.facing === 4, "1-frame reverse dodge did not face 4 immediately");
    assert(f0_1.dx < 0 && f0_1.realX <= startX1, "1-frame reverse dodge overshot forward");
    assert(h.trace.dashes[0].invincible === 14, "reverse dodge must grant 14 i-frames");
    h.releaseAll();
    for (let i = 0; i < 35; i++) h.tick();
    assert($gamePlayer.x === 4 && $gamePlayer.y === 5 && $gamePlayer.direction() === 4,
        `expected reverseDodge final pose (4,5,4), got (${$gamePlayer.x},${$gamePlayer.y},${$gamePlayer.direction()})`);

    // 2. Walk 3 frames and 12 frames right then LEFT + Shift
    for (const walked of [3, 12]) {
        h.reset(5, 5);
        walkFrames(h, RIGHT, walked);
        const atPressX = $gamePlayer._realX;
        assert(nearly(atPressX, 5 + walked / 24, 1e-6), `unexpected realX after ${walked} frames: ${atPressX}`);
        h.release(RIGHT);
        h.press(LEFT);
        h.press(SHIFT);

        const samples = [];
        let maxRealX = atPressX;
        let invFrames = 0;
        for (let i = 0; i < 20; i++) {
            const s = h.tick();
            if (i === 0) {
                h.releaseAll();
                assert(s.dashing && s.dashDir === 4, `reverse dodge at ${walked} did not start left`);
                assert(s.facing === 4, `reverse dodge at ${walked} did not face 4 on frame 0, got ${s.facing}`);
                assert(s.dx < 0, `reverse dodge at ${walked} did not move left on frame 0, dx=${s.dx}`);
                assert(h.trace.dashes[0].invincible === 14, `expected 14 i-frames, got ${h.trace.dashes[0].invincible}`);
                assert(s.invincible === 13, `expected 13 remaining i-frames after tick 0, got ${s.invincible}`);
            }
            const sp = h.spriteOf($gamePlayer);
            assert(sp.x === 0 && sp.y === 0, "sprite offset must stay 0 during reverse dodge");
            if (s.invincible > 0) invFrames++;
            maxRealX = Math.max(maxRealX, s.realX);
            samples.push(s);
            if (!s.dashing && !$gamePlayer.isMoving() && i > 14) break;
        }
        assert(maxRealX <= atPressX + 1e-9, `reverse dodge at ${walked} overshot forward: ${maxRealX} > ${atPressX}`);
        assert(invFrames === 13, `expected 13 post-tick invincible frames (14 total with start tick), got ${invFrames}`);
        assert(!$gamePlayer.isMoving() && $gamePlayer.x === 4 && $gamePlayer.y === 5,
            `reverse dodge at ${walked} should land on (4,5), got (${$gamePlayer.x},${$gamePlayer.y})`);
        assert($gamePlayer.direction() === 4, "final facing should be 4");
    }
}

function testEarlyPerpendicularMidstrideDodge(h) {
    h.reset(5, 5);
    walkFrames(h, RIGHT, 3);
    const atPressX = $gamePlayer._realX; // 5.125
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);

    let maxRealX = atPressX;
    let firstSidewaysFrame = -1;
    for (let i = 0; i < 20; i++) {
        const s = h.tick();
        if (i === 0) {
            h.releaseAll();
            assert(s.dashing && s.dashDir === 2, "early perp dodge should dash down");
            assert(s.facing === 2, `early perp dodge should face 2 immediately, got ${s.facing}`);
            assert(s.dx < 0 && nearly(s.realX, 5, 1e-9), `frame 0 should pull back to x=5, got realX=${s.realX}, dx=${s.dx}`);
            assert(h.trace.dashes[0].invincible === 14, "expected 14 i-frames");
        }
        if (firstSidewaysFrame === -1 && s.dy > 0) firstSidewaysFrame = i;
        maxRealX = Math.max(maxRealX, s.realX);
        const sp = h.spriteOf($gamePlayer);
        assert(sp.x === 0 && sp.y === 0, "sprite offset must stay 0 during early perp dodge");
    }
    assert(maxRealX <= atPressX + 1e-9, `early perp dodge overshot forward: ${maxRealX} > ${atPressX}`);
    assert(firstSidewaysFrame === 1, `expected sideways roll to begin on frame 1, got ${firstSidewaysFrame}`);
    assert(!$gamePlayer.isMoving() && $gamePlayer.x === 5 && $gamePlayer.y === 7 && $gamePlayer.direction() === 2,
        `early perp dodge should land at (5,7,2), got (${$gamePlayer.x},${$gamePlayer.y},${$gamePlayer.direction()})`);
}

function testLatePerpendicularAndSameDirDodge(h) {
    // Late perpendicular: 14 frames right, then DOWN + Shift -> finishes (6,5) then rolls 2 tiles down to (6,7)
    h.reset(5, 5);
    walkFrames(h, RIGHT, 14);
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);

    let firstSidewaysFrame = -1;
    for (let i = 0; i < 20; i++) {
        const s = h.tick();
        if (i === 0) {
            h.releaseAll();
            assert(s.dashing && s.dashDir === 2 && s.facing === 2, "late perp dodge should start facing 2");
            assert(s.dx > 0 && nearly(s.dx, 0.25, 1e-6), `late perp should finish (6,5) at dash speed, dx=${s.dx}`);
        }
        if (firstSidewaysFrame === -1 && s.dy > 0) firstSidewaysFrame = i;
    }
    assert(firstSidewaysFrame === 2, `10/24 tile remaining should finish in 2 frames, sideways on frame 2, got ${firstSidewaysFrame}`);
    assert(!$gamePlayer.isMoving() && $gamePlayer.x === 6 && $gamePlayer.y === 7 && $gamePlayer.direction() === 2,
        `late perp dodge should land at (6,7,2), got (${$gamePlayer.x},${$gamePlayer.y},${$gamePlayer.direction()})`);

    // Same-direction midstride dodge: 3 frames right, then Shift -> finishes (6,5) and rolls 2 tiles right to (8,5)
    h.reset(5, 5);
    walkFrames(h, RIGHT, 3);
    h.release(RIGHT);
    h.press(SHIFT);
    const first = h.tick();
    h.releaseAll();
    assert(first.dashing && first.dashDir === 6 && nearly(first.dx, 0.25, 1e-6), "same-dir dodge should dash speed toward (6,5)");
    for (let i = 0; i < 18; i++) h.tick();
    assert(!$gamePlayer.isMoving() && $gamePlayer.x === 8 && $gamePlayer.y === 5 && $gamePlayer.direction() === 6,
        `same-dir midstride dodge should land at (8,5,6), got (${$gamePlayer.x},${$gamePlayer.y},${$gamePlayer.direction()})`);
}

function testMidstrideDodgeWallCollision(h) {
    // 1. Reverse dodge with wall behind origin (5,5,4): returns to (5,5) without clipping through wall
    h.reset(5, 5);
    $gameMap._walls.add("5,5,4");
    walkFrames(h, RIGHT, 12);
    h.release(RIGHT);
    h.press(LEFT);
    h.press(SHIFT);
    const f0 = h.tick();
    h.releaseAll();
    assert(f0.dashing && f0.dashDir === 4 && f0.dx < 0, "should pull back to (5,5)");
    for (let i = 0; i < 15; i++) h.tick();
    assert($gamePlayer.x === 5 && $gamePlayer.y === 5 && !$gamePlayer.isMoving(),
        `must stop at (5,5) before wall, got (${$gamePlayer.x},${$gamePlayer.y})`);

    // 2. Reverse dodge when return edge (6,5,4) is blocked: must NOT dash or clip
    h.reset(5, 5);
    walkFrames(h, RIGHT, 3);
    $gameMap._walls.add("6,5,4");
    h.release(RIGHT);
    h.press(LEFT);
    h.press(SHIFT);
    const blockedRev = h.tick();
    h.releaseAll();
    assert(!blockedRev.dashing, "blocked return edge must not start reverse dash");

    // 3. Early perpendicular dodge when origin (5,5) is walled downward but target (6,5) is open:
    //    must NOT pull back into (5,5); finishes (6,5) and rolls down to (6,7)
    h.reset(5, 5);
    $gameMap._walls.add("5,5,2");
    walkFrames(h, RIGHT, 3);
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);
    const fOriginBlocked = h.tick();
    h.releaseAll();
    assert(fOriginBlocked.dashing && fOriginBlocked.dx > 0, "must commit to (6,5) when origin side is walled");
    for (let i = 0; i < 18; i++) h.tick();
    assert($gamePlayer.x === 6 && $gamePlayer.y === 7,
        `expected (6,7) when origin downward was walled, got (${$gamePlayer.x},${$gamePlayer.y})`);

    // 4. Early perpendicular dodge when origin (5,5) is open downward and target (6,5) is walled downward:
    //    pulls back to (5,5) and rolls down to (5,7)
    h.reset(5, 5);
    $gameMap._walls.add("6,5,2");
    walkFrames(h, RIGHT, 3);
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);
    const fTargetBlocked = h.tick();
    h.releaseAll();
    assert(fTargetBlocked.dashing && fTargetBlocked.dx < 0, "should pull back to open origin (5,5)");
    for (let i = 0; i < 18; i++) h.tick();
    assert($gamePlayer.x === 5 && $gamePlayer.y === 7,
        `expected (5,7) when origin downward was open, got (${$gamePlayer.x},${$gamePlayer.y})`);

    // 5. Early perpendicular dodge when both (5,5,2) and (6,5,2) are walled downward: must not dash
    h.reset(5, 5);
    $gameMap._walls.add("5,5,2");
    $gameMap._walls.add("6,5,2");
    walkFrames(h, RIGHT, 3);
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);
    const fBothBlocked = h.tick();
    h.releaseAll();
    assert(!fBothBlocked.dashing, "must not dash when both origin and target are walled sideways");

    // 6. Dual-key wall-slide dodge (v4.9.9) mid-stride: holding RIGHT + UP along top wall, press SHIFT
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    $gameMap._walls.add("7,5,8");
    $gameMap._walls.add("8,5,8");
    walkFrames(h, RIGHT, 3);
    h.press(UP);
    h.press(SHIFT);
    const fSlide = h.tick();
    h.releaseAll();
    assert(fSlide.dashing && fSlide.dashDir === 6, `wall-slide dual-key dodge should dash right (6), got ${fSlide.dashDir}`);
    for (let i = 0; i < 18; i++) h.tick();
    assert($gamePlayer.x === 8 && $gamePlayer.y === 5,
        `wall-slide dodge should finish at (8,5), got (${$gamePlayer.x},${$gamePlayer.y})`);
}

function testBufferedSwordAndGuardCancel(h) {
    // 1. Reverse midstride dodge + buffered J during roll -> slashes facing 4 on landing
    h.reset(5, 5);
    walkFrames(h, RIGHT, 12);
    h.release(RIGHT);
    h.press(LEFT);
    h.press(SHIFT);
    h.tick();
    h.releaseAll();
    h.tick();
    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);
    assert(h.trace.slashes.length === 0, "sword must wait until roll finishes");
    for (let i = 0; i < 12; i++) h.tick();
    assert(h.trace.slashes.length === 1, `expected 1 buffered slash after roll, got ${h.trace.slashes.length}`);
    assert(h.trace.slashes[0].dir === 4 && !h.trace.slashes[0].dashing,
        `expected buffered slash facing 4 after roll, got ${JSON.stringify(h.trace.slashes[0])}`);

    // 2. Early perp midstride dodge + buffered J + aim turn tap RIGHT -> slashes facing 6 on landing
    h.reset(5, 5);
    walkFrames(h, RIGHT, 3);
    h.release(RIGHT);
    h.press(DOWN);
    h.press(SHIFT);
    h.tick();
    h.releaseAll();
    h.tick();
    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);
    h.press(RIGHT);
    h.tick();
    h.release(RIGHT);
    for (let i = 0; i < 15; i++) h.tick();
    assert(h.trace.slashes.length === 1, "expected 1 aimed slash after early perp roll");
    assert(h.trace.slashes[0].dir === 6 && !h.trace.slashes[0].dashing && h.trace.slashes[0].y === 7,
        `expected aimed slash at y=7 facing 6 after roll, got ${JSON.stringify(h.trace.slashes[0])}`);

    // 3. Guard-walk mid-stride reverse dodge releases directionFix & guard immediately
    h.reset(5, 5);
    h.press(GUARD_L);
    walkFrames(h, RIGHT, 3);
    assert($gameMap._arpgGuarding && $gamePlayer.isDirectionFixed(), "guard should be active while guard-walking");
    h.release(RIGHT);
    h.press(LEFT);
    h.press(SHIFT);
    const fg = h.tick();
    h.releaseAll();
    assert(!$gameMap._arpgGuarding && !$gamePlayer.isDirectionFixed(), "dodge must release guard and directionFix");
    assert(fg.dashing && fg.facing === 4 && fg.dx < 0, "guard-walk reverse dodge should immediately move and face 4");
    for (let i = 0; i < 15; i++) h.tick();
    assert($gamePlayer.x === 4 && $gamePlayer.y === 5, "guard-walk reverse dodge should land at (4,5)");
}

function testWalkPaceAndSpriteNoRegression(h) {
    for (const [key, dx, dy] of [[RIGHT, 1, 0], [LEFT, -1, 0], [DOWN, 0, 1], [UP, 0, -1]]) {
        h.reset(8, 8);
        h.press(key);
        let frames = 0;
        while (frames < 40) {
            const sp = h.spriteOf($gamePlayer);
            assert(sp.x === 0 && sp.y === 0, "walk sprite must have zero offset");
            const rx = $gamePlayer._realX;
            const ry = $gamePlayer._realY;
            h.tick();
            frames++;
            const moved = Math.abs($gamePlayer._realX - rx) + Math.abs($gamePlayer._realY - ry);
            assert(moved > 1e-4, "walk must have no zero-motion arrival frames");
            if (!$gamePlayer.isMoving()) break;
        }
        h.releaseAll();
        assert(frames === 24, `expected 24 frames for walk key ${key}, got ${frames}`);
        assert($gamePlayer.x === 8 + dx && $gamePlayer.y === 8 + dy, "walk landed on wrong tile");
    }
}

function main() {
    const h = createHarness(process.argv[2]);
    testReverseMidstrideDodge(h);
    testEarlyPerpendicularMidstrideDodge(h);
    testLatePerpendicularAndSameDirDodge(h);
    testMidstrideDodgeWallCollision(h);
    testBufferedSwordAndGuardCancel(h);
    testWalkPaceAndSpriteNoRegression(h);
    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
}

try {
    main();
} catch (err) {
    console.error(err && err.stack || err);
    process.exit(1);
}
