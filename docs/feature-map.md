# Feature map

Use this file to turn a player report into a file, a way to reach the behavior, an input, and a result that counts as checked. Every path below comes from a file in this repository. Coordinates are map tiles. RPG Maker direction numbers used by these scripts are the same ones `dirVec` in `game/js/plugins/ZeldaActionRPG.js` uses: 2 down, 4 left, 6 right, 8 up.

## What a fresh clone can run

This repository contains the six plugins under `game/js/plugins/`, the chapter build scripts in `tools/`, and the playtests. `.gitignore` keeps the rest of `game/` out of git. A clone has no `game/index.html`, no `game/data/`, and no `game/js/plugins.js`.

`game/js/plugins.js` is the manifest RPG Maker MV reads. The chapter build scripts can turn `DikeFieldwork`, `NightLedger`, and `NightBridge` on in a local project's manifest (`enable_plugin` in `tools/build_north_dike.py`). They do not add `ZeldaActionRPG`. The combat plugin runs when that local manifest already lists it. README says to overlay `game/js/plugins/` onto a legal, editable v4.8 project.

These commands do not need that project:

```text
python3 tools/test_river_replies.py
python3 tools/verify_mv_release.py --self-test
python3 tools/check_core_plugin_overlap.py --self-test
python3 tools/check_pr_verification.py --self-test
python3 tools/check_core_plugin_overlap.py
```

The last command needs a GitHub token (`GITHUB_TOKEN`, `GH_TOKEN`, or `gh auth token`) and lists open pull requests. Run it before editing `game/js/plugins/ZeldaActionRPG.js`.

Every `playtest_*.py` script boots a local `game/` or `www/` directory in Microsoft Edge through Playwright (`browser_test` in `tools/playtest_bell_story.py`, channel `msedge`). None of that can start from this clone. The failure to record is the traceback from the command, not a guessed play session.

`python3 tools/test_river_replies.py` checks the generated event commands for 三站回音. It does not walk a map.

## Shared fresh-start path in the playtests

`Game.opening` in `tools/playtest_bell_story.py` waits until `Scene_Title` has an open command window, presses Enter once, then waits for map 1 and for the message text to contain `第三个也活着`. That sentence is written by `build()` in `tools/build_bell_story.py` into the existing event `开场序章` on `Map001.json`. The title-screen script and the transfer that lands the new game on map 1 are not in this repository. A local project that has not had `python tools/build_bell_story.py` applied still has its previous prologue, and this assertion fails.

From map 1 the same playtests call `trigger_from(game, 12, 8, 8, "ArrowUp")` (`tools/playtest_bell_mainline.py`) and then expect map 2. That function places the player on tile (12, 8), facing up, holds ArrowUp, and waits until the map id changes, a transfer starts, or a message opens. The transfer event on that tile is not defined in this repository. Map 2 is the guild file `Map002.json`, which the build scripts edit and do not rename.

Action-button events (the script default `trigger` 0) are started in playtests by standing on the tile south of the event, facing up, and holding `e`. `Game_Player.prototype.findInteractiveEventInFront` accepts an event on the player's tile or the tile in front when its trigger list is `[0]` and it is not an enemy, breakable, torch, cracked wall, spike, or windmill. Player-touch exits in the build scripts set `trigger` 1. The playtests leave those by holding ArrowDown from (9, 13). They do not press E.

Map pages are appended in the order written. Playtests wait on `$gameMap` event `_pageIndex`, which is the page RPG Maker selected.

## Walking speed

Player report: walking feels fast, slow, or like it slides.

Code: `game/js/plugins/ZeldaActionRPG.js`, `Game_Player.prototype.realMoveSpeed` and `Game_Player.prototype.isDashButtonPressed`.

On this branch the plugin does not store a walk-speed constant. `realMoveSpeed` returns 6 while `$gameMap._arpgDashFrames > 0`, returns 3.2 while `$gameMap._arpgGuarding` is set, and otherwise calls the engine method. `isDashButtonPressed` returns `ConfigManager.alwaysDash` and ignores Shift, so holding Shift does not add the engine dash pace and does not clear Always Dash. `restoreLegacyMovement` sets the player's move speed from 6 back to 4 only when an old save still has dash frames and that speed. The number stored on the player by the local project is not in git.

