"""Exercise WASD and arrow aliases in the guild, including focus reset."""
import argparse
from pathlib import Path
from playtest_bell_story import Game, browser_test
from playtest_bell_mainline import trigger_from

CHECK = r"""() => {
    const scene=SceneManager._scene, p=$gamePlayer, map=$gameMap;
    const k=(type,code)=>document.dispatchEvent(new KeyboardEvent(type,{keyCode:code,which:code,bubbles:true}));
    const down=code=>k('keydown',code), up=code=>k('keyup',code);
    const frame=(n=1)=>{for(let i=0;i<n;i++){SceneManager.updateInputData();scene.update();Graphics.frameCount++;}};
    const records=[];
    for(const [a,b,d] of [[37,65,4],[38,87,8],[39,68,6],[40,83,2]]) {
        for(const [first,second] of [[a,b],[b,a]]) for(const released of [first,second]) {
            Input.clear(); down(first); Input.update(); const before=Input.dir4;
            down(second); down(second); Input.update();
            up(released); Input.update(); const after=Input.dir4;
            up(released===first?second:first); Input.update();
            records.push([d,before,after,Input.dir4]);
        }
    }
    let start;
    for(let y=2;y<map.height()-2&&!start;y++) for(let x=2;x<map.width()-5;x++) {
        if([0,1,2,3,4].every(i=>!map.eventsXy(x+i,y).length) &&
           [0,1,2,3].every(i=>p.canPass(x+i,y,6))){start=[x,y];break;}
    }
    if(!start) throw Error('No clear guild corridor');
    function framesPerTile() {
        return Math.ceil((1 - 1e-8) / p.distancePerFrame());
    }
    function measure(mix){
        Input.clear();p.locate(start[0],start[1]);frame();
        down(39);frame();if(mix)down(68);frame();if(mix)up(68);
        const step = framesPerTile();
        frame(step + 6);const x=p.x-start[0];up(39);frame(step);return x;
    }
    const mixed=measure(true), alone=measure(false);
    Input.clear();down(68);down(39);frame();
    window.dispatchEvent(new Event('blur'));frame();const blurred=Input.dir4;
    down(39);frame();const newPress=Input.dir4;up(39);frame();const newRelease=Input.dir4;
    down(16);frame();const shift=Input.isPressed('shift');up(16);frame();const shiftUp=!Input.isPressed('shift');
    return {records,mixed,alone,focus:[blurred,newPress,newRelease],shift,shiftUp};
}"""

def run(path):
    result = {}
    def play(page, _shots):
        game = Game(page, None)
        game.opening()
        trigger_from(game, 12, 8, 8, 'ArrowUp')
        game.check_map(2)
        page.wait_for_function("() => SceneManager._scene.isActive() && $gamePlayer.canMove() && !$gamePlayer.isMoving() && !$gameMap.isEventRunning() && !$gameMessage.isBusy() && !SceneManager.isSceneChanging()")
        result.update(page.evaluate(CHECK))
    browser_test(play, path, None)
    print(path, result, flush=True)
    return result

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('game', type=Path)
    p.add_argument('--baseline', type=Path)
    args = p.parse_args()
    if args.baseline:
        old = run(args.baseline)
        assert len(old['records']) == 16
        assert all(d == first and maintained == last == 0 for d, first, maintained, last in old['records']), old
        assert old['mixed'] == 1 < old['alone'], old
    new = run(args.game)
    assert len(new['records']) == 16
    assert all(d == first == maintained and last == 0 for d, first, maintained, last in new['records']), new
    assert new['mixed'] == new['alone'] > 1, new
    assert new['focus'] == [0, 6, 0] and new['shift'] and new['shiftUp'], new
    print('Passed all 16 ordered chord cases, guild movement, focus reset and Shift.')

