# 剑与魔法：黑·天际线

《剑与魔法：黑·天际线》是一款使用 RPG Maker MV 制作的动作 RPG。这个仓库公开 v4.9.9 的剧情稿、地图事件生成脚本、游戏专用插件和回归测试。可以直接阅读剧本和实现，也可以把源码叠加到已有的、可编辑的《剑与魔法》工程中。

v4.9.6 改进了移动和闪避。混按方向时，最后新按下的方向优先。提前输入的转向会在落脚或翻滚结束时执行。闪避冷却最后 6 帧内再按一次 Shift，冷却结束即可接下一次闪避。

v4.9.7 在墙角会沿仍按住的侧向移动，转向一旦可走就接上。松盾与转向同帧时会立即更新朝向。快速点按 Shift 也会记录，鼠标指定新走位时会取消之前排队的闪避。

v4.9.8 允许在翻滚中预按挥剑，角色落地转向后再出剑。剑技冷却最后 6 帧内的短按可接一次挥剑，长按仍可蓄力旋风斩。空格在可交互对象前仍用于交互。

v4.9.9 会在敌人的攻击结算前处理当帧的举盾和闪避。玩家同时按住两个方向，主方向撞上墙时，闪避可沿仍按住的可通行侧向发出。

## 第七章

《雨夜空牌》接续第六章。公开线要调总闸和岔闸，同时保证桥道与低棚安全。封存线要带着离桥时刻及验钩拓印逐站交接，不公开原证词。

先复制已完成第六章的可编辑工程，再从仓库根目录执行 `python tools/build_watch_chapter.py`。生成器改写地图事件和系统编号，不需要新增素材，不改插件、图片、音乐或玩家存档。旧工程若已用地图 25–26、开关 119–123 或变量 27–29，生成器会拒绝覆盖冲突。重复运行不会再次递增工程版本；重新生成第六章后，请再生成第七章。

入口：第六章结案后，去北堤桥运值房查看「沈栖的雨夜值班条」，或在公会「桥运夜规案卷」选择「接续雨夜空牌」。

源级回归：`python tools/test_watch_chapter.py`。本机有完整素材与两份旧工程时，运行 `python tools/playtest_watch_chapter.py path-to-updated-game --baseline path-to-v4.9.7 --chapter-five path-to-v4.8`，从实打的旧存档验证。仓库不附 Windows 试玩包。已有 v4.9.7 Windows ZIP 时，也可运行 `python tools/package_watch_chapter.py path-to-v4.9.7.zip`，从本地原包生成独立的第七章预览包。工具验证所有未修改文件的 SHA-256，不覆盖原包，且不复制个人存档。预览包保留原包里的运行时，不带入本仓库 v4.9.8 与 v4.9.9 的战斗插件。

## 第八章

先生成第七章，再运行 `python tools/build_first_ferry.py`。结案后，公开线在分水房读「清晨待复的双刻单」，封存线在交岗廊读「清晨待发的双点空牌」。剧情分别接续低棚自己的水尺与露珂的验记；源码测试运行 `python tools/test_first_ferry.py`。第七、八章可从原始 v4.9.7 Windows ZIP 一次生成：

`python tools/package_watch_chapter.py --include-ferry "path-to-v4.9.7.zip"`

默认在原包旁生成 `SwordAndMagic_Win_Chapters7-8_Preview.zip`；不带此选项时仍只打包第七章。两种模式都不覆盖已有文件，保留原有图像、音乐和运行时，并从新包排除个人存档。解压后运行 `Game.exe`；不要把未确认发行授权的完整包上传到仓库。

## 第九章

先生成第八章，再运行 `python tools/build_second_hand.py`。结案后，公开线在晨渡公验台读「交班待贴的第二手柄单」，封存线在晨渡交接栈读「交班待挂的技术页」。两条线沿用变量 11，不重开选择。余舟没有从南闸外侧过来。源码测试运行 `python tools/test_second_hand.py`。

