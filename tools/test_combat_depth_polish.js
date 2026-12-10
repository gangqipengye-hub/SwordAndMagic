/**
 * Offline verification for Phase 2 combat depth & polish plus PR #10 regressions:
 * - Wall-slam knockback feedback (sparks, Blow1 SE, Math.max shake, stunTimer, wallSlamFrames decay)
 * - Boss/Dummy hyperarmor (stunTimer === 0) & Dummy sparks/white-flash on hit
 * - Spin charge 26-frame golden shockwave + feedback + release aiming + 24-frame walk pace
 * - Non-spin slash arc radius scaling via sl.scale
 * - PR #10 fixes (_paintKey redraw, nearest targets, elementContactFlag, quick potion deltas, drops 1/2/3)
 *
 * All Game_CharacterBase/Game_Player/Game_Event stubs enforce getter-only x/y under 'use strict'.
 * Usage: node tools/test_combat_depth_polish.js [path-to-ZeldaActionRPG.js]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RIGHT = 39;
const LEFT = 37;
const DOWN = 40;
const UP = 38;
const ATTACK_J = 74;

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

function nearly(a, b, eps) {
    return Math.abs(a - b) <= (eps == null ? 1e-6 : eps);
}

function createHarness(pluginFile) {
    const pluginPath = pluginFile || path.join(__dirname, '..', 'game', 'js', 'plugins', 'ZeldaActionRPG.js');

    function stepCoord(x, y, direction) {
        if (direction === 2) return [x, y + 1];
        if (direction === 4) return [x - 1, y];
        if (direction === 6) return [x + 1, y];
        if (direction === 8) return [x, y - 1];
        return [x, y];
    }

    const Input = {
        keyMapper: {
            13: 'ok', 16: 'shift', 32: 'ok',
            37: 'left', 38: 'up', 39: 'right', 40: 'down',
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
        return !$gameMap._walls.has(x + ',' + y + ',' + direction);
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
    // Enforce getter-only x/y matching RPG Maker MV 'use strict' behavior.
    Object.defineProperty(Game_CharacterBase.prototype, 'x', {
        get() { return this._x; }, configurable: true,
    });
    Object.defineProperty(Game_CharacterBase.prototype, 'y', {
        get() { return this._y; }, configurable: true,
    });

    function Game_Player() {}
    Game_Player.prototype = Object.create(Game_CharacterBase.prototype);
    Game_Player.prototype.constructor = Game_Player;
    Game_Player.prototype.canMove = function() { return this._canMove !== false; };
    Game_Player.prototype.isTransferring = function() { return false; };
    Game_Player.prototype.getInputDirection = function() {
        if (Input.isPressed('right')) return 6;
        if (Input.isPressed('left')) return 4;
        if (Input.isPressed('down')) return 2;
        if (Input.isPressed('up')) return 8;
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
    Game_Map.prototype.adjustX = function(x) { return x; };
    Game_Map.prototype.adjustY = function(y) { return y; };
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
    Window_Base.prototype.changeTextColor = function() {};
    Window_Base.prototype.resetFontSettings = function() {};
    function Scene_Map() {}
    Scene_Map.prototype.start = function() {};
    Scene_Map.prototype.updateScene = function() {};
    Scene_Map.prototype.createAllWindows = function() {};
    Scene_Map.prototype.createLowerLayer = function() {};

    function Bitmap(w, h) {
        this.width = w;
        this.height = h;
        this.colors = [];
        this.destroyed = false;
        const self = this;
        this.context = {
            clearRect() {}, save() {}, translate() {}, rotate() {}, restore() {},
            beginPath() {}, closePath() {}, fill() {}, stroke() {}, fillRect() {}, strokeRect() {},
            arc() {}, moveTo() {}, lineTo() {},
            createRadialGradient() {
                return {
                    addColorStop(_stop, color) { self.colors.push(color); },
                };
            },
        };
    }
    Bitmap.prototype.clear = function() {};
    Bitmap.prototype.fillRect = function() {};
    Bitmap.prototype.gradientFillRect = function() {};
    Bitmap.prototype.drawText = function(t) { this.lastText = t; };
    Bitmap.prototype._setDirty = function() {};
    Bitmap.prototype.destroy = function() { this.destroyed = true; };

    function Sprite(bmp) {
        this.bitmap = bmp || null;
        this.anchor = { x: 0, y: 0 };
        this.scale = { x: 1, y: 1 };
        this.x = 0; this.y = 0; this.rotation = 0; this.opacity = 255; this.visible = true;
    }
    Sprite.prototype.setFrame = function() {};
    Sprite.prototype.destroy = function() {};

    function Sprite_Character() {}
    Sprite_Character.prototype.update = function() {};
    Sprite_Character.prototype.setBlendColor = function(c) { this._blend = c; };
    function Spriteset_Map() {}
    Spriteset_Map.prototype.createLowerLayer = function() {};
    Spriteset_Map.prototype.update = function() {};

    const sePlayed = [];
    const counts = {};
    const gained = [];
    const actor = {
        name() { return '韩'; },
        level: 1,
        hp: 100, mhp: 100, mp: 40, mmp: 80,
        atk: 30, def: 10, mat: 20, mdf: 8,
        gainHp(v) { this.hp = Math.max(0, Math.min(this.mhp, this.hp + v)); },
        gainMp(v) { this.mp = Math.max(0, Math.min(this.mmp, this.mp + v)); },
        _weaponId: 1,
        weapons() { return [{ id: this._weaponId, name: 'TestSword', iconIndex: 1, traits: [] }]; },
        armors() { return []; },
    };

    const $gameTemp = new Game_Temp();
    const $gameSystem = new Game_System();
    const $gameMap = new Game_Map();
    const $gamePlayer = new Game_Player();
    const $gameSwitches = { _d: {}, value(id) { return !!this._d[id]; }, setValue(id, v) { this._d[id] = !!v; } };
    const $gameSelfSwitches = { _d: {}, value(k) { return !!this._d[k]; }, setValue(k, v) { this._d[k] = !!v; } };
    const $gameVariables = { _d: {}, value(id) { return this._d[id] || 0; }, setValue(id, v) { this._d[id] = v; } };
    const $gameMessage = { _busy: false, _msgs: [], isBusy() { return this._busy; }, scrollMode() { return false; }, setFaceImage() {}, add(m) { this._msgs.push(m); } };
    const $gameParty = {
        leader() { return actor; },
        numItems(item) { return item ? (counts[item.id] || 0) : 0; },
        loseItem(item, n) { counts[item.id] = (counts[item.id] || 0) - n; },
        gainItem(item, n) { counts[item.id] = (counts[item.id] || 0) + n; gained.push(item.name); },
        gainGold() {},
        gold() { return 0; },
    };
    const $gameScreen = { startFlash() {}, startShake() {}, startTint() {} };
    const ConfigManager = { alwaysDash: false };
    const Graphics = { frameCount: 0, width: 816, height: 624 };
    const AudioManager = { playSe(se) { sePlayed.push(se); } };
    const SoundManager = { playBuzzer() {} };

    const $dataItems = [];
    $dataItems[1] = { id: 1, name: '治疗药' };
    $dataItems[2] = { id: 2, name: '高级治疗药' };
    $dataItems[7] = { id: 7, name: '史莱姆凝胶' };
    $dataItems[12] = { id: 12, name: '秘制红茶' };
    $dataItems[13] = { id: 13, name: '战地干粮' };
    const $dataWeapons = [];
    $dataWeapons[4] = { id: 4, name: '精制铁剑' };
    const $dataArmors = [];
    $dataArmors[3] = { id: 3, name: '旅人披风' };
    $dataArmors[11] = { id: 11, name: '木桩破限徽章' };

    const sandbox = {
        console, Math, Number, String, Boolean, Array, Object, RegExp, Error, Infinity, NaN, isNaN, parseInt,
        Input, TouchInput, ConfigManager, Graphics,
        Bitmap, Sprite, Window_Base,
        Game_Temp, Game_System, Game_CharacterBase, Game_Player, Game_Event, Game_Map,
        Scene_Map, Sprite_Character, Spriteset_Map,
        SceneManager: { isSceneChanging() { return false; } },
        PluginManager: { parameters() { return {}; } },
        AudioManager, SoundManager,
        $gameTemp, $gameSystem, $gameMap, $gamePlayer,
        $gameSwitches, $gameSelfSwitches, $gameVariables, $gameMessage, $gameParty, $gameScreen,
        $dataItems, $dataWeapons, $dataArmors,
    };
    sandbox.window = sandbox;
    sandbox.global = sandbox;

    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(pluginPath, 'utf8'), sandbox, { filename: 'ZeldaActionRPG.js' });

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
        sePlayed.length = 0;
        gained.length = 0;
        actor.hp = actor.mhp;
        actor.mp = 40;
        actor._weaponId = 1;
        $gameMessage._busy = false;
        $gameMessage._msgs.length = 0;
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
        $gameMap._arpgHitstop = 0;
        $gameMap._arpgHitstopFrozen = false;
        $gameMap._arpgShakeFrames = 0;
        $gameMap._arpgShakeMag = 0;
    }

    function spawnEnemy(x, y, opts) {
        opts = opts || {};
        const ev = new Game_Event();
        ev.locate(x, y);
        ev._eventId = $gameMap._events.length + 1;
        ev._moveSpeed = opts.moveSpeed || 3;
        ev._priorityType = 1;
        ev._erased = false;
        ev._arpg = {
            enemyId: opts.enemyId || 1,
            isBoss: !!opts.isBoss,
            isDummy: !!opts.isDummy,
            hp: opts.hp || 500, mhp: opts.hp || 500,
            atk: 10, def: 0, mat: 10, mdf: 0, agi: 5, exp: 0, gold: 0,
            db: { traits: opts.traits || [], dropItems: opts.dropItems || [] },
            killSwitch: 0, homeX: x, homeY: y,
            moveCd: 99, attackCd: 99, shotCd: 200, chargeCd: 200,
            chargingTimer: 0, fanCast: null, dashSteps: 0, dashDir: 2,
            stunTimer: 0, phase2: false, slowTimer: 0, burnTimer: 0, burnTick: 0,
            hurtFlash: 0, wallSlamFrames: 0, recoil: 0, recoilX: 0, recoilY: 0,
            knockback: null, meleeWindup: 0, meleeRecover: 0, shotWindup: null,
            shotRecover: 0, dashRecover: 0, dummyBurstDmg: 0, dummyTimer: 0,
            dead: false,
        };
        $gameMap._events.push(ev);
        return ev;
    }

    function spawnProp(kind, x, y, switchId) {
        const ev = new Game_Event();
        ev.locate(x, y);
        ev._eventId = $gameMap._events.length + 1;
        ev._erased = false;
        ev._arpgBreakable = kind === 'break' ? { kind: 'bush', broken: false } : null;
        ev._arpgTorch = kind === 'torch' ? { switchId: switchId || 46 } : null;
        ev._arpgCracked = kind === 'crack' ? { switchId: switchId || 3, lastHintFrame: -999 } : null;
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

    return {
        sandbox, press, release, tick, reset, spawnEnemy, spawnProp, spriteOf,
        sePlayed, counts, gained, actor,
    };
}

function testWallSlamAndHyperarmor(h) {
    const { $gameMap, $gamePlayer, AudioManager } = h.sandbox;
    h.reset(5, 5);
    $gameMap._walls.add('6,5,6');
    const ev = h.spawnEnemy(6, 5);
    ev._realX = 6.2; // mid-step before plant

    $gameMap.knockbackArpgEnemy(ev, 1, 0);
    assert(ev.x === 6 && ev.y === 5 && nearly(ev._realX, 6), 'wall-slammed enemy must stay planted at (6,5) and not pass wall');
    assert(ev._arpg.knockback === null, 'wall-slammed enemy should not start tile knockback');
    assert(ev._arpg.stunTimer === 10, `expected wall-slam stunTimer 10 (SWORD_HITSTUN + 2), got ${ev._arpg.stunTimer}`);
    assert(ev._arpg.wallSlamFrames === 6, `expected wallSlamFrames 6, got ${ev._arpg.wallSlamFrames}`);
    assert($gameMap._arpgShakeFrames === 6 && $gameMap._arpgShakeMag === 4, 'wall-slam should trigger (6, 4) micro shake');

    const sparkColors = new Set($gameMap._arpgParticles.map((p) => p.color));
    assert(sparkColors.has('#ffd700') && sparkColors.has('#ffffff') && sparkColors.has('#ff6644'),
        'wall-slam sparks should include #ffd700, #ffffff, and #ff6644');
    assert(h.sePlayed.some((s) => s && s.name === 'Blow1'), 'wall-slam should play Blow1 SE');

    // Math.max must preserve a stronger existing shake
    $gameMap._arpgShakeFrames = 11;
    $gameMap._arpgShakeMag = 7;
    $gameMap.knockbackArpgEnemy(ev, 1, 0);
    assert($gameMap._arpgShakeFrames === 11 && $gameMap._arpgShakeMag === 7, 'Math.max shake should keep larger existing shake');

    // wallSlamFrames must decrement per frame
    for (let expected = 5; expected >= 0; expected--) {
        ev.updateArpgAi();
        assert(ev._arpg.wallSlamFrames === expected, `expected wallSlamFrames=${expected}, got ${ev._arpg.wallSlamFrames}`);
    }

    // Safe AudioManager call when AudioManager.playSe is absent
    const origPlaySe = AudioManager.playSe;
    AudioManager.playSe = null;
    try {
        $gameMap.knockbackArpgEnemy(ev, 1, 0);
    } finally {
        AudioManager.playSe = origPlaySe;
    }
    assert(ev._arpg.wallSlamFrames === 6, 'wall-slam should succeed safely even if AudioManager.playSe is missing');

    // Boss and Dummy hyperarmor + Dummy hit sparks & white flash
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    $gameMap._walls.add('6,5,6');
    const boss = h.spawnEnemy(6, 5, { isBoss: true });
    $gameMap.knockbackArpgEnemy(boss, 1, 0);
    assert(boss._arpg.stunTimer === 0 && boss._arpg.wallSlamFrames === 0, 'boss should keep hyperarmor against wall-slam');

    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    $gameMap._walls.add('6,5,6');
    const dummy = h.spawnEnemy(6, 5, { isDummy: true });
    $gameMap.performHeroSwordAttack();
    assert(dummy._arpg.stunTimer === 0 && dummy._arpg.wallSlamFrames === 0, 'dummy must keep stunTimer === 0 on hit');
    assert(dummy._arpg.hurtFlash === 14, 'dummy must flash white on hit');
    assert($gameMap._arpgParticles.length >= 16, 'dummy hit must still spawn impact sparks');
    const spDummy = h.spriteOf(dummy);
    assert(spDummy._blend && spDummy._blend[0] === 255 && spDummy._blend[1] === 255 && spDummy._blend[2] === 255 && spDummy._blend[3] === 255,
        'dummy sprite should receive full white flash blend');
}

function testChargeSpinVisualsAndAiming(h) {
    const { $gameMap, $gamePlayer, $gameTemp } = h.sandbox;
    h.reset(5, 5);
    $gamePlayer.setDirection(6);

    // Hold J while walking right for 24 frames to verify 24-frame walk pace stays intact
    h.press(ATTACK_J);
    h.press(RIGHT);
    for (let i = 0; i < 24; i++) {
        h.tick();
    }
    assert(nearly($gamePlayer._realX, 6) && $gamePlayer.x === 6, `24-frame walk pace broke during charge: realX=${$gamePlayer._realX}`);
    h.release(RIGHT);

    // Continue holding until frame 26
    let sawRingAt26 = false;
    for (let i = 0; i < 5; i++) {
        h.tick();
        if ($gameMap._arpgChargeFrames === 26) {
            sawRingAt26 = $gameMap._arpgRings.some((r) => r.maxRadius === 0.9 && r.color === '#ffd700');
        }
    }
    assert(sawRingAt26, 'charge frame 26 must spawn #ffd700 radius 0.9 shockwave ring');
    assert(h.sePlayed.some((s) => s && s.name === 'Flash1'), 'charge frame 26 must play Flash1 SE');
    assert($gameMap._arpgPopups.length > 0, 'charge frame 26 should emit brief popup feedback');

    // Hold UP and release J -> spin must aim UP (8)
    h.press(UP);
    h.release(ATTACK_J);
    h.tick();
    h.release(UP);
    assert($gameMap._arpgSlashes.length > 0 && $gameMap._arpgSlashes[0].kind === 'spin', 'spin slash should spawn on release');
    assert($gamePlayer.direction() === 8 && $gameMap._arpgSlashes[0].dir === 8,
        `spin should aim toward held input direction 8, got dir=${$gamePlayer.direction()}`);

    // Also verify _arpgTurnDirection aims spin and clears _arpgTurnDirection
    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    $gameTemp._arpgQueuedSword = 'spin';
    $gameTemp._arpgTurnDirection = 4;
    h.tick();
    assert($gamePlayer.direction() === 4 && $gameTemp._arpgTurnDirection === 0,
        'spin should consume _arpgTurnDirection and face 4');
    assert($gameMap._arpgSlashes[0].dir === 4, 'spin slash dir should match _arpgTurnDirection');
}

function testSlashArcRadiusScaling(h) {
    const { Spriteset_Map, $gameMap, $gamePlayer } = h.sandbox;
    const arcRadii = [];
    const mockCtx = {
        clearRect() {}, save() {}, translate() {}, restore() {},
        beginPath() {}, closePath() {}, fill() {}, stroke() {},
        arc(_x, _y, r) { arcRadii.push(r); },
    };
    const mockBmp = { context: mockCtx, _setDirty() {} };

    Spriteset_Map.prototype.drawTaperedSlashArc(mockBmp, 0, 0.5, { kind: 'normal', swingDir: 1, scale: 0.9 }, 0.4);
    assert(arcRadii.length === 4, 'expected 4 arc calls for normal slash');
    assert(nearly(arcRadii[0], 42 * 0.9) && nearly(arcRadii[1], 29 * 0.9) &&
           nearly(arcRadii[2], 40 * 0.9) && nearly(arcRadii[3], 35 * 0.9),
        `expected 0.9 scaled radii, got ${JSON.stringify(arcRadii)}`);

    arcRadii.length = 0;
    Spriteset_Map.prototype.drawTaperedSlashArc(mockBmp, 0, 0.5, { kind: 'normal', swingDir: 1, scale: 1.1 }, 0.4);
    assert(nearly(arcRadii[0], 42 * 1.1) && nearly(arcRadii[1], 29 * 1.1) &&
           nearly(arcRadii[2], 40 * 1.1) && nearly(arcRadii[3], 35 * 1.1),
        `expected 1.1 scaled radii, got ${JSON.stringify(arcRadii)}`);

    h.reset(5, 5);
    $gamePlayer.setDirection(6);
    h.actor._weaponId = 10; // scale 1.10
    $gameMap.performHeroSwordAttack();
    assert(nearly($gameMap._arpgSlashes[0].scale, 1.10), 'sword slash data should carry weapon scale 1.10');
}

function testPr10RegressionsInStrictHarness(h) {
    const { $gameMap, $gamePlayer, Spriteset_Map } = h.sandbox;

    // 1. Quick potion actual deltas + ration (id 13)
    h.reset(5, 5);
    h.counts[1] = 0; h.counts[2] = 0; h.counts[12] = 0; h.counts[13] = 2;
    h.actor.hp = h.actor.mhp;
    h.actor.mp = 20;
    $gameMap.performHeroQuickPotion();
    const rationPopup = $gameMap._arpgPopups.map((p) => p.text).join('|');
    assert(rationPopup.includes('战地干粮!') && rationPopup.includes('+40 MP') && !rationPopup.includes('HP'),
        `ration popup mismatch: ${rationPopup}`);

    // 2. Nearest enemy & nearest prop for projectile
    h.reset(0, 0);
    const far = h.spawnEnemy(0.8, 0, { isBoss: true });
    const near = h.spawnEnemy(0.2, 0, { isBoss: true });
    $gameMap._arpgProjectiles = [{ uid: 1, fromHero: true, kind: 'beam', elemId: 1, x: 0, y: 0, vx: 0, vy: 0, color: '#fff', core: '#fff', life: 10, mult: 0.72 }];
    $gameMap.updateArpgCombat();
    assert(near._arpg.hp < 500 && far._arpg.hp === 500, 'beam should hit nearest enemy');

    h.reset(0, 0);
    const farBush = h.spawnProp('break', 0.7, 0);
    const nearBush = h.spawnProp('break', 0.2, 0);
    $gameMap._arpgProjectiles = [{ uid: 2, fromHero: true, kind: 'beam', elemId: 1, x: 0, y: 0, vx: 0, vy: 0, color: '#fff', life: 10 }];
    $gameMap.updateArpgCombat();
    assert(nearBush._arpgBreakable.broken && !farBush._arpgBreakable.broken, 'beam should break nearest bush');

    h.reset(0, 0);
    h.sandbox.$gameSwitches.setValue(46, false);
    h.sandbox.$gameSwitches.setValue(47, false);
    h.spawnProp('torch', 0.85, 0, 47);
    h.spawnProp('torch', 0.3, 0, 46);
    $gameMap._arpgProjectiles = [{ uid: 3, fromHero: true, kind: 'spell', spellId: 15, elemId: 2, x: 0, y: 0, vx: 0, vy: 0, color: '#f63', life: 10 }];
    $gameMap.updateArpgCombat();
    assert(h.sandbox.$gameSwitches.value(46) && !h.sandbox.$gameSwitches.value(47), 'fireball should ignite nearest torch (<0.92)');

    h.reset(0, 0);
    h.sandbox.$gameSwitches.setValue(3, false);
    h.sandbox.$gameSwitches.setValue(4, false);
    h.spawnProp('crack', 0.85, 0, 4);
    h.spawnProp('crack', 0.3, 0, 3);
    $gameMap._arpgProjectiles = [{ uid: 4, fromHero: true, kind: 'spell', spellId: 15, elemId: 2, x: 0, y: 0, vx: 0, vy: 0, color: '#f63', life: 10 }];
    $gameMap.updateArpgCombat();
    assert(h.sandbox.$gameSwitches.value(3) && !h.sandbox.$gameSwitches.value(4), 'spell should crack nearest wall (<0.92)');

    // 3. elementContactFlag resist labels on spin & chain lightning secondary
    h.reset(0, 0);
    const resistSpin = h.spawnEnemy(0, 0, { isBoss: true, traits: [{ code: 11, dataId: 1, value: 0.5 }] });
    $gameMap.performHeroSpinAttack();
    assert($gameMap._arpgPopups.some((p) => p.text.includes('RESIST')), 'spin should mark RESIST');
    assert(resistSpin._arpg.hp < 500, 'spin should damage enemy');

    h.reset(0, 0);
    const primary = h.spawnEnemy(0, 0, { isBoss: true });
    h.spawnEnemy(1, 0, { isBoss: true, traits: [{ code: 11, dataId: 4, value: 0.4 }] });
    $gameMap.applyHeroProjectileHit({ kind: 'spell', spellId: 17, elemId: 4, vx: 0.2, vy: 0 }, primary);
    assert($gameMap._arpgPopups.some((p) => p.text.includes('RESIST')), 'chain lightning secondary should mark RESIST');

    // 4. Drop tables kind 1/2/3
    h.reset(0, 0);
    const loot = h.spawnEnemy(0, 0, {
        dropItems: [
            { kind: 1, dataId: 7, denominator: 1 },
            { kind: 2, dataId: 4, denominator: 1 },
            { kind: 3, dataId: 3, denominator: 1 },
        ],
    });
    const origRand = Math.random;
    Math.random = () => 0;
    try {
        $gameMap.killArpgEnemy(loot);
    } finally {
        Math.random = origRand;
    }
    assert(h.gained.includes('史莱姆凝胶') && h.gained.includes('精制铁剑') && h.gained.includes('旅人披风'),
        `drops kind 1/2/3 failed: ${h.gained.join(',')}`);

    // 5. Spriteset_Map projectile _paintKey redraw on parry (#ffd700)
    const noop = () => {};
    const layer = () => ({ addChild: noop, removeChild: noop });
    const spMap = Object.create(Spriteset_Map.prototype);
    spMap._arpgLayer = layer();
    spMap._arpgTelegraphLayer = layer();
    spMap._arpgVfxSprites = {};
    spMap._arpgEnemyBars = {};
    spMap._arpgEnemyWarns = {};
    spMap._arpgFanWarns = {};
    spMap._arpgSpikes = {};
    spMap._arpgWindmills = {};
    spMap._arpgSparkBitmaps = {};
    spMap._arpgPickupBitmaps = {};
    spMap._arpgSlashSprite = { visible: false };
    spMap._arpgWeaponSprite = { visible: false };
    spMap._arpgShieldSprite = { visible: false };
    spMap._arpgChargeSprite = { visible: false };
    spMap._arpgPromptSprite = { visible: false };
    $gameMap._events = [];
    $gameMap._arpgPickups = [];
    $gameMap._arpgRings = [];
    $gameMap._arpgAfterimages = [];
    $gameMap._arpgParticles = [];
    $gameMap._arpgPopups = [];
    $gameMap._arpgSlashes = [];
    const shot = { uid: 99, removed: false, kind: 'enemyOrb', color: '#ff5555', radius: 10, x: 1, y: 1, angle: 0 };
    $gameMap._arpgProjectiles = [shot];
    spMap.updateArpgOverlayLayer();
    const spr = spMap._arpgVfxSprites[99];
    const oldBmp = spr.bitmap;
    shot.kind = 'reflected';
    shot.color = '#ffd700';
    spMap.updateArpgOverlayLayer();
    assert(oldBmp.destroyed, 'recolored projectile should destroy old bitmap');
    assert(spr._paintKey === 'reflected|#ffd700|', `expected paintKey reflected|#ffd700|, got ${spr._paintKey}`);
    assert(spr.bitmap !== oldBmp && spr.bitmap.colors.includes('#ffd700'), 'recolored projectile should redraw #ffd700');
}

function main() {
    const h = createHarness(process.argv[2]);
    testWallSlamAndHyperarmor(h);
    testChargeSpinVisualsAndAiming(h);
    testSlashArcRadiusScaling(h);
    testPr10RegressionsInStrictHarness(h);
    process.stdout.write(JSON.stringify({ ok: true }) + '\n');
}

main();
