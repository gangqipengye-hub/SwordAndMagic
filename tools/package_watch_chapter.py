"""Build a separate Chapter Seven (optionally Eight) Windows ZIP from an existing v4.9.7 ZIP."""
import argparse
from pathlib import Path, PurePosixPath
import os
import shutil
import stat
import tempfile
from unittest.mock import patch
import zipfile

import build_bell_mainline as mainline
import build_bell_story as story
import build_watch_chapter as watch
import build_first_ferry as ferry
from verify_mv_release import digest, key, register

INPUT = {"System.json", "MapInfos.json", "Map002.json", "Map008.json", "Map024.json"}
OUTPUT = {"System.json", "MapInfos.json", "Map002.json", "Map024.json", "Map025.json", "Map026.json"}


def is_save(name):
    return any(key(part) in {"save", "saves"} or key(part).endswith((".rpgsave", ".rmmzsave"))
               for part in PurePosixPath(name).parts)


def members(z):
    seen, result = {}, {}
    for item in z.infolist():
        name, directory = item.orig_filename, item.is_dir()
        register(seen, name, directory)
        kind = stat.S_IFMT(item.external_attr >> 16)
        if kind and kind != (stat.S_IFDIR if directory else stat.S_IFREG):
            raise ValueError(f"Unsafe ZIP entry type: {name}")
        if item.flag_bits & 1:
            raise ValueError("Encrypted archives are not supported.")
        if not directory:
            result[name] = item
    return result


def data_prefix(entries):
    roots = [p[:-len("System.json")] for p in entries
             if p.split("/")[-3:] == ["www", "data", "System.json"]]
    if len(roots) != 1:
        raise ValueError("Expected exactly one Windows MV www/data directory.")
    prefix = roots[0]
    outer = prefix[:-len("www/data/")]
    if not any(name.startswith(outer) and PurePosixPath(name).name.lower() == "game.exe" and
               "/" not in name[len(outer):] for name in entries):
        raise ValueError("No matching Windows Game.exe found.")
    return prefix


def create(base, output, *, include_ferry=False):
    expected = OUTPUT | ({"Map027.json", "Map028.json"} if include_ferry else set())
    base, output = base.resolve(), output.absolute()
    if output.exists() or output.is_symlink():
        raise FileExistsError(f"Will not overwrite: {output}")
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".sword-ch7-") as dirname:
        work = Path(dirname)
        data = work / "data"
        data.mkdir()
        staged = work / "build.zip"
        with zipfile.ZipFile(base) as src:
            original = members(src)
            prefix = data_prefix(original)
            for name in sorted(INPUT | expected):
                src_name = prefix + name
                if src_name not in original:
                    if name in INPUT:
                        raise ValueError(f"Base zip is missing {src_name}.")
                    continue
                if original[src_name].file_size > 16 * 1024 * 1024:
                    raise ValueError(f"Unexpectedly large MV data file: {src_name}")
                with src.open(original[src_name]) as f, (data / name).open("wb") as out:
                    shutil.copyfileobj(f, out)
            with patch.object(story, "DATA", data), patch.object(mainline, "DATA", data):
                watch.build()
                if include_ferry:
                    ferry.build()
            if not all((data / name).is_file() for name in expected):
                raise ValueError("Incomplete chapter output.")
            replacements = {prefix + name: data / name for name in expected}
            unchanged = {n: i for n, i in original.items() if n not in replacements and not is_save(n)}
            with zipfile.ZipFile(staged, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=3) as dest:
                for name, item in unchanged.items():
                    with src.open(item) as reader, dest.open(name, "w", force_zip64=item.file_size >= 2**31) as writer:
                        shutil.copyfileobj(reader, writer)
                for name, path in replacements.items():
                    dest.write(path, name)
            with zipfile.ZipFile(staged) as result:
                packed = members(result)
                if set(packed) != unchanged.keys() | replacements.keys():
                    raise ValueError("Output file list differs from the planned overlay.")
                for name, item in unchanged.items():
                    with src.open(item) as a, result.open(packed[name]) as b:
                        if digest(a) != digest(b):
                            raise ValueError(f"Original file changed: {name}")
                for name, path in replacements.items():
                    if result.read(name) != path.read_bytes():
                        raise ValueError(f"Overlay verification failed: {name}")
            www = prefix.removesuffix("data/")
            media = {folder: sum(n.startswith(www + folder + "/") for n in unchanged)
                     for folder in ("img", "audio")}
            if not all(media.values()):
                raise ValueError("Base ZIP lacks images or music; refusing to build.")
        # Publishing by hard link never overwrites an existing release. The
        # staging file lives beside the destination on the same volume.
        os.link(staged, output)
        return media


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("base", type=Path, help="Existing Windows v4.9.7 archive")
    p.add_argument("output", type=Path, nargs="?", help="New archive; defaults beside the input")
    p.add_argument("--include-ferry", action="store_true", help="Include Chapter Eight after Chapter Seven")
    a = p.parse_args()
    suffix = "Chapters7-8" if a.include_ferry else "Chapter7"
    output = a.output or a.base.with_name(f"SwordAndMagic_Win_{suffix}_Preview.zip")
    try:
        media = create(a.base, output, include_ferry=a.include_ferry)
    except (OSError, RuntimeError, ValueError, zipfile.BadZipFile) as e:
        p.exit(1, f"Build failed: {e}\n")
    print(f"OK: {output} (bit-identical img files: {media['img']}; audio files: {media['audio']})")


if __name__ == "__main__":
    main()
