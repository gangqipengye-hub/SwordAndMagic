'use strict';

const fs = require('fs');
const vm = require('vm');

const pluginPath = process.argv[2];
if (!pluginPath) {
    console.error('Usage: node tools/test_enemy_ai_windup.js path/to/ZeldaActionRPG.js');
    process.exit(1);
}

function assert(cond, message) {
    if (!cond) throw new Error(message);
}

function makeFakeContext2D() {
    return {
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        beginPath() {},
        closePath() {},
        moveTo() {},
        lineTo() {},
        arc() {},
        fill() {},
        stroke() {},
        fillRect() {},
        strokeRect() {},
        clearRect() {},
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: ''
    };
}

function installRpgMakerStubs() {
    global.PluginManager = { parameters: function() { return {}; } };
    global.Input = {
        clear: function() {},
        _onKeyDown: function() {},
        _onKeyUp: function() {},
        isPressed: function() { return false; },
        isTriggered: function() { return false; },
        keyMapper: {}
    };
    global.TouchInput = { isPressed: function() { return false; }, isTriggered: function() { return false; }, clear: function() {} };
    global.ConfigManager = { alwaysDash: false };
    global.Graphics = { frameCount: 0 };
    global.Bitmap = function(w, h) {
        this.width = w || 1;
        this.height = h || 1;
        this.context = makeFakeContext2D();
        this.destroyed = false;
    };
    global.Bitmap.prototype = {
        clear: function() {},
        fillRect: function() {},
        drawText: function() {},
        _setDirty: function() {},
        destroy: function() { this.destroyed = true; }
    };
    global.Sprite = function(bmp) {
        this.bitmap = bmp || null;
        this.anchor = { x: 0, y: 0 };
        this.scale = { x: 1, y: 1 };
        this.children = [];
        this.parent = null;
        this.x = 0;
        this.y = 0;
        this.z = 0;
        this.rotation = 0;
        this.opacity = 255;
        this.visible = true;
        this.destroyed = false;
    };
    global.Sprite.prototype = {
        addChild: function(c) { c.parent = this; this.children.push(c); },
        removeChild: function(c) {
            const idx = this.children.indexOf(c);
            if (idx >= 0) this.children.splice(idx, 1);
            c.parent = null;
        },
        setFrame: function() {},
        destroy: function() { this.destroyed = true; }
    };
    global.PIXI = {
        Graphics: function() {
            this.children = [];
            this.parent = null;
            this.x = 0;
            this.y = 0;
            this.alpha = 1;
            this.lines = [];
            this.circles = [];
            this.destroyed = false;
        }
    };
    global.PIXI.Graphics.prototype = {
        clear: function() { this.lines.length = 0; this.circles.length = 0; },
        lineStyle: function(w, c, a) { this._style = { w, c, a }; },
        moveTo: function(x, y) { this._mx = x; this._my = y; },
        lineTo: function(x, y) { this.lines.push({ from: [this._mx, this._my], to: [x, y], style: this._style }); },
        drawCircle: function(x, y, r) { this.circles.push({ x, y, r }); },
        destroy: function() { this.destroyed = true; }
    };
    global.ImageManager = {
        loadSystem: function() { return { isReady: function() { return true; }, width: 48, height: 48 }; },
        loadFace: function() { return { isReady: function() { return true; } }; },
        loadPicture: function() { return { isReady: function() { return true; } }; },
        reservePicture: function() { return { isReady: function() { return true; } }; }
    };
    global.Window_Base = function() {};
    global.Window_Base._faceWidth = 144;
    global.Window_Base._faceHeight = 144;
    global.Window_Base.prototype = { drawActorFace: function() {} };
    global.Game_System = function() {};
    global.Game_System.prototype = { initialize: function() {} };
    global.Game_CharacterBase = function() {};
    global.Game_CharacterBase.prototype = {
        locate: function(x, y) { this._x = x; this._y = y; this._realX = x; this._realY = y; },
        isMoving: function() { return this._realX !== this._x || this._realY !== this._y; },
        realMoveSpeed: function() { return this._moveSpeed == null ? 4 : this._moveSpeed; },
        distancePerFrame: function() { return Math.pow(2, this.realMoveSpeed()) / 256; },
        updateMove: function() {
            const step = this.distancePerFrame();
            if (this._x < this._realX) this._realX = Math.max(this._realX - step, this._x);
            if (this._x > this._realX) this._realX = Math.min(this._realX + step, this._x);
            if (this._y < this._realY) this._realY = Math.max(this._realY - step, this._y);
            if (this._y > this._realY) this._realY = Math.min(this._realY + step, this._y);
        },
        setDirection: function(d) { this._dir = d; },
        direction: function() { return this._dir || 2; }
    };
    global.Game_Character = global.Game_CharacterBase;
    global.Game_Event = function() {};
    global.Game_Event.prototype = Object.create(global.Game_CharacterBase.prototype);
    global.Game_Event.prototype.setupPage = function() {};
    global.Game_Event.prototype.start = function() {};
    global.Game_Event.prototype.updateSelfMovement = function() {};
    global.Game_Map = function() {};
    global.Game_Map.prototype = {
        setup: function() {},
        update: function() {},
        tileWidth: function() { return 48; },
        tileHeight: function() { return 48; }
    };
    global.Game_Player = function() {};
    global.Game_Player.prototype = Object.create(global.Game_CharacterBase.prototype);
    global.Game_Player.prototype.getInputDirection = function() { return 0; };
    global.Game_Player.prototype.moveByInput = function() {};
    global.Game_Player.prototype.realMoveSpeed = function() { return 4; };
    global.Game_Player.prototype.triggerButtonAction = function() { return false; };
    global.Game_Temp = function() {};
    global.Game_Temp.prototype = { setDestination: function() {}, clearDestination: function() {} };
    global.Scene_Map = function() {};
    global.Scene_Map.prototype = {
        start: function() {},
        updateScene: function() {},
        createAllWindows: function() {}
    };
    global.Sprite_Character = function() {};
    global.Sprite_Character.prototype = { update: function() {} };
    global.Spriteset_Map = function() {};
    global.Spriteset_Map.prototype = { createLowerLayer: function() {}, update: function() {} };
    global.AudioManager = { playSe: function() {} };
    global.$gameVariables = { value: function() { return 0; }, setValue: function() {} };
    global.$gameSwitches = { value: function() { return true; }, setValue: function() {} };
    global.$gameParty = { leader: function() { return null; } };
    global.$gameScreen = { startShake: function() {}, startTint: function() {}, startFlash: function() {} };
}

