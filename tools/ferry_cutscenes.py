"""Original game adaptation of the Gemini Neon High cutscene draft."""

from build_bell_mainline import PUBLIC, SEALED
from build_bell_story import command, se, talk, text

QIN = ("医师秦禾", "People1", 5)
WEST = ("西栈值守卫苔", "People2", 2)
YU = ("老闸工余舟", "People2", 4)


def cutscene(route, available_se=()):
    """MV event fragment. The parent event owns page state and the terminator."""
    if route not in (PUBLIC, SEALED):
        raise ValueError("Unknown ferry route")
    sounds = set(available_se)

    def cue(name, fallback):
        return [se(name, 72)] if name in sounds else text(fallback)

    crossing = [
        *cue("Water2", "南闸，夜。水砸在石拱上。顶杆下面只剩一道白印。"),
        *text("余舟在闸内反握手柄。卫苔从外面伸手，差了半臂。"),
        *talk(WEST, "别等我了。你先松手，我能过去。"),
        *talk(YU, "你还差半步。别回头。"),
        command(230, 36),
        *cue("Gate2", "鞋跟刚越过门槛，闸板重重落了下来。"),
        command(230, 45),
        *talk(QIN, "他们从下游把他送到医棚。卫苔，他没有撑过来。"),
        *text("天亮。卫苔用两只手捧住余舟留下的杯子。她是最后一个过来的。"),
    ]
    if route == PUBLIC:
        return [*crossing,
                *talk(WEST, "我愿意签名。写清是余舟让我先走，也写清顶杆为什么撑不住。",
                      "不能把下一班的命也挂在一只手上。")]
    return [*crossing,
            *talk(WEST, "先把石槽坏了这件事报出去。我的名字和他说的话，我想自己留一晚。",
                  "等我想讲的时候，别替我把那一句写成别的。"),
            *text("秦禾把经过和人名分成两页。卫苔拿走自己的那一页。")]