Reach: opening path above, into map 2. `measure` in `tools/playtest_action_feel.py` then searches the guild for an empty L-shaped lane. It does not use a fixed coordinate. There is no separate walk test on the generated chapter maps.

Input: keyCode 39 (right arrow) held for one frame, then released. WASD is mapped in this file: W 87 up, A 65 left, S 83 down, D 68 right. `directionKeyPeer` pairs those with key codes 37, 38, 39, and 40. Arrow mapping beyond that peer table lives in the engine, which is not in this repository. Playtests send both arrow keys and WASD.

Evidence: `python3 tools/playtest_action_feel.py path-to-game-or-www`. The script prints `walkFrames` and asserts `stop == [1, 0]`: one tile to the right, then idle. It does not assert a frame count, so a pace change that still finishes on that tile stays inside the assertion. The printed `walkFrames` value is the pace evidence. The same run asserts `shiftRuns` is false and `shiftSlowsAlwaysDash` is false.

This clone cannot run that playtest.

## Turning, starting, and stopping

Player report: the character keeps walking after the key is released, ignores a turn, cuts a corner, or fails to slide along a wall.

Code: `game/js/plugins/ZeldaActionRPG.js`.

- `Input._onKeyDown` / `Input._onKeyUp` keep `heldDirections`. The last direction pushed is the one `Game_Player.prototype.getInputDirection` returns. Two physical keys for the same direction count as one hold (`directionKeyPeer`).
- `Game_Player.prototype.moveByInput` starts a step with `executeMove(walkAlongWall(...))` only when the player is not already moving and not inside dash frames. Releasing the key during a step does not cancel that step. A new press while moving or dashing stores `$gameTemp._arpgTurnDirection` and leaves the current step or dash direction alone. The same direction again clears the queued turn.
- When the step ends, the next direction is the fresh press, or the queued turn when no mouse destination is set, or the direction still held.
- `walkAlongWall` changes the step only when at least two directions are held, the primary tile is not passable, and the blockage is the tile rather than a normal-priority event. It then picks another held direction that `canPass`, skipping the opposite of the primary direction.
- `Input.clear` drops the held keys and the queued turn. The playtest fires `window` `blur` to hit that path.
- A mouse destination (`Game_Temp.prototype.setDestination`) clears a queued dash when the click is a new tile. While a destination is valid, `moveByInput` drops a queued walking turn.

Reach: same guild lane as walking speed, found by `playtest_action_feel.py`. Corner and chord cases also have `tools/playtest_corner_walk.py`, `tools/playtest_movement_chords.py`, `tools/playtest_direction_aliases.py`, and `tools/playtest_dodge_transitions.py`. Each takes a local project path. `--baseline` is optional and points at an older build for a comparison; that older build is not in git.

Input: tap right (keyCode 39), then tap down (keyCode 40) near the end of the step. WASD equivalents in the same script are 68 and 83. Chord tests hold two directions; read the script before choosing the keys, because each file sends its own sequence.

Evidence: `python3 tools/playtest_action_feel.py path-to-game-or-www` asserts `stop == [1, 0]` and `corner == [1, 1]`. It also asserts the blur case finishes the current step and drops the queued turn: `walkAfterBlur == [1, 0]`. A failure prints the result dict before the assertion. Passing that command is evidence for single-step stop and a buffered corner on the guild lane. It is not evidence for a chapter map.

This clone cannot run those playtests.

## Dodge and roll

Player report: roll distance, roll direction, a roll into a wall, a roll that will not chain, or a queued roll that never comes out.

Code: `game/js/plugins/ZeldaActionRPG.js`.

