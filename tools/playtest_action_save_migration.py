"""Load a genuine v4.9 bridge save made after reproducing stuck shield facing."""
import argparse
from pathlib import Path
from playtest_bell_story import Game,browser_test
from playtest_bell_mainline import trigger_from


def verify(old, new):
    payload={}
    def baseline(page,_):
        g=Game(page,None)
        g.opening()
        trigger_from(g,12,8,8,"ArrowUp")
        g.check_map(2)
        page.wait_for_function("() => $gamePlayer.canMove() && !$gamePlayer.isMoving() && !$gameMap.isEventRunning() && !$gameMessage.isBusy()")
        initial=page.evaluate("""() => {
            $gamePlayer.setDirection(8);
            document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:76,which:76,bubbles:true}));
            const scene=SceneManager._scene;
            function frame(){SceneManager.updateInputData();scene.update();Graphics.frameCount++;}
            frame();
            if (!$gameMap._arpgGuarding) throw Error('guard did not activate');
            document.dispatchEvent(new KeyboardEvent('keydown',{keyCode:16,which:16,bubbles:true}));
            frame();
            for(const code of [16,76]) document.dispatchEvent(new KeyboardEvent('keyup',{keyCode:code,which:code,bubbles:true}));
            for(let i=0;i<50;i++) frame();
            if (!$gamePlayer.isDirectionFixed()) throw Error('legacy lock did not reproduce');
            $gameParty.gainGold(137);
            return [$gamePlayer.x, $gamePlayer.y, $gameParty.gold()];
        }""")
        g.save(3)
        payload['save'],payload['header']=page.evaluate("() => [StorageManager.load(3), DataManager.loadGlobalInfo()[3]]")
        payload['initial']=initial
    def fixed(page,_):
        g=Game(page,None)
        g.opening()
        page.evaluate("""p => {
            StorageManager.save(3,p.save);
            const headers=DataManager.loadGlobalInfo() || [];
            headers[3]=p.header;
            DataManager.saveGlobalInfo(headers);
        }""",payload)
        g.load(3,2)
        state=page.evaluate("() => [$gamePlayer.x,$gamePlayer.y,$gameParty.gold(),$gamePlayer.isDirectionFixed(),$gameMap._arpgDashFrames,$gamePlayer.moveSpeed()]")
        assert state==payload['initial']+[False,0,4],state
        g.save(4)
        g.load(4,2)
        state=page.evaluate("() => [$gamePlayer.x,$gamePlayer.y,$gameParty.gold(),$gamePlayer.isDirectionFixed()]")
        assert state==payload['initial']+[False],state
        print('Packaged v4.9.2 restored the original v4.9 stuck-guard save, preserved tile/gold, and reloaded a new save.',flush=True)

    browser_test(baseline, old, None)
    browser_test(fixed, new, None)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game', type=Path)
    parser.add_argument('--baseline', type=Path, required=True)
    args = parser.parse_args()
    verify(args.baseline, args.game)
