"""Play both Chapter Seven routes in MV using saves earned in Chapter Six."""

import argparse
from pathlib import Path
from unittest.mock import patch

import build_watch_chapter as watch
import playtest_bridge_chapter as bridge
from playtest_bell_mainline import trigger_from
from playtest_bell_story import Game, browser_test
from playtest_north_dike import value


def capture(baseline, chapter_five):
    saves = {}

    class Capture(Game):
        def save(self, slot, legacy=False):
            super().save(slot, legacy)
            if slot == 4:
                route, contents, info = self.page.evaluate("""() => [
                    $gameVariables.value(11), StorageManager.load(4), DataManager.loadGlobalInfo()[4]
                ]""")
                saves[route] = (contents, info)

    with patch.object(bridge, "Game", Capture):
        for route in (watch.PUBLIC, watch.SEALED):
            browser_test(lambda page, shots: bridge.play(page, shots, route, chapter_five), baseline, None)
    assert set(saves) == {watch.PUBLIC, watch.SEALED}
    return saves


def replay(page, shots, route, files):
    game = Game(page, shots)
    game.opening()
    page.evaluate("""([contents, info]) => {
        const fast = Window_Message.prototype.updateShowFast;
        Window_Message.prototype.updateShowFast = function () { fast.call(this); this._showFast = true; };
        StorageManager.save(4, contents);
        const globalInfo = DataManager.loadGlobalInfo() || [];
        globalInfo[4] = info;
        DataManager.saveGlobalInfo(globalInfo);
    }""", files)
    game.load(4, 2)
    assert value(game, watch.DECISION) == route
    assert game.flags(watch.BRIDGE_CLOSED, watch.STARTED, watch.FINISHED) == [True, False, False]
    if route == watch.PUBLIC:
        game.interact(bridge.DOCKET, choose=[watch.GUILD_ENTRY, watch.PUBLIC_ENTRY])
        game.check_map(watch.PUMP)
        assert "先" in game.interact("雨夜放行柄")
        game.interact("低棚岔闸", choose="低棚三格")
        assert "低棚过线" in game.interact("双刻水尺")
        game.interact("进水总闸", choose="四格·稳轮")
        game.save(5)
        game.load(5, watch.PUMP)
        assert "低棚水过了警线" in game.interact("雨夜放行柄")
        game.interact("低棚岔闸", choose="低棚二格")
        assert "均在线内" in game.interact("双刻水尺")
        game.interact("雨夜放行柄", choose="继续验尺")
        assert game.flags(watch.FINISHED) == [False]
        assert "双刻放行单" in game.interact("雨夜放行柄", choose=watch.END_PUBLIC)
        location, receipt = watch.PUMP, "双刻放行单"
    else:
        game.interact(bridge.DOCKET, choose=[watch.GUILD_ENTRY, watch.SEALED_ENTRY])
        game.check_map(watch.STATIONS)
        assert "灯不能点" in game.interact("南站接车灯")
        game.interact("交岗告示")
        game.interact("西端滴漏")
        game.interact("西端值守露珂", choose="抄 21:34 准行")
        assert value(game, watch.DELIVERY) == 0
        game.interact("西端值守露珂", choose="抄 21:41 离桥")
        game.save(5)
        game.load(5, watch.STATIONS)
        assert value(game, watch.DELIVERY) == 1
        game.interact("中站挂钩")
        game.interact("中站验牌桌", choose="挂三号")
        assert value(game, watch.DELIVERY) == 1
        game.interact("中站验牌桌", choose="挂二号")
        assert "递牌回执" in game.interact("南站接车灯", choose=watch.END_SEALED)
        assert "封套还是封的" in game.interact("西端值守露珂")
        location, receipt = watch.STATIONS, "递牌回执"
    assert game.flags(watch.FINISHED) == [True]
    game.save(6)
    game.load(6, location)
    trigger_from(game, 9, 13, 2, "ArrowDown")
    game.check_map(2)
    assert receipt in game.interact(bridge.DOCKET, choose=watch.GUILD_ENTRY)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path, required=True, help="v4.9.7 game or www directory")
    parser.add_argument("--chapter-five", type=Path, required=True, help="v4.8 game or www directory")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    saves = capture(args.baseline, bridge.chapter_five_saves(args.chapter_five))
    for route, files in saves.items():
        shots = args.screenshots / str(route) if args.screenshots else None
        browser_test(lambda page, images: replay(page, images, route, files), args.game, shots)
        print(f"Chapter Seven route {route} passed with a real Chapter Six save.")


if __name__ == "__main__":
    main()