- Shift is the dodge button. `isDodgeHeld` is true when `heldShiftKeys` is non-empty or `Input.isPressed('shift')`. Left and right Shift are tracked by `event.location`. The playtest sends keyCode 16.
- `Game_Player.prototype.updateHeroDefenseInput` queues `$gameTemp._arpgQueuedDash` when a new Shift press arrives and `$gameMap._arpgDashCd` is at most `DASH_BUFFER_FRAMES` (6). When the cooldown is 0 and no dash is active, it calls `performHeroDash(walkAlongWall(player, direction))`.
- `Game_Map.prototype.performHeroDash` returns immediately when cooldown or dash frames are already set, or when `canPass` fails for the first tile. A wall press therefore leaves `_arpgDashCd` at 0. A started dash sets cooldown 34, `_arpgDashFrames` 1, `_arpgDashSteps` to `DASH_TILES` (2), and invincibility to 14, or 13 when hitstop is already active. `realMoveSpeed` is 6 for the duration. `advanceHeroDash` moves one passable tile per call when the player is not already mid-step.
- `Game_Map.prototype.update` still calls `updateHeroDefenseInput` before it returns early for hitstop, so a Shift press is sampled during hitstop.
- Releasing the shield is part of starting the dash: `performHeroDash` calls `releaseHeroGuard`.
- A new map click clears a queued dash (`Game_Temp.prototype.setDestination`).

Reach: the guild lane from `playtest_action_feel.py`. Further sequences are in `tools/playtest_dodge_buffer.py` and `tools/playtest_dodge_transitions.py`. The mine-floor roll in `tools/playtest_mine_boss.py` uses `reserveTransfer` to map 5 and then map 6. Those map files are not in this repository.

Input: keyCode 16, with a direction held or queued. The feel playtest's directional roll holds L (76) and right (39), taps Shift, and expects `_arpgDashDir === 6` and a travel of at least 2 tiles on x with y unchanged. A same-frame Shift plus D (68) expects `sameFrameDash == [2, 0]`.

Evidence: `python3 tools/playtest_action_feel.py path-to-game-or-www` asserts `dodge == 6`, `lockedAfterDodge` is false, `travel[0] >= 2`, `wallPassed` is false, and `wallCooldown == 0`. The closing line on success is `Passed single-step stop, buffered corner, directional dodge, wall collision, guard release, sprint settings and focus-loss cleanup.`

This clone cannot run that playtest.

## Sword attack and hit feedback

Player report: the swing misses, faces the wrong way, lacks hitstop, lacks shake, or the enemy does not recoil.

Code: `game/js/plugins/ZeldaActionRPG.js`.

- Attack keys: J is mapped to `arpgAttack` (keyCode 74). Space, Enter, and Z are the engine `ok` button; that mapping is not in this file. `Game_Player.prototype.triggerButtonAction` queues a sword on `ok` when no interactive event is in front. `Scene_Map.prototype.updateScene` also queues `ok` during dash frames when nothing interactive is in front. The combat playtest sends keyCode 74 and keyCode 32.
- A press calls `queueHeroSword`. `updateHeroSword` waits out dash frames and hitstop, faces `$gameTemp._arpgTurnDirection` for a slash, then calls `performHeroSwordAttack`. Holding the button for 26 charge frames and releasing queues a spin (`performHeroSpinAttack`). At frame 26 the code plays SE `Flash1`.
- `performHeroSwordAttack` sets `_arpgSwordCd` from the plugin parameter `SwordCooldown`, default 16. The slash hits an enemy when the distance is at most 1.55 and the facing dot is at least -0.15, or when the distance is at most 0.85. On a hit it calls `damageArpgEnemy`, `knockbackArpgEnemy`, and sets feedback: `_arpgHitstop` 2, or 3 when the element rate is above 1.05 or the enemy is a boss; `_arpgShakeFrames` 6 and `_arpgShakeMag` 2, or 3 for that heavier hit. A spin that hits something sets hitstop 4, shake frames 8, magnitude 4.
- Hitstop: `Game_Map.prototype.update` decrements `_arpgHitstop` and returns before `_Game_Map_update` and `updateArpgCombat`, so the map does not advance those frames. Shake frames and lunge frames still tick at the top of `update`. `updateHeroSword` will not release a queued swing while hitstop is above 0.
- Shake for a swing is `Spriteset_Map.prototype.updatePosition` offsetting the spriteset by `_arpgShakeMag` while `_arpgShakeFrames` is above 0. `$gameScreen.startShake` in this file is the boss blast (power 6, speed 6, duration 20) and the victory messages (durations 30 and 36). A sword-shake report points at `_arpgShakeFrames`, not at `startShake`.
- Recoil of an enemy is `knockbackArpgEnemy`: one tile along the larger of dx and dy, and only when the enemy can pass, is not a boss, is not a dummy, and is not already moving. Recoil of the player when damaged is the `moveStraight` at the end of `applyHeroDamage`, one tile away from `sourceEv`, and only when the player is not already moving. The swing's own forward motion is a sprite offset in `Sprite_Character.prototype.update` for `_arpgLungeFrames` (8), using `dirVec`. It does not change the player's map tile.
- At full HP the slash also pushes a beam projectile. `playtest_combat_landing.py` sets HP to max minus 1 before it measures swings, so the beam stays out of that result.

