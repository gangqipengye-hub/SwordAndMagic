# SwordAndMagic v4.9 development handoff

The private repository contains the game's story scripts, project plugins, event builders, and playtests. Chapter 5, 《夜签空栏》, picks up the North Dike investigation in the ward. The public addendum opens the movable-type timeline at the printing office, and the three-station receipts open the sidelight rubbings in the duty archive.

## Local development

1. Place a licensed, editable v4.7 project in `game/` alongside these `tools/` and story files. Overlay the project-specific files under `game/js/plugins/`. Keep the full project's engine, assets and plugin configuration in place.
2. From a v4.6 base, run `python tools/build_north_dike.py` first to apply 《三站回音》, generate Maps 016–018, and register `DikeFieldwork`.
3. Run `python tools/build_closure_chapter.py` to generate Maps 019–021, add the ward clue and guild docket, and enable `NightLedger`. Rerun the corresponding builder after editing a source event.
4. Finish Chapter 4 and open 「医棚夜签旧夹」 in the North Dike ward. The guild's 「夜签案卷」 can also lead you to the ward. In the public route, carry the types to the four trays and use the press. In the sealed route, pick up the lamp and aim from two tiles away before taking each rubbing with E.

## Chapter Six: 天亮前的交接

Use an integrated v4.8 copy first. From this source checkout run:

```text
python tools/build_handoff_chapter.py path-to-editable-game
python tools/build_handoff_chapter.py path-to-editable-game --apply
```

The first command only previews changes. The second adds Maps 022–023 and appends 「查看北堤换班」 to the completed 「夜签案卷」 in the guild. Both existing Chapter Five choices remain available. The new chapter uses existing image/audio files and standard MV event commands; there is no new plugin or replacement asset.

## Verification

Run `python tools/test_river_replies.py` for the event logic. The browser playtests use Python Playwright and Microsoft Edge. Each accepts either the editable `game/` directory or the packaged `www/` directory.

```text
python tools/playtest_sluice_chapter.py path-to-game-or-www
python tools/playtest_north_dike.py path-to-game-or-www
python tools/playtest_closure_chapter.py path-to-game-or-www
python tools/test_handoff_chapter.py
python tools/playtest_handoff_chapter.py path-to-game-or-www
python tools/verify_mv_release.py path-to-packaged-www path-to-release-zip
```

For cross-version regression, keep the v4.6 and v4.7 builds separate and run:

```text
python tools/playtest_dike_migration.py path-to-v4.6-www path-to-v4.7-www
```

This generates two post-case saves in an isolated v4.6 browser and transfers them in memory to fresh v4.7 browser sessions. It walks to the public-route worker, then walks the sealed route from the relay entrance through all five joints, the three record stations and the ward ending. No personal save is used.

`SOURCE-SHA256.json` records SHA-256 hashes of source files as stored in Git. The Windows builds, RPG Maker runtime, third-party assets and personal saves stay in local working copies.
