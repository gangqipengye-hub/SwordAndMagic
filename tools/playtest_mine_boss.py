"""Run the original mine corner and a full giant fight through native game inputs."""

import argparse
import json
from pathlib import Path

MINE_TRIAL = r"""() => {
    const scene = SceneManager._scene, map = $gameMap, p = $gamePlayer;
    if (map.mapId() !== 5) throw Error('Expected the first mine floor');
    const keyCodes = {2:40,4:37,6:39,8:38};
    const key = (code, down) => document.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup',
        {keyCode:code, which:code, bubbles:true}));
    function frame(n=1) {
        for (let j=0;j<n;j++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    const nx = (x,d) => map.roundXWithDirection(x,d);
    const ny = (y,d) => map.roundYWithDirection(y,d);
    const cell = (x,y) => !map.eventsXy(x,y).length;
    const clear = (x,y,d) => p.canPass(x,y,d) && cell(nx(x,d),ny(y,d));
    let corner;
    for (let y=3;y<map.height()-3 && !corner;y++) {
        for (let x=3;x<map.width()-3 && !corner;x++) {
            if (!cell(x,y) || map.events().some(e => e.isArpgEnemy() && Math.hypot(e.x-x,e.y-y)<3)) continue;
            for (const turn of [2,4,6,8]) {
                if (p.isMapPassable(x,y,turn) || !cell(nx(x,turn),ny(y,turn))) continue;
                const side = [2,4,6,8].find(d => d!==turn && d!==10-turn &&
                    clear(x,y,d) && clear(nx(x,d),ny(y,d),turn));
                if (side) { corner=[x,y,side,turn]; break; }
            }
        }
    }
    if (!corner) throw Error('No narrow mine corner found');
    const [x,y,side,turn] = corner;
    const hero = $gameParty.leader();
    Input.clear();
    ConfigManager.alwaysDash=false;
    frame();
    const stepFrames = (() => {
        const step = p.distancePerFrame();
        let remain = 1, frames = 0;
        while (remain > 1e-8 && frames < 120) {
            remain = Math.max(0, remain - step);
            frames++;
        }
        return frames;
    })();
    p.locate(x,y);
    p.setDirection(side);
    const blocked = !p.isMapPassable(x,y,turn);
    key(keyCodes[side],true); key(keyCodes[turn],true); frame();
    const slide=[p.x,p.y,p.direction()];
    frame(stepFrames);
    key(keyCodes[side],false); key(keyCodes[turn],false);
    const exit=[p.x,p.y,p.direction()];
    frame(17);
    Input.clear();
    p.locate(x,y);
    p.setDirection(side);
    key(keyCodes[side],true); key(keyCodes[turn],true); key(16,true); frame();
    const lateralDodge = {direction:map._arpgDashDir, expected:side, active:map._arpgDashFrames>0,
        firstTile:[p.x,p.y], expectedTile:[nx(x,side),ny(y,side)]};
    key(16,false); key(keyCodes[side],false); key(keyCodes[turn],false); frame(40);
    p.locate(x,y);
    p.setDirection(side);
    key(keyCodes[turn],true); key(16,true); frame();
    const blockedDodge = {active:map._arpgDashFrames>0, cooling:map._arpgDashCd>0, same:p.x===x&&p.y===y};
    key(16,false); key(keyCodes[turn],false);
    Input.clear();
    const stairs=map.event(3);
    p.locate(stairs.x,stairs.y+1);
    p.setDirection(8);
    key(keyCodes[8],true);
    for(let i=0;i<26&&!p.isTransferring()&&map.mapId()===5;i++)frame();
    key(keyCodes[8],false);
    return {map:map.mapId(), corner, blocked, slide, exit, hp:hero.hp,
            lateralDodge, blockedDodge, stairsPending:p.isTransferring(), stairsMap:p.newMapId(),
            expectedSlide:[nx(x,side),ny(y,side),turn],
            expectedExit:[nx(nx(x,side),turn),ny(ny(y,side),turn),turn]};
}"""