Reach from a fresh start: there is no walked path in this repository from the title to a sword target.

The combat playtest does not walk. `tools/playtest_combat_landing.py` calls `$gamePlayer.reserveTransfer(4, 3, 10, 6, 0)` and requires map 4, with events 5 and 6 already `isArpgEnemy()`. Map 4 is not built by any script in this repository.

The only enemies the build scripts place are on map 12, `王都水门·公验厅`, from `public_hall` in `tools/build_bell_mainline.py`: `守档剑卫` at (6, 5) with note `<arpgEnemy:13><arpgKillSwitch:81>`, and `守档巡灯` at (12, 5) with `<arpgEnemy:14><arpgKillSwitch:82>`. Their visible page waits on switch 80 (`HEARING_STARTED`), which `正门公验台` at (9, 10) sets. `setupArpgData` reads `arpgEnemy` and then returns with no `_arpg` state when `$dataEnemies[id]` is missing. The enemy database is not in git. Reaching map 12 also requires the chapter 2 entrance below, on a project where `python tools/build_bell_mainline.py` has been applied.

Input: J (74) or Space (32) when the tile in front is not an action-button event. Hold J for at least 26 frames for the spin.

Evidence: `python3 tools/playtest_combat_landing.py path-to-game-or-www` asserts slash timing, facing, and that the forest enemy's recorded HP dropped (`hurt > 0`). It does not read `_arpgHitstop`, `_arpgShakeFrames`, or the knockback tile. A change that only alters hitstop, shake, or recoil can pass that command. Success ends with `Passed sword timing, roll landing, actual enemy damage, and charge regressions.` There is no command in this repository whose assertion is the hitstop, shake, or recoil value. Checking those means reading the fields in a playtest session after a hit: `_arpgHitstop`, `_arpgShakeFrames`, `_arpgShakeMag`, and whether `knockbackArpgEnemy` moved the event. That session cannot be run from this clone.

## Shield

Player report: the shield will not rise, will not drop, slows the walk, faces the wrong way, or fails to parry.

Code: `game/js/plugins/ZeldaActionRPG.js`. Hold L, mapped to `arpgGuard` (keyCode 76).

- `Scene_Map.prototype.updateScene` calls `raiseHeroGuard` when L is held, dash frames are 0, and the player can move. `raiseHeroGuard` stores the previous direction-fix flag, sets `_arpgGuarding`, fixes facing, and plays SE `Equip1`. Releasing L, or starting a dash, calls `releaseHeroGuard`, which restores the saved direction fix.
- While guarding, `realMoveSpeed` returns 3.2.
- `updateHeroDefenseInput` can also raise the guard. If the player is idle and a direction is held, it turns with `walkAlongWall` before the guard rises.
- Parry and block use `isHeroBlockingSource`: the source is in front when the facing dot is at least -0.2, and a source closer than 0.1 tiles counts as blocked. For the first 12 `_arpgGuardFrames`, a melee hit or a projectile takes the parry branch (`hurtHeroByEnemy`, `tryReflectOrBlockProjectile`). After that, damage is scaled by `1 - blockRate`. `getEquippedShieldInfo` uses 0.45 with no armor in equipment type 2, 0.75 when that armor has no `<shieldBlock:N>` note, and `N / 100` when the note is present. `<mirrorShield>` reflects projectiles after the parry window as well.
- Guard frames increment in `updateScene` while L is held. They reset when the guard drops.

Reach: any map where the player can move and the plugin is loaded. The feel playtest uses the guild lane. It holds L, then right, then Shift, and checks that facing is not stuck after the roll (`lockedAfterDodge` false, `faceAfterDodge == 6`). There is no playtest whose assertion is a parry popup or a blocked damage number.

