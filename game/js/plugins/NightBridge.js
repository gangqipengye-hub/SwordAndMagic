/*:
 * @plugindesc 第六章的桥轨、试车标牌与勘验位置。
 * @help <NightBridgeTrial> 地图使用桥轨以及 <BridgeVehicle:名称>。
 * <NightBridgeSurvey> 地图使用 <BridgeProbe:格名>，并显示自开关 A 的粉笔记号。
 */
(function () {
    'use strict';

    var SIDING = 110;
    var TUBE_FOUND = 117;

    function mapHas(tag) {
        return Boolean($dataMap && $dataMap.meta && $dataMap.meta[tag]);
    }

    function vehicleBadge(tilemap, event, label) {
        var bitmap = new Bitmap(76, 22);
        var sprite = new Sprite(bitmap);
        sprite.anchor.set(0.5, 1);
        sprite.z = 5;
        bitmap.fillRect(0, 0, 76, 22, 'rgba(29,26,23,0.90)');
        bitmap.fontSize = 15;
        bitmap.textColor = '#f7dfb5';
        bitmap.outlineWidth = 2;
        bitmap.drawText(label, 1, 0, 74, 21, 'center');
        tilemap.addChild(sprite);
        return { event: event, sprite: sprite };
    }

    function probeBadge(tilemap, event, tags) {
        var sprite = new Sprite(new Bitmap(42, 38));
        sprite.anchor.set(0.5, 0.5);
        sprite.z = 2;
        tilemap.addChild(sprite);
        return { event: event, sprite: sprite, tags: tags, state: -1 };
    }

    var createLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function () {
        createLayer.call(this);
        var tilemap = this._tilemap;
        if (mapHas('NightBridgeTrial')) {
            this._nightBridgeRails = new PIXI.Graphics();
            this._nightBridgeRails.z = 2;
            tilemap.addChild(this._nightBridgeRails);
            this._nightBridgeCarts = $gameMap.events().filter(function (event) {
                return event.event().meta.BridgeVehicle;
            }).map(function (event) {
                return vehicleBadge(tilemap, event, event.event().meta.BridgeVehicle);
            });
        }
        if (mapHas('NightBridgeSurvey')) {
            this._nightBridgeProbes = $gameMap.events().filter(function (event) {
                return event.event().meta.BridgeProbe;
            }).map(function (event) {
                return probeBadge(tilemap, event, event.event().meta);
            });
        }
    };

    function segment(graphics, x1, y1, x2, y2, selected) {
        var x = ($gameMap.adjustX(x1) + 0.5) * $gameMap.tileWidth();
        var y = ($gameMap.adjustY(y1) + 0.5) * $gameMap.tileHeight();
        var endX = ($gameMap.adjustX(x2) + 0.5) * $gameMap.tileWidth();
        var endY = ($gameMap.adjustY(y2) + 0.5) * $gameMap.tileHeight();
        var length = Math.max(Math.abs(endX - x), Math.abs(endY - y));
        var dx = (endX - x) / length;
        var dy = (endY - y) / length;
        graphics.lineStyle(3, 0x483d35, 0.95);
        for (var i = 0; i <= length; i += 15) {
            graphics.moveTo(x + i * dx - 8 * dy, y + i * dy + 8 * dx);
            graphics.lineTo(x + i * dx + 8 * dy, y + i * dy - 8 * dx);
        }
        graphics.lineStyle(2, selected ? 0xf0c379 : 0x948e88, 0.94);
        [-5, 5].forEach(function (offset) {
            graphics.moveTo(x + offset * dy, y - offset * dx);
            graphics.lineTo(endX + offset * dy, endY - offset * dx);
        });
    }

    function drawRails(spriteset) {
        var siding = $gameSwitches.value(SIDING);
        var key = [$gameMap.displayX(), $gameMap.displayY(), siding].join(',');
        if (spriteset._nightBridgeView === key) return;
        spriteset._nightBridgeView = key;
        var rails = spriteset._nightBridgeRails;
        rails.clear();
        segment(rails, 4, 7, 14, 7, !siding);
        segment(rails, 9, 5, 9, 7, siding);
    }

    function drawProbe(note) {
        var event = note.event;
        note.sprite.x = event.screenX();
        note.sprite.y = event.screenY() - 24;
        var found = note.tags.BridgeTube && $gameSwitches.value(TUBE_FOUND);
        var checked = $gameSelfSwitches.value([$gameMap.mapId(), event.eventId(), 'A']);
        var state = found ? 2 : checked ? 1 : 0;
        if (state === note.state) return;
        note.state = state;
        var bitmap = note.sprite.bitmap;
        bitmap.clear();
        bitmap.fillRect(0, 0, 42, 38, note.tags.BridgeCopper ? '#937755' : '#7e8b91');
        bitmap.fillRect(2, 2, 38, 34, found ? '#355b4e' : '#283238');
        bitmap.fontSize = 15;
        bitmap.outlineWidth = 2;
        bitmap.textColor = checked ? '#9aa0a3' : '#f4eadc';
        bitmap.drawText(found ? '档匣' : note.tags.BridgeProbe, 0, 0, 42, 23, 'center');
        if (checked) {
            bitmap.textColor = '#e0dbcc';
            bitmap.fontSize = 13;
            bitmap.drawText('×', 0, 19, 42, 16, 'center');
        } else {
            bitmap.fillRect(19, 25, 4, 4, found ? '#e4d4a9' : '#a8aab3');
        }
    }

    var update = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function () {
        update.call(this);
        if (this._nightBridgeRails) {
            drawRails(this);
            this._nightBridgeCarts.forEach(function (note) {
                note.sprite.x = note.event.screenX();
                note.sprite.y = note.event.screenY() - 38;
            });
        }
        if (this._nightBridgeProbes) this._nightBridgeProbes.forEach(drawProbe);
    };
}());
