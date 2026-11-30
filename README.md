# SwordAndMagic v4.9.6 development handoff

The private repository contains the game's story scripts, project plugins, event builders, and playtests. Chapter 6, 《桥上有车》, follows the second medicine wagon's release slip. The public correction unlocks the rail trial, and the three-station archive unlocks a spatial survey beneath the old bridge.

v4.9.2 updates the movement plugin. A tap near the end of a step can queue a turn. Shift dodges up to two open tiles in the held direction, or forward when standing still. The Always Dash setting controls ordinary movement speed. Use v4.9.2 rather than v4.9.1: the latter has a recursive load hook. The fix restores turning in existing v4.9 bridge saves, including saves made after a shield dodge left facing locked. This does not migrate saves from the separate handoff chapter.

v4.9.3 queues a short turn even during the first dodge tile. The roll keeps its original direction; the turn happens on landing. A new press in the roll direction cancels a queued exit.

v4.9.4 keeps walking when one of two same-direction keyboard keys is released, and resets tracked keys on focus loss.

v4.9.5 clears a queued turn when the game loses focus. A step or dodge already in progress completes along its current path.

v4.9.6 prioritizes the latest pressed movement direction, keeps one turn until the current step or roll ends, and accepts a Shift press during the last six frames of dodge cooldown. Losing focus, entering dialogue or changing scenes clears buffered input.

## Local development

Apply this branch to the Chapter Five baseline. 《天亮前的交接》 on `dev/river-replies` uses the same map slots. An integration would need distinct map and progress IDs.

1. Place a licensed, editable v4.8 project (or its v4.6/v4.7 predecessor) in `game/` alongside these `tools/` and story files. Overlay the project-specific files under `game/js/plugins/`. Keep the full project's engine, assets and plugin configuration in place.
2. From a v4.6 base, run `python tools/build_north_dike.py` first to apply 《三站回音》, generate Maps 016–018, and register `DikeFieldwork`.
3. From a v4.7 base, run `python tools/build_closure_chapter.py` to generate Maps 019–021 and enable `NightLedger`.
4. Run `python tools/build_bridge_chapter.py` to generate Maps 022–024, add the release slip and guild docket, and enable `NightBridge`. Rerun the corresponding builder after editing a source event.
5. After Chapter 5, check 「第二趟药车放行单」 in the night-duty room or follow 「桥运夜规案卷」 in the guild. For the public route, use the switch and crank to clear the span, then compare the old ledger gate and the bridge card. For the sealed route, read the three station records, walk onto the intersection of the three clues, and tap the floor with E.

## Verification

Run `python tools/test_river_replies.py` for the event logic. The browser playtests use Python Playwright and Microsoft Edge. Each accepts either the editable `game/` directory or the packaged `www/` directory.

```text
python tools/playtest_action_feel.py path-to-game-or-www --baseline path-to-original-v4.9-www --previous path-to-v4.9.2-www --focus-baseline path-to-v4.9.4-www
python tools/playtest_direction_aliases.py path-to-game-or-www --baseline path-to-v4.9.3-www
python tools/playtest_movement_chords.py path-to-game-or-www --baseline path-to-v4.9.5-www
python tools/playtest_dodge_buffer.py path-to-game-or-www --baseline path-to-v4.9.5-www
python tools/playtest_action_save_migration.py path-to-game-or-www --baseline path-to-original-v4.9-www
python tools/playtest_sluice_chapter.py path-to-game-or-www
python tools/playtest_north_dike.py path-to-game-or-www
python tools/playtest_closure_chapter.py path-to-game-or-www
python tools/playtest_bridge_chapter.py path-to-game-or-www
python tools/verify_mv_release.py path-to-packaged-www path-to-release-zip
```

The Chapter Six playtest can generate both Chapter Five saves in an isolated v4.8 session, then load them in the new build.

```text
python tools/playtest_bridge_chapter.py path-to-v4.9-www --baseline path-to-v4.8-www
```

For cross-version regression, keep the v4.6 and v4.7 builds separate and run:

```text
python tools/playtest_dike_migration.py path-to-v4.6-www path-to-v4.7-www
```

This generates two post-case saves in an isolated v4.6 browser and transfers them in memory to fresh v4.7 browser sessions. It walks to the public-route worker, then walks the sealed route from the relay entrance through all five joints, the three record stations and the ward ending. No personal save is used.

`SOURCE-SHA256.json` records SHA-256 hashes of source files as stored in Git. The Windows builds, RPG Maker runtime, third-party assets and personal saves stay in local working copies.
