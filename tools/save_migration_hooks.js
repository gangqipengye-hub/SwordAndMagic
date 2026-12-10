"use strict";

// Execute the load and map-setup hooks that ship in this repository.
// RPG Maker's DataManager, JsonEx and LZString are not in the clone, so the
// original extract/setup functions below are no-ops. The plugin functions are
// sliced out of the plugin sources and run unchanged.

const fs = require("fs");
const path = require("path");
const vm = require("vm");

function readPlugin(root, name) {
  return fs.readFileSync(path.join(root, "game/js/plugins", name), "utf8");
}

function extractBalanced(src, openAt, openChar, closeChar) {
  let depth = 0;
  let quote = null;
  for (let i = openAt; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") {
        i += 1;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      quote = c;
      continue;
    }
    if (c === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i);
      if (nl < 0) break;
      i = nl;
      continue;
    }
    if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      if (end < 0) throw new Error("Unterminated comment while slicing plugin source");
      i = end + 1;
      continue;
    }
    if (c === openChar) depth += 1;
    else if (c === closeChar) {
      depth -= 1;
      if (depth === 0) return src.slice(openAt, i + 1);
    }
  }
  throw new Error("Unbalanced " + openChar + " while slicing plugin source");
}

function extractStatement(src, needle) {
  const at = src.indexOf(needle);
  if (at < 0) throw new Error("Plugin source has no " + JSON.stringify(needle));
  const end = src.indexOf(";", at);
  if (end < 0) throw new Error("No semicolon after " + JSON.stringify(needle));
  return src.slice(at, end + 1);
}

function extractAt(src, needle) {
  const at = src.indexOf(needle);
  if (at < 0) throw new Error("Plugin source has no " + JSON.stringify(needle));
  if (src.indexOf(needle, at + needle.length) >= 0) {
    throw new Error("Plugin source has more than one " + JSON.stringify(needle));
  }
  const brace = src.indexOf("{", at);
  if (brace < 0) throw new Error("No function body for " + JSON.stringify(needle));
  return src.slice(at, at + (extractBalanced(src, brace, "{", "}").length + (brace - at)));
}

function makeContext() {
  const ctx = {
    Game_Map: { prototype: {} },
    Game_System: { prototype: {} },
    Game_Player: { prototype: {} },
    DataManager: {},
    AudioManager: { playSe() {} },
  };
  ctx.global = ctx;
  ctx.console = { log() {}, error(...args) { console.error(...args); } };
  return vm.createContext(ctx);
}

function bag(initial, fallback) {
  const data = {};
  for (const [key, value] of Object.entries(initial || {})) {
    data[/^\d+$/.test(key) ? Number(key) : key] = value;
  }
  return {
    data,
    writes: [],
    value(id) {
      return Object.prototype.hasOwnProperty.call(data, id) ? data[id] : fallback;
    },
    setValue(id, value) {
      this.writes.push([id, value]);
      data[id] = value;
    },
  };
}

function switchesOf(initial) {
  const store = bag(initial, false);
  const value = store.value.bind(store);
  store.value = (id) => !!value(id);
  return store;
}

function playerOf(spec) {
  const player = {
    x: spec.x,
    y: spec.y,
    _directionFix: !!spec.directionFix,
    _moveSpeed: spec.moveSpeed,
    isDirectionFixed() { return this._directionFix; },
    setDirectionFix(value) { this._directionFix = !!value; },
    moveSpeed() { return this._moveSpeed; },
    setMoveSpeed(value) { this._moveSpeed = value; },
    isMoveRouteForcing() { return !!spec.forcing; },
    isInVehicle() { return !!spec.vehicle; },
    refresh() { this.refreshed = (this.refreshed || 0) + 1; },
  };
  return player;
}

function actorOf(spec) {
  if (!spec) return null;
  const actor = {
    _characterName: spec.characterName,
    _characterIndex: spec.characterIndex,
    _faceName: spec.faceName,
    _faceIndex: spec.faceIndex,
    _profile: spec.profile,
    characterName() { return this._characterName; },
    characterIndex() { return this._characterIndex; },
    faceName() { return this._faceName; },
    faceIndex() { return this._faceIndex; },
    profile() { return this._profile; },
    setCharacterImage(name, index) {
      this._characterName = name;
      this._characterIndex = index;
    },
    setFaceImage(name, index) {
      this._faceName = name;
      this._faceIndex = index;
    },
    setProfile(profile) { this._profile = profile; },
  };
  return actor;
}

function snapshotActor(actor) {
  if (!actor) return null;
  return {
    characterName: actor.characterName(),
    characterIndex: actor.characterIndex(),
    faceName: actor.faceName(),
    faceIndex: actor.faceIndex(),
    profile: actor.profile(),
  };
}

