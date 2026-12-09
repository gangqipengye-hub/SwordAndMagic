/**
 * Unified integration test for feel/unified-base (PR #1 + #24 + #25 + #26 + #27).
 * Verifies walking pace, float-dust snap, mid-stride reversal/turn, wall-corner
 * heading & non-exploitation, hitstop freeze, shake, knockback & speed restore,
 * player lunge recovery, and enemy recoil/squash/flash.
 *
 * Usage: node tools/test_unified_feel.js [path-to-ZeldaActionRPG.js]
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RIGHT = 39;
const LEFT = 37;
const DOWN = 40;
const UP = 38;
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

    const trace = { mapUpdates: 0, playerUpdates: 0, shakes: [] };

    function Game_Map() {}
    Game_Map.prototype.setup = function(mapId) {
        this._mapId = mapId;
        this._events = [];
        this._walls = new Set();
    };
    Game_Map.prototype.update = function() {
        trace.mapUpdates++;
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
    global.$gameScreen = {
        startTint() {},
        startShake(power, speed, duration) { trace.shakes.push({ power, speed, duration }); },
        startFlash() {},
    };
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

    const origPlayerUpdate = Game_Player.prototype.update;
    Game_Player.prototype.update = function(sceneActive) {
        const frozenBefore = !!($gameMap && $gameMap._arpgHitstopFrozen);
        origPlayerUpdate.call(this, sceneActive);
        if (!frozenBefore) trace.playerUpdates++;
    };

    function press(code) { Input._onKeyDown({ keyCode: code, location: 0, repeat: false }); }
    function release(code) { Input._onKeyUp({ keyCode: code, location: 0, repeat: false }); }
    function tick() {
        Graphics.frameCount++;
        $gameMap.update(true);
        $gamePlayer.update(true);
        Scene_Map.prototype.updateScene.call({});
        Input.update();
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
        trace.mapUpdates = 0;
        trace.playerUpdates = 0;
        trace.shakes.length = 0;
    }
    function spawnEnemy(x, y, opts) {
        const o = opts || {};
        const ev = Object.create(Game_Event.prototype);
        ev.locate(x, y);
        ev._eventId = $gameMap._events.length + 1;
        ev._erased = false;
        ev._priorityType = 0;
        ev._moveSpeed = o.moveSpeed == null ? 3 : o.moveSpeed;
        ev.setDirection(4);
        ev._arpg = {
            enemyId: o.enemyId || 2,
            atk: 15, def: 4, mdf: 4, mat: 10, agi: 10,
            hp: o.hp || 800, mhp: o.hp || 800,
            attackCd: 0, hurtFlash: 0, recoil: 0, recoilX: 0, recoilY: 0,
            slowTimer: 0, stunTimer: 0, chargeCd: 200, shotCd: 200,
            chargingTimer: 0, dashSteps: 0,
            dead: false, isDummy: !!o.isDummy, isBoss: !!o.isBoss,
            burnTimer: 0, burnTick: 0, moveCd: 30,
            db: { traits: [] },
        };
        $gameMap._events.push(ev);
        return ev;
    }
    function spriteOf(ch) {
        const sp = Object.create(Sprite_Character.prototype);
        sp._character = ch;
        sp.x = 0; sp.y = 0; sp.opacity = 255; sp.scale = { x: 1, y: 1 };
        sp.update();
        return sp;
    }
    return { press, release, tick, reset, spawnEnemy, spriteOf, trace, actor };
}

function testPaceAndArrival(h) {
    // 1. Walk 24 frames/tile from x=8 (float dust coordinate), all 4 directions, dash 12 frames, guard ~42 frames
    for (const [key, dx, dy] of [[RIGHT, 1, 0], [LEFT, -1, 0], [DOWN, 0, 1], [UP, 0, -1]]) {
        h.reset(8, 8);
        h.press(key);
        let frames = 0;
        while (frames < 40) {
            const sx = spriteOfPlayer(h);
            assert(sx.x === 0 && sx.y === 0, "walk sprite shifted");
            const rx = $gamePlayer._realX, ry = $gamePlayer._realY;
            h.tick();
            frames++;
            const moved = Math.abs($gamePlayer._realX - rx) + Math.abs($gamePlayer._realY - ry);
            assert(moved > 1e-4, "zero-motion frame during walk at frame " + frames);
            if (!$gamePlayer.isMoving()) break;
        }
        h.release(key);
        assert(frames === 24, `expected 24 frames for key ${key}, got ${frames}`);
        assert($gamePlayer.x === 8 + dx && $gamePlayer.y === 8 + dy, "wrong landing tile");
    }
    h.reset(8, 8);
    ConfigManager.alwaysDash = true;
    h.press(RIGHT);
    let dashFrames = 0;
    while (dashFrames < 30) { h.tick(); dashFrames++; if (!$gamePlayer.isMoving()) break; }
    h.release(RIGHT);
    assert(dashFrames === 12, `expected 12 alwaysDash frames, got ${dashFrames}`);

    h.reset(8, 8);
    h.press(GUARD_L);
    h.press(RIGHT);
    let guardFrames = 0;
    while (guardFrames < 60) { h.tick(); guardFrames++; if (!$gamePlayer.isMoving()) break; }
    h.release(RIGHT);
    h.release(GUARD_L);
    assert(guardFrames === 42, `expected 42 guard walk frames, got ${guardFrames}`);
}

function spriteOfPlayer(h) {
    return h.spriteOf($gamePlayer);
}

function testWallSlideTurnInteraction(h) {
    // Corner route (5,5)->(6,5)->(7,5)->(7,4) in 72 frames, facing 8 throughout
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    h.press(RIGHT);
    h.press(UP);
    let frames = 0;
    while (frames < 120) {
        h.tick();
        frames++;
        assert($gamePlayer.direction() === 8, `expected corner facing 8 on frame ${frames}, got ${$gamePlayer.direction()}`);
        if (!$gamePlayer.isMoving() && $gamePlayer.x === 7 && $gamePlayer.y === 4) break;
    }
    h.release(RIGHT);
    h.release(UP);
    assert(frames === 72, `expected 72 frames for corner route, got ${frames}`);

    // Wall-adjacent midstride perpendicular press: pressing UP while wall blocks UP on both (5,5) and (6,5)
    // must NOT pull player back to (5,5) and must NOT speed up the remaining step.
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    h.press(RIGHT);
    h.tick(); // 1 frame into (5,5)->(6,5)
    h.tick(); // 2 frames
    assert($gamePlayer.x === 6 && $gamePlayer._realX > 5, "should be moving toward (6,5)");
    h.press(UP);
    let stepFrames = 2;
    while (stepFrames < 40) {
        h.tick();
        stepFrames++;
        assert($gamePlayer.x === 6, "wall-blocked perpendicular key must not pull player back to (5,5)");
        assert($gamePlayer.direction() === 8, "facing should track held UP while sliding along wall");
        if (!$gamePlayer.isMoving()) break;
    }
    h.release(RIGHT);
    h.release(UP);
    assert(stepFrames === 24, `wall-blocked perpendicular press must not accelerate stride, took ${stepFrames}`);

    // Midstride perpendicular press right before an open turn on target (6,5) when origin (5,5) is walled:
    // does not pull back into wall at (5,5), finishes (6,5) within <=6 frames, then turns UP.
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    h.press(RIGHT);
    for (let i = 0; i < 3; i++) h.tick();
    h.release(RIGHT);
    h.press(UP);
    let waitFrames = 0;
    while (waitFrames < 20) {
        const y0 = $gamePlayer._realY;
        h.tick();
        if ($gamePlayer._realY < y0) break;
        waitFrames++;
        assert($gamePlayer.x === 6, "must not pull back to origin whose UP is walled");
    }
    h.release(UP);
    assert(waitFrames <= 6, `expected <=6 commit frames before open corner turn, got ${waitFrames}`);
}

function testHitFeedbackAndKnockback(h) {
    // 1. Whiff lunge reaches 16px peak at frame 4
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);
    let whiffMax = 0;
    for (let i = 0; i < 10; i++) {
        const sp = h.spriteOf($gamePlayer);
        whiffMax = Math.max(whiffMax, sp.x);
        h.tick();
    }
    assert(whiffMax === 16, `expected whiff lunge peak 16px, got ${whiffMax}`);

    // 2. Hit mid-stride moving normal enemy: 4-frame hitstop freezes both player & map, shake 8 mag 4,
    // enemy stunned 8 frames, planted & knocked back 1 tile in 6 frames, speed restored,
    // enemy sprite 20px recoil + squash + 255 flash, hero lunge ~23px hold then 6-frame recover via -8px to 0.
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    const enemy = h.spawnEnemy(6, 5, { moveSpeed: 3 });
    // Put enemy mid-step between (6,5) and (6,6)
    enemy._x = 6; enemy._y = 6; enemy._realX = 6; enemy._realY = 5.2; enemy._moving = 1;
    const mapBefore = h.trace.mapUpdates;
    const playerBefore = h.trace.playerUpdates;

    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);

    // On hit frame: hitstop=4, shake=(8,4), enemy stun=8, flash=14 -> 255 blend
    assert($gameMap._arpgHitstop === 4, `expected hitstop 4, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 8 && $gameMap._arpgShakeMag === 4, "shake mismatch");
    assert(enemy._arpg.stunTimer === 8, `expected stunTimer 8, got ${enemy._arpg.stunTimer}`);
    assert(enemy.x === 7 && enemy.y === 5, `expected mid-step enemy planted to (6,5) then pushed to (7,5), got (${enemy.x},${enemy.y})`);

    const spEnemyHit = h.spriteOf(enemy);
    assert(spEnemyHit.x === 20, `expected enemy hit recoil 20px, got ${spEnemyHit.x}`);
    assert(spEnemyHit.scale.x > 1.15 && spEnemyHit.scale.y < 0.85, "expected enemy squash");
    assert(spEnemyHit._blend[3] === 255, `expected 255 white flash, got ${spEnemyHit._blend[3]}`);

    const spHeroHit = h.spriteOf($gamePlayer);
    assert(spHeroHit.x === 23, `expected hero contact hold ~23px, got ${spHeroHit.x}`);

    // Advance 4 hitstop frames: mapUpdates & playerUpdates must NOT advance during hitstop
    const muAtHit = h.trace.mapUpdates;
    const puAtHit = h.trace.playerUpdates;
    for (let i = 0; i < 4; i++) {
        h.tick();
        const spHold = h.spriteOf($gamePlayer);
        assert(spHold.x === 23, `hero pose should hold 23px during hitstop frame ${i}, got ${spHold.x}`);
    }
    assert(h.trace.mapUpdates === muAtHit, "map updated during hitstop");
    assert(h.trace.playerUpdates === puAtHit, "player updated during hitstop");

    // Post-hitstop: collect 6 recovery frames of hero sprite and knockback progress
    const heroRecoverXs = [];
    for (let i = 0; i < 10; i++) {
        h.tick();
        heroRecoverXs.push(h.spriteOf($gamePlayer).x);
    }
    assert(heroRecoverXs.includes(-8), `expected -8px follow-through during recover, got ${JSON.stringify(heroRecoverXs)}`);
    assert(heroRecoverXs[heroRecoverXs.length - 1] === 0, "hero lunge did not return to 0");
    assert(enemy._arpg.knockback === null, "enemy knockback did not finish");
    assert(nearly(enemy._realX, 7) && nearly(enemy._realY, 5), "enemy did not arrive at (7,5)");
    assert(enemy._arpg.knockFrames === 6, `expected 6-frame knockback at speed 5.5, got ${enemy._arpg.knockFrames}`);
    assert(enemy._moveSpeed === 3, `expected enemy moveSpeed restored to 3, got ${enemy._moveSpeed}`);
    const spEnemyLanded = h.spriteOf(enemy);
    assert(spEnemyLanded.scale.x === 1 && spEnemyLanded.scale.y === 1, "enemy squash did not reset without bounce");

    // 3. Walled enemy, Boss, Dummy are not pushed onto a blocked/forbidden tile
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    $gameMap._walls.add("6,5,6");
    const walled = h.spawnEnemy(6, 5);
    const boss = h.spawnEnemy(5, 4, { isBoss: true });
    const dummy = h.spawnEnemy(5, 6, { isDummy: true });
    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);
    assert(walled.x === 6 && walled.y === 5, "walled enemy should not move");
    assert(boss.x === 5 && boss.y === 4, "boss should not be knocked back");
    assert(dummy.x === 5 && dummy.y === 6, "dummy should not be knocked back");
    assert(boss._arpg.stunTimer === 0 && dummy._arpg.stunTimer === 0, "boss/dummy should not receive hitstun");
}

function main() {
    const h = createHarness(process.argv[2]);
    testPaceAndArrival(h);
    testWallSlideTurnInteraction(h);
    testHitFeedbackAndKnockback(h);
    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
}

try {
    main();
} catch (err) {
    console.error(err && err.stack || err);
    process.exit(1);
}
