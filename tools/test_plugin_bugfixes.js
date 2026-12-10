/**
 * Loads ZeldaActionRPG.js against a tiny RPG Maker stub and checks the
 * plugin bugs fixed on this branch. Run from the repo root:
 *   node tools/test_plugin_bugfixes.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(
    path.join(__dirname, '../game/js/plugins/ZeldaActionRPG.js'),
    'utf8'
);

function noop() {}

function Bitmap(width, height) {
    this.width = width;
    this.height = height;
    this.colors = [];
    this.destroyed = false;
    var self = this;
    this.context = {
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        bezierCurveTo: noop,
        arc: noop,
        fill: noop,
        stroke: noop,
        clearRect: noop,
        fillRect: noop,
        strokeRect: noop,
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        createRadialGradient: function() {
            return {
                addColorStop: function(_stop, color) {
                    self.colors.push(color);
                }
            };
        }
    };
}
Bitmap.prototype.clear = noop;
Bitmap.prototype.fillRect = noop;
Bitmap.prototype.gradientFillRect = noop;
Bitmap.prototype.drawText = function(text) { this.lastText = text; };
Bitmap.prototype._setDirty = noop;
Bitmap.prototype.destroy = function() { this.destroyed = true; };

function Sprite(bitmap) {
    this.bitmap = bitmap || null;
    this.anchor = { x: 0, y: 0 };
    this.scale = { x: 1, y: 1 };
    this.visible = true;
    this.opacity = 255;
    this.rotation = 0;
    this.x = 0;
    this.y = 0;
}
Sprite.prototype.setFrame = noop;
Sprite.prototype.setBlendColor = noop;

function actorState(hp, mhp, mp, mmp) {
    return {
        name: function() { return '韩'; },
        level: 1,
        hp: hp,
        mhp: mhp,
        mp: mp,
        mmp: mmp,
        atk: 30,
        def: 10,
        mat: 20,
        mdf: 8,
        gainHp: function(value) {
            this.hp = Math.max(0, Math.min(this.mhp, this.hp + value));
        },
        gainMp: function(value) {
            this.mp = Math.max(0, Math.min(this.mmp, this.mp + value));
        },
        weapons: function() { return [{ id: 1, name: '见习短剑', iconIndex: 1, traits: [] }]; },
        armors: function() { return []; }
    };
}

const counts = {};
const gained = [];
let buzzed = 0;
const actor = actorState(40, 200, 10, 80);

const sandbox = {
    console: console,
    Math: Math,
    Number: Number,
    String: String,
    Boolean: Boolean,
    Array: Array,
    Object: Object,
    RegExp: RegExp,
    Error: Error,
    Infinity: Infinity,
    NaN: NaN,
    isNaN: isNaN,
    parseInt: parseInt,
    Bitmap: Bitmap,
    Sprite: Sprite,
    PluginManager: { parameters: function() { return {}; } },
    Input: {
        keyMapper: {},
        clear: noop,
        _onKeyDown: noop,
        _onKeyUp: noop,
        isPressed: function() { return false; },
        isTriggered: function() { return false; }
    },
    TouchInput: {
        isPressed: function() { return false; },
        isTriggered: function() { return false; },
        clear: noop
    },
    Window_Base: function Window_Base() {},
    Game_CharacterBase: function Game_CharacterBase() {},
    Game_System: function Game_System() {},
    Game_Event: function Game_Event() {},
    Game_Map: function Game_Map() {},
    Game_Player: function Game_Player() {},
    Game_Temp: function Game_Temp() {},
    Scene_Map: function Scene_Map() {},
    Sprite_Character: function Sprite_Character() {},
    Spriteset_Map: function Spriteset_Map() {},
    AudioManager: { playSe: noop },
    SoundManager: { playBuzzer: function() { buzzed += 1; } },
    $dataItems: [],
    $dataWeapons: [],
    $dataArmors: [],
    $gameVariables: { value: function() { return 0; }, setValue: noop },
    $gameSwitches: { value: function() { return false; }, setValue: noop },
    $gameScreen: { startFlash: noop, startShake: noop, startTint: noop },
    $gamePlayer: { _realX: 0, _realY: 0, x: 0, y: 0, direction: function() { return 2; } },
    $gameParty: {
        leader: function() { return actor; },
        numItems: function(item) { return item ? (counts[item.id] || 0) : 0; },
        loseItem: function(item, amount) { counts[item.id] = (counts[item.id] || 0) - amount; },
        gainItem: function(item, amount) {
            counts[item.id] = (counts[item.id] || 0) + amount;
            gained.push(item.name);
        },
        gainGold: noop,
        gold: function() { return 30; }
    },
    $gameSystem: null,
    $gameMap: null,
    $gameTemp: null,
    $gameMessage: { isBusy: function() { return false; }, scrollMode: function() { return false; } }
};
sandbox.Window_Base.prototype = { drawActorFace: noop, initialize: noop };
sandbox.Game_CharacterBase.prototype = { locate: noop, updateMove: noop };
sandbox.Game_System.prototype = { initialize: noop };
sandbox.Game_Event.prototype = { setupPage: noop, start: noop, updateSelfMovement: noop };
sandbox.Game_Map.prototype = { setup: noop, update: noop };
sandbox.Game_Player.prototype = {
    getInputDirection: function() { return 0; },
    moveByInput: noop,
    realMoveSpeed: function() { return 4; },
    triggerButtonAction: function() { return false; }
};
sandbox.Game_Temp.prototype = { setDestination: noop };
sandbox.Scene_Map.prototype = { start: noop, updateScene: noop, createAllWindows: noop };
sandbox.Sprite_Character.prototype = { update: noop };
sandbox.Spriteset_Map.prototype = { createLowerLayer: noop, update: noop };
sandbox.global = sandbox;

vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: 'ZeldaActionRPG.js' });

function assert(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

function popupTexts(map) {
    return (map._arpgPopups || []).map(function(popup) { return popup.text; });
}

function freshMap() {
    const map = Object.create(sandbox.Game_Map.prototype);
    map._arpgPopups = [];
    map._arpgProjectiles = [];
    map._arpgSlashes = [];
    map._arpgRings = [];
    map._arpgParticles = [];
    map._arpgPickups = [];
    map._arpgAfterimages = [];
    map._arpgVfxSeq = 1;
    map._arpgSwordCd = 0;
    map._arpgMagicCd = 0;
    map._arpgDashCd = 0;
    map._arpgDashFrames = 0;
    map._arpgInvincible = 0;
    map._arpgCombo = 0;
    map._arpgComboTimer = 0;
    map._arpgHitstop = 0;
    map._arpgGuarding = false;
    map._arpgChargeFrames = 0;
    map._events = [];
    map.events = function() { return this._events; };
    map.isArpgProjectileBlocked = function() { return false; };
    map.isEventRunning = function() { return false; };
    map.adjustX = function(x) { return x; };
    map.adjustY = function(y) { return y; };
    map.tileWidth = function() { return 48; };
    map.tileHeight = function() { return 48; };
    sandbox.$gameMap = map;
    return map;
}

function prop(kind, x, y) {
    return {
        _realX: x,
        _realY: y,
        x: x,
        y: y,
        _erased: false,
        refresh: noop,
        isArpgEnemy: function() { return false; },
        isArpgBreakable: function() { return kind === 'break'; },
        isArpgTorch: function() { return kind === 'torch'; },
        isArpgCracked: function() { return kind === 'crack'; },
        isArpgSpike: function() { return false; },
        _arpgBreakable: kind === 'break' ? { kind: 'bush', broken: false } : null,
        _arpgTorch: kind === 'torch' ? { switchId: 46 } : null,
        _arpgCracked: kind === 'crack' ? { switchId: 3, lastHintFrame: -999 } : null
    };
}

function enemy(x, y, traits) {
    return {
        _realX: x,
        _realY: y,
        x: x,
        y: y,
        isMoving: function() { return false; },
        canPass: function() { return false; },
        moveStraight: noop,
        isArpgEnemy: function() { return !this._arpg.dead; },
        isArpgBreakable: function() { return false; },
        isArpgTorch: function() { return false; },
        isArpgCracked: function() { return false; },
        isArpgSpike: function() { return false; },
        _arpg: {
            enemyId: 1,
            isBoss: true,
            isDummy: false,
            dead: false,
            hp: 500,
            mhp: 500,
            def: 0,
            mdf: 0,
            db: { traits: traits || [], dropItems: [] }
        }
    };
}

sandbox.$dataItems[1] = { id: 1, name: '治疗药' };
sandbox.$dataItems[2] = { id: 2, name: '高级治疗药' };
sandbox.$dataItems[12] = { id: 12, name: '秘制红茶' };
sandbox.$dataItems[13] = { id: 13, name: '战地干粮' };
sandbox.$dataItems[7] = { id: 7, name: '史莱姆凝胶' };
sandbox.$dataWeapons[4] = { id: 4, name: '精制铁剑' };
sandbox.$dataArmors[3] = { id: 3, name: '旅人披风' };

const map = freshMap();

counts[13] = 4;
counts[1] = 0;
counts[2] = 0;
counts[12] = 0;
actor.hp = 200;
actor.mp = 10;

const hudTexts = [];
sandbox.Window_Base.prototype.initialize = function() {
    this.contents = {
        clear: noop,
        fillRect: noop,
        gradientFillRect: noop,
        drawText: function(text) { hudTexts.push(String(text)); },
        fontSize: 12
    };
    this.contentsWidth = function() { return 420; };
    this.contentsHeight = function() { return 100; };
};
sandbox.Window_Base.prototype.changeTextColor = noop;
sandbox.Window_Base.prototype.resetFontSettings = noop;
sandbox.Window_Base.prototype.drawActorFace = noop;
const scene = {
    _windowLayer: { children: [], addChildAt: noop },
    _messageWindow: null,
    addWindow: noop
};
sandbox.Scene_Map.prototype.createAllWindows.call(scene);
assert(hudTexts.some(function(text) { return text.indexOf('[H]×4') === 0; }),
    'HUD should count rations, drew ' + hudTexts.join(' / '));

map.performHeroQuickPotion();
assert(counts[13] === 3, 'full HP should drink a ration, left ' + counts[13]);
assert(actor.hp === 200, 'ration at full HP must not raise HP');
assert(actor.mp === 50, 'ration should restore 40 MP, mp=' + actor.mp);
const rationText = popupTexts(map).join('|');
assert(rationText.indexOf('战地干粮!') >= 0, 'popup should name the ration: ' + rationText);
assert(rationText.indexOf('+40 MP') >= 0, 'popup should show the MP actually gained: ' + rationText);
assert(rationText.indexOf('HP') < 0, 'popup should not claim HP that was not restored: ' + rationText);

map._arpgPopups = [];
buzzed = 0;
counts[1] = 2;
actor.hp = 80;
const mpBeforeBasic = actor.mp;
map.performHeroQuickPotion();
assert(counts[1] === 1, 'damaged HP should prefer the basic potion');
assert(counts[13] === 3, 'basic potion should not consume a ration');
assert(actor.hp === 200, 'basic potion should heal up to max HP');
assert(actor.mp === mpBeforeBasic, 'basic potion should not change MP');
const basicText = popupTexts(map).join('|');
assert(basicText.indexOf('+120 HP') >= 0, 'popup should show HP actually restored: ' + basicText);
assert(buzzed === 0, 'a successful drink should not buzz');

map._arpgPopups = [];
buzzed = 0;
counts[1] = 1;
counts[12] = 0;
counts[13] = 0;
actor.hp = 200;
actor.mp = 10;
map.performHeroQuickPotion();
assert(buzzed === 1, 'HP potions cannot restore missing MP');
assert(counts[1] === 1, 'a refused drink must not consume the potion');
assert(popupTexts(map).join('|').indexOf('没有恢复品') >= 0, 'missing MP item should say so');

const far = enemy(0.8, 0, []);
const near = enemy(0.2, 0, []);
map._events = [far, near];
map._arpgProjectiles = [{
    uid: 1,
    fromHero: true,
    kind: 'beam',
    elemId: 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    color: '#ffffff',
    core: '#ffffff',
    life: 10,
    pierceWall: false,
    mult: 0.72
}];
map.updateArpgCombat();
assert(near._arpg.hp < 500, 'nearest enemy should be hit, hp=' + near._arpg.hp);
assert(far._arpg.hp === 500, 'farther enemy listed first should be missed, hp=' + far._arpg.hp);

const farBush = prop('break', 0.7, 0);
const nearBush = prop('break', 0.2, 0);
map._events = [farBush, nearBush];
map._arpgProjectiles = [{
    uid: 2,
    fromHero: true,
    kind: 'beam',
    elemId: 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    color: '#ffffff',
    life: 10,
    pierceWall: false
}];
const random = Math.random;
Math.random = function() { return 0.99; };
try {
    map.updateArpgCombat();
} finally {
    Math.random = random;
}
assert(nearBush._arpgBreakable.broken, 'near bush should break');
assert(!farBush._arpgBreakable.broken, 'farther bush listed first should stay');

map._arpgPopups = [];
const resist = enemy(0, 0, [{ code: 11, dataId: 1, value: 0.5 }]);
map._events = [resist];
sandbox.$gamePlayer._realX = 0;
sandbox.$gamePlayer._realY = 0;
map.performHeroSpinAttack();
assert(popupTexts(map).some(function(text) { return text.indexOf('RESIST') >= 0; }),
    'a resisted spin should be marked RESIST, popups=' + popupTexts(map).join('|'));

map._arpgPopups = [];
const primary = enemy(0, 0, []);
const chained = enemy(1, 0, [{ code: 11, dataId: 4, value: 0.4 }]);
map._events = [primary, chained];
map.applyHeroProjectileHit({
    kind: 'spell',
    spellId: 17,
    elemId: 4,
    vx: 0.2,
    vy: 0
}, primary);
assert(popupTexts(map).some(function(text) { return text.indexOf('RESIST') >= 0; }),
    'chain splash should mark a thunder resist, popups=' + popupTexts(map).join('|'));

gained.length = 0;
const loot = enemy(0, 0, []);
loot._arpg.isBoss = false;
loot._arpg.exp = 0;
loot._arpg.gold = 0;
loot._arpg.killSwitch = 1;
loot._arpg.db.dropItems = [
    { kind: 1, dataId: 7, denominator: 1 },
    { kind: 2, dataId: 4, denominator: 1 },
    { kind: 3, dataId: 3, denominator: 1 }
];
loot._erased = false;
loot.refresh = noop;
Math.random = function() { return 0; };
try {
    map.killArpgEnemy(loot);
} finally {
    Math.random = random;
}
assert(gained.indexOf('史莱姆凝胶') >= 0, 'item drops should still be awarded: ' + gained.join(','));
assert(gained.indexOf('精制铁剑') >= 0, 'weapon drops should be awarded: ' + gained.join(','));
assert(gained.indexOf('旅人披风') >= 0, 'armor drops should be awarded: ' + gained.join(','));

const spriteset = Object.create(sandbox.Spriteset_Map.prototype);
function layer() {
    return { addChild: noop, removeChild: noop };
}
spriteset._arpgLayer = layer();
spriteset._arpgTelegraphLayer = layer();
spriteset._arpgVfxSprites = {};
spriteset._arpgEnemyBars = {};
spriteset._arpgEnemyWarns = {};
spriteset._arpgFanWarns = {};
spriteset._arpgSpikes = {};
spriteset._arpgWindmills = {};
spriteset._arpgSparkBitmaps = {};
spriteset._arpgPickupBitmaps = {};
spriteset._arpgSlashSprite = { visible: true };
spriteset._arpgWeaponSprite = { visible: true };
spriteset._arpgShieldSprite = { visible: true };
spriteset._arpgChargeSprite = { visible: true };
spriteset._arpgPromptSprite = { visible: true };
map._events = [];
map._arpgPickups = [];
map._arpgRings = [];
map._arpgAfterimages = [];
map._arpgParticles = [];
map._arpgPopups = [];
map._arpgSlashes = [];
const shot = {
    uid: 9,
    removed: false,
    kind: 'enemyOrb',
    color: '#ff5555',
    radius: 10,
    x: 1,
    y: 1,
    angle: 0
};
map._arpgProjectiles = [shot];
spriteset.updateArpgOverlayLayer();
const first = spriteset._arpgVfxSprites[9];
assert(first && first._paintKey.indexOf('#ff5555') >= 0, 'first paint should use the orb color');
assert(first.bitmap.colors.indexOf('#ff5555') >= 0, 'orb bitmap should include its color');
const firstBitmap = first.bitmap;
shot.kind = 'reflected';
shot.color = '#66ffff';
spriteset.updateArpgOverlayLayer();
assert(firstBitmap.destroyed, 'recolored projectile should release the old bitmap');
assert(first._paintKey.indexOf('reflected|#66ffff') === 0, 'paint key should follow the parry: ' + first._paintKey);
assert(first.bitmap !== firstBitmap, 'parry should rebuild the projectile sprite');
assert(first.bitmap.colors.indexOf('#66ffff') >= 0, 'reflected shot should draw cyan');

console.log('plugin bugfix checks passed');
