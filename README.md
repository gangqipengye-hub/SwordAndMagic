# SwordAndMagic v4.7 development handoff

The private repository contains the game's story scripts, project plugins, event builders, and playtests. Chapter 4, 《那晚的三副担架》, starts with 《三站回音》 after the Chapter 3 case closes. The public route opens the stretcher drill on the North Dike, and the sealed route opens the relay station and its three original records.

## Local development

1. Start from a licensed, editable v4.6 project. In a separate working directory, place the complete project in `game/` alongside these `tools/` and story files.
2. Overlay the four project-specific files under `game/js/plugins/`. Keep the full project's engine, assets and plugin configuration in place.
3. From the working directory, run `python tools/build_north_dike.py`. This applies the River Replies events, generates Maps 016–018, updates the guild docket and enables `DikeFieldwork` in the local plugin manifest. Run the same command after editing a source event.
4. In the guild after closing Chapter 3, open the old docket and choose 「处理新到的回执」. Finish the replies, then open 「北堤医棚案卷」. Walk into the stretcher to push it in the public route. Use E on the relay joints and receivers in the sealed route.

## Verification

Run `python tools/test_river_replies.py` for the event logic. The browser playtests use Python Playwright and Microsoft Edge. Each accepts either the editable `game/` directory or the packaged `www/` directory.

```text
python tools/playtest_sluice_chapter.py path-to-game-or-www
python tools/playtest_north_dike.py path-to-game-or-www
python tools/verify_mv_release.py path-to-packaged-www path-to-release-zip
```

For cross-version regression, keep the v4.6 and v4.7 builds separate and run:

```text
python tools/playtest_dike_migration.py path-to-v4.6-www path-to-v4.7-www
```

This generates two post-case saves in an isolated v4.6 browser and transfers them in memory to fresh v4.7 browser sessions. It walks to the public-route worker, then walks the sealed route from the relay entrance through all five joints, the three record stations and the ward ending. No personal save is used.

`SOURCE-SHA256.json` records SHA-256 hashes of source files as stored in Git. The Windows builds, RPG Maker runtime, third-party assets and personal saves stay in local working copies.
