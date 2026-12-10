//=============================================================================
// ZeldaActionRPG.js
//=============================================================================
/*:
 * @plugindesc v3.0.0 塞尔达风格 ARPG 完整战斗系统（实体挥剑、蓄力旋风斩、L举盾/弹反、Shift闪避、割草掉心、怪物AI与图文HUD）
 * @author Antigravity ARPG Engine
 *
 * @param SwordCooldown
 * @text 挥剑冷却帧数
 * @type number
 * @min 8
 * @max 60
 * @default 16
 *
 * @param InvincibleFrames
 * @text 受伤无敌帧数
 * @type number
 * @min 15
 * @max 120
 * @default 45
 *
 * @help
 * ============================================================================
 * 操作说明（支持方向键与 WASD）
 * ============================================================================
 *   移动       : 方向键 / W A S D（支持鼠标点击移动）
 *   挥剑/旋风  : 轻按 J/空格 挥剑（满血射剑气）；按住 J/空格 蓄力释放 360° 旋风斩！
 *   举盾/弹反  : 按住 L 举盾格挡（75%~88%减伤）；举盾瞬间触发【精准弹反】反弹弹幕并震晕敌人！
 *   战术闪避   : 按 Shift 朝移动方向翻滚冲刺（附带无敌帧与残影）
 *   释放魔法   : K 键（释放元素魔法 / 圣光治愈）；Q 键切换魔法
 *   快捷喝药   : H 键（优先治疗药，其次秘制红茶/战地干粮）
 *   互动对话   : 靠近 NPC / 宝箱按 E / 空格 / Enter
 *   地刺停用   : 地刺可加 <arpgSpikeOffSwitch:开关ID>，开关为 ON 时停止伤害和显示
 *   敌人攻击   : 近战挥击、远程瞄准和冲锋都有前摇；出手后有短暂后摇。受击会后仰并打断未命中的前摇。
 * ============================================================================
 */