function makeMap() {
    const map = Object.create(Game_Map.prototype);
    map._events = [];
    map._arpgProjectiles = [];
    map._arpgVfxSeq = 1;
    map._arpgCombo = 0;
    map.hurts = 0;
    map.blasts = 0;
    map.events = function() { return this._events; };
    map.isEventRunning = function() { return false; };
    map.tileWidth = function() { return 48; };
    map.tileHeight = function() { return 48; };
    map.spawnArpgPopup = function() {};
    map.spawnArpgSparks = function() {};
    map.spawnShockwaveRing = function() {};
    map.hurtHeroByEnemy = function() { map.hurts++; };
    map.hurtHeroByBossBlast = function() { map.blasts++; };
    map.arpgEnemyOrbTravel = function() { return 6; };
    global.$gameMap = map;
    return map;
}

function placePlayer(x, y) {
    global.$gamePlayer = { x: x, y: y, _realX: x, _realY: y, direction: function() { return 2; } };
}

function makeEnemy(id, extra) {
    const ev = Object.create(Game_Event.prototype);
    ev.x = 0;
    ev.y = 0;
    ev._x = 0;
    ev._y = 0;
    ev._realX = 0;
    ev._realY = 0;
    ev._erased = false;
    ev._eventId = extra && extra._eventId ? extra._eventId : id + 100;
    ev._dir = 2;
    ev._moving = false;
    ev._moveSpeed = 3;
    ev._block = false;
    ev._succeeded = true;
    ev._toward = 0;
    ev._away = 0;
    ev._random = 0;
    ev._moved = null;
    ev.eventId = function() { return this._eventId; };
    ev.direction = function() { return this._dir; };
    ev.setDirection = function(d) { this._dir = d; };
    ev.isMoving = function() { return this._moving; };
    ev.setMoveSpeed = function(s) { this._moveSpeed = s; };
    ev.moveStraight = function(d) {
        this._moved = d;
        this._dir = d;
        this._succeeded = !this._block;
        if (this._succeeded) {
            const dx = d === 6 ? 1 : (d === 4 ? -1 : 0);
            const dy = d === 2 ? 1 : (d === 8 ? -1 : 0);
            this._x = this.x + dx;
            this._y = this.y + dy;
            this.x = this._x;
            this.y = this._y;
        }
    };
    ev.isMovementSucceeded = function() { return this._succeeded !== false; };
    ev.canPass = function() { return !this._block; };
    ev.moveTowardPlayer = function() { this._toward++; };
    ev.moveAwayFromPlayer = function() { this._away++; };
    ev.moveRandom = function() { this._random++; };
    ev._arpg = Object.assign({
        enemyId: id,
        isBoss: false,
        isDummy: false,
        hp: 200,
        mhp: 200,
        atk: 12,
        def: 4,
        mat: 15,
        mdf: 4,
        agi: 12,
        attackCd: 0,
        shotCd: 999,
        chargeCd: 999,
        chargingTimer: 0,
        fanCast: null,
        dashSteps: 0,
        dashDir: 2,
        stunTimer: 0,
        phase2: false,
        slowTimer: 0,
        burnTimer: 0,
        burnTick: 0,
        hurtFlash: 0,
        recoil: 0,
        recoilX: 0,
        recoilY: 0,
        knockback: null,
        meleeWindup: 0,
        meleeRecover: 0,
        shotWindup: null,
        shotRecover: 0,
        dashRecover: 0,
        dead: false
    }, extra || {});
    return ev;
}

