"""Read-only comparison of RPG Maker MV game files with a Windows release ZIP."""
import argparse
import hashlib
import os
import re
import stat
import sys
import tempfile
import unicodedata
import zipfile
from pathlib import Path

SCOPED = {"data", "js", "img", "audio"}
SKIP = {"thumbs.db", "desktop.ini", ".ds_store", "save", "saves"}
DEVICES = re.compile(r"(?i)^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)")
REPARSE_POINT = 0x400


def parts(name):
    raw = name[:-1] if name.endswith("/") else name
    seq = raw.split("/")
    if any(not p or p in (".", "..") or p[-1] in " ." or DEVICES.match(p)
           or any(ord(c) < 32 or c in '\\:*?"<>|' for c in p) for p in seq):
        raise ValueError("Unsafe or noncanonical path: " + repr(name))
    return seq


def key(name):
    return unicodedata.normalize("NFC", name).casefold()


def scoped(path):
    p = path.split("/")
    return (path == "index.html" or (len(p) > 1 and p[0] in SCOPED)) and not any(
        key(x) in SKIP or x.startswith("._") or key(x).endswith(".rpgsave") for x in p)


def digest(stream):
    h = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        h.update(chunk)
    return h.digest()


def register(seen, name, is_dir, explicit=True):
    p = parts(name)
    for i in range(1, len(p) + 1):
        item = "/".join(p[:i])
        k = key(item)
        directory = i < len(p) or is_dir
        entry = i == len(p) and explicit
        prev = seen.get(k)
        if prev and (prev[:2] != (item, directory) or prev[2] and entry):
            raise ValueError("Duplicate, case collision or file/directory conflict: " + item)
        seen[k] = item, directory, entry or bool(prev and prev[2])


def real_entry(p):
    st = p.lstat()
    if stat.S_ISLNK(st.st_mode) or getattr(st, "st_file_attributes", 0) & REPARSE_POINT:
        raise ValueError("Linked source entry: " + str(p))
    if not (stat.S_ISDIR(st.st_mode) or stat.S_ISREG(st.st_mode)):
        raise ValueError("Unexpected source entry: " + str(p))
    return st


def source(root):
    real_entry(root)
    bases = [p for p in (root, root / "www") if (p / "data" / "System.json").is_file()]
    if len(bases) != 1:
        raise ValueError("Expected a unique data/System.json in the source.")
    base = bases[0]
    if not stat.S_ISDIR(real_entry(base).st_mode):
        raise ValueError("Source must be a directory.")
    hashes, seen = {}, {}

    def scan(p):
        rel = p.relative_to(base).as_posix()
        folder = stat.S_ISDIR(real_entry(p).st_mode)
        register(seen, rel, folder)
        if folder:
            for child in p.iterdir():
                if scoped(child.relative_to(base).as_posix()):
                    scan(child)
        elif scoped(rel):
            with p.open("rb") as f:
                hashes[rel] = digest(f)

    for name in (*sorted(SCOPED), "index.html"):
        p = base / name
        if p.exists() or p.is_symlink():
            scan(p)
    for needed in ("data/System.json", "index.html"):
        if needed not in hashes:
            raise ValueError("Required source file missing: " + needed)
    return hashes


def archive(path):
    with zipfile.ZipFile(path) as z:
        seen, files = {}, {}
        for i in z.infolist():
            name = i.orig_filename
            directory = i.is_dir()
            register(seen, name, directory)
            kind = stat.S_IFMT(i.external_attr >> 16)
            if kind and kind != (stat.S_IFDIR if directory else stat.S_IFREG):
                raise ValueError("Unexpected ZIP entry type: " + repr(name))
            if not directory:
                files[name] = i
        roots = [n.removesuffix("data/System.json") for n in files
                 if n.split("/")[-3:] == ["www", "data", "System.json"]]
        if len(roots) != 1 or roots[0].count("/") > 2:
            raise ValueError("Expected one [top/]www/data/System.json.")
        root = roots[0]
        hashes = {}
        for name, info in files.items():
            rel = name[len(root):]
            if name.startswith(root) and scoped(rel):
                with z.open(info) as f:
                    hashes[rel] = digest(f)
        return root, hashes


def verify(game, zipped):
    src = source(game)
    root, actual = archive(zipped)
    return root, len(src), {
        "MISSING": sorted(src.keys() - actual.keys()),
        "CHANGED": sorted(p for p in src.keys() & actual.keys() if src[p] != actual[p]),
        "EXTRA": sorted(actual.keys() - src.keys()),
    }


def self_test():
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        g, a = root / "project", root / "test.zip"
        good = {"data/System.json": b"{}", "index.html": b"<html>", "img/a.png": b"x"}
        for name, body in good.items():
            file = g / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(body)

        def write(files):
            with zipfile.ZipFile(a, "w") as z:
                for name, body in files.items():
                    z.writestr("Game/www/" + name, body)

        write(good)
        if any(verify(g, a)[2].values()):
            raise AssertionError("matching files")
        write({"data/System.json": b"{ }", "index.html": b"<html>", "img/b.png": b"x"})
        if verify(g, a)[2] != {"MISSING": ["img/a.png"], "CHANGED": ["data/System.json"], "EXTRA": ["img/b.png"]}:
            raise AssertionError("diff classification")
        write({**good, "img/A.png": b"x"})
        try:
            verify(g, a)
        except ValueError:
            pass
        else:
            raise AssertionError("case collision")
    print("SELF-TEST PASS")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", nargs="?", type=Path)
    parser.add_argument("zip", nargs="?", type=Path)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test and args.game is None and args.zip is None:
        self_test()
        return 0
    if args.self_test or args.game is None or args.zip is None:
        parser.error("provide GAME ZIP, or --self-test")
    try:
        root, count, diff = verify(args.game, args.zip)
    except (OSError, ValueError, zipfile.BadZipFile, RuntimeError, NotImplementedError) as e:
        print("ERROR:", e, file=sys.stderr)
        return 2
    if not any(diff.values()):
        print(f"OK: {count} files matched ({root})")
        return 0
    for kind, items in diff.items():
        if items:
            print(f"{kind} ({len(items)}):\n  " + "\n  ".join(items))
    return 1


if __name__ == "__main__":
    sys.exit(main())
