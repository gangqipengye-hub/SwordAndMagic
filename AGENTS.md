# Agent notes

Read [docs/feature-map.md](docs/feature-map.md) before changing movement, combat, or a chapter entrance. It names the file, the way a playtest reaches the behavior, the input, and the command that counts as evidence. Where a path needs a local RPG Maker MV project, the map says so.

`python3 tools/check_core_plugin_overlap.py` is the overlap check for `game/js/plugins/ZeldaActionRPG.js`. GitHub Actions runs it on pull requests. Exit 0 means this change is not editing that file while another open pull request is. The script prints the open pull requests it can see.

`python3 tools/check_pr_verification.py` checks that the pull request body has a Verification table of commands and results. The template is `.github/PULL_REQUEST_TEMPLATE.md`.

These commands run without a local game:

```text
python3 tools/test_river_replies.py
python3 tools/verify_mv_release.py --self-test
python3 tools/check_core_plugin_overlap.py --self-test
python3 tools/check_pr_verification.py --self-test
```

Browser playtests need a local project, Playwright, and Microsoft Edge. A fresh clone of this repository has the plugin sources and the map-building scripts, and it does not have the MV runtime.
