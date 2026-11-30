"""Verify the ZIP-to-ZIP Chapter Seven packager using synthetic releases."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

import build_bridge_chapter as bridge
import package_watch_chapter as pack
import test_watch_chapter as fixtures


class PackageTest(unittest.TestCase):
    def test_verified_non_destructive_release(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            base, output = root / "old.zip", root / "new.zip"
            t = fixtures.WatchTest()
            t.setUp()
            switches = [""] * 119
            switches[bridge.FINISHED] = "第六章桥规已结案"
            fixture = {"System.json": {"versionId": 500, "switches": switches, "variables": [""]},
                       "MapInfos.json": [None, None, {"id": 2, "order": 1}],
                       "Map002.json": t.guild, "Map024.json": t.office, "Map008.json": t.template}
            kept = {"Game.exe": b"test stub", "www/index.html": b"index",
                    "www/audio/bgm/song.ogg": b"song", "www/audio/se/Switch1.ogg": b"switch",
                    "www/img/pictures/title.png": b"image", "www/js/plugins.js": b"scripts"}
            prefix = "SwordAndMagic/"
            with ZipFile(base, "w") as z:
                for name, value in fixture.items():
                    z.writestr(prefix + "www/data/" + name, json.dumps(value, ensure_ascii=False))
                for name, value in kept.items():
                    z.writestr(prefix + name, value)
                z.writestr(prefix + "www/save/file1.rpgsave", b"private fixture")
                z.writestr(prefix + "outside.rpgsave", b"private fixture")
            old_digest = hashlib.sha256(base.read_bytes()).digest()
            self.assertEqual(pack.create(base, output), {"img": 1, "audio": 2})
            self.assertEqual(hashlib.sha256(base.read_bytes()).digest(), old_digest)
            with ZipFile(output) as z:
                self.assertFalse(any(pack.is_save(n) for n in z.namelist()))
                for name, value in kept.items():
                    self.assertEqual(z.read(prefix + name), value)
                new = json.loads(z.read(prefix + "www/data/System.json"))
                self.assertEqual(new["versionId"], 501)
                for number in (25, 26):
                    self.assertTrue(json.loads(z.read(prefix + f"www/data/Map{number:03}.json"))["events"])
            new_digest = hashlib.sha256(output.read_bytes()).digest()
            with self.assertRaises(FileExistsError):
                pack.create(base, output)
            self.assertEqual(hashlib.sha256(output.read_bytes()).digest(), new_digest)

    def test_reject_unsafe_base_without_publishing(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            base, output = root / "old.zip", root / "new.zip"
            for names in (["../escape"], ["A.png", "a.png"], ["www/data/System.json"]):
                with ZipFile(base, "w") as z:
                    for name in names:
                        z.writestr(name, b"invalid")
                with self.assertRaises(ValueError):
                    pack.create(base, output)
                self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