function run(name, fn) {
    fn();
    console.log('ok', name);
}

installRpgMakerStubs();
vm.runInThisContext(fs.readFileSync(pluginPath, 'utf8'), { filename: pluginPath });

run('player walk, dodge, hitstop and shield helpers stay put', function() {
    const speed = Game_Player.prototype.realMoveSpeed.toString();
    assert(speed.indexOf('DASH_MOVE_SPEED') !== -1 && speed.indexOf('HERO_WALK_SLOWDOWN') !== -1 && speed.indexOf('HERO_GUARD_SLOWDOWN') !== -1, speed);
    const dash = Game_Map.prototype.performHeroDash.toString();
    assert(dash.indexOf('_arpgDashCd = 34') !== -1, 'dash cooldown changed');
    const sword = Game_Map.prototype.performHeroSwordAttack.toString();
    assert(sword.indexOf('IMPACT_HEAVY') !== -1 && sword.indexOf('IMPACT_FINISHER') !== -1 && sword.indexOf('IMPACT_SLASH') !== -1, 'player hitstop changed');
    const hurt = Game_Map.prototype.hurtHeroByEnemy.toString();
    assert(hurt.indexOf('IMPACT_PARRY') !== -1 && hurt.indexOf('stunTimer = 50') !== -1, 'parry changed');
    const guard = Game_Map.prototype.isHeroBlockingSource.toString();
    assert(guard.indexOf('dot >= -0.2') !== -1, 'shield arc changed');
});