Input: hold L. Tap Shift to drop the shield into a roll. Face the attacker; the cone is the dot test above.

Evidence: the guard-release assertions inside `python3 tools/playtest_action_feel.py path-to-game-or-www`. A parry report is checked by reading `_arpgGuarding`, `_arpgGuardFrames`, and the popup text `精准弹反!` or `精准盾反!` after a hit in the first 12 guard frames. No committed playtest asserts those strings. This clone cannot run the feel playtest.

## Chapter entrances

The maps are created or patched when the matching `tools/build_*.py` script is run against a local project that already has `game/data/Map001.json`, `Map002.json`, and `Map008.json`. Until then the entrances do not exist in the playable game. The script sources are the entrances that exist in this repository.

Variable 11 (`DECISION` in `tools/build_bell_story.py`) is 1 for the public route and 2 for the sealed route. Both of Mira's closing choices set it, and `playtest_bell_story.py` expects switch 78 afterward. Switch names below are the labels the build scripts reserve.

### That night without a bell — 那晚没有钟声

File: `tools/build_bell_story.py`. Plugin: none added. Playtest: `python3 tools/playtest_bell_story.py path-to-game-or-www`.

From map 2, event `档案员米拉` at (6, 10). The first page offers `接下字条`, which sets switch 71. Event `旧引水所铁梯` at (3, 11) shows only the locked-ladder text until switch 71 is on. The next page transfers to map 11 `灰橡镇·旧引水所` at (9, 12), direction 8.

Map 11 event `返回公会` at (9, 14), trigger 1, transfers to map 2 at (4, 11), direction 6.

Evidence in the playtest: after `接下字条`, interact with the ladder and `check_map(11)`. The success line is `Playable story passed: prologue, v4.3 save refresh, gate collision, investigation, both endings, rewards and saves.`

### Capital receipt — 王都回执

File: `tools/build_bell_mainline.py`. Playtest: `python3 tools/playtest_bell_mainline.py path-to-game-or-www`.

This script does not add a new guild door. `road_entrance` inserts commands into the existing event `进入王都遗迹` on map 7 (`Map007.json`). The inserted block:

- When switch 78 is on and variable 11 is 1: the text `档案台传来钟讯，公验见证人已经入席。`, then transfer to map 12 `王都水门·公验厅` at (9, 12), direction 8.
- When switch 78 is on and variable 11 is 2: the text `署名封套内的检修图，指向水门底下的支渠。`, then transfer to map 13 `王都水门·检修支渠` at (9, 12), direction 8.
- When switch 79 (`ROUTE_DONE`) is on and variable 11 is 2: transfer to map 8 at (21, 11), direction 4.
- When switch 79 is on and variable 11 is 1, the inserted conditionals do not transfer. The event continues with whatever commands already followed the insertion point. Those commands are not in this repository.
- When switch 78 is off, the inserted conditional does not transfer. The playtest `arrive_at_ruins(game, 8)` expects the walk to finish on map 8 with no new message. The commands that perform that original transfer are not in this repository. Before that walk, `playtest_bell_mainline.py` turns on switches 1, 2, 3, 4, 5, 6, 7, 10, 11, and 71 through 77. Switch 78 stays off.

`guild_scenes` inserts briefing lines into the existing event `公会会长` on map 2. The choice the playtest selects, `暂不存档直接出发`, is not created by this script. The playtest then walks map 2 from (9, 13) facing down onto map 1, map 1 from (1, 15) facing left onto map 7, and map 7 from (3, 6) facing up into `进入王都遗迹`. Those three transfer events are not in this repository. The coordinates are only the playtest's.

Map 12 and map 13 each have `返回落日风车古道` at (9, 14), trigger 1, to map 7 at (3, 7), direction 2.

Evidence: the playtest expects map 12 on the public verdict and map 13 on the sealed verdict, then the line `Both verdicts passed the chapter entrance, distinct gameplay, finale, receipt and save checks.`

### Three-station replies — 三站回音

Files: `tools/build_river_replies.py`, `tools/test_river_replies.py`. No new map.