## 剧本

- [那晚没有钟声](剧本-那晚没有钟声.md)
- [王都回执](剧本-王都回执.md)
- [第三章 · 落闸人](剧本-落闸人.md)
- [三站回音](剧本-三站回音.md)
- [第四章 · 那晚的三副担架](剧本-那晚的三副担架.md)
- [第五章 · 夜签空栏](剧本-夜签空栏.md)
- [第六章 · 桥上有车](剧本-桥上有车.md)
- [第七章 · 雨夜空牌](剧本-雨夜空牌.md)
- [第八章 · 第一班渡船](剧本-第一班渡船.md)
- [第八章 · 最后一个过桥的人（过场分镜）](过场分镜-最后一个过桥的人.md)
- [第九章 · 第二只手](剧本-第二只手.md)

## 本地开发

需要已经合法取得的 RPG Maker MV 和一份可编辑的《剑与魔法》v4.8 工程。v4.6 和 v4.7 工程可按下列步骤升级。将工程放到本地 `game/`，保留原有引擎、素材及插件配置，并叠加仓库 `game/js/plugins/` 下的游戏专用插件。在仓库根目录执行下面的步骤。

1. v4.6 工程先运行 `python tools/build_north_dike.py`，生成第四章地图并启用 `DikeFieldwork`。
2. v4.7 工程接着运行 `python tools/build_closure_chapter.py`，生成第五章地图并启用 `NightLedger`。
3. v4.8 工程运行 `python tools/build_bridge_chapter.py`，生成第六章地图并启用 `NightBridge`。
4. 第五章结案后，在值房调查「第二趟药车放行单」，或从公会的「桥运夜规案卷」接续。公开线要操作轨道开关与摇柄。封存线依据三份记录找位置，走到线索交点后按 E。

第六章《桥上有车》以第五章为基础。若本地工程已装有《天亮前的交接》，请选择第五章的备份作为起点，两份第六章使用相同的地图编号。

## 验证

故事逻辑测试可直接运行 `python tools/test_river_replies.py`。浏览器试玩测试需要 Python Playwright 和 Microsoft Edge。下列命令接受本地工程的 `game/` 或打包游戏的 `www/` 目录。

```text
python tools/playtest_action_feel.py path-to-game-or-www
python tools/playtest_direction_aliases.py path-to-game-or-www
python tools/playtest_movement_chords.py path-to-game-or-www
python tools/playtest_dodge_buffer.py path-to-game-or-www
python tools/playtest_corner_walk.py path-to-game-or-www --baseline path-to-v4.9.6-www
python tools/playtest_dodge_transitions.py path-to-game-or-www --baseline path-to-v4.9.6-www
python tools/playtest_combat_landing.py path-to-game-or-www --baseline path-to-v4.9.7-www
python tools/playtest_mine_boss.py path-to-game-or-www --baseline path-to-v4.9.8-www
python tools/playtest_action_save_migration.py path-to-game-or-www --baseline path-to-original-v4.9-www
python tools/playtest_sluice_chapter.py path-to-game-or-www
python tools/playtest_north_dike.py path-to-game-or-www
python tools/playtest_closure_chapter.py path-to-game-or-www
python tools/playtest_bridge_chapter.py path-to-game-or-www --baseline path-to-v4.8-www
python tools/playtest_dike_migration.py path-to-v4.6-www path-to-v4.7-www
python tools/verify_mv_release.py path-to-packaged-www path-to-release-zip
```

`SOURCE-SHA256.json` 记录 Git 中源码文件的 SHA-256 校验值。

## 分发与授权

RPG Maker MV 引擎、素材、可执行试玩包及个人存档均需留在本地。引用这些资源的名称和编号随剧情及工具代码保留。使用引擎和自带资源须遵守 [RPG Maker MV 用户协议](https://www.rpgmakerweb.com/eula#rpg-maker-mv-eula)。本仓库当前未附开放源码许可证。
