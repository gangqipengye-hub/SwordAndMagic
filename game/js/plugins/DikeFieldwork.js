/*:
 * @plugindesc 北堤医棚的担架推演和三站联络线路。
 * @help <DikeDrill> 地图上的 <DikeCart> 事件随玩家推移。区域 81、82 是中转和高台。
 * <DikeRelay> 地图上的 <DikeWire:端口掩码,变量ID> 事件构成相邻线路。
 * 端口掩码按北东南西为 1、2、4、8。变量每加 1，转片顺时针转一格。
 */
(function () {
    'use strict';

    var LOADED = 94, ARRIVED = 95, LINKED = 96, LINK_COUNT = 20;
    var LOAD_REGION = 81, ARRIVAL_REGION = 82;
    var SPACING = 2;
    var PORT_BITS = 4;
    var PORT_MASK = (1 << PORT_BITS) - 1;
    var PORTS = [
        { x: 0, y: -1, bit: 1, back: 4 },
        { x: 1, y: 0, bit: 2, back: 8 },
        { x: 0, y: 1, bit: 4, back: 1 },
        { x: -1, y: 0, bit: 8, back: 2 }
    ];

    function mapHas(name) {
        return Boolean($dataMap && $dataMap.meta && $dataMap.meta[name]);
    }

    function meta(event) {
        var data = event.event();
        return data && data.meta || {};
    }

    function ring(name) {
        AudioManager.playSe({ name: name, volume: 65, pitch: 100, pan: 0 });
    }

    var moveStraight = Game_Player.prototype.moveStraight;
    Game_Player.prototype.moveStraight = function (direction) {
        if (mapHas('DikeDrill') && !$gameSwitches.value(ARRIVED) && !this.isMoving() && this.canMove()) {
            var x = $gameMap.roundXWithDirection(this.x, direction);
            var y = $gameMap.roundYWithDirection(this.y, direction);
            var cart = $gameMap.eventsXyNt(x, y).find(function (event) { return meta(event).DikeCart; });
            if (cart && !cart.isMoving() && this.isMapPassable(this.x, this.y, direction) &&
                    cart.canPass(cart.x, cart.y, direction)) {
                cart.setMoveSpeed(this.realMoveSpeed());
                cart.moveStraight(direction);
            }
        }
        moveStraight.call(this, direction);
    };

    function checkCart() {
        if ($gameSwitches.value(ARRIVED)) return;
        var cart = $gameMap.events().find(function (event) { return meta(event).DikeCart; });
        if (!cart || cart.isMoving()) return;
        var zone = $gameMap.regionId(cart.x, cart.y);
        if (zone === LOAD_REGION && !$gameSwitches.value(LOADED)) {
            $gameSwitches.setValue(LOADED, true);
            ring('Switch1');
        }
        if (zone === ARRIVAL_REGION && $gameSwitches.value(LOADED)) {
            $gameSwitches.setValue(ARRIVED, true);
            ring('Bell1');
        }
    }

    function cableNodes(map) {
        return map.events().filter(function (event) {
            return !event._erased && meta(event).DikeWire;
        }).map(function (event) {
            var tags = meta(event);
            var settings = String(tags.DikeWire).split(',').map(Number);
            var turn = settings[1] ? $gameVariables.value(settings[1]) & (PORT_BITS - 1) : 0;
            var ports = (settings[0] << turn | settings[0] >> (PORT_BITS - turn)) & PORT_MASK;
            return { x: event.x, y: event.y, ports: ports, links: 0, powered: Boolean(tags.DikeSource),
                station: Boolean(tags.DikeStation) };
        });
    }

    function updateRelay(map) {
        var nodes = cableNodes(map);
        var key = nodes.map(function (node) { return node.x + ',' + node.y + ',' + node.ports; }).join('/');
        if (map._dikeCircuit && map._dikeCircuit.key === key) return map._dikeCircuit;
        var positions = {};
        nodes.forEach(function (node) { positions[node.x + ',' + node.y] = node; });
        function neighbor(node, port) {
            return positions[(node.x + SPACING * port.x) + ',' + (node.y + SPACING * port.y)];
        }
        nodes.forEach(function (node) {
            PORTS.forEach(function (port) {
                if (!(node.ports & port.bit)) return;
                var other = neighbor(node, port);
                if (other && other.ports & port.back) node.links |= port.bit;
            });
        });
        var queue = nodes.filter(function (node) { return node.powered; });
        for (var i = 0; i < queue.length; i++) {
            var node = queue[i];
            PORTS.forEach(function (port) {
                if (!(node.links & port.bit)) return;
                var other = neighbor(node, port);
                if (!other.powered) {
                    other.powered = true;
                    queue.push(other);
                }
            });
        }
        var stations = nodes.filter(function (node) { return node.station; });
        var count = stations.filter(function (node) { return node.powered; }).length;
        if ($gameVariables.value(LINK_COUNT) !== count) $gameVariables.setValue(LINK_COUNT, count);
        if (stations.length && count === stations.length && !$gameSwitches.value(LINKED)) {
            $gameSwitches.setValue(LINKED, true);
            ring('Bell1');
        }
        map._dikeCircuit = { key: key, nodes: nodes, count: count };
        return map._dikeCircuit;
    }

    var setup = Game_Map.prototype.setup;
    Game_Map.prototype.setup = function (id) {
        setup.call(this, id);
        this._dikeCircuit = null;
    };

    var updateMain = Scene_Map.prototype.updateMain;
    Scene_Map.prototype.updateMain = function () {
        updateMain.call(this);
        if (!this.isActive() || $gamePlayer.isTransferring() || SceneManager.isSceneChanging()) return;
        if (mapHas('DikeDrill')) checkCart();
        if (mapHas('DikeRelay')) updateRelay($gameMap);
    };

    var createLayer = Spriteset_Map.prototype.createLowerLayer;
    Spriteset_Map.prototype.createLowerLayer = function () {
        createLayer.call(this);
        if (mapHas('DikeRelay')) {
            this._dikeWires = new PIXI.Graphics();
            this._dikeWires.z = 2;
            this._tilemap.addChild(this._dikeWires);
        }
    };

    function drawCircuit(graphics, nodes) {
        var tw = $gameMap.tileWidth(), th = $gameMap.tileHeight();
        graphics.clear();
        nodes.forEach(function (node) {
            var x = Math.round(($gameMap.adjustX(node.x) + 0.5) * tw);
            var y = Math.round(($gameMap.adjustY(node.y) + 0.5) * th);
            var color = node.powered ? 0xb2ecc6 : 0xbea17a;
            PORTS.forEach(function (port) {
                if (!(node.ports & port.bit)) return;
                var linked = Boolean(node.links & port.bit);
                var dx = port.x * (linked ? tw : tw * 0.42);
                var dy = port.y * (linked ? th : th * 0.42);
                graphics.lineStyle(7, 0x172a2d, 0.92);
                graphics.moveTo(x, y);
                graphics.lineTo(x + dx, y + dy);
                graphics.lineStyle(3, color, 1);
                graphics.moveTo(x, y);
                graphics.lineTo(x + dx, y + dy);
            });
            graphics.lineStyle(2, color, 1);
            graphics.beginFill(0x17262b, 1);
            graphics.drawCircle(x, y, node.station ? 13 : 8);
            graphics.endFill();
            if (node.station) {
                graphics.lineStyle(0);
                graphics.beginFill(node.powered ? 0xa6ebbe : 0x8d6555, 1);
                graphics.drawCircle(x, y, 6);
                graphics.endFill();
            }
        });
    }

    var updateMap = Spriteset_Map.prototype.update;
    Spriteset_Map.prototype.update = function () {
        updateMap.call(this);
        var circuit = $gameMap._dikeCircuit;
        if (!this._dikeWires || !circuit) return;
        var key = circuit.key + '/' + $gameMap.displayX() + '/' + $gameMap.displayY();
        if (key === this._dikeDrawn) return;
        this._dikeDrawn = key;
        drawCircuit(this._dikeWires, circuit.nodes);
    };
}());
