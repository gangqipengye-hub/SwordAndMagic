/*:
 * @plugindesc 落闸案转运库巡灯。红格会报警，琥珀格预告下一次扫视。
 * @help 在转运库地图添加 <ArchiveScans>。巡灯事件用 <ArchiveWatch:相位帧数>。
 */
(function () {
    'use strict';

    var TURN_FRAMES = 104;
    var SIGNAL_FRAMES = 23;
    var REACH = 4;
    var HEADINGS = [6, 2, 4, 8];
    var STEPS = { 2: [0, 1], 4: [-1, 0], 6: [1, 0], 8: [0, -1] };
    var CHAPTER_FINISHED = 86;
    var HELD_COPY = 91;
    // Same tile the chapter builder uses for the archive entrance.
    var RESET_X = 9;
    var RESET_Y = 13;
    var RESET_DIR = 8;

    function isArchive() {
        return Boolean($dataMap && $dataMap.meta && $dataMap.meta.ArchiveScans);
    }

    function hasPassage(map, x, y, direction) {
        var step = STEPS[direction];
        var nx = x + step[0], ny = y + step[1];
        return map.isValid(nx, ny) && map.isPassable(x, y, direction) &&
            map.isPassable(nx, ny, 10 - direction);
    }

    function trace(map, light, heading, tiles) {
        var step = STEPS[heading];
        var side = step[0] ? 2 : 6;
        var cross = STEPS[side];
        for (var lane = -1; lane <= 1; lane++) {
            if (lane && !hasPassage(map, light.x, light.y, lane < 0 ? 10 - side : side)) continue;
            var x = light.x + cross[0] * lane, y = light.y + cross[1] * lane;
            for (var i = 0; i < REACH && hasPassage(map, x, y, heading); i++) {
                x += step[0];
                y += step[1];
                tiles[x + ',' + y] = [x, y];
            }
        }
    }

    function updateSight(map) {
        var clock = map._archiveClock || 0;
        var phases = [];
        map.events().forEach(function (event) {
            var offset = event.event().meta.ArchiveWatch;
            if (offset === undefined || event._erased) return;
            var tick = clock + Number(offset || 0);
            var index = Math.floor(tick / TURN_FRAMES) % HEADINGS.length;
            var next = tick % TURN_FRAMES >= TURN_FRAMES - SIGNAL_FRAMES ?
                HEADINGS[(index + 1) % HEADINGS.length] : 0;
            phases.push([event, HEADINGS[index], next]);
        });
        var key = phases.map(function (entry) {
            return entry[0].eventId() + ':' + entry[1] + ':' + entry[2];
        }).join('|');
        if (map._archiveSight && map._archiveSight.key === key) return map._archiveSight;
        var active = {}, warning = {};
        phases.forEach(function (entry) {
            entry[0].setDirection(entry[1]);
            trace(map, entry[0], entry[1], active);
            if (entry[2]) trace(map, entry[0], entry[2], warning);
        });
        Object.keys(active).forEach(function (tile) { delete warning[tile]; });
        map._archiveSight = { key: key, active: active, warning: warning };
        return map._archiveSight;
    }

    function caught(map) {
        var hadCopy = $gameSwitches.value(HELD_COPY);
        if (hadCopy) $gameSwitches.setValue(HELD_COPY, false);
        $gameTemp.clearDestination();
        $gamePlayer.locate(RESET_X, RESET_Y);
        $gamePlayer.setDirection(RESET_DIR);
        map._archiveClock = 0;
        updateSight(map);
        AudioManager.playSe({ name: 'Bell2', volume: 58, pitch: 92, pan: 0 });
        $gameScreen.startFlash([255, 111, 82, 128], 20);
        $gameMessage.add(hadCopy ? '巡灯扫到你了。你退回南侧，藏在手里的底联已经作废。' :
            '巡灯扫到你了。你退回南侧。等红格移开再走。');
    }

    var setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function (id) {
        setup.call(this, id);
        this._archiveClock = 0;
        this._archiveSight = null;
    };

    var updateMain = Scene_Map.prototype.updateMain;
    Scene_Map.prototype.updateMain = function () {
        updateMain.call(this);
        if (!isArchive() || $gameSwitches.value(CHAPTER_FINISHED)) return;
        var canScan = this.isActive() && !this.isBusy() && !$gameMap.isEventRunning() &&
            !$gameMessage.isBusy() && !$gamePlayer.isTransferring() && !SceneManager.isSceneChanging();
        var sight = updateSight($gameMap);
        if (!canScan) return;
        var x = Math.round($gamePlayer._realX), y = Math.round($gamePlayer._realY);
        if (sight.active[x + ',' + y]) {
            caught($gameMap);
        } else {
            $gameMap._archiveClock = ($gameMap._archiveClock || 0) + 1;
        }
    };

    var createMap = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function () {
        createMap.call(this);
        if (isArchive()) {
            this._archiveOverlay = new PIXI.Graphics();
            this._archiveOverlay.z = 2;
            this._tilemap.addChild(this._archiveOverlay);
        }
    };

    function drawTiles(graphics, cells, color, alpha) {
        var tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
        graphics.lineStyle(1, color, 0.78);
        graphics.beginFill(color, alpha);
        Object.keys(cells).forEach(function (id) {
            var tile = cells[id];
            var x = Math.round($gameMap.adjustX(tile[0]) * tw);
            var y = Math.round($gameMap.adjustY(tile[1]) * th);
            graphics.drawRect(x + 2, y + 2, tw - 4, th - 4);
        });
        graphics.endFill();
    }

    var updateMap = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function () {
        updateMap.call(this);
        var overlay = this._archiveOverlay;
        if (!overlay) return;
        var view = !$gameSwitches.value(CHAPTER_FINISHED) && $gameMap._archiveSight;
        var key = view ? view.key + '/' + $gameMap.displayX() + '/' + $gameMap.displayY() : '';
        if (key === this._archiveOverlayKey) return;
        this._archiveOverlayKey = key;
        overlay.clear();
        if (view) {
            drawTiles(overlay, view.warning, 0xf9cd79, 0.15);
            drawTiles(overlay, view.active, 0xf38273, 0.35);
        }
    };
}());