run('melee windup hits only after the tell, then recovers', function() {
    const map = makeMap();
    placePlayer(0.5, 0);
    const ev = makeEnemy(1);
    delete ev._arpg.meleeWindup;
    ev.updateArpgAi();
    assert(ev._arpg.meleeWindup > 0, 'windup did not start');
    assert(map.hurts === 0, 'damage landed on the tell frame');
    assert(ev._toward === 0, 'enemy chased during windup');
    const frames = ev._arpg.meleeWindup;
    for (let i = 0; i < frames; i++) ev.updateArpgAi();
    assert(map.hurts === 1, 'swing did not connect');
    assert(ev._arpg.meleeRecover > 0, 'no recovery');
    assert(ev.direction() === 6, 'swing did not face the player');
    const recover = ev._arpg.meleeRecover;
    ev.updateArpgAi();
    assert(map.hurts === 1, 'recovery frame attacked again');
    assert(ev._arpg.meleeRecover === recover - 1, 'recovery did not tick');
});

run('a sidestep out of the committed arc whiffs', function() {
    const map = makeMap();
    placePlayer(0.5, 0);
    const ev = makeEnemy(1);
    ev.updateArpgAi();
    placePlayer(0, 0.7);
    const frames = ev._arpg.meleeWindup;
    for (let i = 0; i < frames; i++) ev.updateArpgAi();
    assert(map.hurts === 0, 'sidestep still got hit');
    assert(ev._arpg.meleeRecover > 0, 'whiff skipped recovery');
    assert(ev._arpg.meleeDir === 6, 'facing was not locked');
});

run('ranged aim is locked, hit cancels the unfired shot, and stun blocks movement/attacks', function() {
    const map = makeMap();
    placePlayer(3, 0);
    const ev = makeEnemy(8, { attackCd: 80, shotCd: 1, chargeCd: 999 });
    ev.updateArpgAi();
    assert(map._arpgProjectiles.length === 0, 'projectile skipped the windup');
    assert(ev._arpg.shotWindup && ev._arpg.shotWindup.remaining > 0, 'no aim state');
    placePlayer(0, 4);
    let guard = 0;
    while (map._arpgProjectiles.length === 0 && guard < 40) {
        ev.updateArpgAi();
        guard++;
    }
    assert(map._arpgProjectiles.length === 1, 'shot never released');
    const proj = map._arpgProjectiles[0];
    assert(proj.vx > 0.1 && Math.abs(proj.vy) < 0.03, 'aim tracked the player instead of the tell');
    assert(ev._arpg.shotRecover > 0, 'shot had no recovery');

    map._arpgProjectiles.length = 0;
    const again = makeEnemy(8, { attackCd: 80, shotCd: 1, chargeCd: 999, moveCd: 0 });
    placePlayer(3, 0);
    again.updateArpgAi();
    map.damageArpgEnemy(again, 9, 'normal', 1);
    assert(!again._arpg.shotWindup, 'hit did not cancel the aim');
    assert(again._arpg.stunTimer === 8 && again._arpg.recoil === 7, 'unified hitstun/recoil missing');
    assert(again._arpg.shotCd >= 40, 'cancelled shot could restart immediately');
    for (let i = 0; i < 8; i++) {
        again.updateArpgAi();
        assert(again._toward === 0 && again._away === 0 && !again._arpg.shotWindup, 'enemy moved or fired during hitstun');
    }
    for (let i = 0; i < 22; i++) again.updateArpgAi();
    assert(map._arpgProjectiles.length === 0, 'cancelled shot still fired');
});

