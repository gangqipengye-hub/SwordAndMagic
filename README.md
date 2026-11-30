# SwordAndMagic v4.6 - private source handoff

This is a source-only development snapshot of the shipped Chapter 3, not a standalone game. It contains the three story drafts, project-specific plugins for quest tracking/action combat/searchlights, event builders, and browser playtests. It contains no Windows packages, RPG Maker runtime, game images, audio, save files, or vendor plugins.

## Local development

1. Use your authorized local RPG Maker MV project as the base; keep your clean archive and personal saves outside any checkout.
2. Work in a separate full test copy. Apply the code overlay without replacing its engine, media, existing maps, or plugin configuration wholesale.
3. The builders write game data. Use them only in disposable copies and preserve existing event IDs. Never rerun chapter builders directly against the release folder.
4. The chapter playtests use Python Playwright and installed Microsoft Edge. Test the packaged web root separately: `python tools/playtest_sluice_chapter.py path-to-test-package-www`.
5. Public and sealed routes must retain different gameplay and different chapter outcomes. Verify a wrong action can be retried and state survives save/load. No source license or public redistribution approval is implied by this private snapshot.
