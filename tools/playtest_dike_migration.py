"""Verify migration using saves emitted by the v4.6 runtime and physical v4.7 movement."""

import argparse
from pathlib import Path

from playtest_bell_story import Game, browser_test
import playtest_sluice_chapter as sluice
import playtest_north_dike as dike

fixtures = {}

def capture(page, shots):
    class BaselineGame(Game):
        def save(self, slot, legacy=False):
            super().save(slot, legacy=legacy)
            if slot == 4:
                route, version, contents, info = page.evaluate("""() => [
                    $gameVariables.value(11), $gameSystem._versionId,
                    StorageManager.load(4), DataManager.loadGlobalInfo()[4]
                ]""")
                assert version == page.evaluate("() => $dataSystem.versionId")
                fixtures[route] = (version, contents, info)
    previous = sluice.Game
    sluice.Game = BaselineGame
    try:
        sluice.play(page, shots)
    finally:
        sluice.Game = previous

KEYS = {2: "ArrowDown", 4: "ArrowLeft", 6: "ArrowRight", 8: "ArrowUp"}

def face(game, label):
    page = game.page
    page.wait_for_function("() => $gamePlayer.canMove() && !$gamePlayer.isMoving()")
    path, d = page.evaluate("""label => {
        const e = $gameMap.events().find(e => e.event().name === label);
        if (!e) throw Error('Missing event: ' + label);
        const ply = $gamePlayer, map = $gameMap, dirs = [2,4,6,8];
        const queue = [[ply.x,ply.y,[]]], visited = new Set([ply.x + ',' + ply.y]);
        while (queue.length) {
            const [x,y,path] = queue.shift();
            for (const d of dirs) {
                const nx = map.roundXWithDirection(x,d), ny = map.roundYWithDirection(y,d);
                const key = nx + ',' + ny;
                if (nx === e.x && ny === e.y && !ply.canPass(x,y,d)) return [path,d];
                if (!visited.has(key) && ply.canPass(x,y,d) && !(nx === 9 && ny === 14)) {
                    visited.add(key); queue.push([nx,ny,[...path,[d,nx,ny]]]);
                }
            }
        }
        throw Error('Unreachable by walking: ' + label + ' from ' + ply.x + ',' + ply.y);
    }""", label)
    for direction, x, y in path:
        page.keyboard.down(KEYS[direction])
        try:
            page.wait_for_function("([x,y]) => $gamePlayer.x===x && $gamePlayer.y===y", arg=[x,y], timeout=2500)
        finally:
            page.keyboard.up(KEYS[direction])
        page.wait_for_function("() => !$gamePlayer.isMoving()")
    if page.evaluate("() => $gamePlayer.direction()") != d:
        game.key(KEYS[d])
    assert page.evaluate("""label => {
        const event = $gamePlayer.findInteractiveEventInFront();
        return event && event.event().name === label;
    }""", label), label

def use(game, label, choose=None):
    face(game, label)
    page = game.page
    page.keyboard.down("e")
    try:
        page.wait_for_function("() => $gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isTransferring()", timeout=2500)
    finally:
        page.keyboard.up("e")
    return game.dialogue(choose=choose)

def migrate_and_walk(page, shots, route):
    game = Game(page, shots)
    game.opening()
    page.evaluate("""() => {
        const fast = Window_Message.prototype.updateShowFast;
        Window_Message.prototype.updateShowFast = function () { fast.call(this); this._showFast = true; };
        ConfigManager.alwaysDash = true;
    }""")
    if route in fixtures:
        version, payload, info = fixtures[route]
        page.evaluate("""([version, payload, info]) => {
            if (version === $dataSystem.versionId) throw Error('Not a baseline save');
            StorageManager.save(5, payload);
            const global = DataManager.loadGlobalInfo() || [];
            global[5] = info;
            DataManager.saveGlobalInfo(global);
        }""", [version, payload, info])
        try:
            game.load(5, 2)
        except Exception:
            print(page.evaluate("""() => ({scene: SceneManager._scene?.constructor?.name,
                map: $gameMap.mapId(), x: $gamePlayer.x, y: $gamePlayer.y,
                next: $gamePlayer._newMapId, transfer: $gamePlayer.isTransferring(),
                currentVersion: $dataSystem.versionId, savedVersion: $gameSystem._versionId,
                reason: document.getElementById('ErrorPrinter')?.textContent})"""), flush=True)
            raise
        assert dike.value(game, 11) == route and game.flags(86, 92, 93) == [True, False, False]
        dike.ready_replies(game, route)
        if route == dike.PUBLIC:
            game.interact(dike.DIKE, choose="持勘误附页去接运坡")
            game.check_map(16)
            assert "中转格" in use(game, "堤工余舟")
            print("Real v4.6 public save migrated; reached North Dike worker by keyboard.", flush=True)
            return
        game.interact(dike.DIKE, choose="带三站回条去联络亭")
        game.check_map(17)
        assert "接通" in use(game, "联络亭配线图")
        for label, variable, turns in (
            ("左下弯片", 15, 2), ("下横接片", 16, 1), ("南侧分线片", 17, 3),
            ("右下弯片", 18, 1), ("上侧分线片", 19, 1),
        ):
            face(game, label)
            for n in range(1, turns + 1):
                page.keyboard.down("e")
                try:
                    page.wait_for_function("([id,n]) => $gameVariables.value(id) === n", arg=[variable,n], timeout=2500)
                finally:
                    page.keyboard.up("e")
                page.wait_for_timeout(90)
            print("Reached relay joint", variable, flush=True)
        page.wait_for_function("() => $gameSwitches.value(96) && $gameVariables.value(20) === 3")
        for label, line in (("北站原记", "木栈道断裂"), ("中站原记", "三块床号牌"), ("南站原记", "21:24")):
            assert line in use(game, label), label
        assert "三份原记对上了" in use(game, "医棚维护门")
        game.check_map(18)
        assert "三副担架写成三箱药" in use(game, "医师秦禾", "请三站分别补齐交接记录")
        assert game.flags(93, 96, 97, 98, 99) == [True]*5
        print("Real v4.6 sealed save migrated; keyboard-only relay, all three records and ward ending passed.", flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="v4.6 game or www directory")
    parser.add_argument("candidate", type=Path, help="v4.7 game or www directory")
    args = parser.parse_args()
    browser_test(capture, args.baseline, None)
    assert set(fixtures) == {dike.PUBLIC, dike.SEALED}, fixtures.keys()
    for route in (dike.PUBLIC, dike.SEALED):
        browser_test(lambda page, shots: migrate_and_walk(page, shots, route), args.candidate, None)


if __name__ == "__main__":
    main()