run('boss blast lands on next frame and boss keeps hyperarmor on hit', function() {
    const map = makeMap();
    placePlayer(2, 0);
    const ev = makeEnemy(7, { isBoss: true, hp: 2200, mhp: 2200, chargingTimer: 1, chargeCd: 0, shotCd: 80 });
    ev.updateArpgAi();
    assert(ev._arpg.chargingTimer === 0, 'blast telegraph did not resolve');
    assert(map.blasts === 1, 'blast did not hurt');
    ev._arpg.chargingTimer = 30;
    ev._arpg.meleeWindup = 10;
    map.damageArpgEnemy(ev, 20, 'normal', 1);
    assert(ev._arpg.chargingTimer === 30, 'hit cancelled a boss blast');
    assert(ev._arpg.meleeWindup === 10, 'hit cancelled a boss melee windup');
    assert(ev._arpg.stunTimer === 0, 'boss gained hitstun on normal hit');
    assert(ev._arpg.recoil > 0 && ev._arpg.hurtFlash > 0, 'boss had no visual flinch');
});

run('a boss in melee range still gets a shot off between swings', function() {
    const map = makeMap();
    placePlayer(0.4, 0);
    const ev = makeEnemy(7, { isBoss: true, hp: 2200, mhp: 2200, shotCd: 1, chargeCd: 5000, attackCd: 0 });
    ev.updateArpgAi();
    assert(map._arpgProjectiles.length === 0, 'point-blank boss fired on the first frame');
    assert(ev._arpg.meleeWindup > 0, 'point-blank boss did not swing');
    let guard = 0;
    while (!ev._arpg.shotWindup && map._arpgProjectiles.length === 0 && guard < 120) {
        ev.updateArpgAi();
        guard++;
    }
    assert(ev._arpg.shotWindup || map._arpgProjectiles.length > 0, 'melee locked the boss out of shooting');
});

run('a distant boss shot is telegraphed before the orb exists', function() {
    const map = makeMap();
    placePlayer(3, 0);
    const ev = makeEnemy(7, { isBoss: true, shotCd: 1, chargeCd: 1000, chargingTimer: 0, moveCd: 99 });
    ev.updateArpgAi();
    assert(map._arpgProjectiles.length === 0 && ev._arpg.shotWindup, 'shotCd 1 skipped the tell');
    let guard = 0;
    while (map._arpgProjectiles.length === 0 && guard < 30) {
        ev.updateArpgAi();
        guard++;
    }
    assert(guard >= 8 && guard <= 20, 'windup length left the shield timing window: ' + guard);
    assert(map._arpgProjectiles[0].vx > 0, 'boss shot was not aimed at the player');
});

run('overlord fanCast telegraphs multi-ray fan before firing', function() {
    const map = makeMap();
    placePlayer(4, 0);
    const ev = makeEnemy(16, { isBoss: true, hp: 1000, mhp: 2200, phase2: true, shotCd: 1, chargeCd: 1000, chargingTimer: 0, moveCd: 99 });
    ev.updateArpgAi();
    assert(ev._arpg.fanCast && ev._arpg.fanCast.rays.length === 5, 'enraged fanCast did not create 5 rays');
    assert(map._arpgProjectiles.length === 0, 'fanCast fired without telegraph');
    map.damageArpgEnemy(ev, 10, 'normal', 1);
    assert(ev._arpg.fanCast && ev._arpg.stunTimer === 0, 'hit cancelled overlord fanCast');
    const rem = ev._arpg.fanCast.remaining;
    for (let i = 0; i < rem; i++) ev.updateArpgAi();
    assert(ev._arpg.fanCast === null && map._arpgProjectiles.length === 5, 'fanCast did not fire all 5 orbs');
});

run('charge recovery and wall stun', function() {
    const map = makeMap();
    placePlayer(8, 8);
    const ev = makeEnemy(3, { dashSteps: 1, dashDir: 6, chargeCd: 200 });
    ev.updateArpgAi();
    assert(ev._arpg.dashSteps === 0 && ev._arpg.dashRecover > 0, 'successful charge had no recovery');
    assert(ev._moved === 6, 'charge did not step');
    const recover = ev._arpg.dashRecover;
    ev.updateArpgAi();
    assert(ev._toward === 0 && ev._arpg.dashRecover === recover - 1, 'charge recovered by chasing');

    const wall = makeEnemy(12, { dashSteps: 1, dashDir: 4, chargeCd: 200 });
    wall._block = true;
    wall.updateArpgAi();
    assert(wall._arpg.stunTimer === 25, 'wall crash did not stun');
    assert(!(wall._arpg.dashRecover > 0), 'wall crash also took the success recovery');
});