function installZeldaLoad(ctx, src) {
  const face = src.match(/var HERO_FACE = '([^']*)'/);
  if (!face) throw new Error("ZeldaActionRPG.js has no HERO_FACE");
  vm.runInContext(
    "var HERO_FACE = " + JSON.stringify(face[1]) + ";\n" +
      extractAt(src, "function isHeroFace(name, index)") + "\n" +
      extractAt(src, "function restoreLegacyMovement()"),
    ctx,
  );
  ctx._DataManager_extractSaveContents = function (contents) {
    ctx.$gameMap = contents.map;
    ctx.$gamePlayer = contents.player;
    ctx.$gameActors = contents.actors;
    ctx.$dataActors = contents.dataActors;
    ctx.$gameParty = contents.party;
    ctx.$gameSwitches = contents.switches;
    ctx.$gameVariables = contents.variables;
    ctx.$gameSystem = contents.system;
    ctx.$gameSelfSwitches = contents.selfSwitches;
  };
  vm.runInContext(extractAt(src, "DataManager.extractSaveContents = function"), ctx);
}

function loadSave(root, req) {
  const src = readPlugin(root, "ZeldaActionRPG.js");
  const ctx = makeContext();
  installZeldaLoad(ctx, src);
  const spec = req.save;
  const map = Object.assign({}, spec.map || {});
  const switches = switchesOf(spec.switches);
  const variables = bag(spec.variables, 0);
  const selfSwitches = bag(spec.selfSwitches, false);
  const party = { gold: spec.gold };
  const hero = actorOf(spec.actor);
  const contents = {
    map,
    player: playerOf(spec.player),
    actors: { _data: [null, hero] },
    dataActors: [null, spec.baseActor || null],
    party,
    switches,
    variables,
    system: Object.assign({}, spec.system || {}),
    selfSwitches,
  };
  ctx.DataManager.extractSaveContents(contents);
  const player = ctx.$gamePlayer;
  return {
    id: req.id,
    player: {
      x: player.x,
      y: player.y,
      directionFix: player.isDirectionFixed(),
      moveSpeed: player.moveSpeed(),
    },
    map: {
      guardWasFixed: map._arpgGuardWasFixed,
      guardWasFixedPresent: Object.prototype.hasOwnProperty.call(map, "_arpgGuardWasFixed"),
      guarding: map._arpgGuarding,
      guardFrames: map._arpgGuardFrames,
      dashFrames: map._arpgDashFrames,
      dashSteps: map._arpgDashSteps,
    },
    gold: party.gold,
    switches: switches.data,
    variables: variables.data,
    selfSwitches: selfSwitches.data,
    system: contents.system,
    actor: snapshotActor(hero),
    switchWrites: switches.writes,
    variableWrites: variables.writes,
    selfSwitchWrites: selfSwitches.writes,
  };
}

function runSetup(root, req) {
  const src = readPlugin(root, req.plugin);
  const ctx = makeContext();
  ctx.Game_Map.prototype.setup = function () {};
  if (req.plugin === "ZeldaActionRPG.js") {
    vm.runInContext(extractAt(src, "Game_Map.prototype.releaseHeroGuard = function"), ctx);
    vm.runInContext(
      "var _Game_Map_setup = Game_Map.prototype.setup;\n" +
        extractAt(src, "Game_Map.prototype.setup = function"),
      ctx,
    );
  } else {
    const alias = src.includes("var setup = Game_Map.prototype.setup;")
      ? "var setup = Game_Map.prototype.setup;\n"
      : "";
    if (!alias) throw new Error(req.plugin + " does not capture Game_Map.prototype.setup");
    vm.runInContext(alias + extractAt(src, "Game_Map.prototype.setup = function"), ctx);
  }
  const switches = switchesOf(req.switches);
  const variables = bag(req.variables, 0);
  const selfSwitches = bag(req.selfSwitches, false);
  ctx.$gameSwitches = switches;
  ctx.$gameVariables = variables;
  ctx.$gameSelfSwitches = selfSwitches;
  ctx.$gamePlayer = playerOf(req.player);
  const map = Object.assign({ releaseHeroGuard: ctx.Game_Map.prototype.releaseHeroGuard }, req.map || {});
  ctx.Game_Map.prototype.setup.call(map, req.mapId || 1);
  return {
    id: req.id,
    player: {
      x: ctx.$gamePlayer.x,
      y: ctx.$gamePlayer.y,
      directionFix: ctx.$gamePlayer.isDirectionFixed(),
      moveSpeed: ctx.$gamePlayer.moveSpeed(),
    },
    map: {
      guardWasFixed: map._arpgGuardWasFixed,
      guarding: map._arpgGuarding,
      guardFrames: map._arpgGuardFrames,
      dashFrames: map._arpgDashFrames,
      dashSteps: map._arpgDashSteps,
      dikeCircuit: map._dikeCircuit,
      archiveClock: map._archiveClock,
      archiveSight: map._archiveSight,
    },
    switchWrites: switches.writes,
    variableWrites: variables.writes,
    selfSwitchWrites: selfSwitches.writes,
  };
}

