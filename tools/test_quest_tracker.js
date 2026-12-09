'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

function Game_Switches() {
    this._data = [];
}
Game_Switches.prototype.value = function(id) { return !!this._data[id]; };
Game_Switches.prototype.onChange = function() {};
Game_Switches.prototype.setValue = function(id, value) {
    if (id > 0 && id < 200) {
        this._data[id] = !!value;
        this.onChange();
    }
};

function Game_Variables() {
    this._data = [];
}
Game_Variables.prototype.value = function(id) { return this._data[id] || 0; };
Game_Variables.prototype.onChange = function() {};
Game_Variables.prototype.setValue = function(id, value) {
    if (id > 0 && id < 200) {
        this._data[id] = value;
        this.onChange();
    }
};

function Game_Party() {
    this._items = new Map();
}
Game_Party.prototype.numItems = function(item) { return item ? (this._items.get(item) || 0) : 0; };
Game_Party.prototype.hasItem = function(item) { return this.numItems(item) > 0; };
Game_Party.prototype.gainItem = function(item, amount) {
    if (!item) return;
    this._items.set(item, Math.max(0, this.numItems(item) + amount));
};

function Game_System() {
    this.initialize();
}
Game_System.prototype.initialize = function() {};

function Game_Interpreter() {}
Game_Interpreter.prototype.pluginCommand = function() {};

function Window_Base() {}
function Window_Selectable() {}
function Window_MenuCommand() {}
function Scene_MenuBase() {}
function Scene_Menu() {}
function Scene_Map() {}
Scene_Map.prototype.createAllWindows = function() {};
Window_MenuCommand.prototype.addOriginalCommands = function() {};
Scene_Menu.prototype.createCommandWindow = function() {};

global.PluginManager = { parameters: function() { return {}; } };
global.Game_Switches = Game_Switches;
global.Game_Variables = Game_Variables;
global.Game_Party = Game_Party;
global.Game_System = Game_System;
global.Game_Interpreter = Game_Interpreter;
global.Window_Base = Window_Base;
global.Window_Selectable = Window_Selectable;
global.Window_MenuCommand = Window_MenuCommand;
global.Scene_MenuBase = Scene_MenuBase;
global.Scene_Menu = Scene_Menu;
global.Scene_Map = Scene_Map;
global.Graphics = { boxWidth: 816, boxHeight: 624 };
global.__SIMPLE_QUEST_TRACKER_TEST__ = true;

require('../game/js/plugins/SimpleQuestTracker.js');
const api = global.__SIMPLE_QUEST_TRACKER_TEST__;
const QuestManager = api.QuestManager;

function questById(id) {
    for (var i = 0; i < api.QUEST_DATABASE.length; i++) {
        if (api.QUEST_DATABASE[i].id === id) return api.QUEST_DATABASE[i];
    }
    throw new Error('missing quest ' + id);
}

function reset() {
    global.$dataItems = [];
    global.$gameSwitches = new Game_Switches();
    global.$gameVariables = new Game_Variables();
    global.$gameParty = new Game_Party();
    global.$gameSystem = new Game_System();
    global.$gameMap = { _id: 2, mapId: function() { return this._id; } };
}

function on(id) {
    $gameSwitches.setValue(id, true);
}

function setVar(id, value) {
    $gameVariables.setValue(id, value);
}

function map(id) {
    $gameMap._id = id;
}

function state(id) {
    return QuestManager.getQuestState(questById(id));
}

function text(id) {
    return questById(id).getProgressInfo().text;
}

function ready(id) {
    return questById(id).getProgressInfo().ready;
}

function restore(data, prototype) {
    var loaded = Object.create(prototype);
    Object.assign(loaded, data);
    return loaded;
}

test.beforeEach(reset);

test('waterworks pressure valve comes before the service door', function() {
    on(71);
    assert.equal(state(11), 'in_progress');
    assert.equal(text(11), '打开西阀，放走管内压力');
    on(72);
    assert.equal(text(11), '关闭东阀，打开检修门');
    assert.equal(ready(11), false);
    on(73);
    assert.equal(text(11), '记录现场线索 (0/3)');
    on(74);
    on(76);
    assert.equal(text(11), '记录现场线索 (2/3)');
    on(75);
    assert.equal(text(11), '三处线索已齐，询问露珂');
    on(77);
    assert.equal(state(11), 'ready');
    assert.equal(text(11), '带着证词回公会找米拉');
    on(78);
    assert.equal(state(11), 'completed');
    assert.equal(QuestManager.isQuestActive(questById(11)), false);
});

