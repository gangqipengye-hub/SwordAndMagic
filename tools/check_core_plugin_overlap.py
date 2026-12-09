"""Fail when this change edits the core action plugin during another open pull request.

The live command lists open pull requests in this repository and fails when the
change under test edits game/js/plugins/ZeldaActionRPG.js while another open
pull request also edits that file.

It sees pull requests that are open at the moment the command runs, including
drafts. Unpushed branches, and branches with no open pull request, are
invisible. Other open pull requests keep their existing check results until
this workflow is on the default branch and those pull requests run it. A later
overlapping pull request does not change a run that already finished.

Exit 0 means the command listed open pull requests and this change is clear.
Exit 1 means this change overlaps another open pull request, or GitHub Actions
could not list pull requests. Exit 2 means a local run could not list them.
"""

import argparse
import json
import os
import re
import subprocess
import unittest
import urllib.error
import urllib.request
from pathlib import Path


CORE = "game/js/plugins/ZeldaActionRPG.js"
ROOT = Path(__file__).resolve().parents[1]


def norm(path):
    text = str(path).replace("\\", "/").strip()
    while text.startswith("./"):
        text = text[2:]
    return text


def edits_core(files):
    paths = set()
    for item in files or ():
        if isinstance(item, str):
            paths.add(norm(item))
            continue
        for key in ("filename", "previous_filename"):
            value = item.get(key) if isinstance(item, dict) else None
            if value:
                paths.add(norm(value))
    return CORE in paths


def file_set(files):
    paths = set()
    for item in files or ():
        if isinstance(item, str):
            paths.add(norm(item))
            continue
        for key in ("filename", "previous_filename"):
            value = item.get(key) if isinstance(item, dict) else None
            if value:
                paths.add(norm(value))
    return paths


class PullRequest:
    def __init__(self, number, title, head, files):
        self.number = int(number)
        self.title = title or ""
        self.head = head or ""
        self.files = file_set(files)

    def edits(self):
        return CORE in self.files


def select(pulls, number, branch, git_files):
    """Choose the change under test and the other open pull requests.

    git_files None means git diff was unavailable. A matched pull request still
    supplies its file list. Returns (current_files, matched, others).
    """
    matched = None
    if number is not None:
        matched = next((item for item in pulls if item.number == number), None)
    if matched is None and branch:
        matched = next((item for item in pulls if item.head == branch), None)
    current = set() if git_files is None else set(git_files)
    if matched is not None:
        current |= matched.files
    others = [item for item in pulls if matched is None or item.number != matched.number]
    return current, matched, others


def overlap(current_files, others):
    return edits_core(current_files) and any(item.edits() for item in others)


def render(current_files, others, seen):
    editors = sorted((item for item in others if item.edits()), key=lambda item: item.number)
    failed = overlap(current_files, others)
    lines = [
        f"Core plugin: {CORE}",
        f"This change edits it: {'yes' if edits_core(current_files) else 'no'}",
        "Other open pull requests that edit it:",
    ]
    if editors:
        lines.extend(f"  #{item.number} {item.title}".rstrip() for item in editors)
    else:
        lines.append("  (none)")
    lines.append(f"Open pull requests seen: {seen}")
    lines.append(f"Result: {'fail' if failed else 'pass'}")
    lines.append(
        "This command fails when the change under test edits the core plugin and "
        "at least one other open pull request also edits it."
    )
    lines.append(
        "It sees open pull requests in this repository, including drafts, at the moment it runs."
    )
    lines.append("Unpushed branches, and branches with no open pull request, are invisible.")
    lines.append(
        "It leaves other pull requests' existing check results alone until this workflow "
        "is on the default branch and those pull requests run it."
    )
    lines.append("A run that already finished stays as it was when a later pull request opens.")
    payload = {
        "result": "fail" if failed else "pass",
        "core": CORE,
        "this_change_edits_core": edits_core(current_files),
        "other_open_prs": [item.number for item in editors],
        "open_prs_seen": seen,
    }
    lines.append(json.dumps(payload, ensure_ascii=False))
    return "\n".join(lines), failed