BOSS_TRIAL = r"""() => {
    const scene = SceneManager._scene, map = $gameMap, p = $gamePlayer;
    const boss = map.event(9), hero = $gameParty.leader();
    if (map.mapId()!==6 || !boss.isArpgEnemy() || boss._arpg.enemyId!==7) throw Error('Expected the original ore golem');
    const state = boss._arpg;
    const keyCodes = {2:40,4:37,6:39,8:38};
    const key = (code,down) => document.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
        {keyCode:code,which:code,bubbles:true}));
    const nx = (x,d) => map.roundXWithDirection(x,d);
    const ny = (y,d) => map.roundYWithDirection(y,d);
    const heading = (dx,dy) => Math.abs(dx)>Math.abs(dy) ? (dx<0?4:6) : (dy<0?8:2);
    const range = () => Math.hypot(boss._realX-p._realX,boss._realY-p._realY);
    const faceBoss = () => heading(boss._realX-p._realX,boss._realY-p._realY);
    const results={map:map.mapId(),enemyId:state.enemyId,initialBossHp:state.hp,guard:null,roll:null,blastDodge:null,
        landing:null, phase2:false, bossShots:0, bossCharges:0, damageEvents:0};
    let tick=0, swingCount=0, activeShotLast=false, activeChargeLast=false, lastHp=hero.hp;
    let landingProbe=null;
    const swings=new Set();
    function frame(n=1) {
        for(let j=0;j<n;j++) {
            if (p.isTransferring()) return;
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
            tick++;
            results.phase2=results.phase2||state.phase2;
            const shot=map._arpgProjectiles.some(q=>!q.fromHero);
            if (shot && !activeShotLast) results.bossShots++;
            activeShotLast=shot;
            const charging=state.chargingTimer>0;
            if(charging&&!activeChargeLast) results.bossCharges++;
            activeChargeLast=charging;
            if(hero.hp<lastHp) results.damageEvents++;
            lastHp=hero.hp;
            for(const slash of map._arpgSlashes||[]) {
                if(swings.has(slash.uid)) continue;
                swings.add(slash.uid);
                swingCount++;
                if(landingProbe && !landingProbe.slash){
                    landingProbe.slash={tick, dir:slash.dir, kind:slash.kind, x:p._realX, y:p._realY,
                        activeDodge:map._arpgDashFrames>0, damage:landingProbe.bossHpBefore-state.hp};
                }
            }
        }
    }
    const tap=(code)=>{key(code,true);frame();key(code,false);frame();};
    const still=(limit=40)=>{for(let j=0;j<limit&&(p.isMoving()||map._arpgDashFrames>0);j++)frame();};
    function safetyHeal() {
        if (hero.hp < hero.mhp/2 && $gameParty.numItems($dataItems[2])>0) tap(72);
    }

    // Match plausible equipment already available at this point. All HP changes and kill switches below go through combat.
    hero.forceChangeEquip(0,$dataWeapons[6]);
    $gameParty.gainItem($dataItems[2],5);
    Input.clear();
    ConfigManager.alwaysDash=false;
    p.locate(9,10);
    p.setDirection(8);
    key(76,true);
    const bound=hero.hp;
    for(let n=0;n<280 && !$gameMessage.isBusy();n++){
        frame();
        if (results.bossShots && (hero.hp<bound || map._arpgProjectiles.some(q=>q.kind==='reflected'))) break;
    }
    results.guard={fixed:p.isDirectionFixed(), guarded:map._arpgGuarding, hpBefore:bound,hpAfter:hero.hp,
        feedback:map._arpgPopups.some(q=>/格挡|弹反/.test(q.text)), projectile:results.bossShots>0};
    key(76,false);frame();
    safetyHeal();
    still();

    // Find a fighting lane relative to the live boss. Its HP and AI timers are never set by the test.
    function chooseLane() {
        for(const turn of [2,8,4,6]) {
            const ex=nx(boss.x,10-turn),ey=ny(boss.y,10-turn);
            if(!map.isValid(ex,ey) || map.eventsXyNt(ex,ey).length) continue;
            for(const roll of [4,6,2,8]) {
                if(roll===turn || roll===10-turn) continue;
                const sx=nx(nx(ex,10-roll),10-roll),sy=ny(ny(ey,10-roll),10-roll);
                const mx=nx(sx,roll),my=ny(sy,roll);
                if(!map.isValid(sx,sy) || map.eventsXyNt(sx,sy).length) continue;
                if(!p.canPass(sx,sy,roll) || !p.canPass(mx,my,roll))continue;
                return {sx,sy,ex,ey,roll,turn};
            }
        }
        return null;
    }
    function awaitLane() {
        for(let n=0;n<180&&!$gameMessage.isBusy();n++){
            if(!boss.isMoving()&&map._arpgInvincible===0&&map._arpgDashCd===0&&
                    (state.moveCd>=12||state.chargingTimer>=14)){
                const lane=chooseLane();
                if(lane)return lane;
            }
            frame();
        }
        throw Error('No fighting lane near the active giant');
    }
    const blastLane=awaitLane();
    p.locate(blastLane.sx,blastLane.sy);
    p.setDirection(blastLane.turn);
    key(76,true);
    frame();
    const blastHp=hero.hp;
    const invBefore=map._arpgInvincible;
    // Pin the existing telegraph to its impact tick to reproduce exact simultaneous keyboard input.
    state.chargingTimer=1;
    key(76,false);key(keyCodes[blastLane.roll],true);key(16,true);
    frame();
    results.blastDodge={damage:blastHp-hero.hp,invBefore,impact:state.chargingTimer===0,
        moved:map._arpgDashFrames>0,direction:map._arpgDashDir,expected:blastLane.roll};
    key(16,false);key(keyCodes[blastLane.roll],false);
    still(); safetyHeal();
    const lane=awaitLane();
    p.locate(lane.sx,lane.sy);
    p.setDirection(lane.turn);
    key(76,true);
    frame();
    const guardBeforeRoll=map._arpgGuarding&&p.isDirectionFixed();
    const guardDirection=p.direction();
    const beforeTick=tick;
    key(keyCodes[lane.roll],true);key(16,true);
    frame();
    results.roll={guardBeforeRoll,guardDirection,direction:map._arpgDashDir,expected:lane.roll,
        active:map._arpgDashFrames>0, released:!p.isDirectionFixed()};
    key(76,false);key(16,false);key(keyCodes[lane.roll],false);
    landingProbe={expectedDirection:lane.turn,expectedX:lane.ex,expectedY:lane.ey,bossHpBefore:state.hp,
        requestTick:beforeTick+2,slash:null};
    key(keyCodes[lane.turn],true);key(74,true);
    frame();
    key(keyCodes[lane.turn],false);key(74,false);
    still();
    frame(8);
    results.landing=landingProbe;
    results.landing.endTile=[p.x,p.y];
    landingProbe=null;

    // Real defeat inputs with the giant and escort still active. Approach via each legal step; face and slash at attack range.
    function routeStep() {
        const queue=[[p.x,p.y,0]], seen=new Set([p.x+':'+p.y]);
        for(let i=0;i<queue.length;i++){
            const [x,y,first]=queue[i];
            if(first&&Math.hypot(x-boss.x,y-boss.y)<=1.1)return first;
            if(i>200)break;
            for(const d of [2,4,6,8]){
                const tx=nx(x,d),ty=ny(y,d),id=tx+':'+ty;
                if(!seen.has(id)&&p.canPass(x,y,d)){
                    queue.push([tx,ty,first||d]);seen.add(id);
                }
            }
        }
        return 0;
    }
    for(let i=0;i<800&&!$gameSwitches.value(11)&&!p.isTransferring();i++) {
        if ($gameMessage.isBusy()) {
            // The active escort can die to a swing. Acknowledge its normal level-up dialogue.
            if (!/升到|学会/.test($gameMessage.allText())) break;
            for (let j=0;j<180&&$gameMessage.isBusy();j++) {
                if (scene._messageWindow.pause) tap(13);
                else frame();
            }
            continue;
        }
        safetyHeal();
        if(range()<=1.5) {
            p.setDirection(faceBoss());
            if(map._arpgSwordCd<=1)tap(74);
            else frame(3);
        } else if(!p.isMoving()) {
            const direction=routeStep();
            if(direction)tap(keyCodes[direction]);
            else frame(4);
        } else frame(4);
    }
    Input.clear();
    results.victory={triggered:$gameSwitches.value(11),bossHp:state.hp,
        core:$gameParty.numItems($dataItems[9]), text:$gameMessage.allText().includes('古代王室核心'),
        health:hero.hp, usedMoves:swingCount, ticks:tick,
        interruptedBy:$gameSwitches.value(11)?null:$gameMessage.allText()};
    return results;
}"""


