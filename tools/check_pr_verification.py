"""Require a pull request body to record commands that were run and their results.

The body needs a "## Verification" section with a three-column table:

    | Command | Exit | Summary |
    | --- | --- | --- |
    | `python3 tools/test_river_replies.py` | 0 | Ran 5 tests in 0.2s OK |

The command cell quotes the command in backticks. Exit is an integer, or
`not-run` when the command could not be started. The summary is the output
that was actually seen. The template marker VERIFICATION_PENDING must be gone.

This check reads the text of the pull request. It can tell that the section
was filled in. It cannot tell that the commands were executed, or that the
summary matches a log it did not see.

Exit 0 means the body records at least one command result. Exit 1 means the
body does not. Exit 2 means a local run has no pull request body to read.
"""

import argparse
import json
import os
import re
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PENDING = "VERIFICATION_PENDING"
PLACEHOLDERS = {"", "fill", "todo", "tbd", "...", "pending", PENDING.lower()}


def section(body):
    if not body:
        return None
    lines = body.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    start = None
    for index, line in enumerate(lines):
        if line.strip().lower() == "## verification":
            start = index + 1
            break
    if start is None:
        return None
    end = len(lines)
    for index in range(start, len(lines)):
        if lines[index].startswith("## "):
            end = index
            break
    return "\n".join(lines[start:end])


def table_rows(text):
    rows = []
    for line in text.split("\n"):
        stripped = line.strip()
        if stripped.startswith("|"):
            rows.append([cell.strip() for cell in stripped.strip("|").split("|")])
    return rows


def separator(cells):
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in cells)


def problems(body):
    found = []
    if body is None or not str(body).strip():
        return ["Pull request body is empty."]
    text = section(body)
    if text is None:
        return ["Pull request body has no '## Verification' section."]
    if PENDING in text:
        found.append("Verification section still contains VERIFICATION_PENDING.")
    rows = table_rows(text)
    if not rows:
        found.append("Verification section has no table.")
        return found
    header = [cell.lower() for cell in rows[0]]
    if header[:3] != ["command", "exit", "summary"]:
        found.append("Verification table headers must be Command, Exit, and Summary, in that order.")
        return found
    data = []
    for cells in rows[1:]:
        if separator(cells):
            continue
        if len(cells) != 3:
            found.append("A verification row must have exactly 3 cells, and the command must not contain '|'.")
            continue
        data.append(cells)
    if not data:
        found.append("Verification table has no command rows.")
    for command, exit_code, summary in data:
        if not re.search(r"`[^`]+`", command):
            found.append(f"Command cell must quote the command in backticks: {command}")
        if exit_code != "not-run" and not re.fullmatch(r"\d+", exit_code):
            found.append(f"Exit cell must be an integer or not-run: {exit_code}")
        if summary.lower() in PLACEHOLDERS:
            found.append(f"Summary is still a placeholder: {summary}")
        minimum = 24 if exit_code == "not-run" else 8
        if len(summary) < minimum:
            found.append(f"Summary is too short to record a result: {summary}")
    return found


def event_body(path):
    with open(path, encoding="utf-8") as handle:
        payload = json.load(handle)
    pull = payload.get("pull_request")
    if not isinstance(pull, dict) or "body" not in pull:
        raise RuntimeError("GitHub event has no pull_request.body.")
    return pull.get("body") or ""


def local_body():
    try:
        proc = subprocess.run(
            ["gh", "pr", "view", "--json", "body"],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
    except OSError:
        return None
    if proc.returncode != 0:
        return None
    try:
        return json.loads(proc.stdout).get("body") or ""
    except json.JSONDecodeError:
        return None


def report(found):
    if not found:
        return "Verification record: pass\nThe body has a Verification table with command, exit, and summary."
    lines = ["Verification record: fail", *("- " + item for item in found)]
    lines.append(
        "This check reads the pull request text. It cannot tell whether the commands ran, "
        "or whether the summary matches a log outside the body."
    )
    return "\n".join(lines)


class VerificationTests(unittest.TestCase):
    def test_accepts_a_filled_table(self):
        body = """## Summary

Work.

## Verification

| Command | Exit | Summary |
| --- | --- | --- |
| `python3 tools/test_river_replies.py` | 0 | Ran 5 tests in 0.031s OK |
| `python3 tools/playtest_action_feel.py` | not-run | playwright is not installed in this environment |

## Notes

| Command | Exit | Summary |
| --- | --- | --- |
| `ignored` | VERIFICATION_PENDING | VERIFICATION_PENDING |
"""
        self.assertEqual(problems(body), [])

    def test_rejects_the_template_marker_and_a_missing_section(self):
        self.assertTrue(any("no '## Verification'" in item for item in problems("## Summary\n\nOnly prose.")))
        pending = """## Verification

| Command | Exit | Summary |
| --- | --- | --- |
| `python3 tools/test_river_replies.py` | VERIFICATION_PENDING | VERIFICATION_PENDING |
"""
        self.assertTrue(any(PENDING in item for item in problems(pending)))

    def test_rejects_a_description_with_no_result(self):
        body = """## Verification

| Command | Exit | Summary |
| --- | --- | --- |
| python3 tools/test_river_replies.py | pass | ok |
"""
        found = problems(body)
        self.assertTrue(any("backticks" in item for item in found))
        self.assertTrue(any("Exit cell" in item for item in found))
        self.assertTrue(any("too short" in item for item in found))

    def test_not_run_needs_a_reason(self):
        body = """## Verification

| Command | Exit | Summary |
| --- | --- | --- |
| `python3 tools/playtest_action_feel.py` | not-run | missing |
"""
        self.assertTrue(any("too short" in item for item in problems(body)))

    def test_wrapper_comments_do_not_hide_the_section(self):
        body = """<!-- CURSOR_AGENT_PR_BODY_BEGIN -->
## Verification

| Command | Exit | Summary |
| --- | --- | --- |
| `python3 tools/verify_mv_release.py --self-test` | 0 | SELF-TEST PASS |
<!-- CURSOR_AGENT_PR_BODY_END -->
"""
        self.assertEqual(problems(body), [])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--body-file", help="read a pull request body from this file")
    parser.add_argument("--github-event", help="path to a GitHub event payload")
    args = parser.parse_args()
    if args.self_test:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(VerificationTests)
        result = unittest.TextTestRunner(verbosity=1).run(suite)
        raise SystemExit(0 if result.wasSuccessful() else 1)
    in_ci = os.environ.get("GITHUB_ACTIONS") == "true"
    try:
        if args.body_file:
            body = Path(args.body_file).read_text(encoding="utf-8")
        elif args.github_event or (in_ci and os.environ.get("GITHUB_EVENT_PATH")):
            body = event_body(args.github_event or os.environ["GITHUB_EVENT_PATH"])
        else:
            body = local_body()
            if body is None:
                print("No pull request is open for this branch, so there is no verification record to read.")
                raise SystemExit(2)
    except (OSError, RuntimeError, json.JSONDecodeError) as exc:
        print(f"Could not read the pull request body: {exc}")
        raise SystemExit(1 if in_ci else 2)
    found = problems(body)
    print(report(found))
    raise SystemExit(1 if found else 0)


if __name__ == "__main__":
    main()