run('a hit cancels an uncommitted charge tell', function() {
    const map = makeMap();
    placePlayer(3, 0);
    const ev = makeEnemy(3, { chargingTimer: 12, chargeCd: 0, attackCd: 40 });
    map.damageArpgEnemy(ev, 8, 'normal', 1);
    assert(ev._arpg.chargingTimer === 0 && ev._arpg.chargeCd >= 48, 'charge tell survived the hit');
    const dashing = makeEnemy(3, { dashSteps: 2, dashDir: 6, attackCd: 40 });
    map.damageArpgEnemy(dashing, 8, 'normal', 1);
    assert(dashing._arpg.dashSteps === 2, 'a dash already in motion was erased');
});

run('nova shows its circle before it bursts', function() {
    const map = makeMap();
    placePlayer(2, 0);
    const ev = makeEnemy(15, { chargeCd: 1, shotCd: 400, attackCd: 80 });
    ev.updateArpgAi();
    assert(ev._arpg.chargingTimer === 28 && map.blasts === 0, 'nova was instant');
    for (let i = 0; i < 27; i++) ev.updateArpgAi();
    assert(ev._arpg.chargingTimer > 0 && map.blasts === 0, 'nova burst early');
    ev.updateArpgAi();
    assert(ev._arpg.chargingTimer === 0 && map.blasts === 1, 'nova did not burst');
    assert(ev._arpg.chargeCd === 210, 'nova cooldown was not restored');
});

run('spear goblin keeps distance and a burn does not flinch', function() {
    const map = makeMap();
    placePlayer(1, 0);
    const ev = makeEnemy(8, { attackCd: 80, shotCd: 80, chargeCd: 999, moveCd: 0 });
    ev.updateArpgAi();
    assert(ev._away === 1 && ev._toward === 0, 'ranged enemy walked into the player');
    map.damageArpgEnemy(ev, 4, 'burn', 2);
    assert(!(ev._arpg.stunTimer > 0) && !(ev._arpg.recoil > 0), 'burn caused a flinch');
    assert(ev._arpg.hurtFlash === 8, 'burn flash missing');
});

run('unified knockback plants mid-step enemy, integrates 6-frame shove, and dummies do not flinch', function() {
    const map = makeMap();
    placePlayer(-1, 0);
    const ev = makeEnemy(1, { attackCd: 80, moveCd: 30 });
    map._events.push(ev);
    ev.x = 1; ev._x = 1; ev._realX = 0.2; ev._moving = true;
    map.damageArpgEnemy(ev, 6, 'normal', 1);
    map.knockbackArpgEnemy(ev, 1, 0);
    assert(ev._arpg.knockback && ev._moved === 6, 'knockback did not plant and start 6-frame slide');
    assert(ev._arpg.recoilX > 0, 'recoil direction missing');
    assert(ev.x === 1 && ev.y === 0, 'mid-step enemy did not plant to (0,0) then push to (1,0)');
    ev._moving = false;
    // During knockback, updateArpgAi does not move/attack or tick stunTimer
    ev.updateArpgAi();
    assert(ev._toward === 0 && ev._arpg.stunTimer === 8, 'AI ran during knockback');
    for (let i = 0; i < 6; i++) map.integrateArpgKnockbacks();
    assert(ev._arpg.knockback === null && ev._arpg.knockFrames === 6, 'knockback did not finish in 6 frames');
    assert(ev._arpg.recoil === 0 && ev._realX === 1, 'recoil or arrival not finalized');

    const dummy = makeEnemy(11, { isDummy: true, dummyBurstDmg: 0, dummyTimer: 0 });
    map.damageArpgEnemy(dummy, 6, 'normal', 1);
    assert(dummy._arpg.stunTimer === 0, 'dummy flinched');
    assert(dummy._arpg.hurtFlash === 14, 'dummy flash missing');
});