`extend` rewrites the completed pages of guild event `落闸案案卷` (created by the chapter 3 script at (5, 10) on map 2). After switch 86 is on, the page for the current value of variable 11 offers `处理新到的回执`. Choosing it runs the question sequence and stores progress in variable 14. It does not transfer. The public route has 2 prompts and the sealed route has 3 (`PROMPTS`).

Evidence without a game: `python3 tools/test_river_replies.py`. A passing run prints `OK` and a test count. The browser path is the start of `tools/playtest_north_dike.py`, which talks to `落闸案案卷` before it enters chapter 4. This clone can run the unit test and cannot run the playtest.

### Chapter 3 — 落闸人

File: `tools/build_sluice_chapter.py`. Archive lights: `game/js/plugins/ArchiveSearchlights.js`, note `<ArchiveScans>` on the archive map. Playtest: `python3 tools/playtest_sluice_chapter.py path-to-game-or-www`.

Guild event `落闸案案卷` at (5, 10) on map 2. The departure pages also require switch 53 (`FINAL_BOSS`) and switch 78.

- Variable 11 is 1: choice `前往王都覆核庭` sets switch 85 and transfers to map 14 `王都·覆核庭` at (9, 12), direction 8.
- Variable 11 is 2: choice `前往王都调度转运库` sets switch 85 and transfers to map 15 `王都·调度转运库` at (9, 13), direction 8.

Earlier pages only speak: switch 53 without switch 78 tells Mira to finish the waterworks case first. The playtest asserts that text.

Both maps have `返回灰橡镇公会` at (9, 14), trigger 1, to map 2 at (5, 11), direction 8.

Evidence: the playtest's `check_map(14)` or `check_map(15)`, then `Chapter Three passed in Edge: ...`.

### Chapter 4 — 那晚的三副担架

File: `tools/build_north_dike.py`. Plugin turned on by that script: `DikeFieldwork`. Playtest: `python3 tools/playtest_north_dike.py path-to-game-or-www`.

Guild event `北堤医棚案卷` at (7, 10) on map 2. Pages wait on switch 86 and variable 11. The departure choice is the true branch of command 111 with parameters `[1, 14, 0, prompt_count, 1]`, where the count is 2 for the public route and 3 for the sealed route. `playtest_north_dike.py` sees the blocked line `旧案卷处理新到的回执` until variable 14 reaches that count, then takes the choice.

- Variable 11 is 1: `持勘误附页去接运坡` sets switch 92 and transfers to map 16 `北堤·接运坡` at (9, 12), direction 8. After switch 95, `高台医棚门` at (13, 3) transfers to map 18 `北堤医棚` at (9, 12), direction 8.
- Variable 11 is 2: `带三站回条去联络亭` sets switch 92 and transfers to map 17 `北堤·三站联络亭` at (9, 12), direction 8. `医棚维护门` at (13, 3) transfers to map 18 at (9, 12), direction 8, after its own log checks.

`返回灰橡镇公会` at (9, 14), trigger 1, on maps 16, 17, and 18, goes to map 2 at (7, 11), direction 8.

Evidence: `check_map(16)` or `check_map(17)` in the playtest, then `River Replies and Chapter Four passed: ...`.

### Chapter 5 — 夜签空栏

File: `tools/build_closure_chapter.py`. Plugin: `NightLedger`. Playtest: `python3 tools/playtest_closure_chapter.py path-to-game-or-www`.

Guild event `夜签案卷` at (8, 10) on map 2, after switch 93 (chapter 4 finished). The first choice is `回北堤医棚找夜签`, which transfers to map 18 at (9, 11), direction 8. It does not enter the new rooms by itself.

On map 18, event `医棚夜签旧夹` at (6, 9), after switch 93, sets switch 100 and offers:

- Variable 11 is 1: `持公开附页去校印间` transfers to map 19 `王都·公报校印间` at (9, 12), direction 8. After switch 102, `值房前门` at (9, 3) transfers to map 21 `北堤·夜班值房` at (9, 12), direction 8.
- Variable 11 is 2: `持三站回条去值房副库` transfers to map 20 `王都·值房副库` at (9, 12), direction 8. `值房侧门` at (13, 3) transfers to map 21 at (9, 12), direction 8, after its rubbing checks.

