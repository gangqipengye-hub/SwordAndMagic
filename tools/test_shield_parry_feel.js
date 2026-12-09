/**
 * Offline test suite for instant guard facing, block/parry hitstop/shake/kick,
 * shield sprite sync + thicken, and hero hurt recoil.
 *
 * Usage: node tools/test_shield_parry_feel.js [path-to-ZeldaActionRPG.js]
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
const SHIFT = 16;

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function nearly(a, b, eps) {
    return Math.abs(a - b) <= (eps == null ? 1e-9 : eps);
}

function createMockContext() {
    const strokes = [];
    const ctx = {
        lineWidth: 1,
        strokeStyle: "#000",
        fillStyle: "#000",
        lineCap: "butt",
        _strokes: strokes,
        clearRect() {},
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        beginPath() {},
        closePath() {},
        arc() {},
        moveTo() {},
        lineTo() {},
        fillRect() {},
        strokeRect() {},
        fill() {},
        stroke() {
            strokes.push({ lineWidth: this.lineWidth, strokeStyle: this.strokeStyle });
        },
        createRadialGradient() {
            return { addColorStop() {} };
        },
    };
    return ctx;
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

    function Bitmap(w, h) {
        this.width = w || 0;
        this.height = h || 0;
        this.context = createMockContext();
    }
    Bitmap.prototype.clear = function() { this.context._strokes.length = 0; };
    Bitmap.prototype._setDirty = function() {};
    Bitmap.prototype.drawText = function() {};
    Bitmap.prototype.isReady = function() { return true; };

    function Sprite(bitmap) {
        this.bitmap = bitmap || null;
        this.x = 0;
        this.y = 0;
        this.anchor = { x: 0, y: 0 };
        this.scale = { x: 1, y: 1 };
        this.rotation = 0;
        this.opacity = 255;
        this.visible = true;
        this.children = [];
    }
    Sprite.prototype.addChild = function(c) { this.children.push(c); };
    Sprite.prototype.removeChild = function(c) {
        const idx = this.children.indexOf(c);
        if (idx >= 0) this.children.splice(idx, 1);
    };
    Sprite.prototype.destroy = function() {};
    Sprite.prototype.setFrame = function() {};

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
        this._displayX = 0;
        this._displayY = 0;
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
    Game_Map.prototype.adjustX = function(x) { return x - (this._displayX || 0); };
    Game_Map.prototype.adjustY = function(y) { return y - (this._displayY || 0); };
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

    function Spriteset_Map() {
        this._tilemap = new Sprite();
    }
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
    global.Bitmap = Bitmap;
    global.Sprite = Sprite;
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

    const spriteset = new Spriteset_Map();
    spriteset.createLowerLayer();

    function press(code) { Input._onKeyDown({ keyCode: code, location: 0, repeat: false }); }
    function release(code) { Input._onKeyUp({ keyCode: code, location: 0, repeat: false }); }
    function tick() {
        Graphics.frameCount++;
        $gameMap.update(true);
        $gamePlayer.update(true);
        Scene_Map.prototype.updateScene.call({});
        Input.update();
    }
    function updateShieldOverlay() {
        spriteset._arpgShieldSprite.bitmap.context._strokes.length = 0;
        spriteset.updateArpgOverlayLayer();
        return spriteset._arpgShieldSprite;
    }
    function reset(x, y) {
        actor.hp = 60;
        actor.armors = () => [{ etypeId: 2, name: "木盾", note: "<shieldBlock:75>", iconIndex: 128 }];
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
            atk: o.atk || 15, def: 4, mdf: 4, mat: 10, agi: 10,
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
    return { press, release, tick, reset, spawnEnemy, spriteOf, updateShieldOverlay, spriteset, trace, actor };
}

function testMidWalkReverseGuardAndParry(h) {
    // 1. Mid-stride walking RIGHT, press LEFT + L -> immediately turns LEFT (4) and parries enemy on the LEFT
    h.reset(5, 5);
    const enemyLeft = h.spawnEnemy(4, 5, { atk: 20 });
    h.press(RIGHT);
    for (let i = 0; i < 4; i++) h.tick();
    assert($gamePlayer.isMoving() && $gamePlayer.direction() === 6, "player should be mid-stride moving RIGHT");
    h.release(RIGHT);

    h.press(LEFT);
    h.press(GUARD_L);
    h.tick();
    assert($gamePlayer.direction() === 4, `expected immediate facing 4 mid-stride on L, got ${$gamePlayer.direction()}`);
    assert($gameMap._arpgGuarding && $gamePlayer.isDirectionFixed(), "guard should be raised and direction fixed");

    const hpBefore = h.actor.hp;
    $gameMap.hurtHeroByEnemy(enemyLeft);
    assert(h.actor.hp === hpBefore, "parry after mid-walk reverse guard should take 0 damage");
    assert($gameMap._arpgHitstop === 5, `expected parry hitstop 5, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 9 && $gameMap._arpgShakeMag === 5, "parry shake mismatch");
    assert(enemyLeft._arpg.stunTimer === 50, "enemy should be stunned 50 frames on parry");
    assert(enemyLeft._arpg.recoil === 7, "enemy should get recoil 7 on parry");

    h.release(LEFT);
    h.release(GUARD_L);

    // 2. Wall-adjacent mid-stride guard: UP is walled on (5,5) and (6,5); pressing UP + L must face 8 (NOT walkAlongWall slide 6)
    h.reset(5, 5);
    $gameMap._walls.add("5,5,8");
    $gameMap._walls.add("6,5,8");
    h.press(RIGHT);
    for (let i = 0; i < 4; i++) h.tick();
    h.press(UP);
    h.press(GUARD_L);
    h.tick();
    assert($gamePlayer.direction() === 8, `wall-adjacent guard must face threat 8, got ${$gamePlayer.direction()}`);
    h.release(RIGHT);
    h.release(UP);
    h.release(GUARD_L);

    // 3. Re-raising held guard on the frame a dash finishes must face the held direction (Scene_Map.updateScene)
    h.reset(5, 5);
    h.press(RIGHT);
    h.press(SHIFT);
    h.tick();
    h.release(RIGHT);
    h.release(SHIFT);
    assert($gameMap._arpgDashFrames > 0, "dash should be active");
    h.press(LEFT);
    h.press(GUARD_L);
    for (let i = 0; i < 40 && $gameMap._arpgDashFrames > 0; i++) h.tick();
    assert($gameMap._arpgDashFrames === 0, "dash should finish");
    assert($gameMap._arpgGuarding, "held L should raise guard once dash settles");
    assert($gamePlayer.direction() === 4, `guard re-raised after dash should face held LEFT(4), got ${$gamePlayer.direction()}`);
    h.release(LEFT);
    h.release(GUARD_L);
}

function testNormalBlockFeel(h) {
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    const enemy = h.spawnEnemy(6, 5, { atk: 20 });
    h.press(GUARD_L);
    for (let i = 0; i < 15; i++) h.tick();
    assert($gameMap._arpgGuardFrames > 12, "guard should be past parry window");

    const baseShield = h.updateShieldOverlay();
    const baseShieldX = baseShield.x;
    const baseMainStroke = baseShield.bitmap.context._strokes[0];
    assert(baseMainStroke.lineWidth === 5, `expected normal guard lineWidth 5, got ${baseMainStroke.lineWidth}`);

    const hpBefore = h.actor.hp;
    // Expected damage formula: Math.max(4, Math.round((20 * 2.2 - 10 * 1.1) * factor)) -> factor in [0.9, 1.1] -> [30, 36]
    // Then Math.max(1, Math.round(dmg * (1 - 0.75))) -> [8, 9]
    $gameMap.hurtHeroByEnemy(enemy);
    const dmgTaken = hpBefore - h.actor.hp;
    assert(dmgTaken >= 7 && dmgTaken <= 10, `expected 75%-blocked damage in [7,10], got ${dmgTaken}`);
    assert($gameMap._arpgHitstop === 2, `expected block hitstop 2, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 5 && $gameMap._arpgShakeMag === 2, "expected block shake (5, 2)");
    assert($gameMap._arpgShieldKick === 5, `expected shieldKick 5, got ${$gameMap._arpgShieldKick}`);

    const spHit = h.spriteOf($gamePlayer);
    assert(spHit.x === 7 && spHit.y === 0, `expected player shield kick offset (7,0), got (${spHit.x},${spHit.y})`);
    const kickShield = h.updateShieldOverlay();
    const kickStroke = kickShield.bitmap.context._strokes[0];
    assert(kickShield.x === baseShieldX + 7, `expected shield sprite shifted +7 to ${baseShieldX + 7}, got ${kickShield.x}`);
    assert(kickStroke.lineWidth === 7, `expected thickened normal block lineWidth 7 (5+2), got ${kickStroke.lineWidth}`);

    // Hitstop freezes for 2 frames and holds kick
    const mu = h.trace.mapUpdates, pu = h.trace.playerUpdates;
    for (let i = 0; i < 2; i++) {
        h.tick();
        assert($gameMap._arpgShieldKick === 5, `shieldKick should hold during hitstop frame ${i}`);
        assert(h.spriteOf($gamePlayer).x === 7, "player kick offset should hold during hitstop");
    }
    assert(h.trace.mapUpdates === mu && h.trace.playerUpdates === pu, "hitstop should freeze map and player");

    // Post-hitstop decay back to 0
    for (let i = 0; i < 6; i++) h.tick();
    assert($gameMap._arpgShieldKick === 0, "shieldKick should decay to 0");
    const spAfter = h.spriteOf($gamePlayer);
    assert(spAfter.x === 0 && spAfter.y === 0, "player sprite should return to (0,0)");
    h.release(GUARD_L);
}

function testMeleeAndProjectileParry(h) {
    // 1. Melee parry
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    const enemy = h.spawnEnemy(6, 5, { atk: 20 });
    h.press(GUARD_L);
    h.tick();
    assert($gameMap._arpgGuardFrames <= 12, "must be inside parry window");

    const baseShieldX = h.updateShieldOverlay().x;
    const baseStroke = h.spriteset._arpgShieldSprite.bitmap.context._strokes[0];
    assert(baseStroke.lineWidth === 7, `expected parry guard lineWidth 7, got ${baseStroke.lineWidth}`);

    const hpBefore = h.actor.hp;
    $gameMap.hurtHeroByEnemy(enemy);
    assert(h.actor.hp === hpBefore, "melee parry must deal 0 damage");
    assert($gameMap._arpgHitstop === 5, `expected melee parry hitstop 5, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 9 && $gameMap._arpgShakeMag === 5, "expected melee parry shake (9,5)");
    assert($gameMap._arpgShieldKick === 5, "expected melee parry shieldKick 5");
    assert(enemy._arpg.stunTimer === 50, `expected enemy stunTimer 50, got ${enemy._arpg.stunTimer}`);
    assert(enemy._arpg.recoil === 7 && enemy._arpg.recoilX === 1, "expected enemy recoil 7 along +X");

    const spEnemy = h.spriteOf(enemy);
    assert(spEnemy.x === 20, `expected parried enemy sprite recoil 20px, got ${spEnemy.x}`);
    const spHero = h.spriteOf($gamePlayer);
    assert(spHero.x === 7 && spHero.y === 0, `expected parry hero shield push (7,0), got (${spHero.x},${spHero.y})`);
    const parryShield = h.updateShieldOverlay();
    assert(parryShield.x === baseShieldX + 7, `expected parry shield push +7 to ${baseShieldX + 7}, got ${parryShield.x}`);
    assert(parryShield.bitmap.context._strokes[0].lineWidth === 9, "expected parry kick lineWidth 9 (7+2)");

    const mu = h.trace.mapUpdates, pu = h.trace.playerUpdates;
    for (let i = 0; i < 5; i++) {
        h.tick();
        assert(h.spriteOf($gamePlayer).x === 7, `parry hero kick should hold 7px on hitstop frame ${i}`);
    }
    assert(h.trace.mapUpdates === mu && h.trace.playerUpdates === pu, "5-frame parry hitstop must freeze map & player");
    h.release(GUARD_L);

    // 2. Projectile parry
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    h.press(GUARD_L);
    h.tick();
    const proj = { x: 5.5, y: 5, vx: -0.14, vy: 0, power: 14, fromHero: false, kind: "orb", color: "#fff", life: 30 };
    const hpProjBefore = h.actor.hp;
    const reflected = $gameMap.tryReflectOrBlockProjectile(proj);
    assert(reflected === true, "expected projectile parry to return true");
    assert(proj.fromHero === true && proj.kind === "reflected", "projectile should become reflected");
    assert(nearly(proj.vx, 0.14 * 1.6), `expected reversed vx, got ${proj.vx}`);
    assert(h.actor.hp === hpProjBefore, "projectile parry must deal 0 damage");
    assert($gameMap._arpgHitstop === 5, `expected proj parry hitstop 5, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 9 && $gameMap._arpgShakeMag === 5, "expected proj parry shake (9,5)");
    assert($gameMap._arpgShieldKick === 5, "expected proj parry shieldKick 5");
    assert(h.spriteOf($gamePlayer).x === 7, "expected forward shield kick on projectile parry");
    h.release(GUARD_L);

    // 2b. Normal projectile block (>12 guard frames, non-mirror shield) -> IMPACT_BLOCK + shieldKick
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    h.press(GUARD_L);
    for (let i = 0; i < 15; i++) h.tick();
    const projBlock = { x: 5.5, y: 5, vx: -0.14, vy: 0, power: 14, fromHero: false, kind: "orb", color: "#fff", life: 30 };
    const hpProjBlockBefore = h.actor.hp;
    const reflectedBlock = $gameMap.tryReflectOrBlockProjectile(projBlock);
    assert(reflectedBlock === false, "normal projectile block should return false");
    assert(h.actor.hp < hpProjBlockBefore, "normal projectile block should deal reduced damage");
    assert($gameMap._arpgHitstop === 2 && $gameMap._arpgShakeFrames === 5 && $gameMap._arpgShakeMag === 2,
        "normal projectile block should apply IMPACT_BLOCK");
    assert($gameMap._arpgShieldKick === 5 && h.spriteOf($gamePlayer).x === 7,
        "normal projectile block should apply shield kick");
    h.release(GUARD_L);

    // 2c. Boss blast guard block -> IMPACT_BLOCK + shieldKick
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    const boss = h.spawnEnemy(6, 5, { atk: 20, isBoss: true });
    h.press(GUARD_L);
    for (let i = 0; i < 15; i++) h.tick();
    $gameMap.hurtHeroByBossBlast(boss);
    assert($gameMap._arpgHitstop === 2 && $gameMap._arpgShakeFrames === 5 && $gameMap._arpgShakeMag === 2,
        "boss blast block should apply IMPACT_BLOCK");
    assert($gameMap._arpgShieldKick === 5 && h.spriteOf($gamePlayer).x === 7,
        "boss blast block should apply shield kick");
    h.release(GUARD_L);

    // 3. Fallback when dx === 0 && dy === 0 -> opposite of facing
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    $gameMap.applyHeroShieldKick(0, 0);
    assert($gameMap._arpgShieldKick === 5 && $gameMap._arpgShieldKickX === -1 && $gameMap._arpgShieldKickY === 0,
        "applyHeroShieldKick(0,0) should fall back to opposite of facing");

    // 4. applyArpgStrikeImpact with IMPACT_BLOCK must NOT overwrite active sword _arpgLungeFrames
    h.reset(5, 5);
    $gameMap._arpgLungeFrames = 3;
    $gameMap._arpgLungeScale = 1.45;
    $gameMap.applyArpgStrikeImpact({ hitstop: 2, shakeFrames: 5, shakeMag: 2 });
    assert($gameMap._arpgLungeFrames === 3 && nearly($gameMap._arpgLungeScale, 1.45),
        "block impact must not overwrite active sword lunge");
}

function testUnblockedHeroHurt(h) {
    // 1. Unblocked melee hurt from enemy on RIGHT (6,5) -> hero recoils LEFT (-10px)
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    const enemy = h.spawnEnemy(6, 5, { atk: 18 });
    const hpBefore = h.actor.hp;
    $gameMap.hurtHeroByEnemy(enemy);
    assert(h.actor.hp < hpBefore, "unblocked hit must reduce HP");
    assert($gameMap._arpgInvincible === 45, `expected invincible frames 45, got ${$gameMap._arpgInvincible}`);
    assert($gameMap._arpgHitstop === 3, `expected hurt hitstop 3, got ${$gameMap._arpgHitstop}`);
    assert($gameMap._arpgShakeFrames === 8 && $gameMap._arpgShakeMag === 4, "expected hurt shake (8,4)");
    assert($gameMap._arpgHeroRecoil === 6, `expected heroRecoil 6, got ${$gameMap._arpgHeroRecoil}`);
    assert($gameMap._arpgHeroRecoilX === -1 && $gameMap._arpgHeroRecoilY === 0, "expected recoil away from enemy (-1,0)");

    const spHit = h.spriteOf($gamePlayer);
    assert(spHit.x === -10 && spHit.y === 0, `expected hurt recoil sprite (-10,0), got (${spHit.x},${spHit.y})`);
    const mu = h.trace.mapUpdates, pu = h.trace.playerUpdates;
    for (let i = 0; i < 3; i++) {
        h.tick();
        assert($gameMap._arpgHeroRecoil === 6, "heroRecoil should hold during hurt hitstop");
        assert(h.spriteOf($gamePlayer).x === -10, "hero hurt recoil sprite should hold -10px during hitstop");
    }
    assert(h.trace.mapUpdates === mu && h.trace.playerUpdates === pu, "hurt hitstop should freeze map & player");

    for (let i = 0; i < 7; i++) h.tick();
    assert($gameMap._arpgHeroRecoil === 0, "heroRecoil should decay to 0");
    assert(h.spriteOf($gamePlayer).x === 0 && h.spriteOf($gamePlayer).y === 0, "hero sprite should return to (0,0)");

    // 2. Unblocked applyHeroDamage with sourceEv === null -> opposite of facing
    h.reset(5, 5);
    $gamePlayer.setDirection(8); // facing UP -> recoil DOWN (+1 Y)
    $gameMap.applyHeroDamage(10, null, false);
    assert($gameMap._arpgHeroRecoil === 6 && $gameMap._arpgHeroRecoilX === 0 && $gameMap._arpgHeroRecoilY === 1,
        "applyHeroDamage with null sourceEv should recoil opposite to facing");
}

function testPureWalkZeroOffset(h) {
    for (const key of [RIGHT, LEFT, DOWN, UP]) {
        h.reset(8, 8);
        h.press(key);
        for (let i = 0; i < 24; i++) {
            const sp = h.spriteOf($gamePlayer);
            assert(sp.x === 0 && sp.y === 0, `pure walk frame ${i} key ${key} shifted (${sp.x},${sp.y})`);
            h.tick();
        }
        h.release(key);
        const spEnd = h.spriteOf($gamePlayer);
        assert(spEnd.x === 0 && spEnd.y === 0, "pure walk landing sprite shifted");
    }
}

function main() {
    const h = createHarness(process.argv[2]);
    testMidWalkReverseGuardAndParry(h);
    testNormalBlockFeel(h);
    testMeleeAndProjectileParry(h);
    testUnblockedHeroHurt(h);
    testPureWalkZeroOffset(h);
    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
}

try {
    main();
} catch (err) {
    console.error(err && err.stack || err);
    process.exit(1);
}