test('chapter two keeps the water-gate step after leaving its maps', function() {
    on(43);
    map(7);
    assert.equal(text(8), '解开机关门(0/2) 讨伐星象领主(0/1)');

    on(78);
    setVar(11, 1);
    map(2);
    assert.equal(text(8), '去古道西门参加公验');
    map(7);
    assert.equal(text(8), '去古道西门参加公验');

    on(80);
    map(2);
    assert.equal(text(8), '击退守档卫兵 (0/2)');
    on(81);
    assert.equal(text(8), '击退守档卫兵 (1/2)');
    on(82);
    assert.equal(text(8), '经公验铜门进入回廊');
    assert.equal(state(8), 'in_progress');

    on(79);
    map(8);
    assert.equal(text(8), '可拉动公验检修柄停用地刺');
    on(84);
    on(46);
    on(47);
    map(9);
    assert.equal(text(8), '解开机关门(1/2) 讨伐星象领主(0/1)');
    on(49);
    on(50);
    assert.equal(text(8), '解开机关门(2/2) 讨伐星象领主(0/1)');
    on(52);
    assert.equal(state(8), 'completed');
    assert.equal(state(9), 'in_progress');
    assert.equal($gameSystem.getTrackedQuestId(), 9);
});

test('sealed sluice follows the flow variable away from the channel map', function() {
    on(43);
    on(78);
    setVar(11, 2);
    map(2);
    assert.equal(text(8), '去古道西门找检修支渠');

    map(13);
    setVar(12, 0);
    assert.equal(text(8), '引水向东，抬起西桥');
    setVar(12, 2);
    assert.equal(text(8), '引水向东，抬起西桥');
    setVar(12, 1);
    assert.equal(text(8), '到西室打开检修插销');

    on(83);
    map(2);
    assert.equal(text(8), '引水向西，抬起东桥');
    setVar(12, 2);
    assert.equal(text(8), '过东桥，打开检修盖板');
    on(79);
    map(9);
    assert.equal(text(8), '解开机关门(0/2) 讨伐星象领主(0/1)');
});

test('night ledger keeps the interview after leaving the duty room', function() {
    on(100);
    setVar(11, 1);
    map(19);
    setVar(21, 1);
    assert.equal(text(14), '手持 21:12 · 0/4');
    setVar(22, 1);
    setVar(23, 2);
    setVar(24, 3);
    setVar(25, 4);
    setVar(21, 0);
    assert.equal(text(14), '用手摇校印机试印');
    on(102);
    assert.equal(text(14), '带校样从北门进值房');

    map(21);
    assert.equal(text(14), '查右桌的高台补药签');
    assert.equal(state(14), 'in_progress');
    on(107);
    map(2);
    assert.equal(text(14), '向岑望核对补写经过');
    assert.equal(state(14), 'ready');
    on(101);
    assert.equal(state(14), 'completed');
});

test('sealed night ledger counts rubbings from the archive switches', function() {
    on(100);
    setVar(11, 2);
    assert.equal(text(14), '到值房副库领取侧照灯');
    on(103);
    on(104);
    assert.equal(text(14), '侧照拓印 (1/3)');
    on(105);
    on(106);
    assert.equal(text(14), '从侧门去值房问岑望');
});

test('bridge trial follows the siding switch and cart position', function() {
    on(108);
    setVar(11, 1);
    map(22);
    assert.equal(text(15), '把轨岔拨向北侧避让湾');
    setVar(26, 1);
    assert.equal(text(15), '把检修车退回轨岔');
    setVar(26, 0);
    on(110);
    assert.equal(text(15), '调检修车进北侧避让湾');
    setVar(26, 2);
    assert.equal(text(15), '试旧闸，留下拒放记录');
    on(111);
    assert.equal(text(15), '在凭据夹换用桥牌');
    on(112);
    assert.equal(text(15), '用桥牌放行药车');
    setVar(26, 1);
    assert.equal(text(15), '把检修车退回轨岔');
    on(113);
    map(2);
    assert.equal(text(15), '带试行记录进值房');
    map(24);
    assert.equal(text(15), '去右桌读夜规续签单');
    assert.equal(state(15), 'in_progress');
    on(118);
    map(2);
    assert.equal(text(15), '向沈栖核对旧规');
    assert.equal(state(15), 'ready');
    on(109);
    assert.equal(state(15), 'completed');
});

test('sealed bridge survey keeps the manuscript objective off the office map', function() {
    on(108);
    setVar(11, 2);
    assert.equal(text(15), '核对三站测记 (0/3)');
    on(114);
    on(115);
    assert.equal(text(15), '核对三站测记 (2/3)');
    on(116);
    assert.equal(text(15), '对照三份测记勘验桥砖');
    on(117);
    map(2);
    assert.equal(text(15), '带临规原稿进值房');
    map(24);
    assert.equal(text(15), '去右桌读夜规续签单');
});