SHIELD_TRIAL = r"""() => {
    const scene = SceneManager._scene, map = $gameMap, hero = $gameParty.leader(), p = $gamePlayer;
    const boss = map.event(9);
    if (map.mapId() !== 6 || !boss.isArpgEnemy() || boss._arpg.enemyId !== 7) {
        throw Error('Expected the live golem for the shield timing check');
    }
    function frame(n=1) {
        for (let i=0;i<n;i++) {
            SceneManager.updateInputData();
            scene.update();
            Graphics.frameCount++;
        }
    }
    const shield = (held) => document.dispatchEvent(new KeyboardEvent(held ? 'keydown': 'keyup',
        {keyCode:76, which:76, bubbles:true}));
    const results = {};
    for (const alreadyHeld of [false,true]) {
        Input.clear();
        for (let i=0;i<90&&(map._arpgInvincible>0||map._arpgHitstop>0);i++) frame();
        // Same open row for both timings; let the real giant cast and let the engine resolve it.
        boss.locate(7,7);
        p.locate(10,7);
        p.setDirection(4);
        map._arpgProjectiles.length=0;
        boss._arpg.chargeCd=1000;
        boss._arpg.chargingTimer=0;
        boss._arpg.shotCd=1;
        boss._arpg.moveCd=99;
        if (alreadyHeld) { shield(true); frame(); }
        let orb;
        const entersHitRange = () => orb &&
            Math.hypot(p._realX-orb.x-orb.vx,p._realY-orb.y-orb.vy)<0.72;
        for (let i=0;i<70;i++) {
            orb=map._arpgProjectiles.find(q=>!q.fromHero);
            if (entersHitRange()) break;
            frame();
        }
        if (!entersHitRange()) throw Error('The live giant did not cast into the timing lane');
        const hp=hero.hp;
        const guardBefore=map._arpgGuardFrames;
        const invBefore=map._arpgInvincible;
        if (!alreadyHeld) shield(true);
        frame();
        results[alreadyHeld ? 'held' : 'impact'] = {
            damage:hp-hero.hp, kind:orb.kind, guardBefore, invBefore, guardAfter:map._arpgGuardFrames,
            facing:p.direction(), shielded:p.isDirectionFixed()
        };
        shield(false);
    }
    Input.clear();
    return results;
}"""