def github_token():
    for key in ("GITHUB_TOKEN", "GH_TOKEN"):
        value = os.environ.get(key, "").strip()
        if value:
            return value
    try:
        proc = subprocess.run(
            ["gh", "auth", "token"], cwd=ROOT, capture_output=True, text=True, check=False
        )
    except OSError:
        return None
    if proc.returncode == 0 and proc.stdout.strip():
        return proc.stdout.strip()
    return None


def repository_name(event):
    env = os.environ.get("GITHUB_REPOSITORY", "").strip()
    if env:
        return env
    if event and event.get("repository", {}).get("full_name"):
        return event["repository"]["full_name"]
    proc = subprocess.run(
        ["git", "remote", "get-url", "origin"], cwd=ROOT, capture_output=True, text=True, check=False
    )
    match = re.search(r"github\.com[:/]([^/\s]+/[^/\s]+?)(?:\.git)?$", proc.stdout.strip())
    if not match:
        raise RuntimeError("Could not tell the GitHub repository from origin.")
    return match.group(1)


def load_event(path):
    if not path:
        return None
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def current_branch():
    ref = os.environ.get("GITHUB_HEAD_REF", "").strip()
    if ref:
        return ref
    proc = subprocess.run(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )
    name = proc.stdout.strip()
    if proc.returncode != 0 or name in ("", "HEAD"):
        return None
    return name


def default_base():
    ref = os.environ.get("GITHUB_BASE_REF", "").strip()
    if ref:
        return "origin/" + ref
    return "origin/main"


def git_changed_files(base):
    files = set()
    commands = (
        ["git", "diff", "--name-only", "--diff-filter=ACDMRTUXB", f"{base}...HEAD"],
        ["git", "diff", "--name-only", "--diff-filter=ACDMRTUXB", "HEAD"],
        ["git", "diff", "--name-only", "--cached", "--diff-filter=ACDMRTUXB"],
    )
    for command in commands:
        proc = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            detail = (proc.stderr or proc.stdout).strip()
            raise RuntimeError(detail or "git diff failed")
        for line in proc.stdout.splitlines():
            if line.strip():
                files.add(norm(line.strip()))
    return files


def api_json(url, token):
    request = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "User-Agent": "sword-and-magic-overlap-check",
        "X-GitHub-Api-Version": "2022-11-28",
    })
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:300]
        raise RuntimeError(f"GitHub API HTTP {exc.code} for {url.split('?', 1)[0]}: {detail}") from exc


def paged(url_for_page, token, fetch=api_json):
    page = 1
    items = []
    while page <= 20:
        batch = fetch(url_for_page(page), token)
        if not isinstance(batch, list):
            raise RuntimeError("GitHub API returned a payload that is not a list.")
        items.extend(batch)
        if len(batch) < 100:
            return items
        page += 1
    raise RuntimeError("GitHub API pagination exceeded 20 pages.")


def list_open_pulls(repo, token, fetch=api_json):
    pulls = paged(
        lambda page: f"https://api.github.com/repos/{repo}/pulls?state=open&per_page=100&page={page}",
        token, fetch,
    )
    listed = []
    for item in pulls:
        number = item["number"]
        files = paged(
            lambda page, number=number: (
                f"https://api.github.com/repos/{repo}/pulls/{number}/files?per_page=100&page={page}"
            ),
            token, fetch,
        )
        listed.append(PullRequest(
            number, item.get("title"), item.get("head", {}).get("ref"), files,
        ))
    return listed


def write_step_summary(text):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    with open(path, "a", encoding="utf-8") as handle:
        handle.write(text + "\n")


def finish(text, code):
    print(text)
    write_step_summary(text)
    return code


