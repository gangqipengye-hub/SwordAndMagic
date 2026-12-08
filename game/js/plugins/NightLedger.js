/*:
 * @plugindesc 夜签空栏的校样字模标签和侧照灯。
 * @help <LedgerPress> 地图上，<LedgerType:序号> 标注字模，
 * <LedgerSlot:变量ID> 标注校样台当前格里的字模。
 * <LedgerRubbings> 地图上，<LedgerTrace:方向> 指定纸面接受侧光的方向。
 */
(function () {
    'use strict';

    var HELD = 21, LANTERN = 103;
    var TIMES = ['', '21:12', '21:24', '21:27', '21:30'];
    var SLOT_NUMBERS = ['一', '二', '三', '四'];
    var FIRST_SLOT = 22;
    var TAG_W = 84;
    var TAG_H = 24;
    var BEAM_BLOCKED = 0.48;
    var BEAM_SHORT = 1.45;
    var BEAM_REACH = 2.08;

    function mapHas(tag) {
        return Boolean($dataMap && $dataMap.meta && $dataMap.meta[tag]);
    }

    function tags(event) {
        var data = event.event();
        return data && data.meta || {};
    }

    function beam(player) {
        var map = $gameMap;
        var direction = player.direction();
        var x = map.roundXWithDirection(player.x, direction);
        var y = map.roundYWithDirection(player.y, direction);
        var dx = direction === 4 ? -1 : direction === 6 ? 1 : 0;
        var dy = direction === 8 ? -1 : direction === 2 ? 1 : 0;
        var path = { dx: dx, dy: dy, length: BEAM_BLOCKED, target: null };
        if (!player.isMapPassable(player.x, player.y, direction) ||
                map.eventsXyNt(x, y).some(function (e) { return e.isNormalPriority(); })) {
            return path;
        }
        path.length = BEAM_SHORT;
        if (!map.isPassable(x, y, direction)) return path;
        var tx = map.roundXWithDirection(x, direction);
        var ty = map.roundYWithDirection(y, direction);
        path.target = map.eventsXyNt(tx, ty).find(function (e) {
            return !e._erased && Number(tags(e).LedgerTrace) === direction;
        }) || null;
        if (path.target || map.isPassable(tx, ty, 10 - direction)) path.length = BEAM_REACH;
        return path;
    }

    Game_Player.prototype.ledgerTraceTarget = function () {
        if (!mapHas('LedgerRubbings') || !$gameSwitches.value(LANTERN) || this.isMoving()) return null;
        return beam(this).target;
    };

    var findInteractive = Game_Player.prototype.findInteractiveEventInFront;
    Game_Player.prototype.findInteractiveEventInFront = function () {
        return findInteractive.call(this) || this.ledgerTraceTarget();
    };

    var triggerButtonAction = Game_Player.prototype.triggerButtonAction;
    Game_Player.prototype.triggerButtonAction = function () {
        if (Input.isTriggered('ok')) {
            var trace = this.ledgerTraceTarget();
            if (trace && this.findInteractiveEventInFront() === trace) {
                trace.start();
                return $gameMap.setupStartingEvent();
            }
        }
        return triggerButtonAction.call(this);
    };

    function addTag(tilemap, event, type, slot) {
        var sprite = new Sprite(new Bitmap(TAG_W, TAG_H));
        sprite.anchor.set(0.5, 1);
        sprite.z = 5;
        tilemap.addChild(sprite);
        return { sprite: sprite, event: event, type: type, slot: slot, label: '' };
    }

    var createLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function () {
        createLayer.call(this);
        if (mapHas('LedgerPress')) {
            var tilemap = this._tilemap;
            this._ledgerTags = $gameMap.events().filter(function (event) {
                var note = tags(event);
                return note.LedgerType || note.LedgerSlot;
            }).map(function (event) {
                var note = tags(event);
                return addTag(tilemap, event, Number(note.LedgerType), Number(note.LedgerSlot));
            });
        }
        if (mapHas('LedgerRubbings')) {
            this._ledgerBeam = new PIXI.Graphics();
            this._ledgerBeam.z = 2;
            this._tilemap.addChild(this._ledgerBeam);
        }
    };

    function updateTags(notes) {
        var held = $gameVariables.value(HELD);
        var installed = SLOT_NUMBERS.map(function (_, i) { return $gameVariables.value(FIRST_SLOT + i); });
        notes.forEach(function (note) {
            var sprite = note.sprite;
            sprite.x = note.event.screenX();
            sprite.y = note.event.screenY() - 30;
            var index = note.slot - FIRST_SLOT;
            var type = note.type || installed[index];
            var taken = note.type && (held === note.type || installed.indexOf(note.type) >= 0);
            var label = taken ? '已取 ' + TIMES[type] : TIMES[type] || '第' + SLOT_NUMBERS[index] + '格';
            if (note.label === label) return;
            note.label = label;
            var bitmap = sprite.bitmap;
            bitmap.clear();
            bitmap.fillRect(0, 0, TAG_W, TAG_H, 'rgba(32,26,24,0.92)');
            bitmap.fillRect(1, TAG_H - 2, TAG_W - 2, 1, type && !taken ? '#cda16c' : '#72665b');
            bitmap.fontSize = 16;
            bitmap.outlineWidth = 2;
            bitmap.textColor = type && !taken ? '#ffe4bc' : '#ddd0c0';
            bitmap.drawText(label, 1, 0, TAG_W - 2, TAG_H - 1, 'center');
        });
    }

    function drawBeam(graphics) {
        graphics.clear();
        if (!$gameSwitches.value(LANTERN)) return;
        var player = $gamePlayer;
        var path = beam(player);
        var x = player.screenX(), y = player.screenY() - 22;
        var endX = x + path.dx * $gameMap.tileWidth() * path.length;
        var endY = y + path.dy * $gameMap.tileHeight() * path.length;
        var color = path.target ? 0xffdf92 : 0xcaa169;
        graphics.beginFill(color, path.target ? 0.32 : 0.20);
        graphics.drawPolygon([x, y, endX + path.dy * 16, endY - path.dx * 16,
            endX - path.dy * 16, endY + path.dx * 16]);
        graphics.endFill();
        if (path.target) {
            graphics.lineStyle(2, color, 0.84);
            graphics.drawCircle(path.target.screenX(), path.target.screenY() - 22, 17);
            graphics.lineStyle(0);
        }
    }

    var update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function () {
        update.call(this);
        if (this._ledgerTags) updateTags(this._ledgerTags);
        if (this._ledgerBeam) drawBeam(this._ledgerBeam);
    };
}());