def assert_mine(result, fixed=True):
    assert result["map"] == 5 and result["blocked"], result
    assert result["slide"] == result["expectedSlide"], result
    assert result["exit"] == result["expectedExit"], result
    assert result["hp"] > 0, result
    assert result["stairsPending"] and result["stairsMap"] == 6, result
    assert result["blockedDodge"] == {"active": False, "cooling": False, "same": True}, result
    side = result["lateralDodge"]
    if fixed:
        assert side["active"] and side["direction"] == side["expected"], result
        assert side["firstTile"] == side["expectedTile"], result
    else:
        assert not side["active"], result


def assert_boss(result, fixed=True):
    assert result["map"] == 6 and result["enemyId"] == 7, result
    assert result["initialBossHp"] == 2200, result
    assert all(result["guard"][k] for k in ("fixed", "guarded", "feedback", "projectile")), result
    blast = result["blastDodge"]
    assert blast["invBefore"] == 0 and blast["impact"], result
    if fixed:
        assert blast["damage"] == 0 and blast["moved"], result
        assert blast["direction"] == blast["expected"], result
    else:
        assert blast["damage"] > 0, result
    roll = result["roll"]
    assert roll["guardBeforeRoll"] and roll["released"] and roll["active"], result
    assert roll["direction"] == roll["expected"] != roll["guardDirection"], result
    landing = result["landing"]
    slash = landing["slash"]
    assert slash is not None and not slash["activeDodge"], result
    assert (slash["x"], slash["y"]) == (landing["expectedX"], landing["expectedY"]), result
    assert slash["dir"] == landing["expectedDirection"] and slash["damage"] > 0, result
    victory = result["victory"]
    assert result["phase2"] and victory["triggered"], result
    assert victory["bossHp"] == 0 and victory["core"] > 0 and victory["text"], result
    assert victory["health"] > 0 and victory["usedMoves"] > 1, result


def assert_shield(result, fixed=True):
    impact, held = result["impact"], result["held"]
    assert impact["guardBefore"] == impact["invBefore"] == held["invBefore"] == 0, result
    assert impact["guardAfter"] == 1 and impact["facing"] == 4 and impact["shielded"], result
    assert held["guardBefore"] > 12 and held["kind"] == "enemyOrb", result
    assert 0 < held["damage"], result
    if fixed:
        assert impact["kind"] == "reflected" and impact["damage"] == 0, result
    else:
        assert impact["kind"] == "enemyOrb" and impact["damage"] > held["damage"], result


def measure(directory, fixed):
    from playtest_bell_story import Game, browser_test

    def play(page, screenshots):
        game = Game(page, screenshots)
        game.opening()
        page.evaluate("""() => {
            $gameSwitches.setValue(1, true);
            $gamePlayer.reserveTransfer(5, 9, 18, 8, 0);
        }""")
        game.check_map(5)
        game.dialogue()
        mine = page.evaluate(MINE_TRIAL)
        print(json.dumps(mine, ensure_ascii=False), flush=True)
        assert_mine(mine, fixed)
        game.check_map(6)
        game.dialogue()
        boss = page.evaluate(BOSS_TRIAL)
        print(json.dumps(boss, ensure_ascii=False), flush=True)
        assert_boss(boss, fixed)

    browser_test(play, directory, None)

    def shield_play(page, screenshots):
        game = Game(page, screenshots)
        game.opening()
        page.evaluate("""() => $gamePlayer.reserveTransfer(6, 9, 15, 8, 0)""")
        game.check_map(6)
        game.dialogue()
        shield = page.evaluate(SHIELD_TRIAL)
        print(json.dumps(shield, ensure_ascii=False), flush=True)
        assert_shield(shield, fixed)

    browser_test(shield_play, directory, None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", type=Path)
    parser.add_argument("--baseline", type=Path, help="unmodified v4.9.8 project or www directory")
    args = parser.parse_args()
    if args.baseline:
        measure(args.baseline, fixed=False)
    measure(args.game, fixed=True)
    print("Passed mine corner, real stair transfer, golem guard, dodge, landing damage and victory checks.")


if __name__ == "__main__":
    main()
