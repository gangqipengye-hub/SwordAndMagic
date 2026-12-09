/**
 * Measure how soon a mid-tile direction press starts moving the new way.
 *
 * RPG Maker is not loaded. ZeldaActionRPG.js runs against a stub whose step
 * matches MV: moveStraight aims the logical tile one step ahead and leaves the
 * real position on the tile just left, then updateMove closes that gap by
 * distancePerFrame. moveByInput runs before that advance, which is the same
 * order as Game_Player.update. A straight walk is not retimed here, so a
 * coordinate that needs an extra near-zero frame still does.
 *
 * Usage:
 *   node tools/measure_turn_response.js [path-to-ZeldaActionRPG.js]
 *   node tools/measure_turn_response.js --expect improved [plugin]
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RIGHT = 39;
const LEFT = 37;
const DOWN = 40;
const UP = 38;
const A = 65;
const D = 68;
const SHIFT = 16;

function makeEngine(pluginFile) {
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
        clear() {
            this._currentState = {};
            this._previousState = {};
        },
        isPressed(name) { return !!this._currentState[name]; },
        isTriggered(name) { return !!this._currentState[name] && !this._previousState[name]; },
        update() { this._previousState = Object.assign({}, this._currentState); },
        _onKeyDown(event) {
            const name = this.keyMapper[event.keyCode];
            if (name) this._currentState[name] = true;
        },
        _onKeyUp(event) {
            const name = this.keyMapper[event.keyCode];
            if (name) this._currentState[name] = false;
        },
    };

    const TouchInput = {
        _mousePressed: false,
        _triggered: false,
        isPressed() { return this._mousePressed; },
        isTriggered() { return this._triggered; },
        clear() { this._mousePressed = false; this._triggered = false; },
    };

    function Game_Temp() {}
    Game_Temp.prototype.setDestination = function(x, y) {
        this._destinationX = x;
        this._destinationY = y;
        this._destinationValid = true;
    };
    Game_Temp.prototype.isDestinationValid = function() { return !!this._destinationValid; };
    Game_Temp.prototype.clearDestination = function() { this._destinationValid = false; };

    function Game_CharacterBase() {}
    Game_CharacterBase.prototype.locate = function(x, y) {
        this._x = x;
        this._y = y;
        this._realX = x;
        this._realY = y;
    };
    Game_CharacterBase.prototype.isMoving = function() {
        return this._realX !== this._x || this._realY !== this._y;
    };
    Game_CharacterBase.prototype.isDirectionFixed = function() { return !!this._directionFix; };
    Game_CharacterBase.prototype.setDirectionFix = function(fixed) { this._directionFix = !!fixed; };
    Game_CharacterBase.prototype.direction = function() { return this._direction || 2; };
    Game_CharacterBase.prototype.setDirection = function(direction) {
        if (!this.isDirectionFixed() && direction) this._direction = direction;
    };
    Game_CharacterBase.prototype.reverseDir = function(d) { return 10 - d; };
    Game_CharacterBase.prototype.isThrough = function() { return false; };
    Game_CharacterBase.prototype.isDebugThrough = function() { return false; };
    Game_CharacterBase.prototype.setMovementSuccess = function(ok) { this._movementSuccess = !!ok; };
    Game_CharacterBase.prototype.isMovementSucceeded = function() { return !!this._movementSuccess; };
    Game_CharacterBase.prototype.distancePerFrame = function() {
        return Math.pow(2, this.realMoveSpeed()) / 256;
    };
    Game_CharacterBase.prototype.updateMove = function() {
        const step = this.distancePerFrame();
        if (this._x < this._realX) this._realX = Math.max(this._realX - step, this._x);
        if (this._x > this._realX) this._realX = Math.min(this._realX + step, this._x);
        if (this._y < this._realY) this._realY = Math.max(this._realY - step, this._y);
        if (this._y > this._realY) this._realY = Math.min(this._realY + step, this._y);
    };
    Game_CharacterBase.prototype.refreshBushDepth = function() {};
    Game_CharacterBase.prototype.canPass = function(x, y, direction) {
        if (this.isThrough() || this.isDebugThrough()) return true;
        if (!this.isMapPassable(x, y, direction)) return false;
        const next = stepCoord(x, y, direction);
        return !$gameMap.eventsXyNt(next[0], next[1]).some(function(event) {
            return event.isNormalPriority();
        });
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
    Object.defineProperty(Game_CharacterBase.prototype, "x", { get() { return this._x; } });
    Object.defineProperty(Game_CharacterBase.prototype, "y", { get() { return this._y; } });

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    Game_Player.prototype.canMove = function() { return this._canMove !== false; };
    Game_Player.prototype.isInVehicle = function() { return false; };
    Game_Player.prototype.isTransferring = function() { return false; };
    Game_Player.prototype.getInputDirection = function() { return 0; };
    Game_Player.prototype.moveByInput = function() {};
    Game_Player.prototype.executeMove = function(direction) { this.moveStraight(direction); };
    Game_Player.prototype.setMoveSpeed = function(speed) { this._moveSpeed = speed; };
    Game_Player.prototype.moveSpeed = function() { return this._moveSpeed == null ? 4 : this._moveSpeed; };
    Game_Player.prototype.isMoveRouteForcing = function() { return !!this._moveRouteForcing; };
    Game_Player.prototype.isDashButtonPressed = function() { return !!ConfigManager.alwaysDash; };
    Game_Player.prototype.isDashing = function() {
        return this.isMoving() && !$gameMap.isDashDisabled() &&
            (this.isDashButtonPressed() || $gameTemp.isDestinationValid());
    };
    Game_Player.prototype.realMoveSpeed = function() {
        const speed = this._moveSpeed == null ? 4 : this._moveSpeed;
        return speed + (this.isDashing() ? 1 : 0);
    };
    Game_Player.prototype.update = function(sceneActive) {
        if (sceneActive) this.moveByInput();
        if (this.isMoving()) this.updateMove();
    };
    Game_Player.prototype.triggerButtonAction = function() { return false; };
    Game_Player.prototype.reserveTransfer = function() {};
    Game_Player.prototype.updateDashing = function() {};

    function Game_Event() {}
    Game_Event.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Event.prototype.constructor = Game_Event;
    Game_Event.prototype.isNormalPriority = function() { return this._priorityType === 1; };
    Game_Event.prototype.isTriggerIn = function(triggers) { return triggers.indexOf(this._trigger) >= 0; };
    Game_Event.prototype.page = function() { return this._page || null; };
    Game_Event.prototype.start = function() { this._started = true; };
    Game_Event.prototype.refresh = function() {};
    Game_Event.prototype.eventId = function() { return this._eventId || 0; };
    Game_Event.prototype.setupPage = function() {};
    Game_Event.prototype.updateSelfMovement = function() {};
    Game_Event.prototype.findProperPageIndex = function() { return 0; };

    function Game_Map() {}
    Game_Map.prototype.setup = function(mapId) {
        this._mapId = mapId;
        this._events = [];
        this._walls = new Set();
    };
    Game_Map.prototype.update = function() {};
    Game_Map.prototype.isEventRunning = function() { return !!this._eventRunning; };
    Game_Map.prototype.mapId = function() { return this._mapId || 0; };
    Game_Map.prototype.events = function() { return this._events || []; };
    Game_Map.prototype.eventsXy = function(x, y) {
        return this.events().filter(function(event) {
            return event && !event._erased && event.x === x && event.y === y;
        });
    };
    Game_Map.prototype.eventsXyNt = function(x, y) { return this.eventsXy(x, y); };
    Game_Map.prototype.roundXWithDirection = function(x, direction) { return stepCoord(x, 0, direction)[0]; };
    Game_Map.prototype.roundYWithDirection = function(y, direction) { return stepCoord(0, y, direction)[1]; };
    Game_Map.prototype.xWithDirection = function(x, direction) { return stepCoord(x, 0, direction)[0]; };
    Game_Map.prototype.yWithDirection = function(y, direction) { return stepCoord(0, y, direction)[1]; };
    Game_Map.prototype.roundX = function(x) { return x; };
    Game_Map.prototype.roundY = function(y) { return y; };
    Game_Map.prototype.isValid = function() { return true; };
    Game_Map.prototype.isCounter = function() { return false; };
    Game_Map.prototype.deltaX = function(x1, x2) { return x1 - x2; };
    Game_Map.prototype.deltaY = function(y1, y2) { return y1 - y2; };
    Game_Map.prototype.isDashDisabled = function() { return false; };
    Game_Map.prototype.tileWidth = function() { return 48; };
    Game_Map.prototype.tileHeight = function() { return 48; };
    Game_Map.prototype.canvasToMapX = function(x) { return x; };
    Game_Map.prototype.canvasToMapY = function(y) { return y; };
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
    Sprite_Character.prototype.update = function() {};
    Sprite_Character.prototype.setBlendColor = function() {};
    function Spriteset_Map() {}
    Spriteset_Map.prototype.createLowerLayer = function() {};
    Spriteset_Map.prototype.update = function() {};
    Spriteset_Map.prototype.updatePosition = function() {};

    const actor = {
        hp: 80, mhp: 100, mp: 20, mmp: 40, def: 10, mdf: 10, atk: 16,
        name() { return "试炼"; },
        level: 1,
        weapons() { return [{ id: 1, traits: [] }]; },
        armors() { return [{ etypeId: 2, name: "木盾", note: "<shieldBlock:75>", iconIndex: 128 }]; },
        gainHp(amount) { this.hp = Math.max(0, this.hp + amount); },
        gainMp(amount) { this.mp = Math.max(0, this.mp + amount); },
        gainExp() {},
        setHp(value) { this.hp = value; },
        setMp(value) { this.mp = value; },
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
        startShake() {},
        startFlash() {},
    };
    global.$gameSelfSwitches = { value() { return false; }, setValue() {} };
    global.$dataItems = [];
    global.$dataMap = { width: 20, height: 15, data: [] };
    global.$gameMessage = {
        _busy: false,
        isBusy() { return this._busy; },
        add() {},
        setFaceImage() {},
        faceName() { return ""; },
        faceIndex() { return 0; },
    };
    global.$gameParty = { leader() { return actor; }, gainGold() {}, gainItem() {} };
    global.$dataArmors = [];
    global.$gameSwitches = {
        _values: {},
        value(id) { return !!this._values[id]; },
        setValue(id, value) { this._values[id] = !!value; },
    };
    global.$gameVariables = {
        _values: {},
        value(id) { return this._values[id] || 0; },
        setValue(id, value) { this._values[id] = value; },
    };

    eval(fs.readFileSync(pluginPath, "utf8"));

    function press(key) {
        Input._onKeyDown({ keyCode: key, location: 0, repeat: false });
    }
    function release(key) {
        Input._onKeyUp({ keyCode: key, location: 0, repeat: false });
    }
    function frame() {
        Graphics.frameCount++;
        $gameMap.update(true);
        $gamePlayer.update(true);
        Scene_Map.prototype.updateScene.call($gamePlayer);
        Input.update();
    }
    function reset(x, y) {
        actor.hp = 80;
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
        $gameMap._arpgDashFrames = 0;
        $gameMap._arpgDashSteps = 0;
        $gameMap._arpgDashCd = 0;
        $gameMap._arpgGuarding = false;
        $gameMap._arpgHitstop = 0;
        $gameMap._arpgHitstopFrozen = false;
        $gameMap._arpgLungeFrames = 0;
        $gamePlayer._arpgTurnCommit = null;
        $gamePlayer._arpgStrideSteer = null;
    }
    function spriteShift() {
        const sprite = Object.create(Sprite_Character.prototype);
        sprite._character = $gamePlayer;
        sprite.x = 0;
        sprite.y = 0;
        sprite.opacity = 255;
        sprite.scale = { x: 1, y: 1 };
        sprite.update();
        return { x: sprite.x, y: sprite.y };
    }

    return { actor, press, release, frame, reset, spriteShift, pluginPath };
}

function nearly(a, b, eps) {
    return Math.abs(a - b) <= (eps == null ? 1e-9 : eps);
}

function tileFramesEstimate() {
    const step = $gamePlayer.distancePerFrame();
    let remain = 1;
    let frames = 0;
    while (remain > 1e-8 && frames < 120) {
        remain = Math.max(0, remain - step);
        frames++;
    }
    return frames;
}

function countStraight(startX) {
    $gamePlayer.locate(startX, 5);
    $gamePlayer.setDirection(6);
    $gamePlayer._moveSpeed = 4;
    ConfigManager.alwaysDash = false;
    const distance = $gamePlayer.distancePerFrame();
    // Same clock as a held direction: input, then one updateMove.
    const before = global.Input.isPressed("right");
    if (!before) {
        // Caller holds right. If not, poke the step directly.
    }
    const frames = [];
    let guard = 0;
    while (guard < 40) {
        const x0 = $gamePlayer._realX;
        const y0 = $gamePlayer._realY;
        global.$gamePlayer.update(true);
        const dx = $gamePlayer._realX - x0;
        const dy = $gamePlayer._realY - y0;
        frames.push(Math.abs(dx) + Math.abs(dy));
        guard++;
        if (!$gamePlayer.isMoving() && ($gamePlayer.x !== startX || frames.length > 1)) break;
    }
    const moving = frames.filter(function(delta) { return delta > 0; });
    return {
        startX,
        frames: frames.length,
        distancePerFrame: distance,
        minDelta: moving.length ? Math.min.apply(null, moving) : 0,
        maxDelta: moving.length ? Math.max.apply(null, moving) : 0,
        lastDelta: frames.length ? frames[frames.length - 1] : 0,
        zeroFrames: frames.filter(function(delta) { return delta === 0; }).length,
    };
}

function releaseAll(engine) {
    [RIGHT, LEFT, DOWN, UP, A, D, SHIFT].forEach(function(key) { engine.release(key); });
}

function sampleTurn(engine, progress, kind) {
    engine.reset(5, 5);
    ConfigManager.alwaysDash = false;
    engine.press(RIGHT);
    for (let i = 0; i < progress; i++) engine.frame();
    const atPress = {
        x: $gamePlayer.x,
        y: $gamePlayer.y,
        realX: $gamePlayer._realX,
        realY: $gamePlayer._realY,
    };
    engine.release(RIGHT);
    const key = kind === "reverse" ? LEFT : DOWN;
    engine.press(key);
    const samples = [];
    let spriteMax = 0;
    let forwardOvershoot = 0;
    let newAt = null;
    for (let i = 0; i < 40; i++) {
        const x0 = $gamePlayer._realX;
        const y0 = $gamePlayer._realY;
        engine.frame();
        const dx = $gamePlayer._realX - x0;
        const dy = $gamePlayer._realY - y0;
        const sprite = engine.spriteShift();
        spriteMax = Math.max(spriteMax, Math.abs(sprite.x), Math.abs(sprite.y));
        forwardOvershoot = Math.max(forwardOvershoot, $gamePlayer._realX - atPress.realX);
        const onNew = kind === "reverse" ? dx < -1e-9 : dy > 1e-9;
        samples.push({
            dx, dy,
            facing: $gamePlayer.direction(),
            realX: $gamePlayer._realX,
            realY: $gamePlayer._realY,
            logicalX: $gamePlayer.x,
            logicalY: $gamePlayer.y,
            moving: $gamePlayer.isMoving(),
        });
        if (onNew) {
            newAt = i;
            break;
        }
    }
    releaseAll(engine);
    // Let the body finish on a tile. A queued step may still be in progress.
    let settle = 0;
    while ($gamePlayer.isMoving() && settle < 80) {
        engine.frame();
        settle++;
    }
    const landed = !$gamePlayer.isMoving() &&
        $gamePlayer._realX === $gamePlayer.x &&
        $gamePlayer._realY === $gamePlayer.y;
    const newFrame = samples[newAt];
    return {
        progress,
        kind,
        framesUntilNew: newAt,
        forwardOvershoot,
        facingWhenNew: newFrame ? newFrame.facing : null,
        newDx: newFrame ? newFrame.dx : null,
        newDy: newFrame ? newFrame.dy : null,
        logicalAtNew: newFrame ? [newFrame.logicalX, newFrame.logicalY] : null,
        realAtNew: newFrame ? [newFrame.realX, newFrame.realY] : null,
        simultaneous: samples.some(function(frame) { return Math.abs(frame.dx) > 1e-9 && Math.abs(frame.dy) > 1e-9; }),
        spriteMax,
        landedOnTile: landed,
        finalTile: [$gamePlayer.x, $gamePlayer.y],
        deltas: samples.map(function(frame) { return Math.abs(frame.dx) + Math.abs(frame.dy); }),
    };
}

function straightReport(engine) {
    engine.reset(5, 5);
    engine.press(RIGHT);
    const from5 = [];
    for (let tile = 0; tile < 3; tile++) {
        const start = $gamePlayer.x;
        const one = countStraight(start);
        from5.push(one.frames);
    }
    releaseAll(engine);
    engine.reset(8, 5);
    engine.press(RIGHT);
    const from8 = countStraight(8);
    releaseAll(engine);
    engine.reset(5, 5);
    return {
        from5FirstThree: from5,
        from8: from8,
    };
}

function collisionReport(engine) {
    engine.reset(5, 5);
    engine.press(RIGHT);
    engine.frame();
    // The step's logical tile is (6, 5). Returning left leaves that tile westward.
    $gameMap._walls.add("6,5,4");
    engine.release(RIGHT);
    engine.press(LEFT);
    engine.frame();
    const blockedReverse = {
        logicalX: $gamePlayer.x,
        realX: $gamePlayer._realX,
        facing: $gamePlayer.direction(),
        stayedForward: $gamePlayer.x === 6 && $gamePlayer._realX > 5,
    };
    releaseAll(engine);

    engine.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    engine.press(RIGHT);
    engine.press(UP);
    engine.frame();
    const corner = {
        dx: $gamePlayer._realX - 5,
        dy: $gamePlayer._realY - 5,
        facing: $gamePlayer.direction(),
        logical: [$gamePlayer.x, $gamePlayer.y],
    };
    releaseAll(engine);

    engine.reset(5, 5);
    engine.press(RIGHT);
    engine.frame();
    $gameMap._arpgDashFrames = 4;
    $gameMap._arpgDashDir = 6;
    $gameMap._arpgDashSteps = 1;
    const logicalBefore = $gamePlayer.x;
    engine.press(LEFT);
    engine.frame();
    const dashIgnored = {
        logicalX: $gamePlayer.x,
        sameTile: $gamePlayer.x === logicalBefore,
        queued: $gameTemp._arpgTurnDirection || 0,
    };
    $gameMap._arpgDashFrames = 0;
    releaseAll(engine);

    engine.reset(5, 5);
    engine.press(DOWN);
    engine.frame();
    const idle = {
        facing: $gamePlayer.direction(),
        dy: $gamePlayer._realY - 5,
        dx: $gamePlayer._realX - 5,
    };
    releaseAll(engine);

    engine.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    engine.press(UP);
    engine.frame();
    const stuck = { facing: $gamePlayer.direction(), moved: $gamePlayer.isMoving() };
    engine.press(RIGHT);
    const x0 = $gamePlayer._realX;
    engine.frame();
    const sideAfterWall = {
        stuckFacing: stuck.facing,
        wasStill: !stuck.moved,
        dx: $gamePlayer._realX - x0,
        dy: $gamePlayer._realY - 5,
        facing: $gamePlayer.direction(),
    };
    releaseAll(engine);
    return { blockedReverse, corner, dashIgnored, idle, sideAfterWall };
}

function commitEvenness(engine) {
    // Twelve frames into a 24-frame tile is past the give-back window, so the
    // rest of the tile is an equal-step commit rather than a short last frame.
    const turn = sampleTurn(engine, 12, "perpendicular");
    const moving = turn.deltas.filter(function(delta) { return delta > 1e-9; });
    // The samples stop on the first new-axis frame, whose delta is a normal
    // sideways step. The commit frames are everything before that.
    const commit = turn.deltas.slice(0, turn.framesUntilNew);
    const minC = commit.length ? Math.min.apply(null, commit) : 0;
    const maxC = commit.length ? Math.max.apply(null, commit) : 0;
    return {
        framesUntilNew: turn.framesUntilNew,
        commitDeltas: commit,
        even: commit.length > 0 && nearly(minC, maxC, 1e-9),
        shortLast: commit.length > 1 && commit[commit.length - 1] < maxC * 0.75,
        newStep: moving.length ? moving[moving.length - 1] : 0,
    };
}

function replayChords(engine) {
    const stepFrames = tileFramesEstimate();
    function position(originX, originY) {
        return [$gamePlayer.x - originX, $gamePlayer.y - originY, $gamePlayer.direction()];
    }
    function resetAt() {
        engine.reset(5, 5);
        return [5, 5];
    }
    const reversals = [];
    for (const pair of [[RIGHT, A], [D, LEFT]]) {
        const origin = resetAt();
        engine.press(pair[0]);
        engine.frame();
        engine.press(pair[1]);
        for (let i = 0; i < stepFrames; i++) engine.frame();
        reversals.push(position(origin[0], origin[1]));
        engine.release(pair[1]);
        for (let i = 0; i < stepFrames; i++) engine.frame();
        reversals.push(position(origin[0], origin[1]));
        releaseAll(engine);
    }
    function tap(key) {
        engine.press(key);
        engine.frame();
        engine.release(key);
        engine.frame();
    }
    function earlyTurn(keepHeld, cancel) {
        const origin = resetAt();
        engine.press(RIGHT);
        engine.frame();
        if (!keepHeld) engine.release(RIGHT);
        tap(DOWN);
        if (cancel) tap(RIGHT);
        for (let i = 0; i < 14; i++) engine.frame();
        engine.release(RIGHT);
        for (let i = 0; i < 30; i++) engine.frame();
        const pose = position(origin[0], origin[1]);
        releaseAll(engine);
        return pose;
    }
    function chord(first, next) {
        resetAt();
        engine.press(first);
        engine.press(next);
        engine.frame();
        const chosen = $gamePlayer.getInputDirection();
        engine.release(next);
        engine.frame();
        const after = $gamePlayer.getInputDirection();
        releaseAll(engine);
        return [chosen, after];
    }
    resetAt();
    engine.press(RIGHT);
    engine.press(DOWN);
    engine.frame();
    engine.press(D);
    engine.frame();
    const extraAlias = $gamePlayer.getInputDirection();
    engine.release(RIGHT);
    engine.frame();
    const survivingAlias = $gamePlayer.getInputDirection();
    engine.release(DOWN);
    engine.frame();
    const aliasPriority = [extraAlias, survivingAlias, $gamePlayer.getInputDirection()];
    releaseAll(engine);

    return {
        stepFrames,
        reversals,
        earlyTurn: earlyTurn(false, false),
        earlyTurnWithHeldKey: earlyTurn(true, false),
        cancelTurn: earlyTurn(false, true),
        cornerPriority: [chord(RIGHT, DOWN), chord(DOWN, RIGHT)],
        aliasPriority,
    };
}

function measure(pluginFile) {
    const engine = makeEngine(pluginFile);
    engine.reset(5, 5);
    const distance = $gamePlayer.distancePerFrame();
    const progress = [];
    for (let i = 1; i <= 23; i++) progress.push(i);
    const turns = [];
    for (const kind of ["reverse", "perpendicular"]) {
        for (const at of progress) {
            turns.push(sampleTurn(engine, at, kind));
        }
    }
    return {
        plugin: engine.pluginPath,
        distancePerFrame: distance,
        framesPerCleanTile: tileFramesEstimate(),
        straight: straightReport(engine),
        turns,
        commit: commitEvenness(engine),
        collision: collisionReport(engine),
        chords: replayChords(engine),
    };
}

function summarize(report) {
    function pick(kind, at) {
        return report.turns.find(function(turn) { return turn.kind === kind && turn.progress === at; });
    }
    const rows = [];
    for (const at of [1, 6, 7, 12, 18, 23]) {
        const reverse = pick("reverse", at);
        const perp = pick("perpendicular", at);
        rows.push({
            pressedAfterFrames: at,
            reverseFrames: reverse.framesUntilNew,
            reverseOvershoot: reverse.forwardOvershoot,
            perpendicularFrames: perp.framesUntilNew,
            perpendicularOvershoot: perp.forwardOvershoot,
        });
    }
    const reverseFrames = report.turns.filter(function(turn) { return turn.kind === "reverse"; })
        .map(function(turn) { return turn.framesUntilNew; });
    const perpFrames = report.turns.filter(function(turn) { return turn.kind === "perpendicular"; })
        .map(function(turn) { return turn.framesUntilNew; });
    const perpOvershoot = report.turns.filter(function(turn) { return turn.kind === "perpendicular"; })
        .map(function(turn) { return turn.forwardOvershoot; });
    return {
        rows,
        reverseFramesMin: Math.min.apply(null, reverseFrames),
        reverseFramesMax: Math.max.apply(null, reverseFrames),
        perpendicularFramesMin: Math.min.apply(null, perpFrames),
        perpendicularFramesMax: Math.max.apply(null, perpFrames),
        perpendicularOvershootMax: Math.max.apply(null, perpOvershoot),
        earlyPerpOvershoot: pick("perpendicular", 1).forwardOvershoot,
        chords: report.chords,
        straight: {
            from5: report.straight.from5FirstThree,
            from8Frames: report.straight.from8.frames,
            from8Last: report.straight.from8.lastDelta,
        },
    };
}

function assertImproved(report) {
    const errors = [];
    function check(ok, message) {
        if (!ok) errors.push(message);
    }
    check(nearly(report.distancePerFrame, 1 / 24, 1e-12), "walk step is no longer 1/24");
    check(report.straight.from5FirstThree.join(",") === "24,24,24", "clean tiles are not 24 frames: " + report.straight.from5FirstThree);
    check(report.straight.from8.frames === 25, "float pause at x=8 changed: " + report.straight.from8.frames);
    check(report.straight.from8.lastDelta < 1e-9, "float pause last step is no longer dust: " + report.straight.from8.lastDelta);
    check(report.straight.from8.lastDelta > 0, "float pause disappeared");
    for (const turn of report.turns) {
        check(turn.framesUntilNew != null, turn.kind + " at " + turn.progress + " never turned");
        check(!turn.simultaneous, turn.kind + " at " + turn.progress + " moved diagonally");
        check(turn.spriteMax === 0, turn.kind + " at " + turn.progress + " offset the sprite by " + turn.spriteMax);
        check(turn.landedOnTile, turn.kind + " at " + turn.progress + " did not land on a tile");
        check(Number.isInteger(turn.finalTile[0]) && Number.isInteger(turn.finalTile[1]), "final tile not integral");
        if (turn.kind === "reverse") {
            check(turn.framesUntilNew === 0, "reverse at " + turn.progress + " waited " + turn.framesUntilNew);
            check(turn.forwardOvershoot <= 1e-9, "reverse at " + turn.progress + " overshot " + turn.forwardOvershoot);
            check(turn.facingWhenNew === 4, "reverse facing " + turn.facingWhenNew);
        } else {
            check(turn.framesUntilNew <= 6, "perpendicular at " + turn.progress + " waited " + turn.framesUntilNew);
            check(turn.facingWhenNew === 2, "perpendicular facing " + turn.facingWhenNew);
            if (turn.progress <= 6) {
                check(turn.forwardOvershoot <= 1e-9, "early perpendicular overshot " + turn.forwardOvershoot + " after " + turn.progress);
            }
        }
    }
    check(report.commit.even && !report.commit.shortLast, "commit steps are uneven " + JSON.stringify(report.commit.commitDeltas));
    check(report.collision.blockedReverse.stayedForward, "reverse walked back through a wall " + JSON.stringify(report.collision.blockedReverse));
    check(report.collision.corner.dx > 0 && nearly(report.collision.corner.dy, 0) && report.collision.corner.facing === 6,
        "corner slide changed " + JSON.stringify(report.collision.corner));
    check(report.collision.dashIgnored.sameTile, "dash retargeted " + JSON.stringify(report.collision.dashIgnored));
    check(report.collision.idle.facing === 2 && report.collision.idle.dy > 0 && nearly(report.collision.idle.dx, 0),
        "idle turn missed " + JSON.stringify(report.collision.idle));
    check(report.collision.sideAfterWall.wasStill && report.collision.sideAfterWall.dx > 0 &&
        nearly(report.collision.sideAfterWall.dy, 0) && report.collision.sideAfterWall.facing === 6,
        "side after wall missed " + JSON.stringify(report.collision.sideAfterWall));
    const chords = report.chords;
    check(JSON.stringify(chords.reversals) === JSON.stringify([[-1, 0, 4], [0, 0, 6], [-1, 0, 4], [0, 0, 6]]),
        "reversals " + JSON.stringify(chords.reversals));
    check(JSON.stringify(chords.earlyTurn) === JSON.stringify([0, 1, 2]), "earlyTurn " + JSON.stringify(chords.earlyTurn));
    check(JSON.stringify(chords.earlyTurnWithHeldKey) === JSON.stringify([0, 1, 2]),
        "earlyTurn held " + JSON.stringify(chords.earlyTurnWithHeldKey));
    check(JSON.stringify(chords.cancelTurn) === JSON.stringify([1, 0, 6]), "cancelTurn " + JSON.stringify(chords.cancelTurn));
    check(JSON.stringify(chords.cornerPriority) === JSON.stringify([[2, 6], [6, 2]]), "corner priority " + JSON.stringify(chords.cornerPriority));
    check(JSON.stringify(chords.aliasPriority) === JSON.stringify([2, 2, 6]), "alias priority " + JSON.stringify(chords.aliasPriority));
    if (errors.length) {
        console.error(errors.join("\n"));
        process.exit(1);
    }
}

const args = process.argv.slice(2);
const expectImproved = args.indexOf("--expect") !== -1 && args[args.indexOf("--expect") + 1] === "improved";
const plugin = args.filter(function(arg, index) {
    return arg !== "--expect" && args[index - 1] !== "--expect";
})[0];

try {
    const report = measure(plugin);
    const summary = summarize(report);
    process.stdout.write(JSON.stringify({ summary, report }, null, 2) + "\n");
    if (expectImproved) assertImproved(report);
} catch (error) {
    console.error(error && error.stack || error);
    process.exit(1);
}