test('chapter three and four objectives follow their own switches', function() {
    on(85);
    setVar(11, 1);
    on(87);
    on(88);
    assert.equal(text(12), '核对三件证物 (2/3)');
    on(89);
    setVar(13, 2);
    assert.equal(text(12), '覆核庭入卷 (2/3)');
    on(86);
    assert.equal(state(12), 'completed');

    on(92);
    setVar(11, 2);
    setVar(20, 1);
    assert.equal(text(13), '转片接通三站 (1/3)');
    on(96);
    on(97);
    assert.equal(text(13), '收下三站原记 (1/3)');
    on(98);
    on(99);
    assert.equal(text(13), '经维护门去找秦禾');
    map(18);
    assert.equal(state(13), 'ready');
    assert.equal(text(13), '向医师秦禾核对当夜记录');
    var mapRef = $gameMap;
    global.$gameMap = null;
    assert.equal(text(13), '经维护门去找秦禾');
    global.$gameMap = mapRef;
    on(93);
    assert.equal(state(13), 'completed');
});

test('public dike route names the next cart step', function() {
    on(92);
    setVar(11, 1);
    map(16);
    assert.equal(text(13), '把空担架推到中转格');
    on(94);
    assert.equal(text(13), '推着担架上高台格');
    on(95);
    assert.equal(text(13), '去高台门找医师秦禾');
});

test('accepting a switch tracks that quest and a repeated set does not steal it', function() {
    on(4);
    assert.equal($gameSystem.getTrackedQuestId(), 1);
    assert.equal(state(1), 'in_progress');
    assert.equal(state(7), 'in_progress');
    $gameSystem.setTrackedQuestId(7);
    on(4);
    assert.equal($gameSystem.getTrackedQuestId(), 7);
    on(5);
    assert.equal(state(1), 'completed');
    assert.equal(state(7), 'in_progress');
    assert.equal(QuestManager.getPrimaryActiveQuest().id, 7);
});

test('hud, tracked quest and chapter switches survive a save round trip', function() {
    on(71);
    on(72);
    on(108);
    setVar(11, 1);
    $gameSystem.setTrackedQuestId(15);
    $gameSystem.setQuestHudVisible(false);
    var before = text(11);

    var systemSave = JSON.parse(JSON.stringify($gameSystem));
    var switchSave = JSON.parse(JSON.stringify($gameSwitches._data));
    var variableSave = JSON.parse(JSON.stringify($gameVariables._data));
    reset();
    assert.equal($gameSystem.getTrackedQuestId(), null);
    assert.equal($gameSystem.isQuestHudVisible(), true);

    global.$gameSystem = restore(systemSave, Game_System.prototype);
    $gameSwitches._data = switchSave;
    $gameVariables._data = variableSave;

    assert.equal($gameSystem.isQuestHudVisible(), false);
    assert.equal($gameSystem.getTrackedQuestId(), 15);
    assert.equal(text(11), before);
    assert.equal(text(11), '关闭东阀，打开检修门');
    assert.equal(state(11), 'in_progress');
    assert.equal(text(15), '把轨岔拨向北侧避让湾');
    assert.equal(QuestManager.getPrimaryActiveQuest().id, 15);

    var legacy = Object.create(Game_System.prototype);
    assert.equal(legacy.isQuestHudVisible(), true);
    assert.equal(legacy.getTrackedQuestId(), null);
});

test('hud redraws when chapter switches change and hides unregistered side quests', function() {
    var hud = {
        visible: true,
        _lastRevision: -1,
        _lastSnapshot: '',
        draws: 0,
        drawQuestContent: function(quest, progress) {
            this.draws += 1;
            this.shown = quest.id + ':' + progress.text;
        }
    };
    on(71);
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.visible, true);
    assert.equal(hud.shown, '11:打开西阀，放走管内压力');
    var draws = hud.draws;
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.draws, draws);

    var revision = api.questDataRevision();
    on(72);
    assert.ok(api.questDataRevision() > revision);
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.shown, '11:关闭东阀，打开检修门');

    $gameSystem.setTrackedQuestId(1);
    on(4);
    hud._lastRevision = -1;
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.visible, false);
    assert.equal(hud._lastSnapshot, 'HIDDEN');

    on(1);
    hud._lastRevision = -1;
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.visible, true);
    assert.match(hud.shown, /^1:/);

    var interpreter = Object.create(Game_Interpreter.prototype);
    interpreter.pluginCommand(' QuestHudHide ', []);
    hud._lastRevision = -1;
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.visible, false);
    interpreter.pluginCommand('QuestHudShow', []);
    hud._lastRevision = -1;
    api.Window_QuestHud.prototype.refreshIfNeeded.call(hud);
    assert.equal(hud.visible, true);
});

test('variable and item changes mark the tracker dirty', function() {
    var revision = api.questDataRevision();
    setVar(12, 1);
    assert.ok(api.questDataRevision() > revision);
    revision = api.questDataRevision();
    var gel = { id: 7 };
    $dataItems[7] = gel;
    $gameParty.gainItem(gel, 1);
    assert.ok(api.questDataRevision() > revision);
    on(4);
    assert.equal(text(1), '收集史莱姆凝胶 (1/4)');
});
