"""Add the post-Chapter-Three quest to an explicitly selected MV test copy."""
import argparse
import copy
import json
import os
import tempfile
from pathlib import Path

from build_bell_mainline import PUBLIC, SEALED, teleport, var_equals
from build_bell_story import DECISION, MIRA, choices, command, reserve, se, talk, text, when
from build_sluice_chapter import ARCHIVE, COURT, FINISHED

PROGRESS = 14
LABEL = "续章·三站回音进度"
MARKER = "SwordAndMagic / RiverReplies v1"
TITLE = "三站回音"
OPEN = "处理新到的回执"
BACK = "暂不处理"
PROMPTS = {
    PUBLIC: (
        ("公报把什么写错了？",
         "北站钟机 21:12 收令。露珂的回条写着 21:27 上岸。",
         ("签发人的姓名", "把接令和上岸压成了一个时刻", "两张回条的印章"),
         1, "对。21:12 接令，21:27 上岸。不能压成一个时刻。",
         "这两份记录能纠正的是时间顺序，不是姓名或印章。"),
        ("误印的旧公报送到了两站。怎么更正？",
         "让收到旧稿的人也能核对改了哪一行。",
         ("只换公会墙上的一张", "收回旧稿不留底", "留原稿，发附页勘误"),
         2, "勘误随新公报送往两站；旧稿及修订日期也留档。",
         "不能让已经收到旧稿的人无从核对。"),
    ),
    SEALED: (
        ("先把写着「机械打孔」的那联归给哪一站？",
         "北站是机械打孔；中站誊录登记；南站是撤出回条。",
         ("中站", "南站", "北站"), 2, "北站联入夹。钟机收令时刻对上了。",
         "找有机械打孔的那一站，不是誊录或撤出的站。"),
        ("第二联写着「誊录登记」。归给哪一站？",
         "北站负责打孔；中站誊录；南站记录撤出。",
         ("中站", "北站", "南站"), 0, "中站联入夹。誊录没有覆盖原收令时刻。",
         "这联证明的是再抄时间，不是打孔或撤出。"),
        ("最后一联写着「人员从南岸撤出」。归给哪一站？",
         "交付三站的副本只留撤出时刻，不附证人封套。",
         ("中站", "南站", "北站"), 1, "南站联入夹。三站收到各自的核验副本。",
         "认南岸的回条。证人封套一直留在原处。"),
    ),
}
OUTCOME = {
    PUBLIC: ("公开公报已勘误", "两站可对照旧稿与附页；错误时刻不再盖住证词。"),
    SEALED: ("三站核验已齐", "三站各自保存原时刻。署名仍由本人保管。"),
}


def sequence(route):
    prompts = PROMPTS[route]
    result = []
    for stage, (question, hint, labels, answer, correct, wrong) in enumerate(prompts):
        accepted = [command(122, PROGRESS, PROGRESS, 0, 0, stage + 1),
                    se("Book1"), *talk(MIRA, correct)]
        if stage + 1 == len(prompts):
            accepted += text("续章完成　" + TITLE, *OUTCOME[route])
        actions = [*talk(MIRA, question, hint), *choices(
            *((label, accepted if i == answer else talk(MIRA, wrong))
              for i, label in enumerate(labels)),
            (BACK, []),
        )]
        # Exit event processing after one attempt; the next interaction reads the saved step.
        result += when(var_equals(PROGRESS, stage), [*actions, command(115)])
    return [*result, *when(var_equals(PROGRESS, len(prompts)), text(*OUTCOME[route]),
                           talk(MIRA, "案卷页码异常。先保留原记录，请检查存档。"))]


def extend(guild, system):
    matches = [e for e in guild["events"] if e and e["name"] == "落闸案案卷"]
    if len(matches) != 1:
        raise ValueError("Expected one v4.6 guild docket.")
    if not system["variables"][DECISION]:
        raise ValueError("Missing legacy route variable.")
    if not system["switches"][FINISHED]:
        raise ValueError("Missing v4.6 completion switch.")
    reserve(system["variables"], PROGRESS, LABEL)
    endings = {PUBLIC: ("回覆核庭查看证物", teleport(COURT, 9, 12, 8)),
               SEALED: ("回转运库查看送达记录", teleport(ARCHIVE, 9, 13, 8))}
    d = matches[0]
    for route in (PUBLIC, SEALED):
        pages = [p for p in d["pages"] if (c := p["conditions"])["switch1Valid"]
                 and c["switch1Id"] == FINISHED
                 and c["variableValid"] and c["variableId"] == DECISION
                 and c["variableValue"] == route]
        if len(pages) != 1:
            raise ValueError("Expected a unique completed page for route " + str(route))
        actions = pages[0]["list"]
        baseline = [*choices(endings[route], ("合上案卷", [])), command(0)]
        extension = [command(108, MARKER), *choices(
            endings[route], (OPEN, sequence(route)), ("合上案卷", [])), command(0)]
        if actions[-len(extension):] == extension:
            continue
        if actions[-len(baseline):] != baseline:
            raise ValueError("Docket page already changed; refusing to overwrite.")
        actions[-len(baseline):] = extension


def proposal(root):
    data = root / "data"
    paths = [data / "Map002.json", data / "System.json"]
    if not (root / "Game.rpgproject").is_file():
        raise ValueError("Pass an editable MV project copy, not a release/ZIP.")
    if any(p.is_symlink() for p in [data, *paths]):
        raise ValueError("Refusing linked data files.")
    before = [json.loads(p.read_text(encoding="utf-8-sig")) for p in paths]
    next_ = copy.deepcopy(before)
    extend(*next_)
    if before != next_:
        next_[1]["versionId"] += 1
    return [(p, json.dumps(n, ensure_ascii=False, separators=(",", ":")) + "\n")
            for p, old, n in zip(paths, before, next_) if old != n]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("game_copy", type=Path)
    ap.add_argument("--apply", action="store_true", help="write changes to the disposable copy")
    opts = ap.parse_args()
    changed = proposal(opts.game_copy.resolve())
    if opts.apply:
        for path, content in changed:
            fd, tmp = tempfile.mkstemp(prefix=path.name + ".", dir=path.parent)
            try:
                with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
                    f.write(content)
                os.replace(tmp, path)
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
    print(("Applied: " if opts.apply else "Would update: ") + ", ".join(p.name for p, _ in changed)
          if changed else "No changes needed.")


if __name__ == "__main__":
    main()