run('hit recoil shoves the sprite, squashes, flashes 255 white, and releases it', function() {
    makeMap();
    const ev = makeEnemy(1);
    ev._arpg.recoil = 7;
    ev._arpg.recoilX = 1;
    ev._arpg.recoilY = 0;
    ev._arpg.hurtFlash = 14;
    const spr = {
        scale: { x: 1, y: 1 },
        x: 0,
        y: 0,
        blend: null,
        setBlendColor: function(c) { this.blend = c; },
        _character: ev
    };
    Sprite_Character.prototype.update.call(spr);
    assert(spr.x === 20 && spr.scale.x > 1.15 && spr.scale.y < 0.85, 'no 20px recoil/squash pose');
    assert(spr.blend && spr.blend[0] === 255 && spr.blend[3] === 255, '255 white hit tint missing');
    ev._arpg.recoil = 0;
    ev._arpg.hurtFlash = 0;
    Sprite_Character.prototype.update.call(spr);
    assert(spr.scale.x === 1 && spr.scale.y === 1, 'sprite stayed squashed');
});

run('Spriteset_Map renders and cleans up melee marks, aim lines, nova circles, and fan warnings', function() {
    const map = makeMap();
    placePlayer(0, 0);
    map._arpgPickups = [];
    map._arpgRings = [];
    map._arpgAfterimages = [];
    map._arpgSlashes = [];
    map._arpgPopups = [];
    const ss = Object.create(Spriteset_Map.prototype);
    ss._tilemap = new Sprite();
    ss.worldToScreenX = function(x) { return x * 48; };
    ss.worldToScreenY = function(y) { return y * 48; };
    ss.createArpgOverlayLayer();

    const meleeEv = makeEnemy(1, { _eventId: 101, meleeWindup: 10 });
    const aimEv = makeEnemy(8, { _eventId: 102, shotWindup: { remaining: 8, max: 16, aim: 0.5, shots: [{ angle: 0.5, power: 15, color: '#e8b866' }] } });
    const novaEv = makeEnemy(15, { _eventId: 103, chargingTimer: 20 });
    const bossEv = makeEnemy(16, { _eventId: 104, isBoss: true, fanCast: { x: 2, y: 2, duration: 27, remaining: 14, rays: [{ angle: 0, length: 6 }, { angle: 0.23, length: 6 }] } });
    map._events.push(meleeEv, aimEv, novaEv, bossEv);

    ss.updateArpgOverlayLayer();
    assert(!!ss._arpgMeleeMarks[101], 'melee warning mark not created');
    assert(!!ss._arpgAimLines[102], 'aim line not created');
    assert(!!ss._arpgEnemyWarns[103], 'nova warning circle not created');
    assert(ss._arpgEnemyWarns[103].bitmap.width > 100, 'nova warning radius not scaled by NOVA_RADIUS');
    assert(!!ss._arpgFanWarns[104] && ss._arpgFanWarns[104].lines.length > 2, 'overlord fan warning not created');

    meleeEv._arpg.meleeWindup = 0;
    aimEv._arpg.shotWindup = null;
    novaEv._arpg.chargingTimer = 0;
    bossEv._arpg.fanCast = null;
    ss.updateArpgOverlayLayer();
    assert(Object.keys(ss._arpgMeleeMarks).length === 0, 'melee mark not cleaned up');
    assert(Object.keys(ss._arpgAimLines).length === 0, 'aim line not cleaned up');
    assert(Object.keys(ss._arpgEnemyWarns).length === 0, 'nova warning not cleaned up');
    assert(Object.keys(ss._arpgFanWarns).length === 0, 'fan warning not cleaned up');
});

console.log('Passed enemy windup, recovery, and hit-reaction checks.');
