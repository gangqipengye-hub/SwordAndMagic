/**
 * Offline verification for 3-beat sword cadence, dodge-cancel slash,
 * tempo refund, projectile impact feel, hurt flash tinting, and pure 0-offset walk.
 *
 * Usage: node tools/test_sword_cadence_projectiles.js [path-to-ZeldaActionRPG.js]
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RIGHT = 39;
const LEFT = 37;
const DOWN = 40;
const UP = 38;
const SHIFT = 16;
const ATTACK_J = 74;

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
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
        get() { return this._x; }, set(v) { this._x = v; }, configurable: true,
    });
    Object.defineProperty(Game_CharacterBase.prototype, "y", {
        get() { return this._y; }, set(v) { this._y = v; }, configurable: true,
    });

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    Game_Player.prototype.canMove = function() { return this._canMove !== false; };
    Game_Player.prototype.isTransferring = function() { return false; };
    Game_Player.prototype.getInputDirection = function() {
        if (Input.isPressed("right")) return 6;
        if (Input.isPressed("left")) return 4;
        if (Input.isPressed("down")) return 2;
        if (Input.isPressed("up")) return 8;
        return 0;
    };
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

    function Bitmap(w, h) {
        this.width = w; this.height = h;
        this.context = {
            clearRect() {}, save() {}, translate() {}, rotate() {}, restore() {},
            beginPath() {}, closePath() {}, fill() {}, stroke() {}, fillRect() {}, strokeRect() {},
            arc() {}, moveTo() {}, lineTo() {},
        };
    }
    Bitmap.prototype.clear = function() {};
    Bitmap.prototype.fillRect = function() {};
    Bitmap.prototype.drawText = function() {};
    Bitmap.prototype._setDirty = function() {};

    function Sprite(bmp) {
        this.bitmap = bmp || null;
        this.anchor = { x: 0, y: 0 };
        this.scale = { x: 1, y: 1 };
        this.x = 0; this.y = 0; this.rotation = 0; this.opacity = 255; this.visible = true;
    }
    Sprite.prototype.setFrame = function() {};
    Sprite.prototype.destroy = function() {};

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
    Spriteset_Map.prototype.updatePosition = function() { this.x = 0; this.y = 0; };
    Spriteset_Map.prototype.worldToScreenX = function(wx) { return wx * 48; };
    Spriteset_Map.prototype.worldToScreenY = function(wy) { return wy * 48; };

    const actor = {
        hp: 60, mhp: 100, mp: 30, mmp: 40, def: 10, mdf: 10, atk: 18, mat: 22,
        name() { return "试炼"; }, level: 1,
        weapons() { return [{ id: 1, traits: [] }]; },
        armors() { return [{ etypeId: 2, name: "木盾", note: "<shieldBlock:75>", iconIndex: 128 }]; },
        gainHp(v) { this.hp = Math.max(0, Math.min(this.mhp, this.hp + v)); },
        gainMp(v) { this.mp = Math.max(0, Math.min(this.mmp, this.mp + v)); },
        gainExp() {},
        setHp(v) { this.hp = v; },
        setMp(v) { this.mp = v; },
    };

    const trace = { se: [] };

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
    global.Sprite = Sprite;
    global.Bitmap = Bitmap;
    global.Sprite_Character = Sprite_Character;
    global.Spriteset_Map = Spriteset_Map;
    global.PluginManager = { parameters() { return {}; } };
    global.ConfigManager = { alwaysDash: false };
    global.AudioManager = { playSe(se) { trace.se.push(se); } };
    global.ImageManager = {
        loadSystem() { return { isReady() { return true; }, width: 960, height: 640 }; },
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
        _busy: false, isBusy() { return this._busy; }, add() {},
        setFaceImage() {}, faceName() { return ""; }, faceIndex() { return 0; },
    };
    global.$gameParty = { leader() { return actor; }, gainGold() {}, gainItem() {} };
    global.$dataArmors = [];
    global.$gameSwitches = { _v: {}, value(id) { return !!this._v[id]; }, setValue(id, v) { this._v[id] = !!v; } };
    global.$gameVariables = { _v: {}, value(id) { return this._v[id] || 0; }, setValue(id, v) { this._v[id] = v; } };

    eval(fs.readFileSync(pluginPath, "utf8"));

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
        trace.se.length = 0;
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
            hp: o.hp || 1000, mhp: o.hp || 1000,
            attackCd: 0, hurtFlash: 0, recoil: 0, recoilX: 0, recoilY: 0,
            slowTimer: 0, stunTimer: 0, chargeCd: 200, shotCd: 200,
            chargingTimer: 0, dashSteps: 0,
            dead: false, isDummy: !!o.isDummy, isBoss: !!o.isBoss,
            burnTimer: 0, burnTick: 0, moveCd: 30,
            db: { traits: o.traits || [] },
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

function testThreeBeatCadenceAndArc(h) {
    // 1-2-3 beat sequence: swingDir [1, -1, 1], life [13, 11, 15], lungeScale [1.00, 1.12, 1.25], pitch [108, 122, 96]
    // Beat 1 hit -> IMPACT_SLASH (hitstop 4, shake 8/4, lunge 1.45 -> 23px)
    // Beat 3 hit -> IMPACT_FINISHER (hitstop 5, shake 9/5, lunge 1.65 -> 26px)
    h.reset(5, 5);
    assert($gameMap._arpgSwingBeat === 0, "swingBeat should initialize to 0");
    const dummy = h.spawnEnemy(6, 5, { isDummy: true, hp: 5000 });

    const observed = [];
    for (let beat = 0; beat < 3; beat++) {
        h.trace.se.length = 0;
        $gameMap._arpgHitstop = 0;
        $gameMap._arpgHitstopFrozen = false;
        $gameMap._arpgSwordCd = 0;
        $gameMap._arpgSlashes.length = 0;

        $gameMap.performHeroSwordAttack();
        const sl = $gameMap._arpgSlashes[$gameMap._arpgSlashes.length - 1];
        const slashSe = h.trace.se.find((s) => s.name === "Slash1");
        const spHero = h.spriteOf($gamePlayer);
        observed.push({
            swingDir: sl.swingDir,
            maxLife: sl.maxLife,
            pitch: slashSe ? slashSe.pitch : null,
            hitstop: $gameMap._arpgHitstop,
            shakeFrames: $gameMap._arpgShakeFrames,
            shakeMag: $gameMap._arpgShakeMag,
            lungeScale: $gameMap._arpgLungeScale,
            heroX: spHero.x,
            cdAfterHit: $gameMap._arpgSwordCd,
        });
        $gameMap._arpgShakeFrames = 0;
        $gameMap._arpgShakeMag = 0;
    }

    assert(JSON.stringify(observed.map((o) => o.swingDir)) === "[1,-1,1]", "expected alternating swingDir [1,-1,1], got " + JSON.stringify(observed));
    assert(JSON.stringify(observed.map((o) => o.maxLife)) === "[13,11,15]", "expected maxLife [13,11,15]");
    assert(JSON.stringify(observed.map((o) => o.pitch)) === "[108,122,96]", "expected pitches [108,122,96]");
    assert($gameMap._arpgSwingBeat === 0, "swingBeat should wrap back to 0 after 3rd beat");

    // Beat 1 impact lock
    assert(observed[0].hitstop === 4 && observed[0].shakeFrames === 8 && observed[0].shakeMag === 4, "beat 1 must use IMPACT_SLASH");
    assert(observed[0].heroX === 23, "beat 1 hero contact lunge must stay 23px, got " + observed[0].heroX);
    assert(observed[0].cdAfterHit === 12, "beat 1 tempo refund should reduce cd 16->12, got " + observed[0].cdAfterHit);

    // Beat 3 finisher impact
    assert(observed[2].hitstop === 5 && observed[2].shakeFrames === 9 && observed[2].shakeMag === 5, "beat 3 must use IMPACT_FINISHER");
    assert(observed[2].lungeScale === 1.65 && observed[2].heroX === 26, "beat 3 finisher lunge mismatch: " + JSON.stringify(observed[2]));
    assert(observed[2].cdAfterHit === 11, "beat 3 tempo refund should reduce cd 16->11, got " + observed[2].cdAfterHit);

    // Combo timeout resets _arpgSwingBeat to 0
    $gameMap._arpgSwingBeat = 2;
    $gameMap._arpgCombo = 3;
    $gameMap._arpgComboTimer = 1;
    $gameMap.updateArpgCombat();
    assert($gameMap._arpgCombo === 0 && $gameMap._arpgSwingBeat === 0, "combo expiry must reset _arpgSwingBeat to 0");

    // Backhand arc rendering check (tailA > curTheta => ccw=true on outer arc)
    const arcCalls = [];
    const mockCtx = {
        clearRect() {}, save() {}, translate() {}, restore() {},
        beginPath() {}, closePath() {}, fill() {}, stroke() {},
        arc(x, y, r, start, end, ccw) { arcCalls.push({ r, start, end, ccw }); },
    };
    const mockBmp = { context: mockCtx, _setDirty() {} };
    Spriteset_Map.prototype.drawTaperedSlashArc(mockBmp, 0, -0.5, { kind: "normal", swingDir: -1, color: "#f00", core: "#fff" }, 0.7);
    assert(arcCalls.length === 4, "expected 4 arc calls");
    assert(arcCalls[0].start > arcCalls[0].end && arcCalls[0].ccw === true, "backhand outer arc must draw ccw when tailA > curTheta");
    assert(arcCalls[1].ccw === false, "backhand inner arc must return cw");
    assert(arcCalls[2].start > arcCalls[2].end && arcCalls[2].ccw === true, "backhand core outer arc must draw ccw");
    assert(arcCalls[3].ccw === false, "backhand core inner arc must return cw");

    // Verify overlay theta sweeps backwards for swingDir === -1
    const capturedThetas = [];
    const overlayMock = {
        _arpgLayer: { addChild() {} },
        _arpgFanWarns: {}, _arpgSpikes: {}, _arpgWindmills: {}, _arpgEnemyBars: {}, _arpgEnemyWarns: {},
        _arpgVfxSprites: {},
        _arpgSlashSprite: { bitmap: mockBmp, x: 0, y: 0, visible: false },
        _arpgWeaponSprite: { setFrame() {}, scale: { x: 1, y: 1 }, x: 0, y: 0, rotation: 0, opacity: 255, visible: false },
        _arpgShieldSprite: { visible: false },
        _arpgChargeSprite: { visible: false },
        _arpgPromptSprite: { visible: false },
        worldToScreenX(x) { return x * 48; },
        worldToScreenY(y) { return y * 48; },
        drawTaperedSlashArc(bmp, baseAng, curTheta) { capturedThetas.push({ baseAng, curTheta }); },
    };
    $gameMap._arpgEvents = [];
    $gameMap._arpgParticles = [];
    $gameMap._arpgRings = [];
    $gameMap._arpgSlashes = [{ kind: "normal", dir: 6, swingDir: -1, life: 10, maxLife: 11 }];
    Spriteset_Map.prototype.updateArpgOverlayLayer.call(overlayMock);
    $gameMap._arpgSlashes = [{ kind: "normal", dir: 6, swingDir: -1, life: 2, maxLife: 11 }];
    Spriteset_Map.prototype.updateArpgOverlayLayer.call(overlayMock);
    assert(capturedThetas[0].curTheta > 0 && capturedThetas[1].curTheta < 0, "backhand slash must sweep from + to - around baseAng");

    // Verify slashLifeForAngle holds backhand pose at the exact same eased progress as forehand
    $gameMap._arpgSlashes = [{ kind: "normal", dir: 6, swingDir: 1, life: 11, maxLife: 11 }];
    $gameMap.applyArpgStrikeImpact({ hitstop: 5, shakeFrames: 9, shakeMag: 5, lunge: 1.65, poseAngle: 0.2 });
    const forehandHeldLife = $gameMap._arpgSlashes[0].life;
    $gameMap._arpgSlashes = [{ kind: "normal", dir: 6, swingDir: -1, life: 11, maxLife: 11 }];
    $gameMap.applyArpgStrikeImpact({ hitstop: 5, shakeFrames: 9, shakeMag: 5, lunge: 1.65, poseAngle: 0.2 });
    const backhandHeldLife = $gameMap._arpgSlashes[0].life;
    assert(backhandHeldLife === forehandHeldLife && backhandHeldLife < 11,
        `backhand poseAngle=0.2 life (${backhandHeldLife}) should match forehand (${forehandHeldLife})`);
}

function testDodgeSlashAndTempoClamp(h) {
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    h.press(SHIFT);
    h.tick();
    h.release(SHIFT);
    assert($gameMap._arpgDashFrames > 0, "player should be dashing");

    // Queue sword mid-dodge
    h.press(ATTACK_J);
    h.tick();
    h.release(ATTACK_J);
    assert($gameTemp._arpgDodgeSlash === true, "sword queued during dash must set _arpgDodgeSlash");

    h.trace.se.length = 0;
    let dodgeSlashTriggered = false;
    for (let i = 0; i < 30; i++) {
        h.tick();
        if ($gameMap._arpgSlashes.length > 0) {
            const sl = $gameMap._arpgSlashes[$gameMap._arpgSlashes.length - 1];
            const slashSe = h.trace.se.find((s) => s.name === "Slash1");
            assert(sl.maxLife === 10, "DODGE_SLASH maxLife must be 10, got " + sl.maxLife);
            assert(sl.swingDir === 1, "DODGE_SLASH swingDir must be 1");
            assert($gameMap._arpgLungeScale === 1.25, "DODGE_SLASH lungeScale must be 1.25, got " + $gameMap._arpgLungeScale);
            assert(slashSe && slashSe.pitch === 128, "DODGE_SLASH pitch must be 128");
            assert($gameTemp._arpgDodgeSlash === false, "_arpgDodgeSlash must be consumed");
            dodgeSlashTriggered = true;
            break;
        }
    }
    assert(dodgeSlashTriggered, "queued dodge slash did not fire after dash ended");

    // Tempo refund lower bound clamp >= SWORD_BUFFER_FRAMES (6)
    $gameMap._arpgSwordCd = 8;
    $gameMap._arpgHitstop = 5;
    $gameMap.refundStrikeTempo();
    assert($gameMap._arpgSwordCd === 6, "refundStrikeTempo must clamp cooldown >= 6, got " + $gameMap._arpgSwordCd);

    // Input.clear() resets _arpgDodgeSlash via clearHeroSwordInput()
    $gameTemp._arpgDodgeSlash = true;
    Input.clear();
    assert($gameTemp._arpgDodgeSlash === false, "Input.clear() must reset _arpgDodgeSlash to false");
}

function testProjectileImpacts(h) {
    // 1. Reflected projectile: 5-frame hitstop, 9/5 shake, recoil, knockback, gold/blue sparks, shockwave ring
    h.reset(5, 5);
    const enemy = h.spawnEnemy(7, 5, { hp: 1000 });
    $gameMap.applyHeroProjectileHit({
        kind: "reflected", fromHero: true, elemId: 1, power: 25, vx: 0.25, vy: 0,
    }, enemy);
    assert($gameMap._arpgHitstop === 5, "reflected hitstop must be 5, got " + $gameMap._arpgHitstop);
    assert($gameMap._arpgShakeFrames === 9 && $gameMap._arpgShakeMag === 5, "reflected shake must be 9/5");
    assert(enemy._arpg.recoil === 7, "reflected must apply hit recoil");
    assert(enemy.x === 8 && enemy.y === 5, "reflected must knockback enemy 1 tile");
    assert($gameMap._arpgRings.length >= 1, "reflected must spawn shockwave ring");
    assert($gameMap._arpgParticles.some((p) => p.color === "#ffd700") && $gameMap._arpgParticles.some((p) => p.color === "#66eeff"),
        "reflected must spawn gold/blue sparks");

    // 2. Full-HP beam projectile: 3-frame hitstop, recoil, sparks
    h.reset(5, 5);
    const beamTarget = h.spawnEnemy(8, 5, { hp: 1000 });
    $gameMap.applyHeroProjectileHit({
        kind: "beam", fromHero: true, elemId: 1, vx: 0.25, vy: 0, color: "#b8e2ff", core: "#ffffff", mult: 0.72,
    }, beamTarget);
    assert($gameMap._arpgHitstop === 3, "beam hitstop must be 3");
    assert(beamTarget._arpg.recoil === 7, "beam must apply recoil");
    assert($gameMap._arpgParticles.length >= 8, "beam must spawn hit sparks");

    // 3. Chain lightning (spellId === 17): secondary target gets recoil & sparks
    h.reset(5, 5);
    const primary = h.spawnEnemy(8, 5, { hp: 1000 });
    const secondary = h.spawnEnemy(9, 6, { hp: 1000 });
    $gameMap.applyHeroProjectileHit({
        kind: "spell", spellId: 17, fromHero: true, elemId: 4, vx: 0.22, vy: 0, color: "#ffee44",
    }, primary);
    assert(primary._arpg.recoil === 7, "spell primary must recoil");
    assert(secondary._arpg.recoil === 7, "chain lightning secondary target must recoil");
    assert($gameMap._arpgParticles.some((p) => Math.abs(p.x - secondary._realX) < 0.01 && Math.abs(p.y - secondary._realY) < 0.01),
        "chain lightning secondary target must spawn sparks");
}

function testHurtFlashTintByKind(h) {
    h.reset(5, 5);
    const cases = [
        ["weak", [255, 214, 70]],
        ["resist", [150, 186, 255]],
        ["burn", [255, 120, 40]],
        ["normal", [255, 255, 255]],
    ];
    for (const [kind, rgb] of cases) {
        const ev = h.spawnEnemy(8, 8, { hp: 1000 });
        $gameMap.damageArpgEnemy(ev, 20, kind, 1);
        assert(ev._arpg.hurtKind === kind, "hurtKind must record " + kind);
        if (kind !== "burn") {
            // Direct hit (hurtFlash === 14 > 8): solid 255 pure white impact frame
            const solidSp = h.spriteOf(ev);
            assert(JSON.stringify(solidSp._blend) === "[255,255,255,255]",
                `hurtFlash > 8 must stay pure white 255 for ${kind}, got ${JSON.stringify(solidSp._blend)}`);
            ev._arpg.hurtFlash = 8;
        } else {
            // Burn DoT sets hurtFlash === 8 directly (no flinch / no 255 impact frame)
            assert(ev._arpg.hurtFlash === 8, `burn hurtFlash should be 8, got ${ev._arpg.hurtFlash}`);
        }
        // hurtFlash <= 8: tinted by hurtKind
        const tintedSp = h.spriteOf(ev);
        assert(tintedSp._blend[0] === rgb[0] && tintedSp._blend[1] === rgb[1] && tintedSp._blend[2] === rgb[2] && tintedSp._blend[3] === 240,
            `hurtFlash <= 8 tint mismatch for ${kind}, got ${JSON.stringify(tintedSp._blend)}`);
    }
}

function testPureWalkZeroOffset(h) {
    for (const [key, dx, dy] of [[RIGHT, 1, 0], [LEFT, -1, 0], [DOWN, 0, 1], [UP, 0, -1]]) {
        h.reset(8, 8);
        h.press(key);
        let frames = 0;
        while (frames < 40) {
            const sp = h.spriteOf($gamePlayer);
            assert(sp.x === 0 && sp.y === 0, `pure walk must have 0 sprite offset, got (${sp.x},${sp.y})`);
            h.tick();
            frames++;
            if (!$gamePlayer.isMoving()) break;
        }
        h.release(key);
        assert(frames === 24, `expected 24 frames for walk dir ${key}, got ${frames}`);
        assert($gamePlayer.x === 8 + dx && $gamePlayer.y === 8 + dy, "wrong landing tile");
    }
}

function main() {
    const h = createHarness(process.argv[2]);
    testThreeBeatCadenceAndArc(h);
    testDodgeSlashAndTempoClamp(h);
    testProjectileImpacts(h);
    testHurtFlashTintByKind(h);
    testPureWalkZeroOffset(h);
    process.stdout.write(JSON.stringify({ ok: true }) + "\n");
}

try {
    main();
} catch (err) {
    console.error(err && err.stack || err);
    process.exit(1);
}