(function() {
    'use strict';

    var params = PluginManager.parameters('ZeldaActionRPG');
    var SWORD_COOLDOWN = Number(params['SwordCooldown'] || 16);
    var INVINCIBLE_FRAMES = Number(params['InvincibleFrames'] || 45);
    // Two physical keys may hold the same movement direction.
    var directionKeyPeer = {37:65,65:37,38:87,87:38,39:68,68:39,40:83,83:40};
    var movementDirections = {down:2, left:4, right:6, up:8};
    var heldDirectionKeys = Object.create(null);
    var heldDirections = [];
    var lastKeyboardDirection = 0;
    var keyboardPressId = 0;
    var heldShiftKeys = [];
    var shiftPressPending = false;
    var swordPressPending = false;
    var externalDirectionActive = Object.create(null);
    var externalShiftDown = false;
    var externalAttackDown = false;
    var keyboardAttackHeld = false;

    function hasKeyboardDirectionKey(dirName) {
        for (var code in heldDirectionKeys) {
            if (heldDirectionKeys[code] && Input.keyMapper[code] === dirName) return true;
        }
        return false;
    }

    // Mirror virtual joystick / gamepad Input._currentState transitions into heldDirections
    // and edge flags so touch controls share wall-slide, mid-stride turn, and buffer feel.
    function syncExternalInputEdges() {
        var dirs = ['down', 'left', 'right', 'up'];
        for (var i = 0; i < dirs.length; i++) {
            var name = dirs[i];
            var dir = movementDirections[name];
            var pressed = Input.isPressed(name);
            var keyHeld = hasKeyboardDirectionKey(name);
            if (pressed && !keyHeld && !externalDirectionActive[name]) {
                externalDirectionActive[name] = true;
                if (heldDirections.indexOf(dir) === -1) {
                    heldDirections.push(dir);
                    lastKeyboardDirection = dir;
                    keyboardPressId++;
                }
            } else if ((!pressed || keyHeld) && externalDirectionActive[name]) {
                externalDirectionActive[name] = false;
                if (!keyHeld) {
                    var index = heldDirections.indexOf(dir);
                    if (index !== -1) heldDirections.splice(index, 1);
                }
            }
        }

        var shiftDown = Input.isPressed('shift');
        if (shiftDown && heldShiftKeys.length === 0 && !externalShiftDown) {
            shiftPressPending = true;
        }
        externalShiftDown = shiftDown && heldShiftKeys.length === 0;

        var atkDown = Input.isPressed('arpgAttack');
        if (atkDown && !keyboardAttackHeld && !externalAttackDown) {
            swordPressPending = true;
        }
        externalAttackDown = atkDown && !keyboardAttackHeld;
    }

    var _Input_clear = Input.clear;
    Input.clear = function() {
        heldDirectionKeys = Object.create(null);
        heldDirections.length = 0;
        lastKeyboardDirection = 0;
        keyboardPressId = 0;
        heldShiftKeys.length = 0;
        shiftPressPending = false;
        externalDirectionActive = Object.create(null);
        externalShiftDown = false;
        externalAttackDown = false;
        keyboardAttackHeld = false;
        clearHeroSwordInput();
        if ($gameTemp) {
            $gameTemp._arpgTurnDirection = 0;
            $gameTemp._arpgQueuedDash = 0;
            $gameTemp._arpgKeyboardPressId = 0;
            $gameTemp._arpgLastDirection = 0;
            $gameTemp._arpgShiftDown = false;
            $gameTemp._arpgSwordButtonDown = false;
        }
        return _Input_clear.apply(this, arguments);
    };
    var _Input_onKeyDown = Input._onKeyDown;
    Input._onKeyDown = function(event) {
        var key = event.keyCode;
        if (this.keyMapper[key] === 'arpgAttack') {
            if (!this.isPressed('arpgAttack')) {
                if (event.repeat) return;
                swordPressPending = true;
            }
            keyboardAttackHeld = true;
        }
        if (this.keyMapper[key] === 'shift') {
            var location = event.location || 0;
            if (heldShiftKeys.indexOf(location) === -1) {
                if (event.repeat) return;
                if (heldShiftKeys.length === 0) shiftPressPending = true;
                heldShiftKeys.push(location);
            }
        }
        var result = _Input_onKeyDown.apply(this, arguments);
        var peer = directionKeyPeer[key];
        var direction = movementDirections[this.keyMapper[key]];
        if (peer && direction && !heldDirectionKeys[key]) {
            heldDirectionKeys[key] = true;
            if (heldDirections.indexOf(direction) === -1) {
                heldDirections.push(direction);
                lastKeyboardDirection = direction;
                keyboardPressId++;
            }
        }
        return result;
    };
    var _Input_onKeyUp = Input._onKeyUp;
    Input._onKeyUp = function(event) {
        var key = event.keyCode;
        if (this.keyMapper[key] === 'arpgAttack') {
            keyboardAttackHeld = false;
        }
        if (this.keyMapper[key] === 'shift') {
            var shiftIndex = heldShiftKeys.indexOf(event.location || 0);
            if (shiftIndex !== -1) heldShiftKeys.splice(shiftIndex, 1);
            if (heldShiftKeys.length > 0) return;
        }
        var peer = directionKeyPeer[key];
        delete heldDirectionKeys[key];
        if (peer && heldDirectionKeys[peer] && this.keyMapper[key] === this.keyMapper[peer]) return;
        if (peer) {
            var index = heldDirections.indexOf(movementDirections[this.keyMapper[key]]);
            if (index !== -1) heldDirections.splice(index, 1);
        }
        return _Input_onKeyUp.apply(this, arguments);
    };
    if (typeof Input.update === 'function') {
        var _Input_update = Input.update;
        Input.update = function() {
            syncExternalInputEdges();
            return _Input_update.apply(this, arguments);
        };
    }

    var DASH_BUFFER_FRAMES = 6;
    var SWORD_BUFFER_FRAMES = 6;
    var DASH_TILES = 2;
    // Speed 4 used to cross a tile in 16 frames. Other authored speeds keep the same ratio.
    var HERO_WALK_FRAMES = 24;
    var HERO_WALK_SLOWDOWN = Math.log(HERO_WALK_FRAMES / 16) / Math.LN2;
    // Sideways input no longer waits out the rest of a 24-frame tile.
    // Within the first 6 frames the step is given back, so a direction pressed one
    // frame late does not donate a whole extra tile. After that, the current tile
    // was already collision-checked and is finished in at most 6 equal frames.
    // Cutting the corner would leave the body off the grid or walk a blocked diagonal.
    var TURN_COMMIT_FRAMES = 6;
    // Close sub-1e-8 float arrival dust on the landing frame (from PR #25).
    var TILE_ARRIVAL_DUST = 1e-8;
    // Shield-walk stays this far below the slowed pace. Speed 4 used to guard at 3.2.
    var HERO_GUARD_SLOWDOWN = 0.8;
    var DASH_MOVE_SPEED = 6;
    // Connected swings hold still long enough to read, without eating the sword buffer.
    // poseAngle is the blade offset from facing, in radians, held for the whole hitstop.
    // poseSpin is how far a spin has turned, as a fraction of its full arc.
    var IMPACT_SLASH = { hitstop: 4, shakeFrames: 8, shakeMag: 4, lunge: 1.45, poseAngle: 0 };
    var IMPACT_HEAVY = { hitstop: 6, shakeFrames: 10, shakeMag: 5, lunge: 1.7, poseAngle: 0.35 };
    var IMPACT_FINISHER = { hitstop: 5, shakeFrames: 9, shakeMag: 5, lunge: 1.65, poseAngle: 0.2 };
    var IMPACT_SPIN = { hitstop: 7, shakeFrames: 11, shakeMag: 6, poseSpin: 0.25 };
    var IMPACT_PROJECTILE = { hitstop: 3, shakeFrames: 5, shakeMag: 3 };
    var IMPACT_BLOCK = { hitstop: 2, shakeFrames: 5, shakeMag: 2 };
    var IMPACT_PARRY = { hitstop: 5, shakeFrames: 9, shakeMag: 5 };
    var IMPACT_HERO_HURT = { hitstop: 3, shakeFrames: 8, shakeMag: 4 };
    var SHIELD_KICK_FRAMES = 5;
    var SHIELD_KICK_PIXELS = 7;
    var HERO_HURT_RECOIL_FRAMES = 6;
    var HERO_HURT_RECOIL_PIXELS = 10;
    var IMPACT_REFLECTED = { hitstop: 5, shakeFrames: 9, shakeMag: 5 };
    var SWING_BEATS = [
        { life: 13, pitch: 108, lungeScale: 1.00, swingDir: 1 },
        { life: 11, pitch: 122, lungeScale: 1.12, swingDir: -1 },
        { life: 15, pitch: 96, lungeScale: 1.25, swingDir: 1, finisher: true }
    ];
    var DODGE_SLASH = { life: 10, pitch: 128, lungeScale: 1.25, swingDir: 1 };
    // sin((frames / 8) * PI) is 1 here, so the body holds the extended hit instead of the windup.
    var LUNGE_CONTACT_FRAMES = 4;
    var HIT_RECOIL_FRAMES = 7;
    // Sprite lead on the hit frame. A real tile shove takes over once the freeze ends.
    var HIT_RECOIL_PIXELS = 20;
    var SWORD_HITSTUN = 8;
    // One open tile, after the existing hitstop. Speed 5.5 crosses it in 6 frames.
    var KNOCKBACK_SPEED = 5.5;
    // Whiff travel uses the sine. A connected hit holds the reach, then pulls back.
    var LUNGE_REACH_X = 16;
    var LUNGE_REACH_Y = 11;
    var STRIKE_RECOVER_FRAMES = 6;
    // Share of the contact reach. The negative samples are the follow-through.
    var STRIKE_RECOVER_SHAPE = [1, 0.62, 0.18, -0.34, -0.12, 0];

    // 键位映射：WASD 移动，J/空格挥剑与蓄力，K魔法，L举盾，Shift闪避，Q切法，H喝药，E对话，N雷达
    Input.keyMapper[87] = 'up';           // W
    Input.keyMapper[65] = 'left';         // A
    Input.keyMapper[83] = 'down';         // S
    Input.keyMapper[68] = 'right';        // D
    Input.keyMapper[74] = 'arpgAttack';   // J
    Input.keyMapper[75] = 'arpgMagic';    // K
    Input.keyMapper[76] = 'arpgGuard';    // L (Shield Guard / Parry)
    Input.keyMapper[81] = 'arpgSwitch';   // Q
    Input.keyMapper[72] = 'arpgPotion';   // H
    Input.keyMapper[69] = 'arpgInteract'; // E
    Input.keyMapper[78] = 'arpgRadar';    // N (Mini-Radar toggle)

    var ENEMY_ORB_SPEED = 0.14;
    var ENEMY_ORB_LIFE = 75;
    var ENEMY_ORB_HIT_RADIUS = 0.72;
    var OVERLORD_FAN_NORMAL = [-0.28, 0, 0.28];
    var OVERLORD_FAN_ENRAGED = [-0.46, -0.23, 0, 0.23, 0.46];
    var BOSS_BLAST_RADIUS = 2.75;
    var MELEE_START = 0.92;
    var MELEE_REACH = 1.08;
    var DASH_HIT_REACH = 0.9;
    var NOVA_RADIUS = 2.2;

    var SPELL_ORDER = [15, 16, 17, 19]; // 火球术, 冰锥术, 连锁雷弹, 圣光治愈

    var WEAPON_VISUALS = {
        1: { sheet: 'Weapons2', row: 4, col: 2, scale: 0.90, core: '#f4f7ff', rim: '#ff3b5c', beam: '#ff4d6d' }, // 见习短剑
        4: { sheet: 'Weapons1', row: 1, col: 2, scale: 0.96, core: '#ffffff', rim: '#66bbff', beam: '#b8e2ff' }, // 精制铁剑
        5: { sheet: 'Weapons1', row: 1, col: 2, scale: 1.00, core: '#fff5cc', rim: '#ff5522', beam: '#ff8833' }, // 炎纹铁剑
        6: { sheet: 'Weapons2', row: 4, col: 2, scale: 1.00, core: '#e6ffff', rim: '#ffee33', beam: '#66ffff' }, // 雷鸣铁剑
        7: { sheet: 'Weapons2', row: 4, col: 2, scale: 1.02, core: '#e8ddff', rim: '#aa66ff', beam: '#cc99ff' }, // 背带破风剑
        8: { sheet: 'Weapons1', row: 1, col: 2, scale: 1.06, core: '#fff0dd', rim: '#ff2255', beam: '#ff4477' }, // 天际线·赤霄
        9: { sheet: 'Weapons2', row: 4, col: 2, scale: 1.06, core: '#ffffff', rim: '#ffee33', beam: '#77ffff' }, // 苍穹雷神剑
        10: { sheet: 'Weapons1', row: 1, col: 2, scale: 1.10, core: '#fff5ee', rim: '#ff1e4d', beam: '#ff3366' } // 黑·天际线·终焉
    };

    function dirVec(d) {
        if (d === 2) return { x: 0, y: 1 };
        if (d === 4) return { x: -1, y: 0 };
        if (d === 6) return { x: 1, y: 0 };
        if (d === 8) return { x: 0, y: -1 };
        return { x: 0, y: 1 };
    }

    function dirAngle(d) {
        if (d === 6) return 0;
        if (d === 2) return Math.PI / 2;
        if (d === 4) return Math.PI;
        if (d === 8) return -Math.PI / 2;
        return 0;
    }

    function getEnemyElementRate(enemyData, elemId) {
        if (!enemyData || !Array.isArray(enemyData.traits) || elemId <= 0) return 1.0;
        var rate = 1.0;
        for (var i = 0; i < enemyData.traits.length; i++) {
            var t = enemyData.traits[i];
            if (t && t.code === 11 && t.dataId === elemId) {
                rate *= t.value;
            }
        }
        return rate;
    }

    function getHeroActor() {
        return $gameParty ? $gameParty.leader() : null;
    }

    // One production portrait for all hero views. Keep old event faces readable on save/load.
    var HERO_SPEAKER = '\\C[5]\\N[1]\\C[0]';
    var HERO_PORTRAIT = 'HeroineDuskPortrait';
    var HERO_FACE = 'HeroineDusk';
    function loadHeroPortrait() {
        return typeof ImageManager !== 'undefined' ? ImageManager.loadPicture(HERO_PORTRAIT) : null;
    }

    function isHeroFace(name, index) {
        return index === 0 && (name === HERO_FACE || name === 'Heroine' || name === 'HeroineLong');
    }

    function drawHeroPortrait(dst, bitmap, x, y, width, height) {
        if (!bitmap || !bitmap.isReady()) return false;
        var size = Math.min(width, height);
        var edge = size > 100 ? 4 : 3;
        var left = x + Math.floor((width - size) / 2);
        var top = y + Math.floor((height - size) / 2);
        dst.fillRect(left, top, size, size, '#141b28');
        dst.blt(bitmap, 0, 0, bitmap.width, bitmap.height, left + edge, top + edge, size - edge * 2, size - edge * 2);
        dst.fillRect(left, top, size, 1, '#9d586d');
        dst.fillRect(left, top, 1, size, '#844357');
        dst.fillRect(left + size - 1, top, 1, size, '#384759');
        dst.fillRect(left, top + size - 1, size, 1, '#384759');
        dst.fillRect(left, top, Math.floor(size * 0.23), 2, '#f28ba0');
        dst.fillRect(left, top, 2, Math.floor(size * 0.19), '#f28ba0');
        return true;
    }

    if (typeof Window_Message !== 'undefined') {
        var _Window_Message_loadMessageFace = Window_Message.prototype.loadMessageFace;
        Window_Message.prototype.loadMessageFace = function() {
            if (isHeroFace($gameMessage.faceName(), $gameMessage.faceIndex())) {
                this._faceBitmap = ImageManager.reservePicture(HERO_PORTRAIT, 0, this._imageReservationId);
            } else {
                _Window_Message_loadMessageFace.call(this);
            }
        };

        var _Window_Message_drawMessageFace = Window_Message.prototype.drawMessageFace;
        Window_Message.prototype.drawMessageFace = function() {
            if (isHeroFace($gameMessage.faceName(), $gameMessage.faceIndex()) &&
                drawHeroPortrait(this.contents, this._faceBitmap, 0, 0, Window_Base._faceWidth, Window_Base._faceHeight)) {
                ImageManager.releaseReservation(this._imageReservationId);
                return;
            }
            _Window_Message_drawMessageFace.call(this);
        };
    }

    var _Window_Base_drawActorFace = Window_Base.prototype.drawActorFace;
    Window_Base.prototype.drawActorFace = function(actor, x, y, width, height) {
        if (actor.actorId() === 1 && isHeroFace(actor.faceName(), actor.faceIndex()) &&
            drawHeroPortrait(this.contents, loadHeroPortrait(), x, y, width || Window_Base._faceWidth, height || Window_Base._faceHeight)) {
            return;
        }
        _Window_Base_drawActorFace.call(this, actor, x, y, width, height);
    };

    if (typeof DataManager !== 'undefined') {
        var _DataManager_extractSaveContents = DataManager.extractSaveContents;
        DataManager.extractSaveContents = function(contents) {
            _DataManager_extractSaveContents.call(this, contents);
            restoreLegacyMovement();
            var hero = $gameActors._data[1];
            var baseHero = $dataActors[1];
            if (!hero || !baseHero) return;
            // Update only the stock legacy image and default bio, not custom save data.
            var walk = hero.characterName();
            var oldWalk = walk === '$Heroine' || walk === '$HeroineV2' || walk === '$HeroineLong';
            if (oldWalk && hero.characterIndex() === 0 && baseHero.characterName === '$HeroineDusk') {
                hero.setCharacterImage(baseHero.characterName, baseHero.characterIndex);
                $gamePlayer.refresh();
            }
            if (hero.faceName() !== HERO_FACE && isHeroFace(hero.faceName(), hero.faceIndex()) && baseHero.faceName === HERO_FACE) {
                hero.setFaceImage(baseHero.faceName, baseHero.faceIndex);
            }
            var oldBio = hero.profile();
            if (oldBio === '黑发红瞳猫耳魔导剑士ハン・シャンイェ。练剑恰好两年半，最烦说教与噪音。' ||
                oldBio === '误入灰橡镇的魔导剑士，习惯先观察，再拔剑。\n她循着裂隙留下的魔力痕迹，寻找回去的路。' ||
                oldBio === '墨黑的直发垂到腰际，一双绯红眼睛安静而明亮。\n她循着裂隙的魔力痕迹，寻找回去的路。') {
                hero.setProfile(baseHero.profile);
            }
        };
    }

    function getWeaponElement(actor) {
        if (!actor) return 1;
        var weapons = actor.weapons();
        if (weapons && weapons[0] && Array.isArray(weapons[0].traits)) {
            for (var i = 0; i < weapons[0].traits.length; i++) {
                var t = weapons[0].traits[i];
                if (t && t.code === 31 && t.dataId > 0) {
                    return t.dataId;
                }
            }
        }
        return 1;
    }

    function getWeaponVisual(actor) {
        var wid = (actor && actor.weapons && actor.weapons()[0]) ? actor.weapons()[0].id : 1;
        return WEAPON_VISUALS[wid] || WEAPON_VISUALS[1];
    }

    function getEquippedShieldInfo(actor) {
        var info = { equipped: false, name: '空手格挡', blockRate: 0.45, mirror: false, icon: 128 };
        if (!actor || typeof actor.armors !== 'function') return info;
        var armors = actor.armors();
        for (var i = 0; i < armors.length; i++) {
            var ar = armors[i];
            if (ar && ar.etypeId === 2) {
                var note = ar.note || '';
                var bm = note.match(/<shieldBlock:(\d+)>/i);
                info.equipped = true;
                info.name = ar.name;
                info.blockRate = bm ? (Number(bm[1]) / 100) : 0.75;
                info.mirror = /<mirrorShield>/i.test(note);
                info.icon = ar.iconIndex || 128;
                break;
            }
        }
        return info;
    }

    function arpgRecoveryItem(id) {
        return ($dataItems && $dataItems[id]) ? $dataItems[id] : null;
    }

    function countArpgRecoveryItems() {
        if (!$gameParty) return 0;
        var total = 0;
        var ids = [1, 2, 12, 13];
        for (var i = 0; i < ids.length; i++) {
            var item = arpgRecoveryItem(ids[i]);
            if (item) total += $gameParty.numItems(item);
        }
        return total;
    }

    function elementContactFlag(rate) {
        if (rate > 1.05) return 'weak';
        if (rate < 0.95) return 'resist';
        return 'normal';
    }

    //=========================================================================
    // $gameSystem 扩展
    //=========================================================================
    var _Game_System_init = Game_System.prototype.initialize;
    Game_System.prototype.initialize = function() {
        _Game_System_init.call(this);
        this._arpgSpellIndex = 0;
    };

    Game_System.prototype.getUnlockedArpgSpells = function() {
        var actor = getHeroActor();
        var list = [];
        if (!actor) return list;
        for (var i = 0; i < SPELL_ORDER.length; i++) {
            var sid = SPELL_ORDER[i];
            if (actor.isLearnedSkill(sid) && $dataSkills[sid]) {
                list.push($dataSkills[sid]);
            }
        }
        return list;
    };

    Game_System.prototype.getCurrentArpgSpell = function() {
        var list = this.getUnlockedArpgSpells();
        if (list.length === 0) return null;
        var idx = (this._arpgSpellIndex || 0) % list.length;
        return list[idx];
    };

    Game_System.prototype.cycleArpgSpell = function() {
        var list = this.getUnlockedArpgSpells();
        if (list.length <= 1) return this.getCurrentArpgSpell();
        this._arpgSpellIndex = ((this._arpgSpellIndex || 0) + 1) % list.length;
        return list[this._arpgSpellIndex];
    };

    //=========================================================================
    // Game_Event 扩展：敌人 / Boss / 切磋剑客 / 木桩 / 可破坏物
    //=========================================================================
    var _Game_Event_setupPage = Game_Event.prototype.setupPage;
    Game_Event.prototype.setupPage = function() {
        _Game_Event_setupPage.call(this);
        this.setupArpgData();
    };

    Game_Event.prototype.parseEventNoteTag = function(tag) {
        var note = this.event() ? (this.event().note || '') : '';
        var re = new RegExp('<' + tag + ':([^>]+)>', 'i');
        var m = note.match(re);
        return m ? m[1].trim() : null;
    };

    Game_Event.prototype.hasEventNoteTag = function(tag) {
        var note = this.event() ? (this.event().note || '') : '';
        var re = new RegExp('<' + tag + '>', 'i');
        return re.test(note);
    };

    Game_Event.prototype.setupArpgData = function() {
        var page = this.page();
        if (!page || this._erased) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgTorch = null;
            this._arpgCracked = null;
            this._arpgSpike = null;
            this._arpgWindmill = null;
            return;
        }

        var spikeTag = this.parseEventNoteTag('arpgSpike');
        if (spikeTag !== null) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgTorch = null;
            this._arpgCracked = null;
            this._arpgWindmill = null;
            this._arpgSpike = {
                phase: Number(spikeTag) || 0,
                offSwitch: Number(this.parseEventNoteTag('arpgSpikeOffSwitch')) || 0
            };
            this._trigger = 0;
            return;
        }
        this._arpgSpike = null;

        if (this.hasEventNoteTag('arpgWindmill')) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgTorch = null;
            this._arpgCracked = null;
            this._arpgWindmill = { phase: (this.x * 0.7 + this.y * 0.4) };
            return;
        }
        this._arpgWindmill = null;

        if (!page.image || (!page.image.characterName && !page.image.tileId)) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgTorch = null;
            this._arpgCracked = null;
            return;
        }

        // 检查火把/火盆谜题 (<arpgTorch:SW>) 与碎裂秘墙 (<arpgCracked:SW>)
        var torchSw = Number(this.parseEventNoteTag('arpgTorch') || 0);
        if (torchSw > 0 && (!$gameSwitches || !$gameSwitches.value(torchSw))) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgCracked = null;
            this._arpgTorch = { switchId: torchSw };
            this._trigger = 0;
            return;
        }
        this._arpgTorch = null;

        var crackSw = Number(this.parseEventNoteTag('arpgCracked') || 0);
        if (crackSw > 0 && (!$gameSwitches || !$gameSwitches.value(crackSw))) {
            this._arpg = null;
            this._arpgBreakable = null;
            this._arpgCracked = { switchId: crackSw, lastHintFrame: -999 };
            this._trigger = 0;
            return;
        }
        this._arpgCracked = null;

        // 检查是否为塞尔达可破坏草丛/木桶/木箱/陶罐
        var brkTag = this.parseEventNoteTag('arpgBreakable');
        if (brkTag) {
            this._arpg = null;
            this._arpgBreakable = {
                kind: brkTag,
                broken: false
            };
            return;
        }
        this._arpgBreakable = null;

        var isDummy = this.hasEventNoteTag('arpgDummy');
        var bossTag = this.parseEventNoteTag('arpgBoss');
        var enemyTag = this.parseEventNoteTag('arpgEnemy');
        var enemyId = Number(bossTag || enemyTag || (isDummy ? 11 : 0));
        if (!enemyId || !$dataEnemies || !$dataEnemies[enemyId]) {
            this._arpg = null;
            return;
        }

        var duelSw = Number(this.parseEventNoteTag('arpgDuelSwitch') || 0);
        if (duelSw > 0 && $gameSwitches && !$gameSwitches.value(duelSw)) {
            // 约战切磋未开启前保持友好 NPC 对话形态
            this._arpg = null;
            return;
        }

        var db = $dataEnemies[enemyId];
        var isBoss = Boolean(bossTag);
        var maxHp = isBoss ? Math.min(db.params[0], 4000) : db.params[0];
        this._arpg = {
            enemyId: enemyId,
            isBoss: isBoss,
            isDummy: isDummy,
            duelSwitch: duelSw,
            name: db.name,
            hp: maxHp,
            mhp: maxHp,
            atk: db.params[2],
            def: db.params[3],
            mat: db.params[4],
            mdf: db.params[5],
            agi: db.params[6],
            exp: db.exp,
            gold: db.gold,
            db: db,
            killSwitch: Number(this.parseEventNoteTag('arpgKillSwitch') || 0),
            varAdd: this.parseEventNoteTag('arpgVarAdd'),
            dropExtra: this.parseEventNoteTag('arpgDropItem'),
            victoryMsg: this.hasEventNoteTag('arpgVictoryMsg'),
            victoryMsg2: this.hasEventNoteTag('arpgVictoryMsg2'),
            homeX: this.x,
            homeY: this.y,
            moveCd: 20,
            attackCd: 30,
            shotCd: isBoss ? 100 : 85,
            chargeCd: isBoss ? 310 : ((enemyId === 3 || enemyId === 9) ? 160 : (enemyId === 12 ? 130 : (enemyId === 15 ? 210 : 0))),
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
            wallSlamFrames: 0,
            recoil: 0,
            recoilX: 0,
            recoilY: 0,
            knockback: null,
            meleeWindup: 0,
            meleeRecover: 0,
            shotWindup: null,
            shotRecover: 0,
            dashRecover: 0,
            dummyBurstDmg: 0,
            dummyTimer: 0,
            dead: false
        };
        this._trigger = 0;
    };

    Game_Event.prototype.isArpgEnemy = function() {
        return Boolean(this._arpg && !this._arpg.dead && !this._erased);
    };

    Game_Event.prototype.isArpgBreakable = function() {
        return Boolean(this._arpgBreakable && !this._arpgBreakable.broken && !this._erased);
    };

    Game_Event.prototype.isArpgTorch = function() {
        return Boolean(this._arpgTorch && (!$gameSwitches || !$gameSwitches.value(this._arpgTorch.switchId)));
    };

    Game_Event.prototype.isArpgCracked = function() {
        return Boolean(this._arpgCracked && (!$gameSwitches || !$gameSwitches.value(this._arpgCracked.switchId)));
    };

    Game_Event.prototype.isArpgSpike = function() {
        return Boolean(this._arpgSpike && !this._erased &&
            !($gameSwitches && this._arpgSpike.offSwitch && $gameSwitches.value(this._arpgSpike.offSwitch)));
    };

    Game_Event.prototype.getArpgSpikeState = function() {
        if (!this.isArpgSpike()) return 'idle';
        var fc = (typeof Graphics !== 'undefined' && Graphics.frameCount) ? Graphics.frameCount : 0;
        var t = (fc + Math.round((this._arpgSpike.phase || 0) * 105)) % 210;
        if (t < 110) return 'idle';
        if (t < 145) return 'warn';
        return 'active';
    };

    Game_Event.prototype.isArpgWindmill = function() {
        return Boolean(this._arpgWindmill && !this._erased);
    };

    var _Game_Event_start = Game_Event.prototype.start;
    Game_Event.prototype.start = function() {
        if (this.isArpgEnemy() || this.isArpgBreakable() || this.isArpgTorch() || this.isArpgCracked() || this.isArpgSpike() || this.isArpgWindmill()) {
            return;
        }
        _Game_Event_start.call(this);
    };

    var _Game_Event_updateSelfMovement = Game_Event.prototype.updateSelfMovement;
    Game_Event.prototype.updateSelfMovement = function() {
        if (this.isArpgEnemy()) {
            this.updateArpgAi();
            return;
        }
        _Game_Event_updateSelfMovement.call(this);
    };

    function arpgCardinalDir(dx, dy) {
        return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 6 : 4) : (dy > 0 ? 2 : 8);
    }

    function arpgIsRangedCaster(st) {
        return st.enemyId === 4 || st.enemyId === 8 || st.enemyId === 10 || st.enemyId === 14 || st.enemyId === 15;
    }

    function arpgMeleeWindupFrames(st) {
        if (st.isBoss) return 22;
        if (st.enemyId === 4 || st.enemyId === 12) return 14;
        if (st.enemyId === 3 || st.enemyId === 9) return 20;
        return 18;
    }

    function arpgMeleeRecoverFrames(st) {
        if (st.isBoss) return 18;
        if (st.enemyId === 4 || st.enemyId === 12) return 12;
        return 16;
    }

    function arpgShotWindupFrames(st) {
        if (st.enemyId === 4) return 12;
        if (st.enemyId === 10 || st.enemyId === 14 || st.enemyId === 15) return 20;
        if (st.isBoss) return 14;
        return 16;
    }

    function arpgAimedShots(dx, dy, specs, powerBase) {
        var angle = Math.atan2(dy, dx);
        var shots = [];
        for (var i = 0; i < specs.length; i++) {
            shots.push({
                angle: angle + specs[i].offset,
                power: powerBase * specs[i].power,
                color: specs[i].color
            });
        }
        return { aim: angle, shots: shots };
    }

    function arpgMeleeConnects(dx, dy, dist, dir) {
        if (dist <= 0.62) return true;
        if (dist > MELEE_REACH) return false;
        var v = dirVec(dir);
        var dot = (dx * v.x + dy * v.y) / Math.max(dist, 0.01);
        return dot >= 0.2;
    }

    Game_Event.prototype.beginArpgShotWindup = function(pack, frames, se) {
        var st = this._arpg;
        st.shotWindup = {
            remaining: frames,
            max: frames,
            aim: pack.aim,
            shots: pack.shots,
            se: se || { name: 'Earth2', pan: 0, pitch: 110, volume: 70 }
        };
        AudioManager.playSe({ name: 'Flash1', pan: 0, pitch: 150, volume: 42 });
    };

    Game_Event.prototype.releaseArpgShotWindup = function() {
        var st = this._arpg;
        var wind = st.shotWindup;
        st.shotWindup = null;
        if (!wind) return;
        for (var i = 0; i < wind.shots.length; i++) {
            var s = wind.shots[i];
            $gameMap.spawnEnemyProjectile(this._realX, this._realY, s.angle, s.power, s.color);
        }
        st.shotRecover = st.isBoss ? 8 : 12;
        AudioManager.playSe(wind.se);
    };

    Game_Event.prototype.tickArpgShotWindup = function() {
        var wind = this._arpg.shotWindup;
        if (!wind) return false;
        var aimX = Math.cos(wind.aim);
        var aimY = Math.sin(wind.aim);
        this.setDirection(arpgCardinalDir(aimX, aimY));
        wind.remaining--;
        if (wind.remaining <= 0) this.releaseArpgShotWindup();
        return true;
    };

    Game_Event.prototype.tickArpgMeleeWindup = function(dx, dy, dist) {
        var st = this._arpg;
        if (!(st.meleeWindup > 0)) return false;
        var face = st.meleeDir || arpgCardinalDir(dx, dy);
        this.setDirection(face);
        st.meleeWindup--;
        if (st.meleeWindup <= 0) {
            var connected = arpgMeleeConnects(dx, dy, dist, face);
            $gameMap.spawnArpgSparks(this._realX + dx * 0.2, this._realY + dy * 0.2, connected ? 6 : 3,
                ['#ffcc88', '#ffffff'], 0.06);
            if (connected) $gameMap.hurtHeroByEnemy(this);
            AudioManager.playSe({ name: 'Slash2', pan: 0, pitch: connected ? (st.isBoss ? 78 : 96) : 118, volume: 68 });
            st.meleeRecover = arpgMeleeRecoverFrames(st);
            // Boss 后摇比攻击间隔短，近身时仍留得出手射击和震地的空档。
            st.attackCd = st.isBoss ? 40 : 12;
        }
        return true;
    };

    Game_Event.prototype.tryStartArpgMelee = function(dist) {
        var st = this._arpg;
        if (st.stunTimer > 0 || st.attackCd > 0 || dist > MELEE_START) return false;
        if (st.chargingTimer > 0 || st.dashSteps > 0 || st.fanCast || st.shotWindup) return false;
        if (st.meleeRecover > 0 || st.shotRecover > 0 || st.dashRecover > 0) return false;
        var dx = $gamePlayer.x - this.x;
        var dy = $gamePlayer.y - this.y;
        st.meleeDir = arpgCardinalDir(dx, dy);
        st.meleeWindup = arpgMeleeWindupFrames(st);
        this.setDirection(st.meleeDir);
        AudioManager.playSe({ name: 'Attack1', pan: 0, pitch: st.isBoss ? 72 : 88, volume: 58 });
        return true;
    };

    Game_Event.prototype.tickArpgRecover = function(st) {
        if (st.meleeRecover > 0) {
            st.meleeRecover--;
            return true;
        }
        if (st.shotRecover > 0) {
            st.shotRecover--;
            return true;
        }
        if (st.dashRecover > 0) {
            st.dashRecover--;
            return true;
        }
        return false;
    };

    Game_Event.prototype.tickArpgBossPhase = function(st) {
        if (!st.isBoss) return;
        var isOverlord = st.enemyId === 16;
        var p2Ratio = isOverlord ? 0.6 : 0.5;
        if (!st.phase2 && st.hp <= st.mhp * p2Ratio) {
            st.phase2 = true;
            AudioManager.playSe({ name: 'Powerup', pan: 0, pitch: 90, volume: 90 });
            $gameMap.spawnArpgPopup(this._realX, this._realY - 1.2, isOverlord ? '领域展开·曼巴觉醒!' : '核心狂暴! 哼哼啊啊!', '#ff5555');
        }
    };

    Game_Event.prototype.tickArpgBossCommitted = function(st, dx, dy, dist) {
        if (!st.isBoss) return false;
        var isOverlord = st.enemyId === 16;
        if (isOverlord && st.fanCast) {
            var cast = st.fanCast;
            cast.remaining--;
            if (cast.remaining === 0) {
                st.fanCast = null;
                for (var oi = 0; oi < cast.rays.length; oi++) {
                    $gameMap.spawnEnemyProjectile(cast.x, cast.y, cast.rays[oi].angle,
                        st.mat * 1.35, oi % 2 === 0 ? '#ff3b5c' : '#aa44ff');
                }
                AudioManager.playSe({ name: 'Earth2', pan: 0, pitch: 110, volume: 70 });
            }
            return true;
        }
        if (st.chargingTimer > 0) {
            st.chargingTimer--;
            if (st.chargingTimer === 0) {
                AudioManager.playSe({ name: 'Explosion2', pan: 0, pitch: 90, volume: 90 });
                $gameScreen.startShake(6, 6, 20);
                $gameMap.spawnShockwaveRing(this._realX, this._realY, 2.8, isOverlord ? '#ff3b5c' : '#ffaa22');
                $gameMap.spawnArpgSparks(this._realX, this._realY, 16, ['#ffaa22', '#ff4444', '#ffffff'], 0.14);
                var blastDist = isOverlord ? Math.hypot($gamePlayer._realX - this._realX,
                    $gamePlayer._realY - this._realY) : dist;
                if (blastDist <= BOSS_BLAST_RADIUS) $gameMap.hurtHeroByBossBlast(this);
                st.chargeCd = isOverlord ? (st.phase2 ? 230 : 300) : (st.phase2 ? 260 : 340);
            }
            return true;
        }
        return false;
    };

    Game_Event.prototype.decideArpgBossAttack = function(st, dx, dy, dist, allowAct) {
        var isOverlord = st.enemyId === 16;
        if (st.chargingTimer > 0 || st.fanCast || st.shotWindup) return false;
        if (st.chargeCd > 0) st.chargeCd--;
        if (allowAct && st.chargeCd <= 0 && dist <= 7.0) {
            st.chargingTimer = isOverlord ? 65 : 72;
            AudioManager.playSe({ name: 'Flash1', pan: 0, pitch: 110, volume: 85 });
            $gameMap.spawnArpgPopup(this._realX, this._realY - 1.3,
                isOverlord ? '深渊震荡！撤出金圈！' : '蓄力社会摇! 快闪避!', '#ffd700');
            return true;
        }
        if (st.shotCd > 0) st.shotCd--;
        if (!(allowAct && st.shotCd <= 0 && dist <= 9.0)) return false;
        var angle = Math.atan2(dy, dx);
        if (isOverlord) {
            var duration = st.phase2 ? 27 : 36;
            var offsets = st.phase2 ? OVERLORD_FAN_ENRAGED : OVERLORD_FAN_NORMAL;
            var castX = this._realX;
            var castY = this._realY;
            angle = Math.atan2($gamePlayer._realY - castY, $gamePlayer._realX - castX);
            var rays = [];
            for (var k = 0; k < offsets.length; k++) {
                var rayAngle = angle + offsets[k];
                rays.push({ angle: rayAngle, length: $gameMap.arpgEnemyOrbTravel(castX, castY, rayAngle) });
            }
            st.fanCast = { x: castX, y: castY, duration: duration, remaining: duration, rays: rays };
            // 把预警计入原有射击间隔；蓄力期间不转向、不追击。
            st.shotCd = (st.phase2 ? 75 : 95) - duration;
            AudioManager.playSe({ name: 'Flash1', pan: 0, pitch: 90, volume: 74 });
            $gameMap.spawnArpgPopup(castX, castY + 0.85, '扇形弹幕！横移或举盾！', '#ff9bc8');
            return true;
        }
        st.shotCd = st.phase2 ? 80 : 125;
        var specs = st.phase2 ? [
            { offset: -0.30, power: 1.35, color: '#aa44ff' },
            { offset: 0, power: 1.35, color: '#ff4488' },
            { offset: 0.30, power: 1.35, color: '#aa44ff' }
        ] : [
            { offset: 0, power: 1.25, color: '#dd9944' }
        ];
        this.beginArpgShotWindup(arpgAimedShots(dx, dy, specs, st.mat), arpgShotWindupFrames(st),
            { name: 'Earth2', pan: 0, pitch: 110, volume: 70 });
        return true;
    };

    Game_Event.prototype.tickArpgDash = function(st, dx, dy, dist) {
        if (st.isBoss) return false;
        if (st.dashSteps > 0) {
            if (dist < DASH_HIT_REACH && st.attackCd <= 0) {
                $gameMap.hurtHeroByEnemy(this);
                st.attackCd = 38;
            }
            if (!this.isMoving()) {
                this.setMoveSpeed(5);
                this.moveStraight(st.dashDir);
                st.dashSteps--;
                if (!this.isMovementSucceeded()) {
                    st.dashSteps = 0;
                    st.stunTimer = 25;
                    st.dashRecover = 0;
                } else if (st.dashSteps <= 0) {
                    st.dashRecover = st.enemyId === 12 ? 12 : (st.enemyId === 9 ? 22 : 18);
                }
            }
            return true;
        }
        if (st.chargingTimer > 0 && (st.enemyId === 3 || st.enemyId === 9 || st.enemyId === 12)) {
            st.chargingTimer--;
            this.setDirection(arpgCardinalDir(dx, dy));
            if (st.chargingTimer === 0) {
                st.dashSteps = st.enemyId === 9 ? 4 : 3;
                st.dashDir = arpgCardinalDir(dx, dy);
                AudioManager.playSe({ name: 'Blow2', pan: 0, pitch: st.enemyId === 12 ? 135 : 120, volume: 85 });
                st.chargeCd = st.enemyId === 12 ? 130 : (st.enemyId === 9 ? 150 : 200);
            }
            return true;
        }
        return false;
    };

    Game_Event.prototype.tickArpgNova = function(st, dist) {
        if (st.enemyId !== 15 || !(st.chargingTimer > 0)) return false;
        st.chargingTimer--;
        if (st.chargingTimer === 0) {
            AudioManager.playSe({ name: 'Explosion1', pan: 0, pitch: 115, volume: 85 });
            $gameMap.spawnShockwaveRing(this._realX, this._realY, NOVA_RADIUS, '#bb55ff');
            if (dist <= NOVA_RADIUS) $gameMap.hurtHeroByBossBlast(this);
            st.chargeCd = 210;
        }
        return true;
    };

    Game_Event.prototype.decideArpgCharger = function(st, dx, dy, dist) {
        var isWolf = st.enemyId === 12;
        if (st.chargeCd > 0) st.chargeCd--;
        if (st.chargeCd <= 0 && dist <= 5.5 && dist >= 1.3) {
            st.chargingTimer = isWolf ? 24 : 36;
            $gameMap.spawnArpgPopup(this._realX, this._realY - 1.0, isWolf ? '疾风扑击!' : '野猪冲锋!', isWolf ? '#aa88ff' : '#ff8844');
            return true;
        }
        if (st.enemyId === 9) {
            if (st.shotCd > 0) st.shotCd--;
            if (st.shotCd <= 0 && dist <= 7.0) {
                st.shotCd = 140;
                this.beginArpgShotWindup(arpgAimedShots(dx, dy, [
                    { offset: -0.2, power: 1.1, color: '#ff6644' },
                    { offset: 0.2, power: 1.1, color: '#ff6644' }
                ], st.mat), arpgShotWindupFrames(st), { name: 'Earth2', pan: 0, pitch: 100, volume: 65 });
                return true;
            }
        }
        return false;
    };

    Game_Event.prototype.decideArpgRanged = function(st, dx, dy, dist) {
        if (st.enemyId === 15) {
            if (st.chargeCd > 0) st.chargeCd--;
            if (st.chargeCd <= 0 && dist <= 3.2) {
                st.chargingTimer = 28;
                $gameMap.spawnArpgPopup(this._realX, this._realY - 1.0, '奥术新星！离开紫圈！', '#bb55ff');
                return true;
            }
        }
        if (st.shotCd > 0) st.shotCd--;
        var maxRange = (st.enemyId === 10 || st.enemyId === 15) ? 7.8 : 6.2;
        if (st.shotCd > 0 || dist > maxRange) return false;
        var specs;
        var se;
        var cd;
        if (st.enemyId === 10) {
            cd = 95;
            specs = [
                { offset: -0.22, power: 1.05, color: '#bb66ff' },
                { offset: 0.22, power: 1.05, color: '#ffffff' }
            ];
            se = { name: 'Wind4', pan: 0, pitch: 115, volume: 75 };
            $gameMap.spawnArpgPopup(this._realX, this._realY - 1.1, '铁山靠剑气!', '#dd99ff');
        } else if (st.enemyId === 15) {
            cd = 90;
            specs = [
                { offset: -0.28, power: 1.15, color: '#bb55ff' },
                { offset: 0, power: 1.15, color: '#ff44aa' },
                { offset: 0.28, power: 1.15, color: '#bb55ff' }
            ];
            se = { name: 'Earth2', pan: 0, pitch: 120, volume: 75 };
        } else if (st.enemyId === 14) {
            cd = 115;
            specs = [
                { offset: -0.16, power: 1.1, color: '#bb55ff' },
                { offset: 0.16, power: 1.1, color: '#bb55ff' }
            ];
            se = { name: 'Wind4', pan: 0, pitch: 105, volume: 65 };
        } else if (st.enemyId === 8) {
            cd = 120;
            specs = [{ offset: 0, power: 1.05, color: '#e8b866' }];
            se = { name: 'Wind2', pan: 0, pitch: 120, volume: 65 };
        } else {
            cd = 155;
            specs = [{ offset: 0, power: 1.1, color: '#66ddaa' }];
            se = { name: 'Wind2', pan: 0, pitch: 130, volume: 60 };
        }
        st.shotCd = cd;
        this.beginArpgShotWindup(arpgAimedShots(dx, dy, specs, st.mat), arpgShotWindupFrames(st), se);
        return true;
    };

    Game_Event.prototype.stepArpgChase = function(st, dx, dy, dist) {
        if (this.isMoving()) return;
        if (st.moveCd > 0) {
            st.moveCd--;
            return;
        }
        var slowMult = st.slowTimer > 0 ? 1.8 : 1.0;
        var baseSpeed = st.isBoss ? (st.phase2 ? 3.5 : 3) : Math.max(2.6, Math.min(4, 2.6 + st.agi / 20));
        this.setMoveSpeed(st.slowTimer > 0 ? Math.max(2, baseSpeed - 1) : baseSpeed);

        if (!st.isBoss && arpgIsRangedCaster(st)) {
            var comfort = st.enemyId === 4 ? 1.8 : (st.enemyId === 8 ? 2.4 : 3.0);
            if (dist < comfort) {
                this.moveAwayFromPlayer();
                st.moveCd = Math.round((st.enemyId === 8 ? 24 : 20) * slowMult);
                return;
            }
            if (dist <= 6.2 && Math.random() < 0.45) {
                var face = arpgCardinalDir(dx, dy);
                var side = (face === 2 || face === 8) ? (Math.random() < 0.5 ? 4 : 6) : (Math.random() < 0.5 ? 2 : 8);
                this.moveStraight(side);
                if (!this.isMovementSucceeded()) this.moveTowardPlayer();
                st.moveCd = Math.round(16 * slowMult);
                return;
            }
        }

        if (dist <= 6.2) {
            this.moveTowardPlayer();
            if (!this.isMovementSucceeded() && Math.random() < 0.5) {
                this.moveRandom();
            }
            st.moveCd = Math.round((st.isBoss ? 14 : (st.enemyId === 1 ? 26 : 18)) * slowMult);
        } else {
            this.moveRandom();
            st.moveCd = Math.round(45 * slowMult);
        }
    };

    Game_Event.prototype.updateArpgAi = function() {
        var st = this._arpg;
        if (!st || st.dead || $gameMap.isEventRunning()) return;
        // Landing resumes the flash and the hitstun. This does not add hitstop.
        if (st.knockback) return;

        if (st.hurtFlash > 0) st.hurtFlash--;
        if (st.wallSlamFrames > 0) st.wallSlamFrames--;
        if (st.recoil > 0) st.recoil--;
        if (st.attackCd > 0) st.attackCd--;
        if (st.slowTimer > 0) st.slowTimer--;
        if (st.stunTimer > 0) {
            st.stunTimer--;
            return;
        }

        // 木桩计分倒计时处理
        if (st.isDummy) {
            if (st.dummyTimer > 0) {
                st.dummyTimer--;
                if (st.dummyTimer === 0 && st.dummyBurstDmg > 0) {
                    $gameMap.spawnArpgPopup(this._realX, this._realY - 1.25, '木桩总伤: ' + st.dummyBurstDmg, '#ffd700');
                    st.dummyBurstDmg = 0;
                }
            }
            if (st.hp < st.mhp * 0.5) st.hp = st.mhp;
            return;
        }

        if (st.burnTimer > 0) {
            st.burnTimer--;
            st.burnTick++;
            if (st.burnTick >= 45) {
                st.burnTick = 0;
                var burnDmg = Math.max(4, Math.round(st.mhp * 0.03));
                $gameMap.damageArpgEnemy(this, burnDmg, 'burn', 2);
                if (st.dead) return;
            }
        }

        var dx = $gamePlayer.x - this.x;
        var dy = $gamePlayer.y - this.y;
        var dist = Math.hypot(dx, dy);

        // 前摇中的重击照常结算；近战挥击和后摇不会冻住 Boss 的技能冷却。
        this.tickArpgBossPhase(st);
        if (this.tickArpgBossCommitted(st, dx, dy, dist)) return;
        if (this.tickArpgDash(st, dx, dy, dist)) return;
        if (this.tickArpgNova(st, dist)) return;
        if (this.tickArpgShotWindup()) return;

        var meleeBusy = this.tickArpgMeleeWindup(dx, dy, dist);
        if (!st.isBoss && meleeBusy) return;
        var recovering = this.tickArpgRecover(st);
        if (!st.isBoss && recovering) return;

        if (!meleeBusy && !recovering && this.tryStartArpgMelee(dist)) {
            meleeBusy = true;
            if (!st.isBoss) return;
        }

        var canAct = !meleeBusy && !recovering;
        if (st.isBoss) {
            if (this.decideArpgBossAttack(st, dx, dy, dist, canAct)) return;
        } else if (canAct && (st.enemyId === 3 || st.enemyId === 9 || st.enemyId === 12)) {
            if (this.decideArpgCharger(st, dx, dy, dist)) return;
        } else if (canAct && arpgIsRangedCaster(st)) {
            if (this.decideArpgRanged(st, dx, dy, dist)) return;
        }

        if (!canAct) return;
        this.stepArpgChase(st, dx, dy, dist);
    };

    //=========================================================================
    // Game_Map 实时战斗控制器：挥剑/旋风斩/举盾弹反/闪避/割草掉落/木桩
    //=========================================================================
    var _Game_Map_setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function(mapId) {
        this.releaseHeroGuard();
        _Game_Map_setup.call(this, mapId);
        this._arpgProjectiles = [];
        this._arpgSlashes = [];
        this._arpgPopups = [];
        this._arpgRings = [];
        this._arpgParticles = [];
        this._arpgPickups = [];
        this._arpgAfterimages = [];
        this._arpgVfxSeq = 1;
        this._arpgSwordCd = 0;
        this._arpgMagicCd = 0;
        this._arpgDashCd = 0;
        this._arpgDashFrames = 0;
        this._arpgDashDir = 2;
        this._arpgDashSteps = 0;
        this._arpgInvincible = 0;
        this._arpgHitstop = 0;
        this._arpgHitstopFrozen = false;
        this._arpgShakeFrames = 0;
        this._arpgShakeMag = 0;
        this._arpgLungeFrames = 0;
        this._arpgLungeScale = 1;
        this._arpgLungeDir = 2;
        this._arpgStrikeRecover = 0;
        this._arpgShieldKick = 0;
        this._arpgShieldKickX = 0;
        this._arpgShieldKickY = 0;
        this._arpgHeroRecoil = 0;
        this._arpgHeroRecoilX = 0;
        this._arpgHeroRecoilY = 0;
        this._arpgChargeFrames = 0;
        this._arpgGuarding = false;
        this._arpgGuardFrames = 0;
        this._arpgGuardWasFixed = false;
        this._arpgCombo = 0;
        this._arpgComboTimer = 0;
        this._arpgSwingBeat = 0;
        this._arpgHudDirty = true;

        if (typeof $gameScreen !== 'undefined' && $gameScreen && typeof $gameScreen.startTint === 'function') {
            if (mapId === 7) {
                $gameScreen.startTint([24, -10, -28, 0], 20);
            } else {
                $gameScreen.startTint([0, 0, 0, 0], 15);
            }
        }

        if (typeof ImageManager !== 'undefined') {
            ImageManager.loadSystem('Weapons1');
            ImageManager.loadSystem('Weapons2');
            ImageManager.loadSystem('IconSet');
            ImageManager.loadFace(HERO_FACE);
            loadHeroPortrait();
        }
    };

    Game_Map.prototype.nextArpgUid = function() {
        this._arpgVfxSeq = (this._arpgVfxSeq || 0) + 1;
        return this._arpgVfxSeq;
    };

    var _Game_Map_update = Game_Map.prototype.update;
    Game_Map.prototype.update = function(sceneActive) {
        if (this._arpgShakeFrames > 0) this._arpgShakeFrames--;
        // The screen keeps shaking. Contact pose and the follow-through wait out the freeze.
        var strikeHeld = sceneActive && !this.isEventRunning() && this._arpgHitstop > 0;
        if (!strikeHeld) {
            if (this._arpgLungeFrames > 0) this._arpgLungeFrames--;
            if (this._arpgStrikeRecover > 0) this._arpgStrikeRecover--;
            if (this._arpgShieldKick > 0) this._arpgShieldKick--;
            if (this._arpgHeroRecoil > 0) this._arpgHeroRecoil--;
        }

        if (sceneActive) {
            if (!this.isEventRunning() && this._arpgHitstop <= 0 && this._arpgDashCd > 0) this._arpgDashCd--;
            // Accept defense before incoming attacks resolve on this map tick.
            $gamePlayer.updateHeroDefenseInput();
        }

        this._arpgHitstopFrozen = false;
        if (this.isEventRunning()) {
            this._arpgHitstop = 0;
            this._arpgChargeFrames = 0;
            this.releaseHeroGuard();
            this._arpgDashFrames = 0;
            this._arpgDashSteps = 0;
        } else if (sceneActive && this._arpgHitstop > 0) {
            this._arpgHitstop--;
            // Keep this frame frozen after the counter reaches zero, so the player and the map stop together.
            this._arpgHitstopFrozen = true;
            return;
        }

        _Game_Map_update.call(this, sceneActive);
        this.integrateArpgKnockbacks();
        if (sceneActive && !this.isEventRunning()) {
            this.updateArpgCombat();
        }
    };

    Game_Map.prototype.updateArpgCombat = function() {
        if (this._arpgSwordCd > 0) this._arpgSwordCd--;
        if (this._arpgMagicCd > 0) this._arpgMagicCd--;
        if (this._arpgInvincible > 0) this._arpgInvincible--;

        if (this._arpgComboTimer > 0) {
            this._arpgComboTimer--;
            if (this._arpgComboTimer === 0) {
                this._arpgCombo = 0;
                this._arpgSwingBeat = 0;
            }
        }

        // 冲刺闪避位移与残影
        if (this._arpgDashFrames > 0) {
            this._arpgDashFrames++;
            this.advanceHeroDash();
            if (this._arpgDashFrames % 3 === 0) {
                this._arpgAfterimages.push({
                    uid: this.nextArpgUid(),
                    x: $gamePlayer._realX,
                    y: $gamePlayer._realY,
                    dir: $gamePlayer.direction(),
                    life: 12,
                    maxLife: 12
                });
            }
        }

        // 地面节奏地刺伤害判定
        if (!this._arpgDashFrames && this._arpgInvincible <= 0 && $gamePlayer) {
            var spikeEvs = this.events();
            for (var sk = 0; sk < spikeEvs.length; sk++) {
                var sev = spikeEvs[sk];
                if (sev && sev.isArpgSpike() && sev.getArpgSpikeState() === 'active') {
                    if (Math.hypot($gamePlayer._realX - sev._realX, $gamePlayer._realY - sev._realY) <= 0.52) {
                        var sActor = getHeroActor();
                        if (sActor) {
                            var sDmg = 18;
                            var sBlocked = false;
                            if (this._arpgGuarding) {
                                var sSh = getEquippedShieldInfo(sActor);
                                sDmg = Math.max(2, Math.round(sDmg * (1 - sSh.blockRate * 0.7)));
                                AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 90, volume: 75 });
                                this.applyArpgStrikeImpact(IMPACT_BLOCK);
                                this.applyHeroShieldKick(sev._realX - $gamePlayer._realX, sev._realY - $gamePlayer._realY);
                                sBlocked = true;
                            }
                            this.applyHeroDamage(sDmg, sev, sBlocked);
                        }
                        break;
                    }
                }
            }
        }

        // 更新拾取物（红心/蓝石/金币磁吸收集）
        for (var pk = this._arpgPickups.length - 1; pk >= 0; pk--) {
            var item = this._arpgPickups[pk];
            item.life--;
            if (item.bounce > 0) item.bounce--;
            var pdx = $gamePlayer._realX - item.x;
            var pdy = $gamePlayer._realY - item.y;
            var pdist = Math.hypot(pdx, pdy);
            if (pdist < 1.35 && pdist > 0.05) {
                item.x += (pdx / pdist) * 0.08;
                item.y += (pdy / pdist) * 0.08;
            }
            if (pdist < 0.58) {
                this.collectArpgPickup(item);
                this._arpgPickups.splice(pk, 1);
            } else if (item.life <= 0) {
                this._arpgPickups.splice(pk, 1);
            }
        }

        // 更新弹幕（命中敌人 / 可破坏草箱 / 举盾玩家）
        for (var i = this._arpgProjectiles.length - 1; i >= 0; i--) {
            var p = this._arpgProjectiles[i];
            if (p.removed) {
                this._arpgProjectiles.splice(i, 1);
                continue;
            }
            p.x += p.vx;
            p.y += p.vy;
            p.life--;
            var hit = false;

            if (p.fromHero) {
                var enemies = this.events().filter(function(e) { return e && e.isArpgEnemy(); });
                var nearestEnemy = null;
                var nearestEnemyDist = 0.92;
                for (var j = 0; j < enemies.length; j++) {
                    var ev = enemies[j];
                    var edist = Math.hypot(ev._realX - p.x, ev._realY - p.y);
                    if (edist < nearestEnemyDist) {
                        nearestEnemy = ev;
                        nearestEnemyDist = edist;
                    }
                }
                if (nearestEnemy) {
                    this.applyHeroProjectileHit(p, nearestEnemy);
                    hit = true;
                }
                if (!hit) {
                    var evs = this.events();
                    var prop = null;
                    var propDist = Infinity;
                    var propAction = '';
                    for (var b = 0; b < evs.length; b++) {
                        var cev = evs[b];
                        if (!cev) continue;
                        var cdist = Math.hypot(cev._realX - p.x, cev._realY - p.y);
                        var action = '';
                        var reach = 0;
                        if (cev.isArpgBreakable()) {
                            action = 'break';
                            reach = 0.85;
                        } else if (p.elemId === 2 && cev.isArpgTorch()) {
                            action = 'torch';
                            reach = 0.92;
                        } else if (cev.isArpgCracked()) {
                            action = 'crack';
                            reach = 0.92;
                        }
                        if (action && cdist < reach && cdist < propDist) {
                            prop = cev;
                            propDist = cdist;
                            propAction = action;
                        }
                    }
                    if (propAction === 'break') {
                        this.breakArpgProp(prop);
                        hit = true;
                    } else if (propAction === 'torch') {
                        this.igniteArpgTorch(prop);
                        hit = true;
                    } else if (propAction === 'crack') {
                        this.hitArpgCracked(prop, p.kind === 'spell');
                        hit = true;
                    }
                }
            } else {
                if (Math.hypot($gamePlayer._realX - p.x, $gamePlayer._realY - p.y) < ENEMY_ORB_HIT_RADIUS) {
                    var reflected = this.tryReflectOrBlockProjectile(p);
                    if (reflected) {
                        continue; // 反弹后的弹幕保留继续飞向敌人！
                    }
                    hit = true;
                }
            }

            if (this.isArpgProjectileBlocked(p.x, p.y, p.pierceWall)) hit = true;

            if (hit || p.life <= 0) {
                if (hit) {
                    this.spawnArpgSparks(p.x, p.y, 7, [p.color, '#ffffff'], 0.08);
                }
                p.removed = true;
                this._arpgProjectiles.splice(i, 1);
            }
        }

        for (var s = this._arpgSlashes.length - 1; s >= 0; s--) {
            this._arpgSlashes[s].life--;
            if (this._arpgSlashes[s].life <= 0) this._arpgSlashes.splice(s, 1);
        }
        for (var r = this._arpgRings.length - 1; r >= 0; r--) {
            this._arpgRings[r].life--;
            if (this._arpgRings[r].life <= 0) this._arpgRings.splice(r, 1);
        }
        for (var k = this._arpgParticles.length - 1; k >= 0; k--) {
            var pt = this._arpgParticles[k];
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.vx *= 0.90;
            pt.vy *= 0.90;
            pt.life--;
            if (pt.life <= 0) this._arpgParticles.splice(k, 1);
        }
        for (var a = this._arpgAfterimages.length - 1; a >= 0; a--) {
            this._arpgAfterimages[a].life--;
            if (this._arpgAfterimages[a].life <= 0) this._arpgAfterimages.splice(a, 1);
        }
        for (var u = this._arpgPopups.length - 1; u >= 0; u--) {
            this._arpgPopups[u].life--;
            this._arpgPopups[u].offsetY -= 0.7;
            if (this._arpgPopups[u].life <= 0) this._arpgPopups.splice(u, 1);
        }
    };

    Game_Map.prototype.spawnArpgPopup = function(x, y, text, color) {
        var stackY = 0;
        for (var i = 0; i < this._arpgPopups.length; i++) {
            var p = this._arpgPopups[i];
            if (Math.abs(p.x - x) < 1.3 && Math.abs(p.y - y) < 1.1 && p.life > 24) {
                stackY = Math.min(stackY, (p.offsetY || 0) - 22);
            }
        }
        this._arpgPopups.push({
            uid: this.nextArpgUid(),
            x: x,
            y: y,
            text: text,
            color: color || '#ffffff',
            offsetY: stackY,
            life: 46,
            maxLife: 46
        });
    };

    Game_Map.prototype.spawnShockwaveRing = function(x, y, radius, color) {
        this._arpgRings.push({
            uid: this.nextArpgUid(),
            x: x,
            y: y,
            maxRadius: radius,
            color: color || '#ffaa22',
            life: 18,
            maxLife: 18
        });
    };

    Game_Map.prototype.spawnArpgSparks = function(x, y, count, colors, speedBase, baseAngle, spreadAngle) {
        var palette = colors && colors.length ? colors : ['#ffffff', '#ff3b5c'];
        var spd = speedBase || 0.09;
        var hasCone = typeof baseAngle === 'number';
        var spread = typeof spreadAngle === 'number' ? spreadAngle : Math.PI * 0.85;
        for (var i = 0; i < count; i++) {
            var ang = hasCone ? (baseAngle + (Math.random() - 0.5) * spread) : (Math.random() * Math.PI * 2);
            var v = spd * (0.55 + Math.random() * 0.9);
            var maxLife = 12 + Math.floor(Math.random() * 8);
            this._arpgParticles.push({
                uid: this.nextArpgUid(),
                x: x,
                y: y,
                vx: Math.cos(ang) * v,
                vy: Math.sin(ang) * v,
                color: palette[i % palette.length],
                size: 4 + Math.floor(Math.random() * 4),
                life: maxLife,
                maxLife: maxLife
            });
        }
    };

    Game_Map.prototype.spawnArpgPickup = function(x, y, kind, value) {
        this._arpgPickups.push({
            uid: this.nextArpgUid(),
            x: x + (Math.random() - 0.5) * 0.35,
            y: y + (Math.random() - 0.5) * 0.35,
            kind: kind, // 'heart' | 'mana' | 'gold'
            value: value || 10,
            bounce: 16,
            life: 480
        });
    };

    Game_Map.prototype.collectArpgPickup = function(item) {
        var actor = getHeroActor();
        if (!actor) return;
        if (item.kind === 'heart') {
            actor.gainHp(item.value);
            AudioManager.playSe({ name: 'Heal1', pan: 0, pitch: 120, volume: 75 });
            this.spawnArpgPopup(item.x, item.y - 0.6, '+' + item.value + ' HP', '#ff6688');
        } else if (item.kind === 'mana') {
            actor.gainMp(item.value);
            AudioManager.playSe({ name: 'Magic1', pan: 0, pitch: 130, volume: 70 });
            this.spawnArpgPopup(item.x, item.y - 0.6, '+' + item.value + ' MP', '#66ccff');
        } else if (item.kind === 'gold') {
            $gameParty.gainGold(item.value);
            AudioManager.playSe({ name: 'Coin', pan: 0, pitch: 110, volume: 80 });
            this.spawnArpgPopup(item.x, item.y - 0.6, '+' + item.value + ' G', '#ffd700');
        }
    };

    Game_Map.prototype.breakArpgProp = function(ev) {
        var brk = ev._arpgBreakable;
        if (!brk || brk.broken) return;
        brk.broken = true;
        ev._erased = true;
        ev.refresh();

        var isBush = brk.kind === 'bush';
        AudioManager.playSe({ name: isBush ? 'Wind3' : 'Break', pan: 0, pitch: isBush ? 130 : 105, volume: 75 });
        this.spawnArpgSparks(
            ev._realX,
            ev._realY,
            10,
            isBush ? ['#66dd44', '#aaff88', '#33aa33'] : ['#d9a066', '#ffd199', '#8c5a30'],
            0.09
        );

        var r = Math.random();
        if (isBush) {
            if (r < 0.36) this.spawnArpgPickup(ev._realX, ev._realY, 'heart', 35);
            else if (r < 0.62) this.spawnArpgPickup(ev._realX, ev._realY, 'gold', 6);
            else if (r < 0.80) this.spawnArpgPickup(ev._realX, ev._realY, 'mana', 10);
        } else {
            if (r < 0.45) this.spawnArpgPickup(ev._realX, ev._realY, 'gold', 12 + Math.floor(Math.random() * 10));
            else if (r < 0.78) this.spawnArpgPickup(ev._realX, ev._realY, 'heart', 45);
            else this.spawnArpgPickup(ev._realX, ev._realY, 'mana', 15);
        }
    };

    Game_Map.prototype.igniteArpgTorch = function(ev) {
        if (!ev || !ev.isArpgTorch()) return;
        var sw = ev._arpgTorch.switchId;
        if ($gameSwitches) $gameSwitches.setValue(sw, true);
        AudioManager.playSe({ name: 'Fire3', pan: 0, pitch: 110, volume: 90 });
        this.spawnArpgSparks(ev._realX, ev._realY, 14, ['#ff7722', '#ffdd55', '#ffffff'], 0.11);
        this.spawnArpgPopup(ev._realX, ev._realY - 0.9, '圣火已点燃!', '#ffaa33');
        if (this.mapId() === 8 && $gameSwitches && $gameSwitches.value(46) && $gameSwitches.value(47)) {
            AudioManager.playSe({ name: 'Open1', pan: 0, pitch: 100, volume: 90 });
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 1.1, '西翼铁栅门已开启!', '#ffd700');
        }
    };

    Game_Map.prototype.hitArpgCracked = function(ev, canBreak) {
        if (!ev || !ev.isArpgCracked()) return;
        if (!canBreak) {
            var now = (typeof Graphics !== 'undefined' && Graphics.frameCount) ? Graphics.frameCount : 0;
            if (now - (ev._arpgCracked.lastHintFrame || -999) > 35) {
                ev._arpgCracked.lastHintFrame = now;
                AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 80, volume: 70 });
                this.spawnArpgPopup(ev._realX, ev._realY - 0.9, '需蓄力旋风斩或魔法轰开!', '#dddddd');
            }
            return;
        }
        var sw = ev._arpgCracked.switchId;
        if ($gameSwitches) $gameSwitches.setValue(sw, true);
        AudioManager.playSe({ name: 'Explosion1', pan: 0, pitch: 100, volume: 90 });
        this._arpgShakeFrames = 10;
        this._arpgShakeMag = 4;
        this.spawnArpgSparks(ev._realX, ev._realY, 16, ['#ccbbaa', '#ffaa44', '#ffffff'], 0.14);
        this.spawnArpgPopup(ev._realX, ev._realY - 0.9, '秘墙轰开!', '#ffd700');
    };

    Game_Map.prototype.isArpgProjectileBlocked = function(x, y, pierceWall) {
        var tx = Math.round(x);
        var ty = Math.round(y);
        return !this.isValid(tx, ty) || (!pierceWall && !this.checkPassage(tx, ty, 0x0f));
    };

    Game_Map.prototype.arpgEnemyOrbTravel = function(x, y, angle) {
        var vx = Math.cos(angle) * ENEMY_ORB_SPEED;
        var vy = Math.sin(angle) * ENEMY_ORB_SPEED;
        for (var step = 1; step <= ENEMY_ORB_LIFE; step++) {
            x += vx;
            y += vy;
            // 实弹在墙体检测前判定命中，所以连最后一步一并显示。
            if (this.isArpgProjectileBlocked(x, y, false)) return step * ENEMY_ORB_SPEED;
        }
        return ENEMY_ORB_LIFE * ENEMY_ORB_SPEED;
    };

    Game_Map.prototype.spawnEnemyProjectile = function(x, y, angle, power, color) {
        this._arpgProjectiles.push({
            uid: this.nextArpgUid(),
            fromHero: false,
            kind: 'enemyOrb',
            x: x,
            y: y,
            vx: Math.cos(angle) * ENEMY_ORB_SPEED,
            vy: Math.sin(angle) * ENEMY_ORB_SPEED,
            angle: angle,
            power: power,
            color: color || '#ff5555',
            radius: 10,
            life: ENEMY_ORB_LIFE,
            pierceWall: false
        });
    };

    Game_Map.prototype.registerArpgComboHit = function() {
        this._arpgCombo = (this._arpgCombo || 0) + 1;
        this._arpgComboTimer = 180;
        if ($gameVariables && $gameVariables.value(7) < this._arpgCombo) {
            $gameVariables.setValue(7, this._arpgCombo);
        }
    };

    Game_Map.prototype.releaseHeroGuard = function() {
        if (!this._arpgGuarding) return;
        $gamePlayer.setDirectionFix(Boolean(this._arpgGuardWasFixed));
        this._arpgGuarding = false;
        this._arpgGuardFrames = 0;
    };

    Game_Map.prototype.raiseHeroGuard = function() {
        this._arpgGuardWasFixed = $gamePlayer.isDirectionFixed();
        this._arpgGuarding = true;
        this._arpgGuardFrames = 0;
        $gamePlayer.setDirectionFix(true);
        AudioManager.playSe({ name: 'Equip1', pan: 0, pitch: 130, volume: 65 });
    };

    function planMidstrideDash(player, direction) {
        var stride = strideDirection(player);
        if (!stride) {
            return player.canPass(player.x, player.y, direction)
                ? { retarget: false, steps: DASH_TILES }
                : null;
        }
        var back = reverseDirection(stride);
        var straight = strideAxes(player).straight;
        var step = player.distancePerFrame();
        var traveled = traveledOnStride(player);
        var walked = step > 0 ? Math.round(traveled / step) : 0;
        var originX = $gameMap.roundXWithDirection(player.x, back);
        var originY = $gameMap.roundYWithDirection(player.y, back);

        if (direction === back) {
            // Case A: Reverse dodge mid-stride cancels forward momentum back to origin, then rolls 1 more tile if open.
            if (!straight || !player.canPass(player.x, player.y, back)) return null;
            if (traveled <= 1e-8 && !player.canPass(originX, originY, direction)) return null;
            return { retarget: true, steps: 1 };
        }
        if (direction !== stride && walked <= TURN_COMMIT_FRAMES && straight &&
                player.canPass(player.x, player.y, back) &&
                player.canPass(originX, originY, direction)) {
            // Case B: Early perpendicular dodge pulls back to origin at dash speed before rolling sideways.
            return { retarget: true, steps: DASH_TILES };
        }
        // Case C: Same-direction or late perpendicular dodge finishes the current tile at dash speed, then rolls.
        return player.canPass(player.x, player.y, direction)
            ? { retarget: false, steps: DASH_TILES }
            : null;
    }

    Game_Map.prototype.advanceHeroDash = function() {
        if ($gamePlayer.isMoving()) return;
        if (this._arpgDashSteps > 0 && $gamePlayer.canPass($gamePlayer.x, $gamePlayer.y, this._arpgDashDir)) {
            $gamePlayer.moveStraight(this._arpgDashDir);
            this._arpgDashSteps--;
        } else {
            this._arpgDashSteps = 0;
            this._arpgDashFrames = 0;
        }
    };

    Game_Map.prototype.performHeroDash = function(direction) {
        if (this._arpgDashCd > 0 || this._arpgDashFrames > 0) return;
        direction = direction || $gamePlayer.direction();
        var plan = $gamePlayer.isMoving()
            ? planMidstrideDash($gamePlayer, direction)
            : ($gamePlayer.canPass($gamePlayer.x, $gamePlayer.y, direction)
                ? { retarget: false, steps: DASH_TILES }
                : null);
        if (!plan) return;
        this.releaseHeroGuard();
        clearStridePlan($gamePlayer);
        if (plan.retarget && !retargetToOrigin($gamePlayer)) return;
        $gamePlayer.setDirection(direction);
        $gameTemp.clearDestination();
        $gameTemp._arpgTurnDirection = 0;
        this._arpgDashCd = 34;
        this._arpgDashFrames = 1;
        this._arpgDashDir = direction;
        this._arpgDashSteps = plan.steps;
        // Combat decrements the timer later this tick unless hitstop is active.
        var protection = this._arpgHitstop > 0 ? 13 : 14;
        this._arpgInvincible = Math.max(this._arpgInvincible, protection);
        this.advanceHeroDash();
        AudioManager.playSe({ name: 'Evasion1', pan: 0, pitch: 120, volume: 85 });
        this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 8, ['#f4f7ff', '#ff3b5c'], 0.08);
    };

    function slashLifeForAngle(maxLife, targetOffset, swingDir) {
        var sdir = swingDir === -1 ? -1 : 1;
        var best = Math.max(1, maxLife - 1);
        var bestAbs = 99;
        for (var life = 1; life < maxLife; life++) {
            var progress = 1 - life / maxLife;
            var eased = 1 - Math.pow(1 - progress, 2.1);
            var offset = sdir * (-1.35 + eased * 2.65);
            var delta = Math.abs(offset - targetOffset);
            if (delta < bestAbs) {
                bestAbs = delta;
                best = life;
            }
        }
        return best;
    }

    Game_Map.prototype.applyArpgStrikeImpact = function(profile) {
        if (!profile) return;
        this._arpgHitstop = Math.max(this._arpgHitstop || 0, profile.hitstop || 0);
        this._arpgShakeFrames = Math.max(this._arpgShakeFrames || 0, profile.shakeFrames || 0);
        this._arpgShakeMag = Math.max(this._arpgShakeMag || 0, profile.shakeMag || 0);
        if (profile.lunge) {
            this._arpgLungeScale = Math.max(this._arpgLungeScale || 1, profile.lunge);
            this._arpgLungeFrames = LUNGE_CONTACT_FRAMES;
            this._arpgStrikeRecover = STRIKE_RECOVER_FRAMES;
        }
        var slashes = this._arpgSlashes;
        var slash = slashes && slashes[slashes.length - 1];
        // A swing spawned this frame is still on its first pose. Park it on the hit.
        if (slash && slash.life === slash.maxLife) {
            if (typeof profile.poseAngle === 'number') {
                var sdir = slash.swingDir === -1 ? -1 : 1;
                slash.life = slashLifeForAngle(slash.maxLife, profile.poseAngle * sdir, slash.swingDir);
            } else if (typeof profile.poseSpin === 'number') {
                slash.life = Math.max(1, Math.min(slash.maxLife - 1, Math.round(slash.maxLife * (1 - profile.poseSpin))));
            }
        }
    };

    function normalizeHeroImpulse(dx, dy) {
        var len = Math.hypot(dx || 0, dy || 0);
        if (len < 1e-6) {
            var v = dirVec($gamePlayer.direction());
            return { x: -v.x, y: -v.y };
        }
        return { x: dx / len, y: dy / len };
    }

    function heroShieldKickOffset() {
        if (!$gameMap || !($gameMap._arpgShieldKick > 0)) return { x: 0, y: 0 };
        var mag = SHIELD_KICK_PIXELS * ($gameMap._arpgShieldKick / SHIELD_KICK_FRAMES);
        return {
            x: Math.round(($gameMap._arpgShieldKickX || 0) * mag),
            y: Math.round(($gameMap._arpgShieldKickY || 0) * mag * 0.75)
        };
    }

    Game_Map.prototype.applyHeroShieldKick = function(dx, dy) {
        var n = normalizeHeroImpulse(dx, dy);
        this._arpgShieldKick = SHIELD_KICK_FRAMES;
        this._arpgShieldKickX = n.x;
        this._arpgShieldKickY = n.y;
    };

    Game_Map.prototype.applyHeroHurtRecoil = function(dx, dy) {
        var n = normalizeHeroImpulse(dx, dy);
        this._arpgHeroRecoil = HERO_HURT_RECOIL_FRAMES;
        this._arpgHeroRecoilX = n.x;
        this._arpgHeroRecoilY = n.y;
    };

    Game_Map.prototype.refundStrikeTempo = function() {
        var refund = Math.min(this._arpgHitstop || 0, Math.max(0, this._arpgSwordCd - SWORD_BUFFER_FRAMES));
        this._arpgSwordCd -= refund;
    };

    Game_Map.prototype.applyArpgHitRecoil = function(ev, dx, dy) {
        var st = ev && ev._arpg;
        if (!st || st.dead) return;
        // Boss patterns and the combo dummy keep their own timing. Other foes flinch and lose uncommitted windups.
        if (!st.isBoss && !st.isDummy) {
            st.stunTimer = Math.max(st.stunTimer || 0, SWORD_HITSTUN);
            if (st.meleeWindup > 0) {
                st.meleeWindup = 0;
                st.meleeRecover = Math.max(st.meleeRecover || 0, 10);
            }
            if (st.shotWindup) {
                st.shotWindup = null;
                st.shotRecover = Math.max(st.shotRecover || 0, 8);
                st.shotCd = Math.max(st.shotCd || 0, 40);
            }
            if ((st.chargingTimer || 0) > 0 && !(st.dashSteps > 0)) {
                st.chargingTimer = 0;
                st.chargeCd = Math.max(st.chargeCd || 0, 48);
            }
        }
        var len = Math.hypot(dx, dy);
        if (len < 0.05) {
            var px = ($gamePlayer && $gamePlayer._realX != null) ? $gamePlayer._realX : ev._realX;
            var py = ($gamePlayer && $gamePlayer._realY != null) ? $gamePlayer._realY : ev._realY;
            dx = ev._realX - px;
            dy = ev._realY - py;
            len = Math.hypot(dx, dy);
            if (len < 0.05) {
                dx = 1;
                dy = 0;
                len = 1;
            }
        }
        st.recoil = HIT_RECOIL_FRAMES;
        st.recoilX = dx / len;
        st.recoilY = dy / len;
    };

    Game_Map.prototype.performHeroSwordAttack = function() {
        if (this._arpgSwordCd > 0) return;
        var actor = getHeroActor();
        if (!actor) return;

        var isDodgeSlash = Boolean(typeof $gameTemp !== 'undefined' && $gameTemp && $gameTemp._arpgDodgeSlash);
        if (typeof $gameTemp !== 'undefined' && $gameTemp) $gameTemp._arpgDodgeSlash = false;
        var beatIdx = (this._arpgSwingBeat || 0) % SWING_BEATS.length;
        var beat = isDodgeSlash ? DODGE_SLASH : SWING_BEATS[beatIdx];
        if (!isDodgeSlash) {
            this._arpgSwingBeat = (beatIdx + 1) % SWING_BEATS.length;
        }

        this._arpgSwordCd = SWORD_COOLDOWN;
        var dir = $gamePlayer.direction();
        var v = dirVec(dir);
        var baseAng = dirAngle(dir);
        var elemId = getWeaponElement(actor);
        var vis = getWeaponVisual(actor);
        var comboMult = 1 + Math.min(0.24, (this._arpgCombo || 0) * 0.02);
        var finisherMult = beat.finisher ? 1.15 : 1;

        this._arpgLungeFrames = 8;
        this._arpgLungeScale = beat.lungeScale || 1;
        this._arpgLungeDir = dir;
        this._arpgStrikeRecover = 0;

        AudioManager.playSe({ name: 'Slash1', pan: 0, pitch: beat.pitch || 112, volume: 85 });
        if (elemId === 2) AudioManager.playSe({ name: 'Fire1', pan: 0, pitch: 120, volume: 65 });
        if (elemId === 4) AudioManager.playSe({ name: 'Thunder2', pan: 0, pitch: 120, volume: 65 });

        this._arpgSlashes.push({
            uid: this.nextArpgUid(),
            kind: 'normal',
            x: $gamePlayer._realX + v.x * 0.45,
            y: $gamePlayer._realY + v.y * 0.45,
            dir: dir,
            swingDir: beat.swingDir || 1,
            color: vis.rim,
            core: vis.core,
            sheet: vis.sheet,
            row: vis.row,
            col: vis.col,
            scale: vis.scale,
            life: beat.life,
            maxLife: beat.life
        });

        this.spawnArpgSparks($gamePlayer._realX + v.x * 0.65, $gamePlayer._realY + v.y * 0.65, 4, [vis.rim, vis.core], 0.06, baseAng, 1.4);

        // 砍碎前方草丛/木箱 与 触发火焰火把 / 碎裂石墙提示
        var allEvs = this.events();
        for (var b = 0; b < allEvs.length; b++) {
            var bev = allEvs[b];
            if (!bev) continue;
            var bdx = bev._realX - $gamePlayer._realX;
            var bdy = bev._realY - $gamePlayer._realY;
            var bdist = Math.hypot(bdx, bdy);
            var bdot = bdist > 0.01 ? ((bdx * v.x + bdy * v.y) / bdist) : 1;
            if (bdist <= 1.55 && (bdot >= -0.15 || bdist <= 0.85)) {
                if (bev.isArpgBreakable()) this.breakArpgProp(bev);
                else if (elemId === 2 && bev.isArpgTorch()) this.igniteArpgTorch(bev);
                else if (bev.isArpgCracked()) this.hitArpgCracked(bev, false);
            }
        }

        // 近战扇形命中敌人
        var enemies = this.events().filter(function(e) { return e && e.isArpgEnemy(); });
        var hitCount = 0;
        var heavyHit = false;
        for (var i = 0; i < enemies.length; i++) {
            var ev = enemies[i];
            var dx = ev._realX - $gamePlayer._realX;
            var dy = ev._realY - $gamePlayer._realY;
            var dist = Math.hypot(dx, dy);
            var dot = dist > 0.01 ? ((dx * v.x + dy * v.y) / dist) : 1;
            if (dist <= 1.55 && (dot >= -0.15 || dist <= 0.85)) {
                var rate = getEnemyElementRate(ev._arpg.db, elemId);
                var raw = Math.max(1, (actor.atk * 2.4 - ev._arpg.def * 0.85) * rate * comboMult * finisherMult * (0.95 + Math.random() * 0.1));
                var dmg = Math.round(raw);
                if (rate > 1.05 || ev._arpg.isBoss) heavyHit = true;
                this.registerArpgComboHit();
                this.damageArpgEnemy(ev, dmg, elementContactFlag(rate), elemId);
                this.knockbackArpgEnemy(ev, v.x, v.y);
                this.applyArpgHitRecoil(ev, v.x, v.y);
                this.spawnArpgSparks(ev._realX, ev._realY, 16, [vis.rim, vis.core, '#ffd700'], 0.18, baseAng, 1.3);
                hitCount++;
            }
        }

        if (hitCount > 0) {
            this.applyArpgStrikeImpact(heavyHit ? IMPACT_HEAVY : (beat.finisher ? IMPACT_FINISHER : IMPACT_SLASH));
            this.refundStrikeTempo();
        }

        if (actor.hp >= actor.mhp) {
            AudioManager.playSe({ name: 'Wind4', pan: 0, pitch: 120, volume: 60 });
            this._arpgProjectiles.push({
                uid: this.nextArpgUid(),
                fromHero: true,
                kind: 'beam',
                elemId: elemId,
                x: $gamePlayer._realX + v.x * 0.6,
                y: $gamePlayer._realY + v.y * 0.6,
                vx: v.x * 0.25,
                vy: v.y * 0.25,
                angle: baseAng,
                color: vis.beam,
                core: vis.core,
                radius: 16,
                life: 24,
                pierceWall: false,
                mult: 0.72
            });
        }
    };

    Game_Map.prototype.performHeroSpinAttack = function() {
        var actor = getHeroActor();
        if (!actor) return;
        this._arpgSwordCd = SWORD_COOLDOWN + 6;
        var elemId = getWeaponElement(actor);
        var vis = getWeaponVisual(actor);

        AudioManager.playSe({ name: 'Sword4', pan: 0, pitch: 105, volume: 95 });
        this.spawnShockwaveRing($gamePlayer._realX, $gamePlayer._realY, 2.2, vis.rim);
        this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 18, [vis.rim, vis.core, '#ffd700'], 0.14);
        this._arpgSlashes.push({
            uid: this.nextArpgUid(),
            kind: 'spin',
            x: $gamePlayer._realX,
            y: $gamePlayer._realY,
            dir: $gamePlayer.direction(),
            color: vis.rim,
            core: vis.core,
            sheet: vis.sheet,
            row: vis.row,
            col: vis.col,
            scale: (vis.scale || 1) * 1.15,
            life: 16,
            maxLife: 16
        });
        this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 1.1, '绯红旋风斩!', '#ff5577');

        var spinEvs = this.events();
        for (var b = 0; b < spinEvs.length; b++) {
            var sev = spinEvs[b];
            if (!sev) continue;
            if (Math.hypot(sev._realX - $gamePlayer._realX, sev._realY - $gamePlayer._realY) <= 2.25) {
                if (sev.isArpgBreakable()) this.breakArpgProp(sev);
                else if (elemId === 2 && sev.isArpgTorch()) this.igniteArpgTorch(sev);
                else if (sev.isArpgCracked()) this.hitArpgCracked(sev, true);
            }
        }

        var enemies = this.events().filter(function(e) { return e && e.isArpgEnemy(); });
        var hitCount = 0;
        for (var i = 0; i < enemies.length; i++) {
            var ev = enemies[i];
            var dx = ev._realX - $gamePlayer._realX;
            var dy = ev._realY - $gamePlayer._realY;
            var dist = Math.hypot(dx, dy);
            if (dist <= 2.25) {
                var rate = getEnemyElementRate(ev._arpg.db, elemId);
                var dmg = Math.round(Math.max(1, (actor.atk * 3.8 - ev._arpg.def * 0.9) * rate * (0.95 + Math.random() * 0.12)));
                this.registerArpgComboHit();
                this.damageArpgEnemy(ev, dmg, elementContactFlag(rate), elemId);
                this.knockbackArpgEnemy(ev, dx, dy);
                this.applyArpgHitRecoil(ev, dx, dy);
                hitCount++;
            }
        }
        if (hitCount > 0) this.applyArpgStrikeImpact(IMPACT_SPIN);
    };

    Game_Map.prototype.performHeroMagic = function() {
        if (this._arpgMagicCd > 0) return;
        var actor = getHeroActor();
        var spell = $gameSystem ? $gameSystem.getCurrentArpgSpell() : null;
        if (!actor || !spell) {
            SoundManager.playBuzzer();
            return;
        }
        if (actor.mp < spell.mpCost) {
            SoundManager.playBuzzer();
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, 'MP不足!', '#ff8888');
            return;
        }

        actor.gainMp(-spell.mpCost);
        this._arpgMagicCd = 24;
        var dir = $gamePlayer.direction();
        var v = dirVec(dir);

        if (spell.id === 19) {
            var heal = Math.round(actor.mat * 3.0 + 40);
            actor.gainHp(heal);
            AudioManager.playSe({ name: 'Heal3', pan: 0, pitch: 100, volume: 90 });
            this.spawnShockwaveRing($gamePlayer._realX, $gamePlayer._realY, 1.3, '#88ffaa');
            this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 10, ['#7ae582', '#ffffff'], 0.08);
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '+' + heal + ' HP', '#7ae582');
            return;
        }

        var seName = spell.id === 15 ? 'Fire2' : (spell.id === 16 ? 'Ice2' : 'Thunder5');
        var color = spell.id === 15 ? '#ff5522' : (spell.id === 16 ? '#55ddff' : '#ffee44');
        var elemId = spell.damage ? spell.damage.elementId : 2;
        AudioManager.playSe({ name: seName, pan: 0, pitch: 105, volume: 85 });

        this._arpgProjectiles.push({
            uid: this.nextArpgUid(),
            fromHero: true,
            kind: 'spell',
            spellId: spell.id,
            elemId: elemId,
            x: $gamePlayer._realX + v.x * 0.5,
            y: $gamePlayer._realY + v.y * 0.5,
            vx: v.x * 0.22,
            vy: v.y * 0.22,
            angle: dirAngle(dir),
            color: color,
            radius: 13,
            life: 36,
            pierceWall: false
        });
    };

    Game_Map.prototype.performHeroQuickPotion = function() {
        var actor = getHeroActor();
        if (!actor || (actor.hp >= actor.mhp && actor.mp >= actor.mmp)) return;
        var item = null;
        var healHp = 0;
        var healMp = 0;
        var basic = arpgRecoveryItem(1);
        var greater = arpgRecoveryItem(2);
        var tea = arpgRecoveryItem(12);
        var ration = arpgRecoveryItem(13);
        if (basic && $gameParty.numItems(basic) > 0 && actor.hp < actor.mhp) {
            item = basic; healHp = 120;
        } else if (greater && $gameParty.numItems(greater) > 0 && actor.hp < actor.mhp) {
            item = greater; healHp = 250;
        } else if (tea && $gameParty.numItems(tea) > 0) {
            item = tea; healHp = 160; healMp = 25;
        } else if (ration && $gameParty.numItems(ration) > 0) {
            item = ration; healHp = 90; healMp = 40;
        }
        if (!item) {
            SoundManager.playBuzzer();
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '没有恢复品!', '#ffaa88');
            return;
        }
        $gameParty.loseItem(item, 1);
        var beforeHp = actor.hp;
        var beforeMp = actor.mp;
        if (healHp > 0) actor.gainHp(healHp);
        if (healMp > 0) actor.gainMp(healMp);
        var parts = [];
        if (actor.hp - beforeHp > 0) parts.push('+' + (actor.hp - beforeHp) + ' HP');
        if (actor.mp - beforeMp > 0) parts.push('+' + (actor.mp - beforeMp) + ' MP');
        AudioManager.playSe({ name: 'Heal1', pan: 0, pitch: 100, volume: 90 });
        this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 8, ['#7ae582', '#ffffff'], 0.07);
        var name = item.id === 12 ? '秘制红茶! ' : (item.id === 13 ? '战地干粮! ' : '');
        this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, name + parts.join(' '), '#7ae582');
    };

    Game_Map.prototype.applyHeroProjectileHit = function(proj, ev) {
        var actor = getHeroActor();
        if (!actor || !ev.isArpgEnemy()) return;
        var elemId = proj.elemId || 1;
        var rate = getEnemyElementRate(ev._arpg.db, elemId);
        var dmg = 0;
        var len = Math.hypot(proj.vx, proj.vy) || 1;

        this.registerArpgComboHit();

        if (proj.kind === 'reflected') {
            this.applyArpgStrikeImpact(IMPACT_REFLECTED);
            this.applyArpgHitRecoil(ev, proj.vx, proj.vy);
            dmg = Math.max(25, Math.round((proj.power || 20) * 2.2));
            this.damageArpgEnemy(ev, dmg, 'weak', elemId);
            this.knockbackArpgEnemy(ev, proj.vx / len, proj.vy / len);
            this.spawnShockwaveRing(ev._realX, ev._realY, 1.4, '#66eeff');
            this.spawnArpgSparks(ev._realX, ev._realY, 14, ['#ffd700', '#66eeff', '#ffffff'], 0.14);
            return;
        }

        this.applyArpgStrikeImpact(IMPACT_PROJECTILE);

        if (proj.kind === 'beam') {
            dmg = Math.max(1, Math.round((actor.atk * 2.4 - ev._arpg.def * 0.85) * rate * (proj.mult || 0.72)));
            this.damageArpgEnemy(ev, dmg, elementContactFlag(rate), elemId);
            this.applyArpgHitRecoil(ev, proj.vx, proj.vy);
            this.spawnArpgSparks(ev._realX, ev._realY, 10, [proj.color || '#ffffff', proj.core || '#ffffff', '#ffd700'], 0.13);
            return;
        }

        dmg = Math.max(1, Math.round((actor.mat * 3.4 - ev._arpg.mdf * 1.1) * rate * (0.95 + Math.random() * 0.1)));
        this.damageArpgEnemy(ev, dmg, elementContactFlag(rate), elemId);
        this.applyArpgHitRecoil(ev, proj.vx, proj.vy);
        this.spawnArpgSparks(ev._realX, ev._realY, 10, [proj.color || '#ffffff', '#ffffff'], 0.12);

        if (ev.isArpgEnemy()) {
            if (proj.spellId === 15 && Math.random() < 0.45) {
                ev._arpg.burnTimer = 180;
            } else if (proj.spellId === 16) {
                ev._arpg.slowTimer = 180;
                this.spawnArpgPopup(ev._realX, ev._realY - 1.1, '迟缓!', '#66eeff');
            }
        }

        if (proj.spellId === 17) {
            this.spawnShockwaveRing(ev._realX, ev._realY, 2.2, '#ffee44');
            var others = this.events().filter(function(o) {
                return o && o !== ev && o.isArpgEnemy() && Math.hypot(o._realX - ev._realX, o._realY - ev._realY) <= 2.6;
            });
            for (var k = 0; k < others.length; k++) {
                var o = others[k];
                var r2 = getEnemyElementRate(o._arpg.db, 4);
                var d2 = Math.max(1, Math.round((actor.mat * 2.5 - o._arpg.mdf * 1.0) * r2));
                this.applyArpgHitRecoil(o, o._realX - ev._realX, o._realY - ev._realY);
                this.damageArpgEnemy(o, d2, elementContactFlag(r2), 4);
                this.spawnArpgSparks(o._realX, o._realY, 8, ['#ffee44', '#ffffff'], 0.11);
            }
        }

        this.knockbackArpgEnemy(ev, proj.vx / len, proj.vy / len);
    };

    function plantArpgEnemy(ev) {
        var x = Math.round(ev._realX);
        var y = Math.round(ev._realY);
        ev._x = x;
        ev._y = y;
        if (Object.prototype.hasOwnProperty.call(ev, 'x')) ev.x = x;
        if (Object.prototype.hasOwnProperty.call(ev, 'y')) ev.y = y;
        ev._realX = x;
        ev._realY = y;
        ev._moving = 0;
    }

    function restoreArpgKnockbackSpeed(ev, kb) {
        if (!ev || !kb) return;
        if (kb.previousSpeed == null) delete ev._moveSpeed;
        else ev.setMoveSpeed(kb.previousSpeed);
    }

    Game_Map.prototype.knockbackArpgEnemy = function(ev, dx, dy) {
        if (!ev || !ev.isArpgEnemy() || ev._arpg.isBoss || ev._arpg.isDummy) return;
        var len = Math.hypot(dx, dy);
        if (len < 0.05) return;
        var dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 6 : 4) : (dy > 0 ? 2 : 8);
        // A foe already mid-step used to skip the shove. Plant them, then send one tile.
        plantArpgEnemy(ev);
        var step = dirVec(dir);
        if (!ev.canPass(ev.x, ev.y, dir)) {
            var st = ev._arpg;
            if (typeof this.spawnArpgSparks === 'function') {
                this.spawnArpgSparks(ev._realX + step.x * 0.35, ev._realY + step.y * 0.35, 10, ['#ffd700', '#ffffff', '#ff6644'], 0.11);
            }
            if (typeof AudioManager !== 'undefined' && AudioManager && typeof AudioManager.playSe === 'function') {
                AudioManager.playSe({ name: 'Blow1', pan: 0, pitch: 95, volume: 85 });
            }
            this._arpgShakeFrames = Math.max(this._arpgShakeFrames || 0, 6);
            this._arpgShakeMag = Math.max(this._arpgShakeMag || 0, 4);
            st.stunTimer = Math.max(st.stunTimer || 0, SWORD_HITSTUN + 2);
            st.wallSlamFrames = 6;
            return;
        }
        var previousSpeed = ev._arpg.knockback ? ev._arpg.knockback.previousSpeed : ev._moveSpeed;
        ev.setMoveSpeed(KNOCKBACK_SPEED);
        ev.moveStraight(dir);
        if (typeof ev.isMovementSucceeded === 'function' && !ev.isMovementSucceeded()) {
            if (previousSpeed == null) delete ev._moveSpeed;
            else ev.setMoveSpeed(previousSpeed);
            return;
        }
        ev._arpg.knockback = {
            ox: ev._realX,
            oy: ev._realY,
            seenX: ev._realX,
            seenY: ev._realY,
            dirX: step.x,
            dirY: step.y,
            previousSpeed: previousSpeed,
            frames: 0
        };
    };

    Game_Map.prototype.integrateArpgKnockbacks = function() {
        var events = this.events();
        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            var st = ev && ev._arpg;
            var kb = st && st.knockback;
            if (!kb) continue;
            if (st.dead || ev._erased) {
                restoreArpgKnockbackSpeed(ev, kb);
                st.knockback = null;
                continue;
            }
            var moved = ev._realX !== kb.seenX || ev._realY !== kb.seenY;
            if (!moved && (ev.x !== ev._realX || ev.y !== ev._realY)) {
                var dx = ev.x - ev._realX;
                var dy = ev.y - ev._realY;
                var dist = Math.hypot(dx, dy);
                var speed = ev._moveSpeed == null ? KNOCKBACK_SPEED : ev._moveSpeed;
                var stepDist = Math.pow(2, speed) / 256;
                if (!(dist > stepDist)) {
                    ev._realX = ev.x;
                    ev._realY = ev.y;
                    ev._x = ev.x;
                    ev._y = ev.y;
                    ev._moving = 0;
                } else {
                    ev._realX += (dx / dist) * stepDist;
                    ev._realY += (dy / dist) * stepDist;
                }
            }
            kb.seenX = ev._realX;
            kb.seenY = ev._realY;
            kb.frames += 1;
            var arrived = ev._realX === ev.x && ev._realY === ev.y;
            if (arrived || kb.frames > 12) {
                if (!arrived) {
                    ev._realX = ev.x;
                    ev._realY = ev.y;
                    ev._x = ev.x;
                    ev._y = ev.y;
                    ev._moving = 0;
                }
                restoreArpgKnockbackSpeed(ev, kb);
                st.knockTravel = Math.hypot(ev._realX - kb.ox, ev._realY - kb.oy);
                st.knockFrames = kb.frames;
                st.recoil = 0;
                st.knockback = null;
            }
        }
    };

    Game_Map.prototype.damageArpgEnemy = function(ev, dmg, flag, elemId) {
        var st = ev._arpg;
        if (!st || st.dead) return;
        st.hp = Math.max(0, st.hp - dmg);
        st.hurtKind = flag || 'normal';

        // 战术连击木桩结算：累计连击或伤害解锁Switch 31并赠木桩破限徽章！
        if (st.isDummy) {
            st.hurtFlash = 14;
            st.dummyBurstDmg += dmg;
            st.dummyTimer = 150;
            if ($gameVariables && $gameVariables.value(8) < st.dummyBurstDmg) {
                $gameVariables.setValue(8, st.dummyBurstDmg);
            }
            AudioManager.playSe({ name: 'Damage2', pan: 0, pitch: 95, volume: 75 });
            this.spawnArpgPopup(ev._realX, ev._realY - 0.85, '木桩 ' + dmg + ' (' + this._arpgCombo + '连击)', '#ffd166');
            if ($gameSwitches && !$gameSwitches.value(31) && (this._arpgCombo >= 8 || st.dummyBurstDmg >= 320)) {
                $gameSwitches.setValue(31, true);
                AudioManager.playSe({ name: 'Fanfare1', pan: 0, pitch: 105, volume: 85 });
                $gameParty.gainGold(120);
                if ($dataArmors && $dataArmors[11]) $gameParty.gainItem($dataArmors[11], 1);
                $gameMessage.setFaceImage(HERO_FACE, 0);
                $gameMessage.add('【连击木桩试炼通关！】\n' + this._arpgCombo + ' 连击 / 总伤 ' + st.dummyBurstDmg + '，剑技行云流水！');
                $gameMessage.add('获得 120G 与暴击饰品【木桩破限徽章】！\n别忘了按 ESC 去装备界面戴上它！');
            }
            return;
        }

        if (flag === 'burn') {
            st.hurtFlash = 8;
        } else {
            st.hurtFlash = 14;
            var px = ($gamePlayer && $gamePlayer._realX != null) ? $gamePlayer._realX : ev._realX;
            var py = ($gamePlayer && $gamePlayer._realY != null) ? $gamePlayer._realY : ev._realY;
            this.applyArpgHitRecoil(ev, ev._realX - px, ev._realY - py);
        }

        var label = String(dmg);
        var color = '#ffffff';
        if (flag === 'weak') {
            label = 'WEAK! ' + dmg;
            color = '#ffd700';
            AudioManager.playSe({ name: 'Damage3', pan: 0, pitch: 115, volume: 85 });
        } else if (flag === 'resist') {
            label = 'RESIST ' + dmg;
            color = '#99bbee';
            AudioManager.playSe({ name: 'Damage1', pan: 0, pitch: 85, volume: 75 });
        } else if (flag === 'burn') {
            label = '灼烧 ' + dmg;
            color = '#ff7733';
        } else {
            AudioManager.playSe({ name: 'Damage2', pan: 0, pitch: 110, volume: 92 });
        }
        this.spawnArpgPopup(ev._realX, ev._realY - 0.85, label, color);

        if (st.hp <= 0) {
            this.killArpgEnemy(ev);
        }
    };

    Game_Map.prototype.killArpgEnemy = function(ev) {
        var st = ev._arpg;
        if (!st || st.dead) return;
        st.dead = true;
        ev._erased = true;
        ev.refresh();

        AudioManager.playSe({ name: st.isBoss ? 'Collapse4' : 'Collapse1', pan: 0, pitch: 100, volume: 90 });
        this.spawnShockwaveRing(ev._realX, ev._realY, st.isBoss ? 2.5 : 1.0, '#ffffff');
        this.spawnArpgSparks(ev._realX, ev._realY, st.isBoss ? 24 : 14, ['#ff3b5c', '#ffd700', '#ffffff'], 0.14);

        // 战利品小概率爆额外金币/红心
        if (!st.isBoss && Math.random() < 0.65) {
            this.spawnArpgPickup(ev._realX, ev._realY, Math.random() < 0.55 ? 'heart' : 'gold', 35);
        }

        var actor = getHeroActor();
        var prevLv = actor ? actor.level : 1;
        if (actor && st.exp > 0) actor.gainExp(st.exp);
        if (st.gold > 0) $gameParty.gainGold(st.gold);
        this.spawnArpgPopup(ev._realX, ev._realY - 0.5, '+' + st.exp + ' EXP  +' + st.gold + 'G', '#88ffaa');

        if (actor && actor.level > prevLv) {
            AudioManager.playSe({ name: 'Saint2', pan: 0, pitch: 105, volume: 90 });
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 1.1, 'LEVEL UP! Lv.' + actor.level, '#ffd700');
        }

        if (st.db && Array.isArray(st.db.dropItems)) {
            for (var i = 0; i < st.db.dropItems.length; i++) {
                var drop = st.db.dropItems[i];
                var dropTable = drop.kind === 1 ? $dataItems : drop.kind === 2 ? $dataWeapons : drop.kind === 3 ? $dataArmors : null;
                var gained = dropTable && dropTable[drop.dataId];
                if (gained && Math.random() * drop.denominator < 1) {
                    $gameParty.gainItem(gained, 1);
                    this.spawnArpgPopup(ev._realX, ev._realY - 1.1, '获得 ' + gained.name, '#66d9ff');
                }
            }
        }

        if (st.dropExtra) {
            var parts = st.dropExtra.split(',');
            var iid = Number(parts[0] || 0);
            var amt = Number(parts[1] || 1);
            if (iid > 0 && $dataItems[iid]) $gameParty.gainItem($dataItems[iid], amt);
        }
        if (st.varAdd) {
            var vp = st.varAdd.split(',');
            var vid = Number(vp[0] || 0);
            var vamt = Number(vp[1] || 1);
            if (vid > 0) $gameVariables.setValue(vid, $gameVariables.value(vid) + vamt);
        }
        if (st.killSwitch > 0) {
            $gameSwitches.setValue(st.killSwitch, true);
        } else {
            $gameSelfSwitches.setValue([this.mapId(), ev.eventId(), 'A'], true);
        }

        // 坤剑客约战胜利奖励
        if (st.enemyId === 10) {
            if (st.duelSwitch > 0) $gameSwitches.setValue(st.duelSwitch, false);
            if ($dataWeapons && $dataWeapons[7]) $gameParty.gainItem($dataWeapons[7], 1);
            $gameMessage.setFaceImage('Evil', 1);
            $gameMessage.add('鸡哥魔剑练习生：\n哎呀真可惜！练习两年半的铁山靠竟然输给了你的连招！\n这把【背带破风剑】和篮球魔石送给你，我回去继续练一坤年！');
        }
        // 森林野猪领主奖励
        if (st.enemyId === 9) {
            if ($dataWeapons && $dataWeapons[8]) $gameParty.gainItem($dataWeapons[8], 1);
            $gameMessage.setFaceImage(HERO_FACE, 0);
            $gameMessage.add(HERO_SPEAKER + '\n深林霸主狂暴野猪领主，彻底清理完毕！\n丛林石坛里居然供奉着传说绯红名剑【天际线·赤霄】！');
        }
        if (st.victoryMsg) {
            $gameScreen.startShake(6, 6, 30);
            $gameMessage.setFaceImage(HERO_FACE, 0);
            $gameMessage.add(HERO_SPEAKER + '\n魔化矿石巨像，曼巴 out！！\n胸口掉出了一枚发光的「古代王室核心」……');
            $gameMessage.add('【矿坑异变解除 · 单刷通关】\n回灰橡镇公会找会长领 500G 和 E 级编制吧！');
        }
        if (st.victoryMsg2) {
            $gameScreen.startShake(7, 7, 36);
            // 可能在弹幕遍历中击杀 Boss，延后移除，避免索引错位。
            for (var pi = 0; pi < this._arpgProjectiles.length; pi++) {
                if (!this._arpgProjectiles[pi].fromHero) this._arpgProjectiles[pi].removed = true;
            }
            // 终战对白和片尾由地图的击杀开关事件接管。
        }
    };

    Game_Map.prototype.isHeroBlockingSource = function(srcX, srcY) {
        if (!this._arpgGuarding) return false;
        var dx = srcX - $gamePlayer._realX;
        var dy = srcY - $gamePlayer._realY;
        var dist = Math.hypot(dx, dy);
        if (dist < 0.1) return true;
        var v = dirVec($gamePlayer.direction());
        var dot = (dx * v.x + dy * v.y) / dist;
        return dot >= -0.2; // 约 200° 正前方广角扇区皆可盾防
    };

    Game_Map.prototype.tryReflectOrBlockProjectile = function(proj) {
        if (this._arpgInvincible > 0) return false;
        var actor = getHeroActor();
        if (!actor) return false;

        if (this.isHeroBlockingSource(proj.x, proj.y)) {
            var sh = getEquippedShieldInfo(actor);
            var isParry = this._arpgGuardFrames <= 12;
            var kx = proj.x - $gamePlayer._realX;
            var ky = proj.y - $gamePlayer._realY;
            if (Math.hypot(kx, ky) < 0.05) {
                kx = -proj.vx;
                ky = -proj.vy;
            }
            if (Math.hypot(kx, ky) < 0.05) {
                var fv = dirVec($gamePlayer.direction());
                kx = fv.x;
                ky = fv.y;
            }
            if (isParry || sh.mirror) {
                AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 125, volume: 95 });
                this._arpgInvincible = 14;
                this.applyArpgStrikeImpact(IMPACT_PARRY);
                this.applyHeroShieldKick(kx, ky);
                this.spawnShockwaveRing($gamePlayer._realX, $gamePlayer._realY, 1.0, '#66eeff');
                this.spawnArpgSparks(proj.x, proj.y, 12, ['#ffd700', '#66eeff', '#ffffff'], 0.12);
                this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, isParry ? '精准弹反!' : '镜盾反射!', '#66eeff');
                proj.fromHero = true;
                proj.kind = 'reflected';
                proj.vx = -proj.vx * 1.6;
                proj.vy = -proj.vy * 1.6;
                proj.color = '#66ffff';
                proj.life = 45;
                return true;
            }
            AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 90, volume: 80 });
            this.applyArpgStrikeImpact(IMPACT_BLOCK);
            this.applyHeroShieldKick(kx, ky);
            var rawDmg = Math.max(5, Math.round(proj.power * 1.5 - actor.mdf * 0.8));
            var blocked = Math.max(1, Math.round(rawDmg * (1 - sh.blockRate)));
            this.applyHeroDamage(blocked, null, true);
            return false;
        }

        var dmg = Math.max(5, Math.round(proj.power * 1.5 - actor.mdf * 0.8));
        this.applyHeroDamage(dmg, null, false);
        return false;
    };

    Game_Map.prototype.hurtHeroByEnemy = function(ev) {
        if (this._arpgInvincible > 0) return;
        var actor = getHeroActor();
        if (!actor) return;
        var dmg = Math.max(4, Math.round((ev._arpg.atk * 2.2 - actor.def * 1.1) * (0.9 + Math.random() * 0.2)));

        if (this.isHeroBlockingSource(ev._realX, ev._realY)) {
            var sh = getEquippedShieldInfo(actor);
            var isParry = this._arpgGuardFrames <= 12;
            var kx = ev._realX - $gamePlayer._realX;
            var ky = ev._realY - $gamePlayer._realY;
            if (isParry) {
                AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 125, volume: 95 });
                this._arpgInvincible = 16;
                this.applyArpgStrikeImpact(IMPACT_PARRY);
                this.applyHeroShieldKick(kx, ky);
                this.applyArpgHitRecoil(ev, kx, ky);
                ev._arpg.stunTimer = 50;
                this.knockbackArpgEnemy(ev, kx, ky);
                this.spawnShockwaveRing($gamePlayer._realX, $gamePlayer._realY, 1.1, '#ffd700');
                this.spawnArpgSparks(ev._realX, ev._realY, 12, ['#ffd700', '#ffffff'], 0.12);
                this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '精准盾反!', '#ffd700');
                return;
            }
            AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 90, volume: 80 });
            this.applyArpgStrikeImpact(IMPACT_BLOCK);
            this.applyHeroShieldKick(kx, ky);
            dmg = Math.max(1, Math.round(dmg * (1 - sh.blockRate)));
            this.applyHeroDamage(dmg, ev, true);
            return;
        }
        this.applyHeroDamage(dmg, ev, false);
    };

    Game_Map.prototype.hurtHeroByBossBlast = function(ev) {
        if (this._arpgInvincible > 0) return;
        var actor = getHeroActor();
        if (!actor) return;
        var dmg = Math.max(15, Math.round(ev._arpg.atk * 2.8 - actor.def * 1.0));
        if (this._arpgGuarding) {
            var sh = getEquippedShieldInfo(actor);
            dmg = Math.max(2, Math.round(dmg * (1 - sh.blockRate * 0.85)));
            AudioManager.playSe({ name: 'Parry', pan: 0, pitch: 85, volume: 85 });
            this.applyArpgStrikeImpact(IMPACT_BLOCK);
            this.applyHeroShieldKick(ev._realX - $gamePlayer._realX, ev._realY - $gamePlayer._realY);
            this.applyHeroDamage(dmg, ev, true);
            return;
        }
        this.applyHeroDamage(dmg, ev, false);
    };

    Game_Map.prototype.applyHeroDamage = function(dmg, sourceEv, wasBlocked) {
        var actor = getHeroActor();
        if (!actor) return;
        this._arpgInvincible = wasBlocked ? Math.round(INVINCIBLE_FRAMES * 0.55) : INVINCIBLE_FRAMES;
        actor.gainHp(-dmg);
        if (!wasBlocked) {
            AudioManager.playSe({ name: 'Damage4', pan: 0, pitch: 100, volume: 85 });
            $gameScreen.startFlash([255, 60, 60, 110], 14);
            this.applyArpgStrikeImpact(IMPACT_HERO_HURT);
            if (sourceEv) {
                this.applyHeroHurtRecoil($gamePlayer._realX - sourceEv._realX, $gamePlayer._realY - sourceEv._realY);
            } else {
                this.applyHeroHurtRecoil(0, 0);
            }
            this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 8, ['#ff3355', '#ffffff'], 0.09);
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '-' + dmg, '#ff5555');
        } else {
            this.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 7, ['#88ccff', '#ffffff'], 0.08);
            this.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '格挡 -' + dmg, '#88ddff');
        }

        if (sourceEv && !$gamePlayer.isMoving()) {
            var dx = $gamePlayer.x - sourceEv.x;
            var dy = $gamePlayer.y - sourceEv.y;
            var dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 6 : 4) : (dy >= 0 ? 2 : 8);
            if ($gamePlayer.canPass($gamePlayer.x, $gamePlayer.y, dir)) {
                $gamePlayer.moveStraight(dir);
            }
        }

        if (actor.hp <= 0) {
            actor.setHp(Math.max(1, Math.round(actor.mhp * 0.75)));
            actor.setMp(Math.max(actor.mp, Math.round(actor.mmp * 0.5)));
            AudioManager.playSe({ name: 'Recovery', pan: 0, pitch: 90, volume: 85 });
            if (this.mapId() === 9 || this.mapId() === 10) {
                $gamePlayer.reserveTransfer(9, 5, 14, 8, 0);
            } else if (this.mapId() === 6) {
                $gamePlayer.reserveTransfer(6, 6, 11, 8, 0);
            } else {
                $gamePlayer.reserveTransfer(1, 12, 9, 2, 0);
            }
            $gameMessage.setFaceImage(HERO_FACE, 0);
            $gameMessage.add(HERO_SPEAKER + '\n唔……差点被打成「曼巴 out」！\n先撤退回口血，一坤秒后再战！');
        }
    };

    //=========================================================================
    // Scene_Map 输入拦截：挥剑/蓄力旋风、L举盾/弹反、Shift闪避、E/空格互动
    //=========================================================================
    Game_Player.prototype.findInteractiveEventInFront = function() {
        var x1 = this.x;
        var y1 = this.y;
        var dir = this.direction();
        var x2 = $gameMap.roundXWithDirection(x1, dir);
        var y2 = $gameMap.roundYWithDirection(y1, dir);
        var checkCoords = [[x1, y1], [x2, y2]];
        if ($gameMap.isCounter(x2, y2)) {
            var x3 = $gameMap.roundXWithDirection(x2, dir);
            var y3 = $gameMap.roundYWithDirection(y2, dir);
            checkCoords.push([x3, y3]);
        }
        for (var i = 0; i < checkCoords.length; i++) {
            var evs = $gameMap.eventsXy(checkCoords[i][0], checkCoords[i][1]);
            for (var j = 0; j < evs.length; j++) {
                var ev = evs[j];
                if (ev && !ev._erased && !ev.isArpgEnemy() && !ev.isArpgBreakable() && !ev.isArpgTorch() && !ev.isArpgCracked() && !ev.isArpgSpike() && !ev.isArpgWindmill() && ev.page() && ev.page().list && ev.page().list.length > 1 && ev.isTriggerIn([0])) {
                    return ev;
                }
            }
        }
        return null;
    };

    Game_Player.prototype.hasInteractiveEventInFront = function() {
        return Boolean(this.findInteractiveEventInFront());
    };

    // Shift is the dodge button. The Always Dash option still chooses the ordinary pace.
    Game_Player.prototype.isDashButtonPressed = function() {
        return ConfigManager.alwaysDash;
    };

    function strideDirection(player) {
        var dx = $gameMap.deltaX(player.x, player._realX);
        var dy = $gameMap.deltaY(player.y, player._realY);
        if (dx !== 0) return dx > 0 ? 6 : 4;
        if (dy !== 0) return dy > 0 ? 2 : 8;
        return 0;
    }

    var _Game_Player_getInputDirection = Game_Player.prototype.getInputDirection;
    Game_Player.prototype.getInputDirection = function() {
        syncExternalInputEdges();
        // Let the latest held keyboard or external stick direction win even across opposite keys.
        return heldDirections[heldDirections.length - 1] || _Game_Player_getInputDirection.call(this);
    };

    function reverseDirection(direction) {
        return 10 - direction;
    }

    function clearStridePlan(character) {
        character._arpgTurnCommit = null;
        character._arpgStrideSteer = null;
    }

    function setLogicalTile(character, x, y) {
        character._x = x;
        character._y = y;
    }

    function strideAxes(character) {
        var dx = Math.abs($gameMap.deltaX(character.x, character._realX));
        var dy = Math.abs($gameMap.deltaY(character.y, character._realY));
        return { dx: dx, dy: dy, remain: dx + dy, straight: dx < 1e-8 || dy < 1e-8 };
    }

    function framesToCover(distance, step) {
        if (!(step > 0)) return 0;
        var left = distance;
        var frames = 0;
        while (left > 1e-12 && frames < 80) {
            left -= step;
            frames++;
        }
        return frames;
    }

    function traveledOnStride(character) {
        var stride = strideDirection(character);
        if (!stride) return 0;
        var back = reverseDirection(stride);
        var originX = $gameMap.roundXWithDirection(character.x, back);
        var originY = $gameMap.roundYWithDirection(character.y, back);
        return Math.abs($gameMap.deltaX(character._realX, originX)) +
            Math.abs($gameMap.deltaY(character._realY, originY));
    }

    // Point the current step at the tile it left. moveStraight would also shove
    // _realX by a full tile, which pops the sprite; the real position stays put.
    function retargetToOrigin(character) {
        var stride = strideDirection(character);
        var axes = strideAxes(character);
        if (!stride || !axes.straight) return false;
        var back = reverseDirection(stride);
        if (!character.canPass(character.x, character.y, back)) return false;
        setLogicalTile(character,
            $gameMap.roundXWithDirection(character.x, back),
            $gameMap.roundYWithDirection(character.y, back));
        return true;
    }

    function steerCurrentStride(character) {
        var queued = $gameTemp._arpgTurnDirection;
        if (!queued || !strideAxes(character).straight) return;
        var stride = strideDirection(character);
        if (!stride || queued === stride) return;
        var back = reverseDirection(stride);
        if (queued === back) {
            if (retargetToOrigin(character)) {
                character.setDirection(back);
                $gameTemp._arpgTurnDirection = 0;
                character._arpgTurnCommit = null;
                character._arpgStrideSteer = 'return';
            }
            return;
        }
        if (character._arpgStrideSteer) return;
        var originX = $gameMap.roundXWithDirection(character.x, back);
        var originY = $gameMap.roundYWithDirection(character.y, back);
        var originCanTurn = character.canPass(originX, originY, queued);
        var targetCanTurn = character.canPass(character.x, character.y, queued);
        var step = character.distancePerFrame();
        var traveled = traveledOnStride(character);
        var walked = step > 0 ? Math.round(traveled / step) : 0;
        // Only return to the origin tile when that tile can actually turn sideways.
        if (walked >= 1 && walked <= TURN_COMMIT_FRAMES && originCanTurn && retargetToOrigin(character)) {
            character.setDirection(queued);
            character._arpgTurnCommit = null;
            character._arpgStrideSteer = 'return';
            return;
        }
        if (!originCanTurn && !targetCanTurn) {
            if (heldDirections.indexOf(stride) !== -1) character.setDirection(queued);
            return;
        }
        if (targetCanTurn) {
            var remain = strideAxes(character).remain;
            var natural = framesToCover(remain, step);
            if (natural > TURN_COMMIT_FRAMES && remain > step) {
                character._arpgTurnCommit = {
                    framesLeft: TURN_COMMIT_FRAMES,
                    step: remain / TURN_COMMIT_FRAMES
                };
                character._arpgStrideSteer = 'commit';
            } else {
                character._arpgStrideSteer = 'natural';
            }
            return;
        }
        character._arpgStrideSteer = 'natural';
    }

    function walkAlongWall(player, direction) {
        if (heldDirections.length < 2 || heldDirections.indexOf(direction) === -1 || player.isThrough() ||
                player.isDebugThrough() || player.isMapPassable(player.x, player.y, direction)) {
            return direction;
        }
        var x = $gameMap.roundXWithDirection(player.x, direction);
        var y = $gameMap.roundYWithDirection(player.y, direction);
        if ($gameMap.eventsXyNt(x, y).some(function(event) { return event.isNormalPriority(); })) {
            return direction;
        }
        // Keep the held turn as the primary heading until the passage opens.
        for (var i = heldDirections.length - 1; i >= 0; i--) {
            var side = heldDirections[i];
            if (side !== direction && side !== 10 - direction && player.canPass(player.x, player.y, side)) {
                return side;
            }
        }
        return direction;
    }

    function stepAlongWall(player, heading) {
        var slide = walkAlongWall(player, heading);
        player.executeMove(slide);
        // The slide is the other held key, so the corner still lets the player through.
        // Facing stays on the latest key. That key is still aimed at the wall until the
        // opening itself is the step, and the slide does not become a change of mind.
        if (slide !== heading) player.setDirection(heading);
    }

    function isDodgeHeld() {
        return heldShiftKeys.length > 0 || Input.isPressed('shift');
    }

    function clearHeroSwordInput() {
        swordPressPending = false;
        if ($gameTemp) {
            $gameTemp._arpgQueuedSword = null;
            $gameTemp._arpgSwordChargeButton = null;
            $gameTemp._arpgDodgeSlash = false;
        }
        if ($gameMap) $gameMap._arpgChargeFrames = 0;
    }

    function queueHeroSword(button) {
        if ($gameMap._arpgDashFrames > 0 || $gameMap._arpgSwordCd <= SWORD_BUFFER_FRAMES) {
            if ($gameTemp._arpgQueuedSword !== 'spin') $gameTemp._arpgQueuedSword = 'slash';
            if ($gameMap._arpgDashFrames > 0) $gameTemp._arpgDodgeSlash = true;
        }
        if (Input.isPressed(button)) {
            $gameTemp._arpgSwordChargeButton = button;
            $gameMap._arpgChargeFrames = 0;
        }
    }

    function updateHeroSword() {
        var button = $gameTemp._arpgSwordChargeButton;
        if (button) {
            var swingFrozen = $gameMap._arpgHitstop > 0 || $gameMap._arpgHitstopFrozen;
            var holdingCharge = Input.isPressed(button) && (button !== 'ok' || !$gamePlayer.hasInteractiveEventInFront());
            if (holdingCharge && !swingFrozen) {
                $gameMap._arpgChargeFrames++;
                if ($gameMap._arpgChargeFrames === 26) {
                    AudioManager.playSe({ name: 'Flash1', pan: 0, pitch: 130, volume: 75 });
                    if ($gameMap._arpgRings && typeof $gameMap.spawnShockwaveRing === 'function') {
                        $gameMap.spawnShockwaveRing($gamePlayer._realX, $gamePlayer._realY, 0.9, '#ffd700');
                    }
                    if ($gameMap._arpgParticles && typeof $gameMap.spawnArpgSparks === 'function') {
                        $gameMap.spawnArpgSparks($gamePlayer._realX, $gamePlayer._realY, 6, ['#ffd700', '#ffffff'], 0.08);
                    }
                    if ($gameMap._arpgPopups && typeof $gameMap.spawnArpgPopup === 'function') {
                        $gameMap.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '旋风就绪!', '#ffd700');
                    }
                }
            } else if (!holdingCharge) {
                if ($gameMap._arpgChargeFrames >= 26) $gameTemp._arpgQueuedSword = 'spin';
                $gameMap._arpgChargeFrames = 0;
                $gameTemp._arpgSwordChargeButton = null;
            }
        }

        var attack = $gameTemp._arpgQueuedSword;
        if (!attack || $gameMap._arpgDashFrames > 0 || $gameMap._arpgHitstop > 0 || $gameMap._arpgHitstopFrozen) return;
        if (attack === 'slash' && $gameMap._arpgSwordCd > 0) return;
        $gameTemp._arpgQueuedSword = null;
        if (attack === 'spin') {
            $gameTemp._arpgDodgeSlash = false;
            var spinDir = $gameTemp._arpgTurnDirection || $gamePlayer.getInputDirection();
            if (spinDir) {
                $gamePlayer.setDirection(spinDir);
                $gameTemp._arpgTurnDirection = 0;
            }
            $gameMap.performHeroSpinAttack();
        } else {
            // The next walking turn can aim a strike before the current stride settles.
            if ($gameTemp._arpgTurnDirection) $gamePlayer.setDirection($gameTemp._arpgTurnDirection);
            $gameMap.performHeroSwordAttack();
        }
    }

    var _Scene_Map_start = Scene_Map.prototype.start;
    Scene_Map.prototype.start = function() {
        _Scene_Map_start.call(this);
        clearHeroSwordInput();
        $gameTemp._arpgSwordButtonDown = Input.isPressed('arpgAttack');
        shiftPressPending = false;
        $gameTemp._arpgShiftDown = isDodgeHeld();
        $gameTemp._arpgLastDirection = $gamePlayer.getInputDirection();
        $gameTemp._arpgKeyboardPressId = keyboardPressId;
        $gameTemp._arpgTurnDirection = 0;
        $gameTemp._arpgQueuedDash = 0;
        clearStridePlan($gamePlayer);
    };

    var _Game_Temp_setDestination = Game_Temp.prototype.setDestination;
    Game_Temp.prototype.setDestination = function(x, y) {
        // A new map click replaces a pending dodge. A fresh Shift can still interrupt walking.
        var repeated = TouchInput.isPressed() && !TouchInput.isTriggered() &&
            x === this._arpgPointerX && y === this._arpgPointerY;
        if (!repeated) this._arpgQueuedDash = 0;
        this._arpgPointerX = x;
        this._arpgPointerY = y;
        _Game_Temp_setDestination.call(this, x, y);
    };

    function pressedMovementDirection(direction) {
        if ($gameTemp._arpgKeyboardPressId !== keyboardPressId) {
            $gameTemp._arpgKeyboardPressId = keyboardPressId;
            return lastKeyboardDirection;
        }
        // Gamepad and touch stick still use the engine's held direction.
        if (heldDirections.length === 0 && direction !== $gameTemp._arpgLastDirection) return direction;
        return 0;
    }

    Game_Player.prototype.updateHeroDefenseInput = function() {
        syncExternalInputEdges();
        var shift = isDodgeHeld();
        var newDash = shiftPressPending || (shift && !$gameTemp._arpgShiftDown);
        shiftPressPending = false;
        $gameTemp._arpgShiftDown = shift;
        if (!this.canMove() || this.isInVehicle() || this.isTransferring()) {
            $gameTemp._arpgQueuedDash = 0;
            $gameMap.releaseHeroGuard();
            return;
        }
        var freshDirection = $gameTemp._arpgKeyboardPressId !== keyboardPressId ? lastKeyboardDirection : 0;
        var direction = freshDirection || this.getInputDirection();
        var cooldown = $gameMap._arpgDashCd;
        if (newDash && cooldown <= DASH_BUFFER_FRAMES) {
            $gameTemp._arpgQueuedDash = direction || this.direction();
        }
        if ($gameTemp._arpgQueuedDash && cooldown <= 0 && !$gameMap._arpgDashFrames) {
            var target = direction || $gameTemp._arpgQueuedDash;
            $gameTemp._arpgQueuedDash = 0;
            $gameMap.performHeroDash(walkAlongWall(this, target));
        }

        if (!Input.isPressed('arpgGuard') || $gameMap._arpgDashFrames > 0) {
            $gameMap.releaseHeroGuard();
        } else if (!$gameMap._arpgGuarding) {
            if (direction) this.setDirection(direction);
            $gameMap.raiseHeroGuard();
        }
    };

    var _Game_Player_moveByInput = Game_Player.prototype.moveByInput;
    Game_Player.prototype.moveByInput = function() {
        syncExternalInputEdges();
        var direction = this.getInputDirection();
        var pressedDirection = pressedMovementDirection(direction);
        $gameTemp._arpgLastDirection = direction;
        if (!this.canMove() || this.isInVehicle() || this.isTransferring()) {
            clearHeroSwordInput();
            $gameTemp._arpgSwordButtonDown = Input.isPressed('arpgAttack');
            $gameTemp._arpgTurnDirection = 0;
            clearStridePlan(this);
            return _Game_Player_moveByInput.call(this);
        }

        var dodging = $gameMap._arpgDashFrames > 0;
        if (dodging || this.isMoving()) {
            if (pressedDirection) {
                // A fresh tap changes the next step. Releasing it can resume the held direction afterward.
                var currentDirection = dodging ? $gameMap._arpgDashDir : strideDirection(this);
                $gameTemp.clearDestination();
                $gameTemp._arpgTurnDirection = pressedDirection === currentDirection ? 0 : pressedDirection;
            } else if ($gameTemp.isDestinationValid()) {
                $gameTemp._arpgTurnDirection = 0;
                clearStridePlan(this);
            }
            // A roll stays on its committed tiles. Walking can fold back or shorten the tile.
            if (!dodging && this.isMoving()) steerCurrentStride(this);
            return;
        }

        clearStridePlan(this);
        var nextDirection = pressedDirection || ($gameTemp.isDestinationValid() ? 0 : $gameTemp._arpgTurnDirection) || direction;
        $gameTemp._arpgTurnDirection = 0;
        if (nextDirection) {
            $gameTemp.clearDestination();
            stepAlongWall(this, nextDirection);
            return;
        }
        _Game_Player_moveByInput.call(this);
    };

    // v4.9 used the real direction-fix and move-speed fields for guard and dodge.
    // No authored player move route in that release locks facing outside a forced route.
    function restoreLegacyMovement() {
        if ($gameMap._arpgGuardWasFixed === undefined) {
            if (!$gamePlayer.isMoveRouteForcing() && !$gamePlayer.isInVehicle()) {
                $gamePlayer.setDirectionFix(false);
            }
            $gameMap._arpgGuardWasFixed = false;
            $gameMap._arpgGuarding = false;
            $gameMap._arpgGuardFrames = 0;
            if ($gameMap._arpgDashFrames > 0 && $gamePlayer.moveSpeed() === 6) {
                $gamePlayer.setMoveSpeed(4);
            }
            $gameMap._arpgDashFrames = 0;
            $gameMap._arpgDashSteps = 0;
        }
    }

    var _Game_Player_locate = Game_Player.prototype.locate || Game_CharacterBase.prototype.locate;
    Game_Player.prototype.locate = function(x, y) {
        _Game_Player_locate.call(this, x, y);
        clearStridePlan(this);
    };

    // Combine #27 committed turn landing with #25 float-dust arrival snap.
    var _Game_Player_updateMove = Game_Player.prototype.updateMove || Game_CharacterBase.prototype.updateMove;
    Game_Player.prototype.updateMove = function() {
        var commit = this._arpgTurnCommit;
        if (!commit) {
            _Game_Player_updateMove.call(this);
            var dx = this._x - this._realX;
            var dy = this._y - this._realY;
            if (Math.abs(dx) < TILE_ARRIVAL_DUST && Math.abs(dy) < TILE_ARRIVAL_DUST && (dx !== 0 || dy !== 0)) {
                this._realX = this._x;
                this._realY = this._y;
                if (this.refreshBushDepth) this.refreshBushDepth();
            }
            return;
        }
        var step = commit.step;
        var remain = strideAxes(this).remain;
        if (commit.framesLeft <= 1 || !(step > 0) || remain <= step) {
            this._realX = this._x;
            this._realY = this._y;
            this._arpgTurnCommit = null;
        } else {
            if (this._x < this._realX) this._realX = Math.max(this._realX - step, this._x);
            if (this._x > this._realX) this._realX = Math.min(this._realX + step, this._x);
            if (this._y < this._realY) this._realY = Math.max(this._realY - step, this._y);
            if (this._y > this._realY) this._realY = Math.min(this._realY + step, this._y);
            commit.framesLeft--;
        }
        if (!this.isMoving() && this.refreshBushDepth) this.refreshBushDepth();
    };

    var _Game_Player_realMoveSpeed = Game_Player.prototype.realMoveSpeed;
    Game_Player.prototype.realMoveSpeed = function() {
        if (this.isInVehicle()) return _Game_Player_realMoveSpeed.call(this);
        if ($gameMap && $gameMap._arpgDashFrames > 0) return DASH_MOVE_SPEED;
        // Slow the authored pace. Always Dash still adds one speed step, so it stays twice as fast.
        var slowed = this._moveSpeed - HERO_WALK_SLOWDOWN;
        if ($gameMap && $gameMap._arpgGuarding) return slowed - HERO_GUARD_SLOWDOWN;
        if (this.isDashing()) return slowed + 1;
        return slowed;
    };

    var _Game_Player_update = Game_Player.prototype.update;
    Game_Player.prototype.update = function(sceneActive) {
        // Map update already skipped events. Hold the hero on the same frame so the hit actually stops.
        if ($gameMap && $gameMap._arpgHitstopFrozen) return;
        _Game_Player_update.call(this, sceneActive);
    };

    var _Scene_Map_updateScene = Scene_Map.prototype.updateScene;
    Scene_Map.prototype.updateScene = function() {
        _Scene_Map_updateScene.call(this);
        syncExternalInputEdges();
        var swordDown = Input.isPressed('arpgAttack');
        var newSword = swordPressPending || (swordDown && !$gameTemp._arpgSwordButtonDown);
        swordPressPending = false;
        $gameTemp._arpgSwordButtonDown = swordDown;
        if (!SceneManager.isSceneChanging() && !$gameMap.isEventRunning() && !$gameMessage.isBusy()) {
            // 1. 举盾防御（按住 L）
            var holdingGuard = Input.isPressed('arpgGuard');
            if (holdingGuard && $gameMap._arpgDashFrames <= 0 &&
                    $gamePlayer.canMove() && !$gamePlayer.isInVehicle() && !$gamePlayer.isTransferring()) {
                // A held shield can come back up on the frame the roll settles.
                if (!$gameMap._arpgGuarding) {
                    var guardDir = $gamePlayer.getInputDirection();
                    if (guardDir) $gamePlayer.setDirection(guardDir);
                    $gameMap.raiseHeroGuard();
                }
                $gameMap._arpgGuardFrames++;
            } else if ($gameMap._arpgGuarding) {
                $gameMap.releaseHeroGuard();
            }

            // Resolve the attack after map and player updates have settled the dodge and turn.
            if ($gamePlayer.canMove() && !$gamePlayer.isInVehicle() && !$gamePlayer.isTransferring()) {
                if (newSword) {
                    queueHeroSword('arpgAttack');
                } else if ($gameMap._arpgDashFrames > 0 && Input.isTriggered('ok') &&
                        !$gamePlayer.hasInteractiveEventInFront()) {
                    queueHeroSword('ok');
                }
                updateHeroSword();
            }

            // 4. E 键专用对话交互
            if (Input.isTriggered('arpgInteract')) {
                var targetEv = $gamePlayer.findInteractiveEventInFront();
                if (targetEv) {
                    targetEv.start();
                }
            }

            // 5. 魔法 / 切技能 / 喝药
            if (Input.isTriggered('arpgMagic')) {
                $gameMap.performHeroMagic();
            } else if (Input.isTriggered('arpgSwitch')) {
                var sp = $gameSystem.cycleArpgSpell();
                if (sp) {
                    AudioManager.playSe({ name: 'Cursor1', pan: 0, pitch: 115, volume: 80 });
                    $gameMap.spawnArpgPopup($gamePlayer._realX, $gamePlayer._realY - 0.9, '切换: ' + sp.name, '#66d9ff');
                }
            } else if (Input.isTriggered('arpgPotion')) {
                $gameMap.performHeroQuickPotion();
            } else if (Input.isTriggered('arpgRadar')) {
                $gameSystem._arpgHideRadar = !$gameSystem._arpgHideRadar;
                AudioManager.playSe({ name: 'Cursor1', pan: 0, pitch: 110, volume: 65 });
            }
        }
    };

    var _Game_Player_triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function() {
        if (Input.isTriggered('ok') && !this.hasInteractiveEventInFront()) {
            if (!this.isInVehicle() && !this.isTransferring()) queueHeroSword('ok');
            else return _Game_Player_triggerButtonAction.call(this);
            return true;
        }
        return _Game_Player_triggerButtonAction.call(this);
    };

    //=========================================================================
    // 角色闪烁与前冲位移反馈
    //=========================================================================
    var _Sprite_Character_update = Sprite_Character.prototype.update;
    Sprite_Character.prototype.update = function() {
        _Sprite_Character_update.call(this);
        if (this._character === $gamePlayer) {
            if ($gameMap && $gameMap._arpgDashFrames > 0) {
                this.opacity = 180;
            } else if ($gameMap && $gameMap._arpgInvincible > 0) {
                this.opacity = (Math.floor($gameMap._arpgInvincible / 4) % 2 === 0) ? 110 : 255;
            } else {
                this.opacity = 255;
            }
            if ($gameMap && ($gameMap._arpgLungeFrames > 0 || $gameMap._arpgStrikeRecover > 0)) {
                var lv = dirVec($gameMap._arpgLungeDir);
                var lungeScale = $gameMap._arpgLungeScale || 1;
                var along = 0;
                if ($gameMap._arpgHitstop > 0 && lungeScale > 1) {
                    along = LUNGE_REACH_X * lungeScale;
                } else if ($gameMap._arpgStrikeRecover > 0) {
                    var recoverIndex = STRIKE_RECOVER_FRAMES - $gameMap._arpgStrikeRecover;
                    if (recoverIndex < 0) recoverIndex = 0;
                    if (recoverIndex >= STRIKE_RECOVER_SHAPE.length) recoverIndex = STRIKE_RECOVER_SHAPE.length - 1;
                    along = LUNGE_REACH_X * lungeScale * STRIKE_RECOVER_SHAPE[recoverIndex];
                } else {
                    var lt = Math.sin(($gameMap._arpgLungeFrames / 8) * Math.PI);
                    along = LUNGE_REACH_X * lungeScale * lt;
                }
                var yShare = LUNGE_REACH_Y / LUNGE_REACH_X;
                this.x += Math.round(lv.x * along);
                this.y += Math.round(lv.y * along * yShare);
            }
            if ($gameMap && $gameMap._arpgShieldKick > 0) {
                var shieldOff = heroShieldKickOffset();
                this.x += shieldOff.x;
                this.y += shieldOff.y;
            }
            if ($gameMap && $gameMap._arpgHeroRecoil > 0) {
                var recoilMag = HERO_HURT_RECOIL_PIXELS * ($gameMap._arpgHeroRecoil / HERO_HURT_RECOIL_FRAMES);
                this.x += Math.round(($gameMap._arpgHeroRecoilX || 0) * recoilMag);
                this.y += Math.round(($gameMap._arpgHeroRecoilY || 0) * recoilMag * 0.75);
            }
        } else if (this._character instanceof Game_Event && this._character._arpg) {
            var st = this._character._arpg;
            if (st.recoil > 0 || st.knockback) {
                var lead = 0;
                var leadX = st.recoilX || 0;
                var leadY = st.recoilY || 0;
                if (st.knockback) {
                    var traveled = Math.hypot((this._character._realX || 0) - st.knockback.ox, (this._character._realY || 0) - st.knockback.oy);
                    var travelTiles = traveled < 0 ? 0 : (traveled > 1 ? 1 : traveled);
                    lead = HIT_RECOIL_PIXELS * (1 - travelTiles);
                    leadX = st.knockback.dirX || 0;
                    leadY = st.knockback.dirY || 0;
                } else {
                    lead = HIT_RECOIL_PIXELS * (st.recoil / HIT_RECOIL_FRAMES);
                }
                this.x += Math.round(leadX * lead);
                this.y += Math.round(leadY * lead * 0.75);
                if (this.scale) {
                    var kick = HIT_RECOIL_PIXELS > 0 ? (lead / HIT_RECOIL_PIXELS) : 0;
                    this.scale.x = 1 + 0.22 * kick;
                    this.scale.y = 1 - 0.18 * kick;
                    this._arpgSquash = true;
                }
            } else if (this._arpgSquash && this.scale) {
                this.scale.x = 1;
                this.scale.y = 1;
                this._arpgSquash = false;
            }
            if (st.hurtFlash > 0) {
                if (st.hurtFlash > 8) {
                    this.setBlendColor([255, 255, 255, 255]);
                } else {
                    var flashAlpha = (Math.floor(st.hurtFlash / 2) % 2 === 0) ? 240 : 36;
                    var flashRgb = st.hurtKind === 'weak' ? [255, 214, 70]
                        : (st.hurtKind === 'resist' ? [150, 186, 255]
                        : (st.hurtKind === 'burn' ? [255, 120, 40] : [255, 255, 255]));
                    this.setBlendColor([flashRgb[0], flashRgb[1], flashRgb[2], flashAlpha]);
                }
            } else if (st.stunTimer > 0) {
                this.setBlendColor([100, 220, 255, (Math.floor(st.stunTimer / 3) % 2 === 0) ? 180 : 60]);
            } else if (st.meleeWindup > 0) {
                var mp = (Math.floor(st.meleeWindup / 3) % 2 === 0) ? 180 : 50;
                this.setBlendColor([255, 210, 80, mp]);
            } else if (st.shotWindup) {
                var sp = (Math.floor(st.shotWindup.remaining / 3) % 2 === 0) ? 150 : 40;
                this.setBlendColor([120, 210, 255, sp]);
            } else if (st.chargingTimer > 0) {
                var pulse = (Math.floor(st.chargingTimer / 4) % 2 === 0) ? 160 : 40;
                this.setBlendColor([255, 160, 0, pulse]);
            } else if ((st.meleeRecover || 0) > 0 || (st.shotRecover || 0) > 0 || (st.dashRecover || 0) > 0) {
                this.setBlendColor([150, 160, 180, 90]);
            } else if (st.slowTimer > 0) {
                this.setBlendColor([80, 200, 255, 90]);
            } else {
                this.setBlendColor([0, 0, 0, 0]);
            }
        }
    };

    //=========================================================================
    // 地图特效层渲染（盾牌光幕、蓄力环、实体武器挥砍、掉落红心金币、悬浮交互提示）
    //=========================================================================
    var _Spriteset_Map_createLowerLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function() {
        _Spriteset_Map_createLowerLayer.call(this);
        this.createArpgOverlayLayer();
    };

    Spriteset_Map.prototype.createArpgOverlayLayer = function() {
        this._arpgTelegraphLayer = new Sprite();
        this._arpgTelegraphLayer.z = 2;
        this._tilemap.addChild(this._arpgTelegraphLayer);
        this._arpgFanWarns = {};

        this._arpgLayer = new Sprite();
        this._arpgLayer.z = 9;
        this._tilemap.addChild(this._arpgLayer);

        this._arpgVfxSprites = {};
        this._arpgEnemyBars = {};
        this._arpgEnemyWarns = {};
        this._arpgMeleeMarks = {};
        this._arpgAimLines = {};
        this._arpgSpikes = {};
        this._arpgWindmills = {};
        this._arpgSparkBitmaps = {};
        this._arpgPickupBitmaps = {};

        // 挥剑弧光
        this._arpgSlashSprite = new Sprite(new Bitmap(144, 144));
        this._arpgSlashSprite.anchor.x = 0.5;
        this._arpgSlashSprite.anchor.y = 0.5;
        this._arpgSlashSprite.visible = false;
        this._arpgLayer.addChild(this._arpgSlashSprite);

        // 实体像素武器
        this._arpgWeaponSprite = new Sprite();
        this._arpgWeaponSprite.anchor.x = 0.76;
        this._arpgWeaponSprite.anchor.y = 0.76;
        this._arpgWeaponSprite.visible = false;
        this._arpgLayer.addChild(this._arpgWeaponSprite);

        // 战术能量盾牌显示精灵（按 L 时朝向玩家正前方亮起！）
        this._arpgShieldSprite = new Sprite(new Bitmap(64, 64));
        this._arpgShieldSprite.anchor.x = 0.5;
        this._arpgShieldSprite.anchor.y = 0.5;
        this._arpgShieldSprite.visible = false;
        this._arpgLayer.addChild(this._arpgShieldSprite);

        // 蓄力旋风斩充能环
        this._arpgChargeSprite = new Sprite(new Bitmap(72, 72));
        this._arpgChargeSprite.anchor.x = 0.5;
        this._arpgChargeSprite.anchor.y = 0.5;
        this._arpgChargeSprite.visible = false;
        this._arpgLayer.addChild(this._arpgChargeSprite);

        // 靠近 NPC / 宝箱时头顶悬浮交互提示气泡
        this._arpgPromptSprite = new Sprite(new Bitmap(128, 28));
        this._arpgPromptSprite.anchor.x = 0.5;
        this._arpgPromptSprite.anchor.y = 1;
        this._arpgPromptSprite.visible = false;
        this._arpgPromptLastText = '';
        this._arpgLayer.addChild(this._arpgPromptSprite);
    };

    var _Spriteset_Map_update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function() {
        _Spriteset_Map_update.call(this);
        this.updateArpgOverlayLayer();
    };

    if (typeof Spriteset_Base !== 'undefined' && Spriteset_Base.prototype.updatePosition) {
        var _Spriteset_Map_updatePosition = Spriteset_Map.prototype.updatePosition;
        Spriteset_Map.prototype.updatePosition = function() {
            _Spriteset_Map_updatePosition.call(this);
            if ($gameMap && $gameMap._arpgShakeFrames > 0) {
                var mag = $gameMap._arpgShakeMag || 2;
                this.x += Math.round((Math.random() * 2 - 1) * mag);
                this.y += Math.round((Math.random() * 2 - 1) * mag * 0.7);
            }
        };
    }

    Spriteset_Map.prototype.worldToScreenX = function(wx) {
        return Math.round(($gameMap.adjustX(wx) + 0.5) * $gameMap.tileWidth());
    };

    Spriteset_Map.prototype.worldToScreenY = function(wy) {
        return Math.round(($gameMap.adjustY(wy) + 0.5) * $gameMap.tileHeight());
    };

    Spriteset_Map.prototype.getSparkBitmap = function(color) {
        if (!this._arpgSparkBitmaps[color]) {
            var bmp = new Bitmap(16, 16);
            var ctx = bmp.context;
            ctx.save();
            ctx.translate(8, 8);
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.moveTo(0, -6); ctx.lineTo(6, 0); ctx.lineTo(0, 6); ctx.lineTo(-6, 0); ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.arc(0, 0, 2, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
            bmp._setDirty();
            this._arpgSparkBitmaps[color] = bmp;
        }
        return this._arpgSparkBitmaps[color];
    };

    Spriteset_Map.prototype.getPickupBitmap = function(kind) {
        if (!this._arpgPickupBitmaps[kind]) {
            var bmp = new Bitmap(28, 28);
            var ctx = bmp.context;
            ctx.save();
            ctx.translate(14, 14);
            if (kind === 'heart') {
                ctx.fillStyle = '#ff2a55';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(0, 7);
                ctx.bezierCurveTo(-10, -1, -10, -8, -4, -8);
                ctx.bezierCurveTo(-1, -8, 0, -4, 0, -3);
                ctx.bezierCurveTo(0, -4, 1, -8, 4, -8);
                ctx.bezierCurveTo(10, -8, 10, -1, 0, 7);
                ctx.fill();
                ctx.stroke();
            } else if (kind === 'mana') {
                ctx.fillStyle = '#33bbff';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(0, -9); ctx.lineTo(7, 0); ctx.lineTo(0, 9); ctx.lineTo(-7, 0); ctx.closePath();
                ctx.fill();
                ctx.stroke();
            } else {
                ctx.fillStyle = '#ffd700';
                ctx.strokeStyle = '#aa6600';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#fff5aa';
                ctx.fillRect(-1, -4, 2, 8);
            }
            ctx.restore();
            bmp._setDirty();
            this._arpgPickupBitmaps[kind] = bmp;
        }
        return this._arpgPickupBitmaps[kind];
    };

    Spriteset_Map.prototype.destroyArpgSprite = function(sp) {
        if (!sp) return;
        if (sp.parent) sp.parent.removeChild(sp);
        if (sp._ownsBitmap && sp.bitmap) sp.bitmap = null;
        if (typeof sp.destroy === 'function') {
            sp.destroy({ children: false, texture: Boolean(sp._ownsBitmap), baseTexture: Boolean(sp._ownsBitmap) });
        }
    };

    Spriteset_Map.prototype.drawTaperedSlashArc = function(bmp, baseAng, curTheta, sl, progress) {
        var ctx = bmp.context;
        ctx.clearRect(0, 0, 144, 144);
        ctx.save();
        ctx.translate(72, 72);
        var alpha = Math.max(0.08, 1 - Math.pow(progress, 1.8));
        ctx.globalAlpha = alpha;

        if (sl.kind === 'spin') {
            var spinRad = 54 + progress * 14;
            ctx.beginPath();
            ctx.arc(0, 0, spinRad, 0, Math.PI * 2);
            ctx.strokeStyle = sl.color || '#ff3b5c';
            ctx.lineWidth = Math.max(3, 14 * (1 - progress));
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, spinRad - 7, curTheta - 1.5, curTheta + 1.5);
            ctx.strokeStyle = sl.core || '#ffffff';
            ctx.lineWidth = Math.max(2, 6 * (1 - progress));
            ctx.stroke();
        } else {
            var sdir = sl.swingDir === -1 ? -1 : 1;
            var startA = baseAng - 1.35 * sdir;
            var tailA = sdir === -1
                ? Math.min(startA, curTheta + 1.45)
                : Math.max(startA, curTheta - 1.45);
            var coreTail = sdir === -1
                ? Math.min(startA, curTheta + 1.0)
                : Math.max(startA, curTheta - 1.0);
            var ccw = tailA > curTheta;
            var coreCcw = coreTail > curTheta;
            var radScale = sl.scale || 1;

            ctx.beginPath();
            ctx.arc(0, 0, 42 * radScale, tailA, curTheta, ccw);
            ctx.arc(0, 0, 29 * radScale, curTheta, tailA, !ccw);
            ctx.closePath();
            ctx.fillStyle = sl.color || '#ff3b5c';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(0, 0, 40 * radScale, coreTail, curTheta, coreCcw);
            ctx.arc(0, 0, 35 * radScale, curTheta, coreTail, !coreCcw);
            ctx.closePath();
            ctx.fillStyle = sl.core || '#ffffff';
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
    };

    Spriteset_Map.prototype.createProjectileBitmap = function(pr) {
        var bmp = new Bitmap(48, 48);
        var ctx = bmp.context;
        ctx.save();
        ctx.translate(24, 24);
        if (pr.kind === 'beam') {
            ctx.beginPath();
            ctx.arc(-4, 0, 18, -1.05, 1.05, false);
            ctx.arc(-9, 0, 14, 1.05, -1.05, true);
            ctx.closePath();
            ctx.fillStyle = pr.color;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(-2, 0, 16, -0.78, 0.78, false);
            ctx.arc(-5, 0, 12, 0.78, -0.78, true);
            ctx.closePath();
            ctx.fillStyle = pr.core || '#ffffff';
            ctx.fill();
        } else {
            var rad = pr.radius || 12;
            var grd = ctx.createRadialGradient(0, 0, 2, 0, 0, rad + 6);
            grd.addColorStop(0, '#ffffff');
            grd.addColorStop(0.45, pr.color);
            grd.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grd;
            ctx.beginPath();
            ctx.arc(0, 0, rad + 6, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
        bmp._setDirty();
        return bmp;
    };

    Spriteset_Map.prototype.updateArpgFanWarning = function(eid, cast) {
        var gfx = this._arpgFanWarns[eid];
        if (!gfx) {
            gfx = new PIXI.Graphics();
            this._arpgTelegraphLayer.addChild(gfx);
            this._arpgFanWarns[eid] = gfx;
        }
        if (gfx._cast !== cast) {
            gfx._cast = cast;
            gfx.clear();
            var tw = $gameMap.tileWidth();
            var th = $gameMap.tileHeight();
            // 宽色带表示碰撞范围，亮虚线表示每颗弹的中心路径。
            for (var i = 0; i < cast.rays.length; i++) {
                var ray = cast.rays[i];
                var vx = Math.cos(ray.angle) * tw;
                var vy = Math.sin(ray.angle) * th;
                gfx.lineStyle(2 * ENEMY_ORB_HIT_RADIUS * Math.min(tw, th), 0xe82077, 0.18);
                gfx.moveTo(0, 0);
                gfx.lineTo(vx * ray.length, vy * ray.length);
            }
            for (i = 0; i < cast.rays.length; i++) {
                ray = cast.rays[i];
                vx = Math.cos(ray.angle) * tw;
                vy = Math.sin(ray.angle) * th;
                gfx.lineStyle(7, 0x310c22, 0.94);
                gfx.moveTo(0, 0);
                gfx.lineTo(vx * ray.length, vy * ray.length);
                gfx.lineStyle(4, 0xffb8db, 1);
                for (var d = 0; d < ray.length; d += 0.46) {
                    var end = Math.min(d + 0.27, ray.length);
                    gfx.moveTo(vx * d, vy * d);
                    gfx.lineTo(vx * end, vy * end);
                }
            }
            gfx.lineStyle(2, 0xffd0e8, 1);
            gfx.drawCircle(0, 0, 11);
        }
        gfx.x = this.worldToScreenX(cast.x);
        gfx.y = this.worldToScreenY(cast.y);
        gfx.alpha = 0.8 + 0.2 * (1 - cast.remaining / cast.duration);
    };

    Spriteset_Map.prototype.drawArpgSpikeBitmap = function(bmp, state) {
        var ctx = bmp.context;
        bmp.clear();
        ctx.save();
        ctx.fillStyle = state === 'warn' ? 'rgba(65, 36, 14, 0.92)' : 'rgba(26, 30, 42, 0.88)';
        ctx.strokeStyle = state === 'warn' ? '#ffaa33' : (state === 'active' ? '#ff4466' : '#58667d');
        ctx.lineWidth = 2;
        ctx.fillRect(4, 4, 36, 36);
        ctx.strokeRect(4, 4, 36, 36);
        var pts = [[13, 13], [31, 13], [13, 31], [31, 31]];
        for (var i = 0; i < pts.length; i++) {
            var sx = pts[i][0];
            var sy = pts[i][1];
            ctx.beginPath();
            ctx.arc(sx, sy, 4, 0, Math.PI * 2);
            ctx.fillStyle = state === 'warn' ? '#ff9922' : '#10141e';
            ctx.fill();
            if (state === 'active') {
                ctx.beginPath();
                ctx.moveTo(sx - 5, sy + 4);
                ctx.lineTo(sx, sy - 11);
                ctx.lineTo(sx + 5, sy + 4);
                ctx.closePath();
                ctx.fillStyle = '#dde6f5';
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(sx - 2, sy - 4);
                ctx.lineTo(sx, sy - 11);
                ctx.lineTo(sx + 2, sy - 4);
                ctx.closePath();
                ctx.fillStyle = '#ff3355';
                ctx.fill();
            }
        }
        ctx.restore();
        bmp._setDirty();
    };

    Spriteset_Map.prototype.drawArpgWindmillBitmap = function(bmp, angle) {
        var ctx = bmp.context;
        bmp.clear();
        ctx.save();
        // 石基与木塔身
        ctx.fillStyle = '#5c524b';
        ctx.strokeStyle = '#251e1a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, 130);
        ctx.lineTo(44, 98);
        ctx.lineTo(80, 98);
        ctx.lineTo(84, 130);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#d9c3a5';
        ctx.beginPath();
        ctx.moveTo(45, 98);
        ctx.lineTo(50, 56);
        ctx.lineTo(74, 56);
        ctx.lineTo(79, 98);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 夕照尖顶屋檐
        ctx.fillStyle = '#b84237';
        ctx.beginPath();
        ctx.moveTo(46, 58);
        ctx.lineTo(62, 34);
        ctx.lineTo(78, 58);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 暖光小窗
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(57, 74, 10, 12);
        ctx.strokeRect(57, 74, 10, 12);

        // 旋转四叶风车帆翼
        ctx.translate(62, 56);
        ctx.rotate(angle);
        for (var b = 0; b < 4; b++) {
            ctx.save();
            ctx.rotate(b * (Math.PI / 2));
            ctx.fillStyle = '#6b4226';
            ctx.fillRect(-2, -48, 4, 48);
            ctx.fillStyle = 'rgba(255, 240, 212, 0.92)';
            ctx.strokeStyle = '#8b5a2b';
            ctx.lineWidth = 1.5;
            ctx.fillRect(2, -46, 13, 32);
            ctx.strokeRect(2, -46, 13, 32);
            ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd166';
        ctx.fill();
        ctx.strokeStyle = '#3b2416';
        ctx.stroke();
        ctx.restore();
        bmp._setDirty();
    };

    Spriteset_Map.prototype.updateArpgOverlayLayer = function() {
        if (!this._arpgLayer || !$gameMap) return;

        var activeUids = {};
        var events = $gameMap.events();

        // 1. 敌人血条与警示圈
        var seenBars = {};
        var seenWarns = {};
        var seenMelee = {};
        var seenAims = {};
        var seenFans = {};
        var seenSpikes = {};
        var seenWindmills = {};
        this._arpgMeleeMarks = this._arpgMeleeMarks || {};
        this._arpgAimLines = this._arpgAimLines || {};
        for (var i = 0; i < events.length; i++) {
            var ev = events[i];
            if (!ev) continue;
            if (ev.isArpgSpike && ev.isArpgSpike()) {
                var skId = ev.eventId();
                seenSpikes[skId] = true;
                var spSpr = this._arpgSpikes[skId];
                var skState = ev.getArpgSpikeState();
                if (!spSpr) {
                    spSpr = new Sprite(new Bitmap(44, 44));
                    spSpr._ownsBitmap = true;
                    spSpr._lastState = '';
                    spSpr.anchor.x = 0.5;
                    spSpr.anchor.y = 0.5;
                    this._arpgSpikes[skId] = spSpr;
                    this._arpgTelegraphLayer.addChild(spSpr);
                }
                if (spSpr._lastState !== skState) {
                    spSpr._lastState = skState;
                    this.drawArpgSpikeBitmap(spSpr.bitmap, skState);
                }
                spSpr.x = this.worldToScreenX(ev._realX);
                spSpr.y = this.worldToScreenY(ev._realY) - 6;
                continue;
            }
            if (ev.isArpgWindmill && ev.isArpgWindmill()) {
                var wmId = ev.eventId();
                seenWindmills[wmId] = true;
                var wmSpr = this._arpgWindmills[wmId];
                if (!wmSpr) {
                    wmSpr = new Sprite(new Bitmap(124, 138));
                    wmSpr._ownsBitmap = true;
                    wmSpr._lastTick = -999;
                    wmSpr.anchor.x = 0.5;
                    wmSpr.anchor.y = 0.82;
                    this._arpgWindmills[wmId] = wmSpr;
                    this._arpgLayer.addChild(wmSpr);
                }
                var fc = (typeof Graphics !== 'undefined' && Graphics.frameCount) ? Graphics.frameCount : 0;
                if (fc - wmSpr._lastTick >= 2 || wmSpr._lastTick < 0) {
                    wmSpr._lastTick = fc;
                    this.drawArpgWindmillBitmap(wmSpr.bitmap, fc * 0.025 + (ev._arpgWindmill.phase || 0));
                }
                wmSpr.x = this.worldToScreenX(ev._realX);
                wmSpr.y = this.worldToScreenY(ev._realY);
                continue;
            }
            if (!ev.isArpgEnemy()) continue;
            var eid = ev.eventId();
            var st = ev._arpg;

            if (!st.isBoss && st.hp < st.mhp) {
                seenBars[eid] = true;
                var bar = this._arpgEnemyBars[eid];
                if (!bar) {
                    bar = new Sprite(new Bitmap(46, 8));
                    bar._ownsBitmap = true;
                    bar._lastSnap = '';
                    bar.anchor.x = 0.5;
                    bar.anchor.y = 1;
                    this._arpgEnemyBars[eid] = bar;
                    this._arpgLayer.addChild(bar);
                }
                var snap = st.hp + '/' + st.mhp;
                if (bar._lastSnap !== snap) {
                    bar._lastSnap = snap;
                    bar.bitmap.clear();
                    bar.bitmap.fillRect(0, 0, 46, 6, 'rgba(10,12,18,0.85)');
                    bar.bitmap.fillRect(1, 1, Math.round(44 * Math.max(0, st.hp / st.mhp)), 4, st.isDummy ? '#ffd700' : '#ff3b5c');
                }
                bar.x = this.worldToScreenX(ev._realX);
                bar.y = this.worldToScreenY(ev._realY) - 42;
            }

            if (st.fanCast) {
                seenFans[eid] = true;
                this.updateArpgFanWarning(eid, st.fanCast);
            }
            if (st.chargingTimer > 0) {
                seenWarns[eid] = true;
                var warn = this._arpgEnemyWarns[eid];
                if (!warn) {
                    var tw = ($gameMap.tileWidth && $gameMap.tileWidth()) || 48;
                    var warnTiles = st.isBoss ? BOSS_BLAST_RADIUS : (st.enemyId === 15 ? NOVA_RADIUS : 0);
                    var rPx = warnTiles > 0 ? Math.round(warnTiles * tw) : 42;
                    var wb = new Bitmap(rPx * 2 + 12, rPx * 2 + 12);
                    var wctx = wb.context;
                    wctx.beginPath();
                    wctx.arc(rPx + 6, rPx + 6, rPx, 0, Math.PI * 2);
                    wctx.fillStyle = st.isBoss ? 'rgba(255, 65, 30, 0.16)' : (st.enemyId === 15 ? 'rgba(170, 70, 255, 0.16)' : 'rgba(255, 140, 40, 0.18)');
                    wctx.fill();
                    wctx.strokeStyle = st.isBoss ? 'rgba(255, 215, 0, 0.9)' : (st.enemyId === 15 ? 'rgba(210, 140, 255, 0.9)' : 'rgba(255, 120, 40, 0.85)');
                    wctx.lineWidth = 3;
                    wctx.stroke();
                    wb._setDirty();
                    warn = new Sprite(wb);
                    warn._ownsBitmap = true;
                    warn.anchor.x = 0.5;
                    warn.anchor.y = 0.5;
                    this._arpgEnemyWarns[eid] = warn;
                    (st.enemyId === 16 ? this._arpgTelegraphLayer : this._arpgLayer).addChild(warn);
                }
                warn.x = this.worldToScreenX(ev._realX);
                warn.y = this.worldToScreenY(ev._realY);
                warn.opacity = st.enemyId === 16 ? 145 + Math.round(110 * (1 - st.chargingTimer / 65))
                    : 160 + Math.round(70 * Math.sin(st.chargingTimer * 0.35));
            }
            if (st.meleeWindup > 0) {
                seenMelee[eid] = true;
                var mark = this._arpgMeleeMarks[eid];
                if (!mark) {
                    var mb = new Bitmap(48, 48);
                    var mctx = mb.context;
                    mctx.translate(24, 24);
                    mctx.beginPath();
                    mctx.moveTo(0, 0);
                    mctx.arc(0, 0, 20, -0.9, 0.9);
                    mctx.closePath();
                    mctx.fillStyle = 'rgba(255, 190, 60, 0.28)';
                    mctx.fill();
                    mctx.strokeStyle = 'rgba(255, 230, 140, 0.95)';
                    mctx.lineWidth = 2;
                    mctx.stroke();
                    mb._setDirty();
                    mark = new Sprite(mb);
                    mark._ownsBitmap = true;
                    mark.anchor.x = 0.5;
                    mark.anchor.y = 0.5;
                    this._arpgMeleeMarks[eid] = mark;
                    this._arpgLayer.addChild(mark);
                }
                var mv = dirVec(ev.direction());
                mark.rotation = dirAngle(ev.direction());
                mark.x = this.worldToScreenX(ev._realX) + mv.x * 18;
                mark.y = this.worldToScreenY(ev._realY) + mv.y * 14;
                var windMax = arpgMeleeWindupFrames(st);
                mark.opacity = 80 + Math.round(175 * (1 - st.meleeWindup / windMax));
            }
            if (st.shotWindup && st.shotWindup.shots && st.shotWindup.shots.length) {
                seenAims[eid] = true;
                var aim = this._arpgAimLines[eid];
                if (!aim) {
                    var ab = new Bitmap(88, 8);
                    var actx = ab.context;
                    actx.fillStyle = 'rgba(255, 226, 130, 0.95)';
                    actx.fillRect(0, 2, 88, 4);
                    ab._setDirty();
                    aim = new Sprite(ab);
                    aim._ownsBitmap = true;
                    aim.anchor.x = 0;
                    aim.anchor.y = 0.5;
                    this._arpgAimLines[eid] = aim;
                    this._arpgTelegraphLayer.addChild(aim);
                }
                aim.rotation = st.shotWindup.aim;
                aim.x = this.worldToScreenX(ev._realX);
                aim.y = this.worldToScreenY(ev._realY);
                var aimProg = 1 - st.shotWindup.remaining / Math.max(1, st.shotWindup.max);
                aim.opacity = 90 + Math.round(165 * aimProg);
            }
        }
        for (var bId in this._arpgEnemyBars) {
            if (Object.prototype.hasOwnProperty.call(this._arpgEnemyBars, bId) && !seenBars[bId]) {
                this.destroyArpgSprite(this._arpgEnemyBars[bId]);
                delete this._arpgEnemyBars[bId];
            }
        }
        for (var wId in this._arpgEnemyWarns) {
            if (Object.prototype.hasOwnProperty.call(this._arpgEnemyWarns, wId) && !seenWarns[wId]) {
                this.destroyArpgSprite(this._arpgEnemyWarns[wId]);
                delete this._arpgEnemyWarns[wId];
            }
        }
        for (var mId in this._arpgMeleeMarks) {
            if (Object.prototype.hasOwnProperty.call(this._arpgMeleeMarks, mId) && !seenMelee[mId]) {
                this.destroyArpgSprite(this._arpgMeleeMarks[mId]);
                delete this._arpgMeleeMarks[mId];
            }
        }
        for (var aId in this._arpgAimLines) {
            if (Object.prototype.hasOwnProperty.call(this._arpgAimLines, aId) && !seenAims[aId]) {
                this.destroyArpgSprite(this._arpgAimLines[aId]);
                delete this._arpgAimLines[aId];
            }
        }

        for (var fId in this._arpgFanWarns) {
            if (Object.prototype.hasOwnProperty.call(this._arpgFanWarns, fId) && !seenFans[fId]) {
                var fan = this._arpgFanWarns[fId];
                this._arpgTelegraphLayer.removeChild(fan);
                fan.destroy();
                delete this._arpgFanWarns[fId];
            }
        }
        for (var skDel in this._arpgSpikes) {
            if (Object.prototype.hasOwnProperty.call(this._arpgSpikes, skDel) && !seenSpikes[skDel]) {
                var sOld = this._arpgSpikes[skDel];
                this._arpgTelegraphLayer.removeChild(sOld);
                this.destroyArpgSprite(sOld);
                delete this._arpgSpikes[skDel];
            }
        }
        for (var wmDel in this._arpgWindmills) {
            if (Object.prototype.hasOwnProperty.call(this._arpgWindmills, wmDel) && !seenWindmills[wmDel]) {
                this.destroyArpgSprite(this._arpgWindmills[wmDel]);
                delete this._arpgWindmills[wmDel];
            }
        }

        // 2. 实体像素剑刃挥砍 + 蓄力旋风斩光弧
        var px = this.worldToScreenX($gamePlayer._realX);
        var py = this.worldToScreenY($gamePlayer._realY) - 12;
        var slashes = $gameMap._arpgSlashes || [];
        if (slashes.length > 0 && typeof ImageManager !== 'undefined') {
            var sl = slashes[slashes.length - 1];
            var p = 1 - sl.life / sl.maxLife;
            var eased = 1 - Math.pow(1 - p, 2.1);
            var baseAng = dirAngle(sl.dir);
            var sdir = sl.swingDir === -1 ? -1 : 1;
            var curTheta = sl.kind === 'spin'
                ? (baseAng + p * Math.PI * 2.5)
                : (baseAng + sdir * (-1.35 + eased * 2.65));
            var v = dirVec(sl.dir);

            this.drawTaperedSlashArc(this._arpgSlashSprite.bitmap, baseAng, curTheta, sl, p);
            this._arpgSlashSprite.x = px + (sl.kind === 'spin' ? 0 : Math.round(v.x * 6));
            this._arpgSlashSprite.y = py + (sl.kind === 'spin' ? 0 : Math.round(v.y * 6));
            this._arpgSlashSprite.visible = true;

            var wBmp = ImageManager.loadSystem(sl.sheet || 'Weapons2');
            if (wBmp && wBmp.isReady()) {
                this._arpgWeaponSprite.bitmap = wBmp;
                this._arpgWeaponSprite.setFrame((sl.col || 2) * 96, (sl.row || 4) * 64, 96, 64);
                this._arpgWeaponSprite.scale.x = sl.scale || 0.92;
                this._arpgWeaponSprite.scale.y = sl.scale || 0.92;
                this._arpgWeaponSprite.x = px + (sl.kind === 'spin' ? 0 : Math.round(v.x * 8));
                this._arpgWeaponSprite.y = py + (sl.kind === 'spin' ? 0 : Math.round(v.y * 6));
                this._arpgWeaponSprite.rotation = curTheta + 2.35619;
                this._arpgWeaponSprite.opacity = Math.min(255, Math.round(255 * Math.min(1, sl.life / 4)));
                this._arpgWeaponSprite.visible = true;
            }
        } else {
            this._arpgSlashSprite.visible = false;
            this._arpgWeaponSprite.visible = false;
        }

        // 2b. 举盾光幕特效（按住 L 在身前生成战术半透明能量弧盾！）
        if ($gameMap._arpgGuarding) {
            var gv = dirVec($gamePlayer.direction());
            var ga = dirAngle($gamePlayer.direction());
            var actor = getHeroActor();
            var sh = getEquippedShieldInfo(actor);
            var isParry = $gameMap._arpgGuardFrames <= 12;
            var kickOff = heroShieldKickOffset();
            var kickThick = $gameMap._arpgShieldKick > 0 ? 2 : 0;
            var sbmp = this._arpgShieldSprite.bitmap;
            var sctx = sbmp.context;
            sctx.clearRect(0, 0, 64, 64);
            sctx.save();
            sctx.translate(32, 32);
            sctx.rotate(ga);
            sctx.beginPath();
            sctx.arc(0, 0, 21, -0.95, 0.95);
            sctx.strokeStyle = isParry ? '#ffd700' : (sh.mirror ? '#66ffff' : '#ff3b5c');
            sctx.lineWidth = (isParry ? 7 : 5) + kickThick;
            sctx.lineCap = 'round';
            sctx.stroke();
            sctx.beginPath();
            sctx.arc(0, 0, 19, -0.82, 0.82);
            sctx.strokeStyle = '#ffffff';
            sctx.lineWidth = 2;
            sctx.stroke();
            sctx.restore();
            sbmp._setDirty();
            this._arpgShieldSprite.x = px + Math.round(gv.x * 12) + kickOff.x;
            this._arpgShieldSprite.y = py + 2 + Math.round(gv.y * 12) + kickOff.y;
            this._arpgShieldSprite.visible = true;
        } else {
            this._arpgShieldSprite.visible = false;
        }

        // 2c. 蓄力旋风斩充能圈（长按 J/空格 >= 14帧渐亮，>=26帧就绪闪耀）
        if ($gameMap._arpgChargeFrames >= 12) {
            var cf = $gameMap._arpgChargeFrames;
            var ready = cf >= 26;
            var cbmp = this._arpgChargeSprite.bitmap;
            var cctx = cbmp.context;
            cctx.clearRect(0, 0, 72, 72);
            cctx.save();
            cctx.translate(36, 36);
            cctx.beginPath();
            cctx.arc(0, 0, ready ? 26 : 18 + (cf % 6), 0, Math.PI * 2);
            cctx.strokeStyle = ready ? '#ffd700' : '#ff3b5c';
            cctx.lineWidth = ready ? 3.5 : 2;
            cctx.stroke();
            cctx.restore();
            cbmp._setDirty();
            this._arpgChargeSprite.x = px;
            this._arpgChargeSprite.y = py + 6;
            this._arpgChargeSprite.visible = true;
        } else {
            this._arpgChargeSprite.visible = false;
        }

        // 2d. 头顶互动气泡（靠近 NPC/宝箱/路标自动出现 [空格/E] 对话）
        var nearEv = (!$gameMap.isEventRunning() && $gamePlayer.findInteractiveEventInFront) ? $gamePlayer.findInteractiveEventInFront() : null;
        if (nearEv) {
            var eName = nearEv.event ? (nearEv.event().name || '') : '';
            var label = eName.indexOf('宝箱') >= 0 ? '[空格/E] 开启' : (eName.indexOf('草') >= 0 ? '[空格/E] 采集' : '[空格/E] 对话');
            if (this._arpgPromptLastText !== label) {
                this._arpgPromptLastText = label;
                var pbmp = this._arpgPromptSprite.bitmap;
                pbmp.clear();
                var pctx = pbmp.context;
                pctx.fillStyle = 'rgba(12, 16, 28, 0.86)';
                pctx.strokeStyle = '#ff3b5c';
                pctx.lineWidth = 1.5;
                pctx.fillRect(10, 2, 108, 22);
                pctx.strokeRect(10, 2, 108, 22);
                pbmp._setDirty();
                pbmp.fontFace = 'GameFont';
                pbmp.fontSize = 13;
                pbmp.textColor = '#ffffff';
                pbmp.drawText(label, 10, 0, 108, 25, 'center');
            }
            this._arpgPromptSprite.x = this.worldToScreenX(nearEv._realX);
            this._arpgPromptSprite.y = this.worldToScreenY(nearEv._realY) - 44 + Math.round(Math.sin(Graphics.frameCount * 0.12) * 2);
            this._arpgPromptSprite.visible = true;
        } else {
            this._arpgPromptSprite.visible = false;
        }

        // 3. 掉落红心 / 蓝晶 / 金币
        var pickups = $gameMap._arpgPickups || [];
        for (var pk = 0; pk < pickups.length; pk++) {
            var it = pickups[pk];
            activeUids[it.uid] = true;
            var pksp = this._arpgVfxSprites[it.uid];
            if (!pksp) {
                pksp = new Sprite(this.getPickupBitmap(it.kind));
                pksp._ownsBitmap = false;
                pksp.anchor.x = 0.5;
                pksp.anchor.y = 0.5;
                this._arpgVfxSprites[it.uid] = pksp;
                this._arpgLayer.addChild(pksp);
            }
            var hop = it.bounce > 0 ? Math.abs(Math.sin((it.bounce / 16) * Math.PI)) * 14 : Math.sin(Graphics.frameCount * 0.15) * 2;
            pksp.x = this.worldToScreenX(it.x);
            pksp.y = this.worldToScreenY(it.y) - 6 - Math.round(hop);
            pksp.opacity = (it.life < 60 && Math.floor(it.life / 4) % 2 === 0) ? 110 : 255;
        }

        // 4. 弹幕
        var projs = $gameMap._arpgProjectiles || [];
        for (var q = 0; q < projs.length; q++) {
            var pr = projs[q];
            if (pr.removed) continue;
            activeUids[pr.uid] = true;
            var psp = this._arpgVfxSprites[pr.uid];
            var paintKey = (pr.kind || '') + '|' + (pr.color || '') + '|' + (pr.core || '');
            if (!psp) {
                psp = new Sprite(this.createProjectileBitmap(pr));
                psp._ownsBitmap = true;
                psp._paintKey = paintKey;
                psp.anchor.x = 0.5;
                psp.anchor.y = 0.5;
                psp.rotation = pr.angle || 0;
                this._arpgVfxSprites[pr.uid] = psp;
                this._arpgLayer.addChild(psp);
            } else if (psp._paintKey !== paintKey) {
                var previous = psp.bitmap;
                psp.bitmap = this.createProjectileBitmap(pr);
                psp._paintKey = paintKey;
                if (previous && typeof previous.destroy === 'function') previous.destroy();
            }
            psp.x = this.worldToScreenX(pr.x);
            psp.y = this.worldToScreenY(pr.y) - 12;
            if (pr.kind !== 'beam') psp.rotation += 0.14;
        }

        // 5. 冲击波圆环
        var rings = $gameMap._arpgRings || [];
        for (var r = 0; r < rings.length; r++) {
            var rg = rings[r];
            activeUids[rg.uid] = true;
            var rsp = this._arpgVfxSprites[rg.uid];
            var maxRad = Math.max(16, Math.round(rg.maxRadius * $gameMap.tileWidth()));
            if (!rsp) {
                var rbmp = new Bitmap(maxRad * 2 + 12, maxRad * 2 + 12);
                var rctx = rbmp.context;
                rctx.beginPath(); rctx.arc(maxRad + 6, maxRad + 6, maxRad, 0, Math.PI * 2);
                rctx.strokeStyle = rg.color; rctx.lineWidth = 4; rctx.stroke();
                rbmp._setDirty();
                rsp = new Sprite(rbmp);
                rsp._ownsBitmap = true;
                rsp.anchor.x = 0.5; rsp.anchor.y = 0.5;
                this._arpgVfxSprites[rg.uid] = rsp;
                this._arpgLayer.addChild(rsp);
            }
            var rt = Math.max(0.12, 1 - rg.life / rg.maxLife);
            rsp.scale.x = rt; rsp.scale.y = rt;
            rsp.opacity = Math.max(20, Math.round(255 * (rg.life / rg.maxLife)));
            rsp.x = this.worldToScreenX(rg.x);
            rsp.y = this.worldToScreenY(rg.y);
        }

        // 6. 闪避残影圈
        var afts = $gameMap._arpgAfterimages || [];
        for (var ai = 0; ai < afts.length; ai++) {
            var af = afts[ai];
            activeUids[af.uid] = true;
            var asp = this._arpgVfxSprites[af.uid];
            if (!asp) {
                var ab = new Bitmap(36, 36);
                var actx = ab.context;
                actx.fillStyle = 'rgba(255, 59, 92, 0.45)';
                actx.beginPath(); actx.arc(18, 18, 14, 0, Math.PI * 2); actx.fill();
                ab._setDirty();
                asp = new Sprite(ab);
                asp._ownsBitmap = true;
                asp.anchor.x = 0.5; asp.anchor.y = 0.5;
                this._arpgVfxSprites[af.uid] = asp;
                this._arpgLayer.addChild(asp);
            }
            asp.x = this.worldToScreenX(af.x);
            asp.y = this.worldToScreenY(af.y) - 8;
            asp.opacity = Math.round(160 * (af.life / af.maxLife));
        }

        // 7. 粒子
        var parts = $gameMap._arpgParticles || [];
        for (var ptIdx = 0; ptIdx < parts.length; ptIdx++) {
            var pt = parts[ptIdx];
            activeUids[pt.uid] = true;
            var spPt = this._arpgVfxSprites[pt.uid];
            if (!spPt) {
                spPt = new Sprite(this.getSparkBitmap(pt.color));
                spPt._ownsBitmap = false;
                spPt.anchor.x = 0.5; spPt.anchor.y = 0.5;
                var sc = (pt.size || 5) / 6;
                spPt.scale.x = sc; spPt.scale.y = sc;
                this._arpgVfxSprites[pt.uid] = spPt;
                this._arpgLayer.addChild(spPt);
            }
            spPt.x = this.worldToScreenX(pt.x);
            spPt.y = this.worldToScreenY(pt.y) - 12;
            spPt.opacity = Math.max(0, Math.round(255 * (pt.life / pt.maxLife)));
        }

        // 8. 地图飘字
        var pops = $gameMap._arpgPopups || [];
        for (var k = 0; k < pops.length; k++) {
            var pop = pops[k];
            activeUids[pop.uid] = true;
            var tsp = this._arpgVfxSprites[pop.uid];
            if (!tsp) {
                var tbmp = new Bitmap(210, 32);
                tbmp.fontFace = 'GameFont'; tbmp.fontSize = 17; tbmp.fontBold = true;
                tbmp.outlineWidth = 4; tbmp.outlineColor = 'rgba(0, 0, 0, 0.92)';
                tbmp.textColor = pop.color;
                tbmp.drawText(pop.text, 0, 0, 210, 28, 'center');
                tsp = new Sprite(tbmp);
                tsp._ownsBitmap = true;
                tsp.anchor.x = 0.5; tsp.anchor.y = 1;
                this._arpgVfxSprites[pop.uid] = tsp;
                this._arpgLayer.addChild(tsp);
            }
            tsp.x = this.worldToScreenX(pop.x);
            tsp.y = this.worldToScreenY(pop.y) + pop.offsetY;
            tsp.opacity = Math.min(255, Math.round(255 * (pop.life / 15)));
        }

        for (var uid in this._arpgVfxSprites) {
            if (Object.prototype.hasOwnProperty.call(this._arpgVfxSprites, uid) && !activeUids[uid]) {
                this.destroyArpgSprite(this._arpgVfxSprites[uid]);
                delete this._arpgVfxSprites[uid];
            }
        }
    };

    //=========================================================================
    // 动作 HUD（ハン・シャンイェ头像、HP/MP条、剑/盾/魔法/闪避/喝药按键图标与连击徽标）
    //=========================================================================
    function Window_ZeldaHud() {
        this.initialize.apply(this, arguments);
    }

    Window_ZeldaHud.prototype = Object.create(Window_Base.prototype);
    Window_ZeldaHud.prototype.constructor = Window_ZeldaHud;

    Window_ZeldaHud.prototype.initialize = function() {
        Window_Base.prototype.initialize.call(this, 10, 10, 444, 118);
        this.opacity = 0;
        this._lastSnap = '';
        this.refresh();
    };

    Window_ZeldaHud.prototype.standardPadding = function() {
        return 8;
    };

    Window_ZeldaHud.prototype.drawMiniIcon = function(iconIndex, dx, dy, size) {
        if (typeof ImageManager === 'undefined' || !iconIndex) return;
        var bitmap = ImageManager.loadSystem('IconSet');
        if (!bitmap || !bitmap.isReady()) return;
        var sx = (iconIndex % 16) * 32;
        var sy = Math.floor(iconIndex / 16) * 32;
        this.contents.blt(bitmap, sx, sy, 32, 32, dx, dy, size, size);
    };

    Window_ZeldaHud.prototype.drawHeroFaceThumb = function(actor, x, y, size) {
        if (typeof ImageManager === 'undefined') return;
        this.drawActorFace(actor, x, y, size, size);
    };

    Window_ZeldaHud.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        this.visible = !$gameMessage.scrollMode();
        if (!this.visible) return;
        var actor = getHeroActor();
        var spell = $gameSystem ? $gameSystem.getCurrentArpgSpell() : null;
        var potCount = countArpgRecoveryItems();
        var weapon = (actor && actor.weapons && actor.weapons()[0]) ? actor.weapons()[0].name : '无';
        var sh = getEquippedShieldInfo(actor);
        var combo = $gameMap ? ($gameMap._arpgCombo || 0) : 0;
        var guard = $gameMap && $gameMap._arpgGuarding ? 1 : 0;
        var portrait = loadHeroPortrait();
        var faceOk = portrait && portrait.isReady() ? 1 : 0;
        var iconOk = typeof ImageManager !== 'undefined' ? (ImageManager.loadSystem('IconSet').isReady() ? 1 : 0) : 1;
        var snap = actor
            ? [actor.name(), actor.level, actor.hp, actor.mhp, actor.mp, actor.mmp, $gameParty.gold(), weapon, sh.name, spell ? spell.id : 0, potCount, combo, guard, $gameMap._arpgDashCd > 0, faceOk, iconOk].join('|')
            : 'NONE';
        if (snap !== this._lastSnap) {
            this._lastSnap = snap;
            this.refresh();
        }
    };

    Window_ZeldaHud.prototype.refresh = function() {
        this.contents.clear();
        var actor = getHeroActor();
        if (!actor) return;

        var cw = this.contentsWidth();
        var ch = this.contentsHeight();
        var bmp = this.contents;
        bmp.fillRect(0, 0, cw, ch, 'rgba(15,21,34,0.93)');
        bmp.gradientFillRect(0, 0, cw, 2, '#e56680', '#48566b');
        bmp.fillRect(0, ch - 1, cw, 1, '#48566b');
        this.drawHeroFaceThumb(actor, 7, 7, 88);

        var rx = 106;
        bmp.fontSize = 20;
        this.changeTextColor('#fff2f6');
        bmp.drawText(actor.name(), rx, 6, 165, 20, 'left');
        bmp.fillRect(rx + 170, 9, 46, 15, '#30384a');
        bmp.fontSize = 12;
        this.changeTextColor('#d9e6f6');
        bmp.drawText('Lv.' + actor.level, rx + 170, 7, 46, 18, 'center');
        this.drawMiniIcon(314, cw - 80, 7, 16);
        bmp.fontSize = 15;
        this.changeTextColor('#fce08a');
        bmp.drawText($gameParty.gold() + ' G', cw - 62, 6, 54, 20, 'right');

        var combo = $gameMap ? ($gameMap._arpgCombo || 0) : 0;
        if (combo >= 2) {
            bmp.fillRect(10, 77, 82, 15, '#3f2239');
            bmp.fontSize = 12;
            this.changeTextColor('#ffc6d3');
            bmp.drawText(combo + ' COMBO', 10, 76, 82, 16, 'center');
        }

        var fullHp = actor.hp >= actor.mhp;
        var bx = rx + 19;
        var bw = cw - bx - 9;
        var hpRatio = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.mhp)));
        this.drawMiniIcon(fullHp ? 84 : 85, rx, 32, 15);
        bmp.fillRect(bx, 32, bw, 14, '#28283b');
        if (hpRatio > 0) {
            bmp.gradientFillRect(bx + 1, 33, Math.round((bw - 2) * hpRatio), 12, '#a82b4b', fullHp ? '#df875d' : '#e66e7a');
        }
        bmp.fontSize = 12;
        this.changeTextColor('#fff5f7');
        bmp.drawText('HP ' + actor.hp + '/' + actor.mhp + (fullHp ? '  ★满血剑气' : ''), bx + 5, 31, bw - 10, 16, 'left');

        var mpRatio = Math.max(0, Math.min(1, actor.mp / Math.max(1, actor.mmp)));
        this.drawMiniIcon(79, rx, 50, 14);
        bmp.fillRect(bx, 51, bw, 12, '#252d42');
        if (mpRatio > 0) {
            bmp.gradientFillRect(bx + 1, 52, Math.round((bw - 2) * mpRatio), 10, '#23548c', '#59a9d1');
        }
        this.changeTextColor('#eaf6ff');
        bmp.drawText('MP ' + actor.mp + '/' + actor.mmp, bx + 5, 49, bw - 10, 16, 'left');

        var weapon = actor.weapons && actor.weapons()[0];
        var sh = getEquippedShieldInfo(actor);
        var spell = $gameSystem ? $gameSystem.getCurrentArpgSpell() : null;
        var potCount = countArpgRecoveryItems();
        bmp.fontSize = 12;
        this.drawMiniIcon(weapon ? weapon.iconIndex : 0, rx, 67, 14);
        this.changeTextColor('#ffd18d');
        bmp.drawText('[J/蓄力]' + (weapon ? weapon.name : '无武器'), rx + 16, 66, 148, 16, 'left');
        this.drawMiniIcon(spell ? spell.iconIndex : 0, rx + 163, 67, 14);
        this.changeTextColor('#9addff');
        bmp.drawText('[K]' + (spell ? (spell.name + '(' + spell.mpCost + ')') : '未习得') + '  [Q]', rx + 180, 66, 131, 16, 'left');

        this.drawMiniIcon(sh.icon, rx, 84, 14);
        this.changeTextColor($gameMap && $gameMap._arpgGuarding ? '#ffe085' : '#d2e4ff');
        bmp.drawText('[L举盾]' + sh.name, rx + 16, 83, 147, 16, 'left');
        var recovering = $gameMap._arpgDashCd > 0;
        this.changeTextColor(recovering ? '#aaa5ae' : '#d4baff');
        bmp.drawText(recovering ? '[Shift] 回气' : '[Shift] 闪避', rx + 163, 83, 87, 16, 'left');
        this.drawMiniIcon(176, cw - 56, 84, 14);
        this.changeTextColor('#b2eac8');
        bmp.drawText('[H]×' + potCount, cw - 39, 83, 34, 16, 'left');

        this.resetFontSettings();
    };

    function Window_ZeldaBossBar() {
        this.initialize.apply(this, arguments);
    }

    Window_ZeldaBossBar.prototype = Object.create(Window_Base.prototype);
    Window_ZeldaBossBar.prototype.constructor = Window_ZeldaBossBar;

    Window_ZeldaBossBar.prototype.initialize = function() {
        var bw = (typeof Graphics !== 'undefined' && Graphics.boxWidth) ? Graphics.boxWidth : 816;
        var bh = (typeof Graphics !== 'undefined' && Graphics.boxHeight) ? Graphics.boxHeight : 624;
        Window_Base.prototype.initialize.call(this, Math.round((bw - 440) / 2), bh - 70, 440, 58);
        this.opacity = 200;
        this.visible = false;
        this._lastSnap = '';
    };

    Window_ZeldaBossBar.prototype.standardPadding = function() {
        return 8;
    };

    Window_ZeldaBossBar.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        var boss = null;
        if ($gameMap) {
            var evs = $gameMap.events();
            for (var i = 0; i < evs.length; i++) {
                if (evs[i] && evs[i].isArpgEnemy() && evs[i]._arpg.isBoss) {
                    boss = evs[i]._arpg;
                    break;
                }
            }
        }
        if (!boss) {
            this.visible = false;
            return;
        }
        this.visible = true;
        var snap = boss.hp + '|' + boss.mhp + '|' + (boss.phase2 ? 1 : 0);
        if (snap !== this._lastSnap) {
            this._lastSnap = snap;
            this.contents.clear();
            var cw = this.contentsWidth();
            this.contents.fontSize = 16;
            this.changeTextColor(boss.phase2 ? '#ff6666' : '#ffd700');
            this.drawText('BOSS · ' + boss.name + (boss.phase2 ? '【核心狂暴】' : ''), 4, 0, cw - 8, 'left');
            this.changeTextColor('#ffffff');
            this.drawText(boss.hp + ' / ' + boss.mhp, 4, 0, cw - 8, 'right');
            this.drawGauge(4, 18, cw - 8, boss.hp / Math.max(1, boss.mhp), '#cc2222', '#ff7733');
            this.resetFontSettings();
        }
    };

    function Window_ZeldaRadar() {
        this.initialize.apply(this, arguments);
    }

    Window_ZeldaRadar.prototype = Object.create(Window_Base.prototype);
    Window_ZeldaRadar.prototype.constructor = Window_ZeldaRadar;

    Window_ZeldaRadar.prototype.initialize = function() {
        var bw = (typeof Graphics !== 'undefined' && Graphics.boxWidth) ? Graphics.boxWidth : 816;
        var bh = (typeof Graphics !== 'undefined' && Graphics.boxHeight) ? Graphics.boxHeight : 624;
        var isMob = (typeof window !== 'undefined' && window._arpgTouchEnabled);
        var ry = isMob ? 114 : (bh - 128);
        Window_Base.prototype.initialize.call(this, bw - 154, ry, 144, 118);
        this.opacity = 185;
        this._cachedMapId = -1;
        this._cachedGrid = null;
        this._cachedW = 0;
        this._cachedH = 0;
        this._tick = 0;
    };

    Window_ZeldaRadar.prototype.standardPadding = function() {
        return 6;
    };

    Window_ZeldaRadar.prototype.rebuildGridCache = function() {
        var mw = $gameMap.width();
        var mh = $gameMap.height();
        var grid = [];
        for (var y = 0; y < mh; y++) {
            for (var x = 0; x < mw; x++) {
                grid.push($gameMap.checkPassage(x, y, 0x0f));
            }
        }
        this._cachedMapId = $gameMap.mapId();
        this._cachedW = mw;
        this._cachedH = mh;
        this._cachedGrid = grid;
    };

    Window_ZeldaRadar.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        if (!$gameMap || ($gameSystem && $gameSystem._arpgHideRadar) || ($gameMessage && $gameMessage.isBusy())) {
            this.visible = false;
            return;
        }
        this.visible = true;
        this._tick++;
        var needRedraw = (this._cachedMapId !== $gameMap.mapId()) || (this._tick % 4 === 1);
        if (!needRedraw) return;

        if (this._cachedMapId !== $gameMap.mapId() || !this._cachedGrid) {
            this.rebuildGridCache();
        }
        this.drawRadar();
    };

    Window_ZeldaRadar.prototype.drawRadar = function() {
        var bmp = this.contents;
        if (!bmp) return;
        bmp.clear();
        var cw = this.contentsWidth();
        var ch = this.contentsHeight();
        var mw = this._cachedW || $gameMap.width();
        var mh = this._cachedH || $gameMap.height();

        var evs = $gameMap.events();
        var unopenedChests = 0;
        var enemyCount = 0;
        var markers = [];
        for (var i = 0; i < evs.length; i++) {
            var ev = evs[i];
            if (!ev || ev._erased) continue;
            var pg = ev.page ? ev.page() : null;
            if (pg && pg.image && pg.image.characterName === '!Chest' && pg.image.direction === 2) {
                unopenedChests++;
                markers.push({ x: ev.x, y: ev.y, kind: 'chest' });
            } else if (ev.isArpgEnemy && ev.isArpgEnemy()) {
                enemyCount++;
                markers.push({ x: ev.x, y: ev.y, kind: (ev._arpg && ev._arpg.isBoss) ? 'boss' : 'enemy' });
            } else if ((ev.isArpgTorch && ev.isArpgTorch()) || (ev.isArpgCracked && ev.isArpgCracked())) {
                markers.push({ x: ev.x, y: ev.y, kind: 'puzzle' });
            } else if (ev.isArpgSpike && ev.isArpgSpike()) {
                markers.push({ x: ev.x, y: ev.y, kind: 'spike' });
            }
        }

        bmp.fontSize = 12;
        if (unopenedChests > 0) {
            this.changeTextColor('#ffd166');
            bmp.drawText('宝箱 ' + unopenedChests, 2, -2, cw - 28, 18, 'left');
        } else if (enemyCount > 0) {
            this.changeTextColor('#ff8e99');
            bmp.drawText('魔物 ' + enemyCount, 2, -2, cw - 28, 18, 'left');
        } else {
            this.changeTextColor('#8fe6b2');
            bmp.drawText('安全区', 2, -2, cw - 28, 18, 'left');
        }
        this.changeTextColor('#9eb2cc');
        bmp.drawText('[N]', 2, -2, cw - 4, 18, 'right');
        this.resetFontSettings();

        var areaY = 18;
        var areaH = ch - areaY - 2;
        var cell = Math.max(2, Math.min(Math.floor((cw - 4) / mw), Math.floor(areaH / mh)));
        var mapPxW = mw * cell;
        var mapPxH = mh * cell;
        var ox = Math.floor((cw - mapPxW) / 2);
        var oy = areaY + Math.floor((areaH - mapPxH) / 2);

        bmp.fillRect(ox - 1, oy - 1, mapPxW + 2, mapPxH + 2, 'rgba(10, 14, 24, 0.82)');
        for (var y = 0; y < mh; y++) {
            for (var x = 0; x < mw; x++) {
                var pass = this._cachedGrid[y * mw + x];
                bmp.fillRect(
                    ox + x * cell,
                    oy + y * cell,
                    cell,
                    cell,
                    pass ? 'rgba(98, 128, 170, 0.56)' : 'rgba(20, 26, 38, 0.72)'
                );
            }
        }

        for (var m = 0; m < markers.length; m++) {
            var mk = markers[m];
            var mx = ox + mk.x * cell;
            var my = oy + mk.y * cell;
            if (mk.kind === 'chest') {
                bmp.fillRect(mx - 1, my - 1, cell + 2, cell + 2, '#ffd700');
            } else if (mk.kind === 'boss') {
                var pulse = (Math.floor(this._tick / 6) % 2 === 0) ? 3 : 2;
                bmp.fillRect(mx - 1, my - 1, cell + pulse, cell + pulse, '#ff2244');
            } else if (mk.kind === 'enemy') {
                bmp.fillRect(mx, my, Math.max(2, cell), Math.max(2, cell), '#ff4b66');
            } else if (mk.kind === 'puzzle') {
                bmp.fillRect(mx, my, Math.max(2, cell), Math.max(2, cell), '#ff9d3b');
            } else if (mk.kind === 'spike') {
                bmp.fillRect(mx, my, Math.max(2, cell - 1), Math.max(2, cell - 1), '#b35568');
            }
        }

        if ($gamePlayer) {
            var hx = ox + $gamePlayer.x * cell;
            var hy = oy + $gamePlayer.y * cell;
            bmp.fillRect(hx - 1, hy - 1, cell + 2, cell + 2, '#55f7ff');
            bmp.fillRect(hx, hy, Math.max(2, cell), Math.max(2, cell), '#ffffff');
        }
    };

    if (typeof Window_MapName !== 'undefined') {
        var _Window_MapName_initialize = Window_MapName.prototype.initialize;
        Window_MapName.prototype.initialize = function() {
            _Window_MapName_initialize.call(this);
            this.x = 10;
            this.y = 132;
        };
        Window_MapName.prototype.windowWidth = function() {
            return 220;
        };
    }

    var _Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        _Scene_Map_createAllWindows.call(this);
        this._zeldaHud = new Window_ZeldaHud();
        this._zeldaBossBar = new Window_ZeldaBossBar();
        this._zeldaRadar = new Window_ZeldaRadar();
        var msgIdx = this._windowLayer.children.indexOf(this._messageWindow);
        if (msgIdx >= 0) {
            this._windowLayer.addChildAt(this._zeldaHud, msgIdx);
            this._windowLayer.addChildAt(this._zeldaBossBar, msgIdx);
            this._windowLayer.addChildAt(this._zeldaRadar, msgIdx);
        } else {
            this.addWindow(this._zeldaHud);
            this.addWindow(this._zeldaBossBar);
            this.addWindow(this._zeldaRadar);
        }
    };
})();
