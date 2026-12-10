/**
 * Engine stub for offline movement and combat input checks. RPG Maker MV is
 * not loaded. ZeldaActionRPG.js is evaluated as shipped. A harness frame still
 * settles a step immediately; tools/measure_corner_heading.js advances real
 * coordinates with distancePerFrame instead.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function makeEngine(pluginFile) {
    const pluginPath = pluginFile || path.join(__dirname, "..", "game", "js", "plugins", "ZeldaActionRPG.js");
    function step(x, y, direction) {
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
    Game_CharacterBase.prototype.distancePerFrame = function() {
        return Math.pow(2, this.realMoveSpeed()) / 256;
    };
    Game_CharacterBase.prototype.realMoveSpeed = function() {
        return (this._moveSpeed == null ? 4 : this._moveSpeed) + (this.isDashing() ? 1 : 0);
    };
    Game_CharacterBase.prototype.refreshBushDepth = function() {};
    Game_CharacterBase.prototype.updateMove = function() {
        const distance = this.distancePerFrame();
        if (this._x < this._realX) this._realX = Math.max(this._realX - distance, this._x);
        if (this._x > this._realX) this._realX = Math.min(this._realX + distance, this._x);
        if (this._y < this._realY) this._realY = Math.max(this._realY - distance, this._y);
        if (this._y > this._realY) this._realY = Math.min(this._realY + distance, this._y);
        if (this._realX === this._x && this._realY === this._y) this.refreshBushDepth();
    };

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    Object.defineProperty(Game_Player.prototype, "x", {
        get() { return this._x; },
        set(v) { this._x = v; },
        configurable: true,
    });
    Object.defineProperty(Game_Player.prototype, "y", {
        get() { return this._y; },
        set(v) { this._y = v; },
        configurable: true,
    });
    Game_Player.prototype.locate = function(x, y) {
        this._x = x;
        this._y = y;
        this._realX = x;
        this._realY = y;
        this._moving = 0;
        if (this._moveSpeed == null) this._moveSpeed = 4;
    };
    Game_Player.prototype.isMoving = function() { return this._moving > 0; };
    Game_Player.prototype.isDirectionFixed = function() { return !!this._directionFix; };
    Game_Player.prototype.setDirectionFix = function(fixed) { this._directionFix = !!fixed; };
    Game_Player.prototype.direction = function() { return this._direction; };
    Game_Player.prototype.setDirection = function(direction) {
        if (!this.isDirectionFixed() && direction) this._direction = direction;
    };
    Game_Player.prototype.isThrough = function() { return false; };
    Game_Player.prototype.isDebugThrough = function() { return false; };
    Game_Player.prototype.canMove = function() { return this._canMove !== false; };
    Game_Player.prototype.isInVehicle = function() { return false; };
    Game_Player.prototype.isTransferring = function() { return false; };
    Game_Player.prototype.getInputDirection = function() { return 0; };
    Game_Player.prototype.isMapPassable = function(x, y, direction) {
        return !$gameMap._walls.has(x + "," + y + "," + direction);
    };
    Game_Player.prototype.canPass = function(x, y, direction) {
        if (!this.isMapPassable(x, y, direction)) return false;
        const nx = $gameMap.roundXWithDirection(x, direction);
        const ny = $gameMap.roundYWithDirection(y, direction);
        return !$gameMap.eventsXyNt(nx, ny).some(function(event) { return event.isNormalPriority(); });
    };
    Game_Player.prototype.moveStraight = function(direction) {
        this.setDirection(direction);
        if (!this.canPass(this.x, this.y, direction)) return;
        this._realX = this.x;
        this._realY = this.y;
        const next = step(this.x, this.y, direction);
        this.x = next[0];
        this.y = next[1];
        this._moving = 1;
    };
    Game_Player.prototype.executeMove = function(direction) { this.moveStraight(direction); };
    Game_Player.prototype.moveByInput = function() {};
    Game_Player.prototype.setMoveSpeed = function(speed) { this._moveSpeed = speed; };
    Game_Player.prototype.moveSpeed = function() { return this._moveSpeed == null ? 4 : this._moveSpeed; };
    Game_Player.prototype.isMoveRouteForcing = function() { return !!this._moveRouteForcing; };
    Game_Player.prototype.isDashButtonPressed = function() { return !!ConfigManager.alwaysDash; };
    Game_Player.prototype.isDashing = function() {
        return this.isMoving() && !this.isInVehicle() && !$gameMap.isDashDisabled() &&
            (this.isDashButtonPressed() || $gameTemp.isDestinationValid());
    };
    // MV's base pace. The plugin replaces this; a normal walk with speed 4 stays 4.
    Game_Player.prototype.realMoveSpeed = function() {
        const speed = this._moveSpeed == null ? 4 : this._moveSpeed;
        return speed + (this.isDashing() ? 1 : 0);
    };
    Game_Player.prototype.triggerButtonAction = function() {
        this._actionCalls = (this._actionCalls || 0) + 1;
        const front = this.findInteractiveEventInFront && this.findInteractiveEventInFront();
        if (front && front.start) front.start();
        return !!front;
    };
    Game_Player.prototype.reserveTransfer = function() {};

    function Game_Event() {}
    Game_Event.prototype.isNormalPriority = function() { return this._priorityType === 1; };
    Game_Event.prototype.isTriggerIn = function(triggers) { return triggers.indexOf(this._trigger) >= 0; };
    Game_Event.prototype.page = function() { return this._page || null; };
    Game_Event.prototype.start = function() { this._started = true; };
    Game_Event.prototype.refresh = function() {};
    Game_Event.prototype.eventId = function() { return this._eventId || 0; };
    Game_Event.prototype.isDirectionFixed = function() { return !!this._directionFix; };
    Game_Event.prototype.setDirectionFix = function(fixed) { this._directionFix = !!fixed; };
    Game_Event.prototype.direction = function() { return this._direction || 2; };
    Game_Event.prototype.setDirection = function(direction) {
        if (!this.isDirectionFixed() && direction) this._direction = direction;
    };
    Game_Event.prototype.setMoveSpeed = function(speed) { this._moveSpeed = speed; };
    Game_Event.prototype.isMovementSucceeded = function() { return !!this._movementSuccess; };
    Game_Event.prototype.isMoving = function() {
        if (this._moving > 0) return true;
        if (typeof this._realX !== "number" || typeof this._realY !== "number") return false;
        return this._realX !== this.x || this._realY !== this.y;
    };
    Game_Event.prototype.isMapPassable = function(x, y, direction) {
        return !$gameMap._walls.has(x + "," + y + "," + direction);
    };
    Game_Event.prototype.canPass = function(x, y, direction) {
        if (!this.isMapPassable(x, y, direction)) return false;
        const nx = $gameMap.roundXWithDirection(x, direction);
        const ny = $gameMap.roundYWithDirection(y, direction);
        return !$gameMap.eventsXyNt(nx, ny).some(function(event) {
            return event !== this && event.isNormalPriority();
        }, this);
    };
    Game_Event.prototype.moveStraight = function(direction) {
        this.setDirection(direction);
        this._movementSuccess = this.canPass(this.x, this.y, direction);
        if (!this._movementSuccess) return;
        this._realX = this.x;
        this._realY = this.y;
        const next = step(this.x, this.y, direction);
        this.x = next[0];
        this.y = next[1];
        this._moving = 1;
    };
    Game_Event.prototype.updateSelfMovement = function() {};

    function Game_Map() {}
    Game_Map.prototype.setup = function(mapId) {
        this._mapId = mapId;
        this._events = [];
        this._walls = new Set();
    };
    Game_Map.prototype.update = function() {
        trace.order.push("events");
        this.events().forEach(function(event) {
            if (event.isArpgEnemy && event.isArpgEnemy()) event.updateSelfMovement();
        });
    };
    Game_Map.prototype.isEventRunning = function() { return !!this._eventRunning; };
    Game_Map.prototype.mapId = function() { return this._mapId || 0; };
    Game_Map.prototype.events = function() { return this._events; };
    Game_Map.prototype.eventsXy = function(x, y) {
        return this.events().filter(function(event) { return event && !event._erased && event.x === x && event.y === y; });
    };
    Game_Map.prototype.eventsXyNt = function(x, y) { return this.eventsXy(x, y); };
    Game_Map.prototype.roundXWithDirection = function(x, direction) { return step(x, 0, direction)[0]; };
    Game_Map.prototype.roundYWithDirection = function(y, direction) { return step(0, y, direction)[1]; };
    Game_Map.prototype.isCounter = function() { return false; };
    Game_Map.prototype.deltaX = function(x1, x2) { return x1 - x2; };
    Game_Map.prototype.deltaY = function(y1, y2) { return y1 - y2; };
    Game_Map.prototype.isDashDisabled = function() { return false; };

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

    const trace = { order: [], slashes: [], spins: [] };
    const shakes = [];
    global.Input = Input;
    global.TouchInput = TouchInput;
    global.Game_Temp = Game_Temp;
    global.Game_CharacterBase = Game_CharacterBase;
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
    global.$gameScreen = {
        startTint() {},
        startShake(power, speed, duration) { shakes.push({ power, speed, duration }); },
        startFlash() {},
    };
    global.$gameSelfSwitches = { value() { return false; }, setValue() {} };
    global.$dataItems = [];
    global.$gameMessage = {
        _busy: false,
        isBusy() { return this._busy; },
        add() {},
        setFaceImage() {},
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

    const defense = Game_Player.prototype.updateHeroDefenseInput;
    Game_Player.prototype.updateHeroDefenseInput = function() {
        trace.order.push("defense");
        return defense.apply(this, arguments);
    };
    const slash = Game_Map.prototype.performHeroSwordAttack;
    Game_Map.prototype.performHeroSwordAttack = function() {
        trace.slashes.push({
            dir: $gamePlayer.direction(),
            dashing: this._arpgDashFrames > 0,
            queued: $gameTemp._arpgQueuedSword,
        });
        return slash.apply(this, arguments);
    };
    const spin = Game_Map.prototype.performHeroSpinAttack;
    Game_Map.prototype.performHeroSpinAttack = function() {
        trace.spins.push({ dir: $gamePlayer.direction(), dashing: this._arpgDashFrames > 0 });
        return spin.apply(this, arguments);
    };
    const hurt = Game_Map.prototype.hurtHeroByEnemy;
    Game_Map.prototype.hurtHeroByEnemy = function(event) {
        trace.order.push("hurt");
        trace.hurt = {
            guarding: !!this._arpgGuarding,
            invincible: this._arpgInvincible || 0,
            dashing: this._arpgDashFrames > 0,
            hp: actor.hp,
        };
        return hurt.apply(this, arguments);
    };

    function press(key, extra) {
        Input._onKeyDown(Object.assign({ keyCode: key, location: 0, repeat: false }, extra));
    }
    function release(key, extra) {
        Input._onKeyUp(Object.assign({ keyCode: key, location: 0, repeat: false }, extra));
    }
    function tap(key, extra) {
        press(key, extra);
        frame();
        release(key, extra);
    }
    function frame() {
        Graphics.frameCount++;
        $gameMap.update(true);
        $gamePlayer.moveByInput();
        Scene_Map.prototype.updateScene.call({});
        if ($gamePlayer._moving > 0) {
            $gamePlayer._moving -= 1;
            if ($gamePlayer._moving === 0) {
                $gamePlayer._realX = $gamePlayer.x;
                $gamePlayer._realY = $gamePlayer.y;
            }
        }
        Input.update();
    }
    function reset() {
        actor.hp = 80;
        $gameMessage._busy = false;
        $gameMap._eventRunning = false;
        Input.clear();
        TouchInput.clear();
        $gameMap.setup(2);
        $gamePlayer.locate(5, 5);
        $gamePlayer._canMove = true;
        $gamePlayer._actionCalls = 0;
        $gamePlayer.setDirectionFix(false);
        $gamePlayer.setDirection(6);
        $gamePlayer._moveSpeed = 4;
        Scene_Map.prototype.start.call({});
        trace.order = [];
        trace.slashes = [];
        trace.spins = [];
        trace.hurt = null;
        shakes.length = 0;
    }
    function wall(direction) {
        $gameMap._walls.add($gamePlayer.x + "," + $gamePlayer.y + "," + direction);
    }
    function spawnEnemy(x, y) {
        const enemy = Object.create(Game_Event.prototype);
        enemy.x = x;
        enemy.y = y;
        enemy._realX = x;
        enemy._realY = y;
        enemy._moving = 0;
        enemy._eventId = $gameMap._events.length + 1;
        enemy._erased = false;
        enemy._priorityType = 0;
        enemy.setDirection(2);
        enemy._arpg = {
            atk: 20, def: 8, hp: 400, mhp: 400, attackCd: 0, hurtFlash: 0,
            slowTimer: 0, stunTimer: 0, dead: false, isDummy: false, burnTimer: 0,
            burnTick: 0, isBoss: false, moveCd: 30, db: { traits: [] },
        };
        $gameMap._events.push(enemy);
        return enemy;
    }
    function enemyHere() {
        return spawnEnemy($gamePlayer.x, $gamePlayer.y);
    }
    function interactable(x, y) {
        const event = Object.create(Game_Event.prototype);
        event.x = x;
        event.y = y;
        event._erased = false;
        event._priorityType = 1;
        event._trigger = 0;
        event._started = false;
        event._page = { list: [{ code: 101 }, { code: 401 }] };
        $gameMap._events.push(event);
        return event;
    }
    function pose() {
        return [$gamePlayer.x, $gamePlayer.y, $gamePlayer.direction()];
    }

    return {
        actor, trace, shakes, press, release, tap, frame, reset, wall,
        enemyHere, spawnEnemy, interactable, pose, pluginPath,
    };
}

function run() {
    const engine = makeEngine();
    const { actor, trace, press, release, tap, frame, reset, wall, enemyHere, interactable, pose } = engine;
    const right = 39, left = 37, down = 40, up = 38, shift = 16, sword = 74, guard = 76, ok = 32;
    const result = {};

    reset();
    press(right);
    press(down);
    result.latestDirection = [$gamePlayer.getInputDirection()];
    release(down);
    result.latestDirection.push($gamePlayer.getInputDirection());
    press(down);
    press(68); // D is another Right and must not steal priority from Down.
    result.aliasKeepsLatest = $gamePlayer.getInputDirection();
    release(right);
    result.aliasSurvivesArrowRelease = $gamePlayer.getInputDirection();
    release(down);
    result.aliasBecomesRight = $gamePlayer.getInputDirection();
    release(68);

    reset();
    press(right);
    press(65); // A reverses to Left.
    result.reverseBeatsEarlier = $gamePlayer.getInputDirection();
    release(65);
    result.earlierReturns = $gamePlayer.getInputDirection();

    reset();
    wall(8);
    press(right);
    press(up);
    frame();
    result.cornerSlide = pose();
    $gameMap._walls.delete("6,5,8");
    frame();
    result.cornerOpens = pose();
    release(right);
    release(up);

    reset();
    wall(4);
    press(right);
    press(left);
    frame();
    result.oppositeDoesNotReverse = pose();
    release(right);
    release(left);

    reset();
    wall(8);
    const blocker = Object.create(Game_Event.prototype);
    blocker.x = 5;
    blocker.y = 4;
    blocker._erased = false;
    blocker._priorityType = 1;
    $gameMap._events.push(blocker);
    press(right);
    press(up);
    frame();
    result.eventPreventsSlide = pose();
    release(right);
    release(up);

    reset();
    const solid = Object.create(Game_Event.prototype);
    solid.x = 5;
    solid.y = 4;
    solid._erased = false;
    solid._priorityType = 1;
    $gameMap._events.push(solid);
    press(right);
    press(up);
    frame();
    result.passableEventDoesNotSlide = pose();
    release(right);
    release(up);

    reset();
    wall(8);
    press(left);
    press(right);
    press(up);
    frame();
    result.newestLateral = pose();
    release(left);
    release(right);
    release(up);

    reset();
    $gameMap._arpgDashCd = 7;
    tap(shift);
    result.bufferAtLastWindow = {
        queued: $gameTemp._arpgQueuedDash,
        cooling: $gameMap._arpgDashCd,
        dashing: $gameMap._arpgDashFrames > 0,
    };
    for (let i = 0; i < 8 && !$gameMap._arpgDashFrames; i++) frame();
    result.bufferedDashFires = { dir: $gameMap._arpgDashDir, dashing: $gameMap._arpgDashFrames > 0, pose: pose() };

    reset();
    $gameMap._arpgDashCd = 8;
    tap(shift);
    const queuedTooEarly = $gameTemp._arpgQueuedDash;
    for (let i = 0; i < 10; i++) frame();
    result.bufferOneFrameEarly = { queued: queuedTooEarly, dashed: $gameMap._arpgDashFrames > 0 || $gameMap._arpgDashCd > 20 };

    reset();
    press(shift);
    frame();
    $gameMap._arpgDashFrames = 0;
    $gameMap._arpgDashSteps = 0;
    $gamePlayer._moving = 0;
    $gameMap._arpgDashCd = 6;
    $gameTemp._arpgShiftDown = true;
    frame();
    result.heldShiftDoesNotRetrigger = $gameTemp._arpgQueuedDash || 0;
    release(shift);

    reset();
    press(shift);
    release(shift);
    frame();
    result.quickShiftBeforeFrame = { dir: $gameMap._arpgDashDir, pose: pose(), dashing: $gameMap._arpgDashFrames > 0 };

    reset();
    $gameMap._arpgDashCd = 7;
    tap(shift);
    $gameTemp.setDestination(8, 7);
    result.clickClearsQueuedDash = $gameTemp._arpgQueuedDash || 0;

    reset();
    $gameMap._arpgDashCd = 7;
    tap(shift);
    $gameTemp._arpgPointerX = 7;
    $gameTemp._arpgPointerY = 5;
    TouchInput._mousePressed = true;
    TouchInput._triggered = false;
    $gameTemp.setDestination(7, 5);
    result.repeatedClickKeepsQueue = $gameTemp._arpgQueuedDash || 0;
    TouchInput.clear();

    reset();
    $gameTemp.setDestination(5, 8);
    press(down);
    press(shift);
    frame();
    result.shiftOverridesClick = {
        destination: $gameTemp.isDestinationValid(),
        dir: $gameMap._arpgDashDir,
        pose: pose(),
    };
    release(down);
    release(shift);

    reset();
    $gameMap._arpgDashCd = 7;
    tap(shift);
    Input.clear();
    for (let i = 0; i < 8; i++) frame();
    result.focusClearsDash = { queued: $gameTemp._arpgQueuedDash || 0, dashed: $gameMap._arpgDashFrames > 0 };

    reset();
    press(shift, { location: 1 });
    frame();
    const firstDash = $gameMap._arpgDashDir;
    press(shift, { location: 2 });
    release(shift, { location: 2 });
    frame();
    result.secondShiftDoesNotQueue = {
        first: firstDash,
        queued: $gameTemp._arpgQueuedDash || 0,
        stillHeld: Input.isPressed("shift"),
    };
    release(shift, { location: 1 });

    reset();
    wall(8);
    press(right);
    press(up);
    press(shift);
    frame();
    result.cornerDodge = { dir: $gameMap._arpgDashDir, pose: pose(), cooling: $gameMap._arpgDashCd > 0 };
    release(right);
    release(up);
    release(shift);

    reset();
    wall(8);
    press(up);
    press(shift);
    frame();
    result.blockedDodgeDoesNotSlide = {
        dir: $gameMap._arpgDashDir,
        dashing: $gameMap._arpgDashFrames > 0,
        pose: pose(),
    };
    release(up);
    release(shift);

    reset();
    press(guard);
    frame();
    const guarding = { on: $gameMap._arpgGuarding, fixed: $gamePlayer.isDirectionFixed(), dir: $gamePlayer.direction() };
    release(guard);
    press(down);
    frame();
    result.guardReleaseTurnsImmediately = {
        before: guarding,
        after: { on: $gameMap._arpgGuarding, fixed: $gamePlayer.isDirectionFixed(), pose: pose() },
    };
    release(down);

    function advanceToEnemyStrike(foe) {
        for (let i = 0; i < 30 && foe._arpg.meleeWindup !== 1; i++) {
            frame();
        }
        trace.order = [];
        trace.hurt = null;
    }

    reset();
    const foe = enemyHere();
    advanceToEnemyStrike(foe);
    frame();
    result.unguardedHit = { hp: actor.hp, stun: foe._arpg.stunTimer, order: trace.order.slice() };

    reset();
    const guardedFoe = enemyHere();
    advanceToEnemyStrike(guardedFoe);
    press(guard);
    frame();
    result.sameFrameGuard = {
        hp: actor.hp,
        stun: guardedFoe._arpg.stunTimer,
        order: trace.order.slice(),
        hurt: trace.hurt,
    };
    release(guard);

    reset();
    const dodgedFoe = enemyHere();
    advanceToEnemyStrike(dodgedFoe);
    $gamePlayer._moving = 1;
    press(right);
    press(shift);
    frame();
    result.sameFrameDodge = {
        hp: actor.hp,
        stun: dodgedFoe._arpg.stunTimer,
        order: trace.order.slice(),
        hurt: trace.hurt,
        dir: $gameMap._arpgDashDir,
    };
    release(right);
    release(shift);

    reset();
    tap(sword);
    result.tapSlash = { slashes: trace.slashes.map(hit => hit.dir), spins: trace.spins.length };

    reset();
    press(sword);
    for (let i = 0; i < 25; i++) frame();
    const shortCharge = $gameMap._arpgChargeFrames;
    release(sword);
    frame();
    result.shortHoldDoesNotSpin = { charge: shortCharge, spins: trace.spins.length, slashes: trace.slashes.length };

    reset();
    press(sword);
    for (let i = 0; i < 26; i++) frame();
    const longCharge = $gameMap._arpgChargeFrames;
    release(sword);
    frame();
    result.longHoldSpins = { charge: longCharge, spins: trace.spins.length, slashes: trace.slashes.length };

    reset();
    tap(sword);
    $gameMap._arpgSwordCd = 7;
    tap(sword);
    result.swordBufferAccepted = {
        queued: $gameTemp._arpgQueuedSword,
        cooling: $gameMap._arpgSwordCd,
        slashes: trace.slashes.length,
    };
    for (let i = 0; i < 8 && trace.slashes.length < 2; i++) frame();
    result.swordBufferFires = trace.slashes.length;

    reset();
    tap(sword);
    $gameMap._arpgSwordCd = 8;
    tap(sword);
    const earlyQueue = $gameTemp._arpgQueuedSword;
    for (let i = 0; i < 10; i++) frame();
    result.swordBufferRejected = { queued: earlyQueue, slashes: trace.slashes.length };

    reset();
    press(right);
    press(shift);
    frame();
    release(shift);
    press(down);
    press(sword);
    frame();
    const duringDash = { queued: $gameTemp._arpgQueuedSword, slashes: trace.slashes.length, dashing: $gameMap._arpgDashFrames > 0 };
    release(right);
    release(down);
    release(sword);
    for (let i = 0; i < 8 && !trace.slashes.length; i++) frame();
    result.slashAfterDodgeTurn = { duringDash, slash: trace.slashes[0] || null };

    reset();
    $gameMap._arpgDashFrames = 2;
    $gameMap._arpgDashSteps = 1;
    $gameMap._arpgHitstop = 2;
    $gameTemp._arpgQueuedSword = "spin";
    tap(sword);
    result.spinSurvivesExtraTap = $gameTemp._arpgQueuedSword;

    reset();
    $gameMap._arpgDashCd = 7;
    tap(shift);
    $gamePlayer._canMove = false;
    frame();
    result.cannotMoveClearsDash = $gameTemp._arpgQueuedDash || 0;

    reset();
    tap(sword);
    $gameMap._arpgSwordCd = 7;
    press(sword);
    frame();
    Input.clear();
    for (let i = 0; i < 8; i++) frame();
    result.focusClearsSword = { queued: $gameTemp._arpgQueuedSword, slashes: trace.slashes.length };

    reset();
    interactable(6, 5);
    press(ok);
    const acted = $gamePlayer.triggerButtonAction();
    frame();
    result.spaceInteracts = {
        acted,
        started: $gameMap.eventsXy(6, 5)[0]._started,
        queued: $gameTemp._arpgQueuedSword,
        slashes: trace.slashes.length,
    };
    release(ok);

    reset();
    interactable(6, 5);
    press(right);
    press(shift);
    frame();
    release(shift);
    press(ok);
    const dashActed = $gamePlayer.triggerButtonAction();
    frame();
    result.spaceDuringDashStillInteracts = {
        acted: dashActed,
        queued: $gameTemp._arpgQueuedSword,
        slashes: trace.slashes.length,
        started: $gameMap.eventsXy(6, 5)[0]._started,
    };
    release(right);
    release(ok);

    reset();
    $gameMessage._busy = true;
    press(sword);
    frame();
    result.dialogueBlocksSword = { queued: $gameTemp._arpgQueuedSword, slashes: trace.slashes.length };
    release(sword);

    return result;
}

if (require.main === module) {
    try {
        process.stdout.write(JSON.stringify(run()));
    } catch (error) {
        console.error(error && error.stack || error);
        process.exit(1);
    }
}

module.exports = { makeEngine, run };