Maps 19, 20, and 21 use `safe_exit`: `返回灰橡镇公会` at (9, 14), trigger 1, to map 2 at (7, 11), direction 8.

Evidence: the playtest enters map 18 from the guild docket, then `check_map` on 19 or 20. Success prints `Chapter Five passed: v4.7 save fixture, movable type, directional light, and both lasting outcomes.`

### Chapter 6 — 桥上有车

File: `tools/build_bridge_chapter.py`. Plugin: `NightBridge`. Playtest: `python3 tools/playtest_bridge_chapter.py path-to-game-or-www`. `--baseline path-to-v4.8` first runs the chapter 5 playtest on that directory and reuses the two saves. Without the flag, `next_save` writes a save inside the project under test. Either way the command needs a local project.

Guild event `桥运夜规案卷` at (10, 10) on map 2, after switch 101 (chapter 5 finished). Choice `回值房找放行单` transfers to map 21 at (9, 11), direction 8.

On map 21, event `第二趟药车放行单` at (12, 9), after switch 101, sets switch 108 and offers:

- Variable 11 is 1: `持公报勘误去试车桥` transfers to map 22 `北堤·试车桥` at (9, 12), direction 8. After switch 113, `桥运值房门` at (13, 3) transfers to map 24 `北堤·桥运值房` at (9, 12), direction 8.
- Variable 11 is 2: `持三站存档去桥底测档` transfers to map 23 `北堤·桥底测档间` at (9, 12), direction 8. After switch 117, `桥运值房侧门` at (13, 3) transfers to map 24 at (9, 12), direction 8.

Map 24 uses the same `safe_exit` as chapter 5, back to map 2 at (7, 11), direction 8. Maps 22 and 23 get that exit from `stone_room`.

Evidence: `check_map` on 22 or 23 in `tools/playtest_bridge_chapter.py`, then `Chapter Six passed: safe rail trial, position-based survey, cross-version save load, and both outcomes.`

## Commands and the result that counts

| Report | Command | Result that counts | Runs on this clone |
| --- | --- | --- | --- |
| Story-reply logic for 三站回音 | `python3 tools/test_river_replies.py` | unittest `OK` | yes |
| Packaged-www comparison script | `python3 tools/verify_mv_release.py --self-test` | `SELF-TEST PASS` | yes |
| Overlapping core-plugin edits | `python3 tools/check_core_plugin_overlap.py` | JSON `"result": "pass"` or `"fail"`, plus the pull request numbers it printed | yes, with a GitHub token |
| Walk, turn, stop, dodge, shield release | `python3 tools/playtest_action_feel.py path-to-game-or-www` | the `Passed single-step stop...` line | no |
| Sword timing and damage | `python3 tools/playtest_combat_landing.py path-to-game-or-www` | the `Passed sword timing...` line | no |
| Hitstop, shake, or knockback amount | no committed assertion | read `_arpgHitstop`, `_arpgShakeFrames`, `_arpgShakeMag`, and the enemy tile after a hit | no |
| Chapter 1 entrance | `python3 tools/playtest_bell_story.py path-to-game-or-www` | `check_map(11)` inside a passing run | no |
| Chapter 2 entrance | `python3 tools/playtest_bell_mainline.py path-to-game-or-www` | `check_map(12)` or `check_map(13)` inside a passing run | no |
| Chapter 3 entrance | `python3 tools/playtest_sluice_chapter.py path-to-game-or-www` | `check_map(14)` or `check_map(15)` inside a passing run | no |
| Chapter 4 entrance | `python3 tools/playtest_north_dike.py path-to-game-or-www` | `check_map(16)` or `check_map(17)` inside a passing run | no |
| Chapter 5 entrance | `python3 tools/playtest_closure_chapter.py path-to-game-or-www` | `check_map` on 19 or 20 inside a passing run | no |
| Chapter 6 entrance | `python3 tools/playtest_bridge_chapter.py path-to-game-or-www` | `check_map` on 22 or 23 inside a passing run | no |

A playtest that fails to import Playwright, fails to launch Edge, or cannot open `index.html` is a blocked run. Record that stderr. It is not a pass, and it is not a gameplay failure.
