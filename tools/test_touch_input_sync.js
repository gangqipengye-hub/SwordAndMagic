/**
 * Offline lock for external / MobileTouchControls input sync on feel/touch-action-sync.
 * Simulates direct Input._currentState writes (bypassing Input._onKeyDown/_onKeyUp).
 */
"use strict";

const fs = require("fs");
const path = require("path");

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function makeHarness(pluginFile) {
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

    const TouchInput = { isPressed() { return false; }, isTriggered() { return false; }, clear() {} };
    function Game_Temp() {}
    Game_Temp.prototype.setDestination = function(x, y) { this._dx = x; this._dy = y; this._valid = true; };
    Game_Temp.prototype.isDestinationValid = function() { return !!this._valid; };
    Game_Temp.prototype.clearDestination = function() { this._valid = false; };

    function Game_CharacterBase() {}
    Game_CharacterBase.prototype.locate = function(x, y) { this._x = x; this._y = y; this._realX = x; this._realY = y; };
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
    Game_CharacterBase.prototype.distancePerFrame = function() { return Math.pow(2, this.realMoveSpeed()) / 256; };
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
    Object.defineProperty(Game_CharacterBase.prototype, "x", { get() { return this._x; }, configurable: true });
    Object.defineProperty(Game_CharacterBase.prototype, "y", { get() { return this._y; }, configurable: true });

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
    Game_Event.prototype.updateSelfMovement = function() {};

    function Game_Map() {}
    Game_Map.prototype.setup = function(mapId) { this._mapId = mapId; this._events = []; this._walls = new Set(); };
    Game_Map.prototype.update = function() {};
    Game_Map.prototype.isEventRunning = function() { return !!this._eventRunning; };
    Game_Map.prototype.mapId = function() { return this._mapId || 0; };
    Game_Map.prototype.events = function() { return this._events || []; };
    Game_Map.prototype.eventsXy = function(x, y) { return this.events().filter((e) => e && !e._erased && e.x === x && e.y === y); };
    Game_Map.prototype.eventsXyNt = function(x, y) { return this.eventsXy(x, y); };
    Game_Map.prototype.roundXWithDirection = function(x, d) { return stepCoord(x, 0, d)[0]; };
    Game_Map.prototype.roundYWithDirection = function(y, d) { return stepCoord(0, y, d)[1]; };
    Game_Map.prototype.xWithDirection = function(x, d) { return stepCoord(x, 0, d)[0]; };
    Game_Map.prototype.yWithDirection = function(y, d) { return stepCoord(0, y, d)[1]; };
    Game_Map.prototype.isValid = function() { return true; };
    Game_Map.prototype.isCounter = function() { return false; };
    Game_Map.prototype.checkPassage = function() { return true; };
    Game_Map.prototype.deltaX = function(x1, x2) { return x1 - x2; };
    Game_Map.prototype.deltaY = function(y1, y2) { return y1 - y2; };
    Game_Map.prototype.isDashDisabled = function() { return false; };
    Game_Map.prototype.tileWidth = function() { return 48; };
    Game_Map.prototype.tileHeight = function() { return 48; };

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
    Sprite_Character.prototype.update = function() { this.x = 0; this.y = 0; };
    Sprite_Character.prototype.setBlendColor = function() {};
    function Spriteset_Map() {}
    Spriteset_Map.prototype.createLowerLayer = function() {};
    Spriteset_Map.prototype.update = function() {};

    const actor = {
        hp: 80, mhp: 100, mp: 20, mmp: 40, def: 10, mdf: 10, atk: 16,
        name() { return "触屏试炼"; }, level: 1,
        weapons() { return [{ id: 1, traits: [] }]; },
        armors() { return [{ etypeId: 2, name: "木盾", note: "<shieldBlock:75>", iconIndex: 128 }]; },
        gainHp() {}, gainMp() {}, gainExp() {}, setHp() {}, setMp() {},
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
        loadSystem() { return { isReady() { return true; } }; },
        loadFace() { return { isReady() { return true; } }; },
        loadPicture() { return { isReady() { return true; } }; },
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
    global.$gameMessage = { _busy: false, isBusy() { return this._busy; }, add() {}, setFaceImage() {} };
    global.$gameParty = { leader() { return actor; }, gainGold() {}, gainItem() {} };
    global.$dataArmors = [];
    global.$gameSwitches = { _v: {}, value(id) { return !!this._v[id]; }, setValue(id, v) { this._v[id] = !!v; } };
    global.$gameVariables = { _v: {}, value(id) { return this._v[id] || 0; }, setValue(id, v) { this._v[id] = v; } };

    eval(fs.readFileSync(pluginPath, "utf8"));

    let slashes = 0;
    const origSlash = Game_Map.prototype.performHeroSwordAttack;
    Game_Map.prototype.performHeroSwordAttack = function() {
        slashes++;
        return origSlash.apply(this, arguments);
    };

    function setTouch(action, pressed) {
        Input._currentState[action] = Boolean(pressed);
    }
    function pressKey(code) { Input._onKeyDown({ keyCode: code, location: 0, repeat: false }); }
    function releaseKey(code) { Input._onKeyUp({ keyCode: code, location: 0, repeat: false }); }
    function tick() {
        Graphics.frameCount++;
        Input.update();
        $gameMap.update(true);
        $gamePlayer.update(true);
        Scene_Map.prototype.updateScene.call({});
    }
    function reset(x, y) {
        slashes = 0;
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
    }
    function getSlashes() { return slashes; }
    return { setTouch, pressKey, releaseKey, tick, reset, getSlashes };
}

function main() {
    const h = makeHarness(process.argv[2]);

    // 1. Touch joystick diagonal wall slide: hold 'right' then add 'up' via _currentState
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    h.setTouch("right", true);
    h.tick();
    h.setTouch("up", true);
    let frames = 1;
    while (frames < 120) {
        h.tick();
        frames++;
        assert($gamePlayer.direction() === 8, "touch corner slide should keep facing 8, got " + $gamePlayer.direction());
        if (!$gamePlayer.isMoving() && $gamePlayer.x === 7 && $gamePlayer.y === 4) break;
    }
    h.setTouch("right", false);
    h.setTouch("up", false);
    assert(frames === 72, "touch corner slide expected 72 frames, got " + frames);

    // 2. Touch joystick midstride reverse: 2 frames right, then switch to left
    h.reset(5, 5);
    h.setTouch("right", true);
    h.tick();
    h.tick();
    const rxBefore = $gamePlayer._realX;
    h.setTouch("right", false);
    h.setTouch("left", true);
    h.tick();
    assert($gamePlayer._realX < rxBefore, "touch reverse must move back immediately");
    assert($gamePlayer.direction() === 4, "touch reverse must face left");
    h.setTouch("left", false);

    // 3. Touch dodge buffer + diagonal corner dodge + mid-roll queued sword
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    $gameMap._arpgDashCd = 4;
    h.setTouch("right", true);
    h.setTouch("up", true);
    h.setTouch("shift", true);
    h.tick();
    h.setTouch("shift", false);
    for (let i = 0; i < 4; i++) h.tick();
    assert($gameMap._arpgDashFrames > 0, "buffered touch dodge did not fire when cooldown expired");
    assert($gameMap._arpgDashDir === 6, "touch corner dodge should slide along open side 6, got " + $gameMap._arpgDashDir);
    // Queue sword mid-roll via touch
    h.setTouch("arpgAttack", true);
    h.tick();
    h.setTouch("arpgAttack", false);
    for (let i = 0; i < 16; i++) h.tick();
    assert(h.getSlashes() === 1, "touch mid-roll queued sword should fire on landing, got " + h.getSlashes());
    h.setTouch("right", false);
    h.setTouch("up", false);

    // 4. Touch vs keyboard coexistence: keyboard right held while touch clears
    h.reset(5, 5);
    h.pressKey(39);
    h.tick();
    assert($gamePlayer.getInputDirection() === 6, "keyboard right lost");
    h.setTouch("up", true);
    h.tick();
    assert($gamePlayer.getInputDirection() === 8, "touch up should take latest priority over keyboard right");
    h.setTouch("up", false);
    h.tick();
    assert($gamePlayer.getInputDirection() === 6, "releasing touch up must restore held keyboard right");
    h.releaseKey(39);

    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
}

try {
    main();
} catch (err) {
    console.error(err && err.stack || err);
    process.exit(1);
}
