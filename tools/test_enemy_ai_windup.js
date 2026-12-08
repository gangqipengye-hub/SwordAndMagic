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

function installRpgMakerStubs() {
    global.PluginManager = { parameters: function() { return {}; } };
    global.Input = {
        clear: function() {},
        _onKeyDown: function() {},
        _onKeyUp: function() {},
        isPressed: function() { return false; },
        keyMapper: {}
    };
    global.Window_Base = function() {};
    global.Window_Base._faceWidth = 144;
    global.Window_Base._faceHeight = 144;
    global.Window_Base.prototype = { drawActorFace: function() {} };
    global.Game_System = function() {};
    global.Game_System.prototype = { initialize: function() {} };
    global.Game_Event = function() {};
    global.Game_Event.prototype = {
        setupPage: function() {},
        start: function() {},
        updateSelfMovement: function() {}
    };
    global.Game_Map = function() {};
    global.Game_Map.prototype = { setup: function() {}, update: function() {} };
    global.Game_Player = function() {};
    global.Game_Player.prototype = {
        getInputDirection: function() { return 0; },
        moveByInput: function() {},
        realMoveSpeed: function() { return 4; },
        triggerButtonAction: function() { return false; }
    };
    global.Game_Temp = function() {};
    global.Game_Temp.prototype = { setDestination: function() {} };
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
    global.$gameScreen = { startShake: function() {}, startTint: function() {}, startFlash: function() {} };
}

function makeMap() {
    const map = Object.create(Game_Map.prototype);
    map._arpgProjectiles = [];
    map._arpgVfxSeq = 1;
    map._arpgCombo = 0;
    map.hurts = 0;
    map.blasts = 0;
    map.isEventRunning = function() { return false; };
    map.spawnArpgPopup = function() {};
    map.spawnArpgSparks = function() {};
    map.spawnShockwaveRing = function() {};
    map.hurtHeroByEnemy = function() { map.hurts++; };
    map.hurtHeroByBossBlast = function() { map.blasts++; };
    global.$gameMap = map;
    return map;
}

function placePlayer(x, y) {
    global.$gamePlayer = { x: x, y: y, _realX: x, _realY: y };
}

function makeEnemy(id, extra) {
    const ev = Object.create(Game_Event.prototype);
    ev.x = 0;
    ev.y = 0;
    ev._realX = 0;
    ev._realY = 0;
    ev._erased = false;
    ev._dir = 2;
    ev._moving = false;
    ev._speed = 0;
    ev._block = false;
    ev._succeeded = true;
    ev._toward = 0;
    ev._away = 0;
    ev._random = 0;
    ev._moved = null;
    ev.direction = function() { return this._dir; };
    ev.setDirection = function(d) { this._dir = d; };
    ev.isMoving = function() { return this._moving; };
    ev.setMoveSpeed = function(s) { this._speed = s; };
    ev.moveStraight = function(d) {
        this._moved = d;
        this._dir = d;
        this._succeeded = !this._block;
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
    assert(speed.indexOf('return 6') !== -1 && speed.indexOf('3.2') !== -1, speed);
    const dash = Game_Map.prototype.performHeroDash.toString();
    assert(dash.indexOf('_arpgDashCd = 34') !== -1, 'dash cooldown changed');
    const sword = Game_Map.prototype.performHeroSwordAttack.toString();
    assert(sword.indexOf('heavyHit ? 3 : 2') !== -1, 'player hitstop changed');
    const hurt = Game_Map.prototype.hurtHeroByEnemy.toString();
    assert(hurt.indexOf('_arpgHitstop = 3') !== -1 && hurt.indexOf('stunTimer = 50') !== -1, 'parry changed');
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

run('ranged aim is locked, and a hit cancels the unfired shot', function() {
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
    const again = makeEnemy(8, { attackCd: 80, shotCd: 1, chargeCd: 999 });
    placePlayer(3, 0);
    again.updateArpgAi();
    map.damageArpgEnemy(again, 9, 'normal', 1);
    assert(!again._arpg.shotWindup, 'hit did not cancel the aim');
    assert(again._arpg.hitStun > 0 && again._arpg.hitRecoil > 0, 'no hit reaction');
    assert(again._arpg.shotCd >= 40, 'cancelled shot could restart immediately');
    for (let i = 0; i < 30; i++) again.updateArpgAi();
    assert(map._arpgProjectiles.length === 0, 'cancelled shot still fired');
});

run('boss blast still lands on the next frame and is not cancelled by a hit', function() {
    const map = makeMap();
    placePlayer(2, 0);
    const ev = makeEnemy(7, { isBoss: true, hp: 2200, mhp: 2200, chargingTimer: 1, chargeCd: 0, shotCd: 80 });
    ev.updateArpgAi();
    assert(ev._arpg.chargingTimer === 0, 'blast telegraph did not resolve');
    assert(map.blasts === 1, 'blast did not hurt');
    ev._arpg.chargingTimer = 30;
    map.damageArpgEnemy(ev, 20, 'normal', 1);
    assert(ev._arpg.chargingTimer === 30, 'hit cancelled a boss blast');
    assert(ev._arpg.hitStun > 0 && ev._arpg.hitRecoil > 0, 'boss had no flinch');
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
    assert(!(ev._arpg.hitStun > 0), 'burn caused a flinch');
    assert(ev._arpg.hurtFlash === 8, 'burn flash missing');
});

run('knockback waits until the slide finishes, dummies do not flinch', function() {
    const map = makeMap();
    placePlayer(-1, 0);
    const ev = makeEnemy(1, { attackCd: 80, moveCd: 30 });
    ev._moving = true;
    map.damageArpgEnemy(ev, 6, 'normal', 1);
    map.knockbackArpgEnemy(ev, 1, 0);
    assert(ev._arpg.pendingKnock && ev._moved === null, 'knockback cut the current step');
    assert(ev._arpg.hitDx > 0, 'recoil direction missing');
    ev._moving = false;
    ev.updateArpgAi();
    assert(ev._moved === 6, 'queued knockback did not play');

    const dummy = makeEnemy(11, { isDummy: true, dummyBurstDmg: 0, dummyTimer: 0 });
    map.damageArpgEnemy(dummy, 6, 'normal', 1);
    assert(!(dummy._arpg.hitStun > 0), 'dummy flinched');
    assert(dummy._arpg.hurtFlash === 14, 'dummy flash missing');
});

run('hit recoil shoves the sprite and then releases it', function() {
    makeMap();
    const ev = makeEnemy(1);
    ev._arpg.hitRecoil = 8;
    ev._arpg.hitDx = 1;
    ev._arpg.hitDy = 0;
    ev._arpg.hurtFlash = 6;
    const spr = {
        scale: { x: 1, y: 1 },
        x: 0,
        y: 0,
        blend: null,
        setBlendColor: function(c) { this.blend = c; },
        _character: ev
    };
    Sprite_Character.prototype.update.call(spr);
    assert(spr.x > 0 && spr.scale.x > 1 && spr.scale.y < 1, 'no recoil pose');
    assert(spr.blend && spr.blend[0] === 255, 'hit tint missing');
    ev._arpg.hitRecoil = 0;
    ev._arpg.hurtFlash = 0;
    Sprite_Character.prototype.update.call(spr);
    assert(spr.scale.x === 1 && spr.scale.y === 1, 'sprite stayed squashed');
});

console.log('Passed enemy windup, recovery, and hit-reaction checks.');
