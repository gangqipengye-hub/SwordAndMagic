"""Exercise both investigation endings in the running game with Edge and Playwright."""

import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


class Game:
    def __init__(self, page, screenshots):
        self.page = page
        self.screenshots = screenshots

    def check_map(self, id_):
        self.page.wait_for_function(
            """id => SceneManager._scene instanceof Scene_Map && !SceneManager.isSceneChanging() &&
                SceneManager._scene._mapLoaded && $dataMap && $gameMap.mapId() === id &&
                ImageManager.isReady() && SceneManager._scene._fadeDuration === 0 &&
                !$gamePlayer.isTransferring()""",
            arg=id_,
        )

    def shot(self, label):
        if self.screenshots:
            self.page.screenshot(path=self.screenshots / (label + ".png"))

    def key(self, name):
        self.page.keyboard.press(name, delay=60)

    def opening(self):
        self.page.wait_for_function(
            """() => window.SceneManager && SceneManager._scene instanceof Scene_Title &&
                SceneManager._scene._commandWindow && SceneManager._scene._commandWindow.isOpen()"""
        )
        self.key("Enter")
        self.check_map(1)
        self.page.wait_for_function("() => SceneManager._scene._messageWindow.pause")
        assert "第三个也活着" in self.page.evaluate("() => $gameMessage.allText()")
        self.shot("01-opening")
        self.dialogue()

    def dialogue(self, *, choose=None, shot=None):
        selections = [choose] if isinstance(choose, str) else list(choose or ())
        seen = []
        for _ in range(30):
            self.page.wait_for_function(
                """() => {
                    const s = SceneManager._scene;
                    const w = s && s._messageWindow;
                    return w && (w.pause || (w._choiceWindow.active && w._choiceWindow.isOpen()) || (
                        !$gameMessage.isBusy() && !$gameMap.isEventRunning() && !$gamePlayer.isTransferring()
                    ));
                }"""
            )
            state = self.page.evaluate(
                """() => {
                    const w = SceneManager._scene._messageWindow;
                    if (w._choiceWindow.active && w._choiceWindow.isOpen()) {
                        return ['choice', $gameMessage.choices().slice(), $gameMessage.allText()];
                    }
                    if (w.pause) return ['text', $gameMessage.allText()];
                    return ['done'];
                }"""
            )
            if state[0] == "done":
                assert not selections, f"Choices never opened: {selections}"
                return "\n".join(seen)
            if state[0] == "choice":
                assert selections, state
                current = selections.pop(0)
                assert current == "cancel" or current in state[1], state
                if state[2]:
                    seen.append(state[2])
                if shot:
                    self.shot(shot)
                if current == "cancel":
                    self.key("Escape")
                else:
                    index = state[1].index(current)
                    for step in range(1, index + 1):
                        self.key("ArrowDown")
                        self.page.wait_for_function(
                            "i => SceneManager._scene._messageWindow._choiceWindow.index() === i", arg=step
                        )
                        self.page.wait_for_timeout(90)
                    selected = self.page.evaluate("() => SceneManager._scene._messageWindow._choiceWindow.index()")
                    assert selected == index, f"Expected choice {index}, selected {selected}"
                    self.key("Enter")
            else:
                seen.append(state[1])
                self.key("Enter")
            self.page.wait_for_timeout(80)
        raise AssertionError("Dialogue did not terminate")

    def position(self, x, y, direction):
        self.page.evaluate(
            "([x, y, d]) => { $gamePlayer.locate(x,y); $gamePlayer.setDirection(d); }", [x, y, direction]
        )

    def interact(self, label, **kwargs):
        self.page.wait_for_function("() => $gamePlayer.canMove() && !$gamePlayer.isMoving()")
        self.page.evaluate(
            """label => {
                const event = $gameMap.events().find(e => e.event().name === label);
                if (!event) throw Error('Missing event ' + label);
                $gamePlayer.locate(event.x, event.y + 1);
                $gamePlayer.setDirection(8);
                if ($gamePlayer.findInteractiveEventInFront() !== event) {
                    throw Error('Interaction was unavailable: ' + label);
                }
            }""",
            label,
        )
        self.page.keyboard.down("e")
        try:
            self.page.wait_for_function(
                "() => $gameMap.isEventRunning() || $gameMessage.isBusy() || $gamePlayer.isTransferring()"
            )
        finally:
            self.page.keyboard.up("e")
        return self.dialogue(**kwargs)

    def flags(self, *ids):
        return self.page.evaluate("ids => ids.map(id => $gameSwitches.value(id))", list(ids))

    def can_cross(self):
        return self.page.evaluate(
            """() => {
                const todo = [[9, 12]], seen = new Set(['9,12']);
                while (todo.length) {
                    const [x,y] = todo.shift();
                    if (y <= 6) return true;
                    for (const d of [2,4,6,8]) {
                        const nx = $gameMap.roundXWithDirection(x,d);
                        const ny = $gameMap.roundYWithDirection(y,d);
                        const key = nx + ',' + ny;
                        if (!seen.has(key) && $gamePlayer.canPass(x,y,d)) {
                            seen.add(key); todo.push([nx,ny]);
                        }
                    }
                }
                return false;
            }"""
        )

    def save(self, slot, legacy=False):
        self.page.evaluate(
            """([slot, legacy]) => {
                $gameSystem.onBeforeSave();
                if (legacy) {
                    $gameMap._events = $gameMap._events.slice(0, 7);
                    $gameSystem._versionId = 54780724;
                }
                if (!DataManager.saveGame(slot)) throw Error('Could not save fixture');
            }""",
            [slot, legacy],
        )

    def load(self, slot, map_):
        self.page.evaluate(
            """slot => {
                if (!DataManager.loadGame(slot)) throw Error('Could not load fixture');
                Scene_Load.prototype.reloadMapIfUpdated.call(null);
                $gameSystem.onAfterLoad();
                SceneManager.goto(Scene_Map);
            }""",
            slot,
        )
        self.check_map(map_)