def live(base, event_path):
    event = load_event(event_path or os.environ.get("GITHUB_EVENT_PATH"))
    number = None
    if event and isinstance(event.get("pull_request"), dict):
        number = event["pull_request"].get("number")
    branch = current_branch()
    token = github_token()
    in_ci = os.environ.get("GITHUB_ACTIONS") == "true"
    if not token:
        message = "Could not list open pull requests because no GitHub token is available."
        return finish(message, 1 if in_ci else 2)
    try:
        repo = repository_name(event)
        pulls = list_open_pulls(repo, token)
    except (RuntimeError, OSError, KeyError, urllib.error.URLError) as exc:
        return finish(f"Could not list open pull requests: {exc}", 1 if in_ci else 2)
    git_files = None
    git_note = None
    try:
        git_files = git_changed_files(base)
    except RuntimeError as exc:
        git_note = str(exc)
    current, matched, others = select(pulls, number, branch, git_files)
    if git_files is None and matched is None:
        return finish(
            "Could not see which files this change edits, and no open pull request matches it. "
            + (git_note or ""),
            1 if in_ci else 2,
        )
    text, failed = render(current, others, len(pulls))
    if git_note and matched is not None:
        text = f"Git diff was unavailable ({git_note}). Used the pull request file list.\n" + text
    return finish(text, 1 if failed else 0)


class OverlapTests(unittest.TestCase):
    def test_core_file_exists(self):
        self.assertTrue((ROOT / CORE).is_file())

    def test_rename_still_counts(self):
        self.assertTrue(edits_core([{"filename": "docs/a.md", "previous_filename": CORE}]))
        self.assertFalse(edits_core([{"filename": "README.md"}]))

    def test_select_excludes_the_pull_request_under_test(self):
        one = PullRequest(1, "pace", "pace", [CORE])
        two = PullRequest(2, "docs", "docs", ["README.md"])
        current, matched, others = select([one, two], 2, "docs", {"README.md"})
        self.assertIs(matched, two)
        self.assertEqual(others, [one])
        self.assertIn("README.md", current)
        self.assertFalse(overlap(current, others))

    def test_uncommitted_edit_overlaps_another_open_pull_request(self):
        one = PullRequest(1, "pace", "pace", [CORE])
        current, matched, others = select([one], None, "feature-map", {CORE})
        self.assertIsNone(matched)
        self.assertTrue(overlap(current, others))

    def test_sole_editor_passes(self):
        one = PullRequest(7, "feel", "feel", [CORE])
        current, matched, others = select([one], 7, "feel", set())
        self.assertTrue(edits_core(current))
        self.assertEqual(others, [])
        self.assertFalse(overlap(current, others))

    def test_same_branch_is_not_counted_twice(self):
        one = PullRequest(11, "ai", "cursor/enemy", [CORE])
        current, matched, others = select([one], None, "cursor/enemy", set())
        self.assertIs(matched, one)
        self.assertEqual(others, [])
        self.assertFalse(overlap(current, others))

    def test_report_names_the_other_pull_requests(self):
        one = PullRequest(1, "pace", "pace", [CORE])
        text, failed = render({CORE}, [one], 4)
        self.assertTrue(failed)
        self.assertIn("#1 pace", text)
        self.assertIn('"result": "fail"', text)
        self.assertIn("Unpushed branches", text)

    def test_docs_change_passes_while_other_pull_requests_edit_the_plugin(self):
        editors = [PullRequest(number, "title", f"b{number}", [CORE]) for number in (1, 2, 7)]
        text, failed = render({"docs/feature-map.md"}, editors, 3)
        self.assertFalse(failed)
        self.assertIn("This change edits it: no", text)
        self.assertIn("#7 title", text)

    def test_pagination_stops_on_a_short_page(self):
        calls = []

        def fetch(url, _token):
            calls.append(url)
            if "page=1" in url:
                return [{"filename": "a"}] * 100
            if "page=2" in url:
                return [{"filename": CORE}]
            raise AssertionError(url)

        items = paged(lambda page: f"https://example.test/files?page={page}", "token", fetch)
        self.assertEqual(len(items), 101)
        self.assertEqual(len(calls), 2)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--base", default=default_base(), help="git ref used for the local diff")
    parser.add_argument("--github-event", help="path to a GitHub event payload")
    args = parser.parse_args()
    if args.self_test:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(OverlapTests)
        result = unittest.TextTestRunner(verbosity=1).run(suite)
        raise SystemExit(0 if result.wasSuccessful() else 1)
    raise SystemExit(live(args.base, args.github_event))


if __name__ == "__main__":
    main()