// Builders write <Tag> and <Tag:value> notes. RPG Maker's extractMetadata is
// not in this clone; this split is only so DikeFieldwork's meta reader can see
// the tags the map script just generated. A wrong split leaves the circuit open.
function noteMeta(note) {
  const meta = {};
  const re = /<([^<>:]+)(:?)([^>]*)>/g;
  let match;
  while ((match = re.exec(note || ""))) {
    meta[match[1]] = match[2] === ":" ? match[3] : true;
  }
  return meta;
}

function runRelay(root, req) {
  const src = readPlugin(root, "DikeFieldwork.js");
  const ctx = makeContext();
  const portsAt = src.indexOf("var PORTS = [");
  if (portsAt < 0) throw new Error("DikeFieldwork.js has no PORTS table");
  const ports = extractBalanced(src, src.indexOf("[", portsAt), "[", "]");
  vm.runInContext(
    [
      extractStatement(src, "var LOADED = "),
      "var PORTS = " + ports + ";",
      extractStatement(src, "var SPACING = "),
      src.includes("var PORT_BITS = ") ? extractStatement(src, "var PORT_BITS = ") : "",
      src.includes("var PORT_MASK = ") ? extractStatement(src, "var PORT_MASK = ") : "",
      extractAt(src, "function meta(event)"),
      extractAt(src, "function ring(name)"),
      extractAt(src, "function cableNodes(map)"),
      extractAt(src, "function updateRelay(map)"),
    ].join("\n"),
    ctx,
  );
  const switches = switchesOf(req.switches);
  const variables = bag(req.variables, 0);
  ctx.$gameSwitches = switches;
  ctx.$gameVariables = variables;
  const events = (req.events || []).map((entry) => ({
    x: entry.x,
    y: entry.y,
    _erased: false,
    event() { return { note: entry.note, meta: noteMeta(entry.note) }; },
  }));
  const map = { events() { return events; }, _dikeCircuit: { key: "stale" } };
  const circuit = ctx.updateRelay(map);
  return {
    id: req.id,
    count: circuit.count,
    linked: switches.value(ctx.LINKED),
    linkCount: variables.value(ctx.LINK_COUNT),
    linkedId: ctx.LINKED,
    linkCountId: ctx.LINK_COUNT,
    switches: switches.data,
    variables: variables.data,
    turnWrites: variables.writes.map((pair) => pair[0]).filter((id) => id !== ctx.LINK_COUNT),
  };
}

function questState(root, req) {
  const src = readPlugin(root, "SimpleQuestTracker.js");
  const ctx = makeContext();
  vm.runInContext(
    [
      extractAt(src, "Game_System.prototype.isQuestHudVisible = function"),
      extractAt(src, "Game_System.prototype.getTrackedQuestId = function"),
    ].join("\n"),
    ctx,
  );
  const system = Object.assign({}, req.system || {});
  return {
    id: req.id,
    visible: ctx.Game_System.prototype.isQuestHudVisible.call(system),
    tracked: ctx.Game_System.prototype.getTrackedQuestId.call(system),
    system,
  };
}

function currentSpell(root, req) {
  const src = readPlugin(root, "ZeldaActionRPG.js");
  const order = src.match(/var SPELL_ORDER = (\[[^\]]*\])/);
  if (!order) throw new Error("ZeldaActionRPG.js has no SPELL_ORDER");
  const ctx = makeContext();
  const learned = new Set(req.learned || []);
  ctx.$dataSkills = [];
  for (const id of learned) ctx.$dataSkills[id] = { id, name: "spell-" + id };
  ctx.$gameParty = {
    leader() {
      return { isLearnedSkill(id) { return learned.has(id); } };
    },
  };
  vm.runInContext(
    [
      "var SPELL_ORDER = " + order[1] + ";",
      extractAt(src, "function getHeroActor()"),
      extractAt(src, "Game_System.prototype.getUnlockedArpgSpells = function"),
      extractAt(src, "Game_System.prototype.getCurrentArpgSpell = function"),
    ].join("\n"),
    ctx,
  );
  const system = Object.create(ctx.Game_System.prototype);
  if (Object.prototype.hasOwnProperty.call(req, "spellIndex")) system._arpgSpellIndex = req.spellIndex;
  const spell = system.getCurrentArpgSpell();
  return { id: req.id, spellId: spell ? spell.id : null, system };
}

function sliceSource(root, req) {
  const src = readPlugin(root, req.plugin);
  return { id: req.id, text: extractAt(src, req.needle) };
}

const OPS = {
  slice: sliceSource,
  load: loadSave,
  setup: runSetup,
  relay: runRelay,
  quest: questState,
  spell: currentSpell,
};

function main() {
  const input = JSON.parse(fs.readFileSync(0, "utf8"));
  const results = input.requests.map((req) => {
    const op = OPS[req.op];
    if (!op) throw new Error("Unknown hook op " + req.op);
    return op(input.root, req);
  });
  process.stdout.write(JSON.stringify(results));
}

try {
  main();
} catch (error) {
  console.error(error && error.stack ? error.stack : String(error));
  process.exit(1);
}