def play(page, screenshots):
    game = Game(page, screenshots)
    game.opening()
    game.position(12, 8, 8)
    game.key("ArrowUp")
    game.check_map(2)

    game.save(3, legacy=True)
    game.load(3, 2)
    page.wait_for_function(
        "() => $gameMap.events().some(e => e.event().name === '档案员米拉')"
    )
    assert not game.flags(1)[0], "The investigation should be available pre-registration"
    assert "查无第三人" in game.interact("档案员米拉", choose="接下字条", shot="02-commission")
    assert game.flags(71) == [True]
    page.wait_for_function(
        "() => SceneManager._scene._questHudWindow._lastSnapshot.includes('旧引水所')"
    )
    game.interact("旧引水所铁梯")
    game.check_map(11)
    assert not game.can_cross(), "The far bank was reachable before opening the gate"
    assert "表针顶在红刻线" in game.interact("压力表")
    assert "东阀猛地回弹" in game.interact("东阀·进水")
    assert game.flags(72, 73) == [False, False]
    assert "听见气流" in game.interact("旧检修规程")
    game.interact("西阀·泄压")
    assert "黄刻线" in game.interact("压力表")
    game.interact("东阀·进水")
    assert game.flags(72, 73) == [True, True]
    assert game.can_cross(), "The bridge stayed blocked after venting and stopping the intake"
    game.position(9, 9, 8)
    page.keyboard.down("ArrowUp")
    page.wait_for_function("() => $gamePlayer.y <= 6")
    page.keyboard.up("ArrowUp")
    game.shot("03-waterworks")

    assert "柜上的名册还在" in game.interact("守闸员露珂")
    for name in ("齐断的钟绳", "划掉的名册", "回水轮", "划掉的名册"):
        game.interact(name)
    assert game.flags(74, 75, 76) == [True, True, True]
    deduction = game.interact("守闸员露珂", choose="洪水把回水轮顶开了")
    assert "轮子一松手就会回去" in deduction, deduction
    assert game.flags(77) == [False]
    assert "我一直扶着" in game.interact("守闸员露珂", choose="有人一直扳住回水轮", shot="04-evidence")
    assert game.flags(77) == [True]
    game.position(9, 13, 2)
    game.key("ArrowDown")
    game.check_map(2)

    game.save(1)
    game.interact("档案员米拉", choose="cancel")
    assert game.flags(78) == [False]
    before = page.evaluate("() => [$gameParty.gold(), $gameParty.numItems($dataItems[1]), $gameVariables.value(10)]")
    for index, (option, announcement) in enumerate((
        ("公开露珂的实名证词", "公开证词署名：露珂"),
        ("更正记录，先封存署名", "守闸员可自行补录姓名"),
    ), 1):
        if index == 2:
            game.load(1, 2)
        game.interact("档案员米拉", choose=option, shot="05-decision" if index == 1 else None)
        assert game.flags(78) == [True]
        assert page.evaluate("() => $gameVariables.value(11)") == index
        assert announcement in game.interact("更正公告")
        game.save(2)
        game.load(2, 2)
        assert announcement in game.interact("更正公告")
        game.interact("档案员米拉")
        after = page.evaluate("() => [$gameParty.gold(), $gameParty.numItems($dataItems[1]), $gameVariables.value(10)]")
        assert after == [before[0] + 80, before[1] + 1, before[2] + 1], after
        game.interact("旧引水所铁梯")
        game.check_map(11)
        assert game.can_cross()
        follow_up = "修闸工让人捎话" if index == 1 else "第二枚封条"
        assert follow_up in game.interact("守闸员露珂")


def browser_test(run, game, screenshots):
    if screenshots:
        screenshots.mkdir(parents=True, exist_ok=True)
    errors = []
    handler = functools.partial(Handler, directory=str(game.resolve()))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as p:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = p.chromium.launch(channel="msedge", headless=True,
                                        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
            page = browser.new_page(viewport={"width": 816, "height": 624})
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("response", lambda response: errors.append(f"HTTP {response.status} {response.url}")
                    if response.status >= 400 else None)
            page.goto(f"http://127.0.0.1:{server.server_port}/index.html", wait_until="domcontentloaded")
            run(page, screenshots)
            assert not errors, errors
            browser.close()
        finally:
            server.shutdown()


def main():
    here = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser()
    parser.add_argument("game", nargs="?", type=Path, default=here / "game")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    browser_test(play, args.game, args.screenshots)
    print("Playable story passed: prologue, v4.3 save refresh, gate collision, investigation, both endings, rewards and saves.")


if __name__ == "__main__":
    main()
