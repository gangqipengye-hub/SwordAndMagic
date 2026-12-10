//=============================================================================
// SimpleQuestTracker.js
//=============================================================================
/*:
 * @plugindesc v1.0.3 公会委托追踪 HUD 与菜单委托板（基于开关与变量自动驱动）
 * @author RPG Maker MV 1.6.3 专家
 *
 * @param HudWidth
 * @text HUD 窗口宽度
 * @type number
 * @min 220
 * @max 480
 * @default 290
 * @desc 地图右上角委托追踪小窗的宽度（像素）。
 *
 * @param HudMargin
 * @text HUD 屏幕边距
 * @type number
 * @min 0
 * @max 64
 * @default 12
 * @desc HUD 距离屏幕右边缘与上边缘的像素间距。
 *
 * @param HudOpacity
 * @text HUD 窗口背景透明度
 * @type number
 * @min 0
 * @max 255
 * @default 185
 * @desc HUD 窗口背景不透明度（0-255，建议 170-210）。
 *
 * @param GuildSwitchId
 * @text 公会注册开关 ID
 * @type switch
 * @default 1
 * @desc 常规委托在注册后显示。旧引水所的调查可在注册前追踪。
 *
 * @param MenuCommandName
 * @text 主菜单命令名称
 * @type string
 * @default 委托板
 * @desc 显示在主菜单命令列表中的名称。
 *
 * @help
 * ============================================================================
 * 简介
 * ============================================================================
 * 本插件提供轻量级、零外部依赖的公会委托追踪系统，完全基于原版开关与变量
 * 自动判断委托状态，并在变量或开关发生变化时按需刷新界面（不每帧重绘）。
 *
 * ============================================================================
 * 内置委托配置说明（可在插件源码 QUEST_DATABASE 中自由扩展）
 * ============================================================================
 * 1. 清理东郊史莱姆
 *    - 接取开关：4 | 完成开关：5
 *    - 进度变量：3 / 物品ID 7（目标：4 个史莱姆凝胶）
 *
 * 2. 月光下的药草
 *    - 接取开关：6 | 完成开关：7
 *    - 进度变量：4 / 物品ID 8（目标：3 株月光草）
 *
 * 3. 调查矿坑异变
 *    - 接取开关：10 | 完成开关：12
 *    - 阶段开关：11（OFF 显示“深入矿坑击败巨像 (0/1)”，ON 显示“带回核心向会长汇报 (1/1)”）
 *
 * ============================================================================
 * 插件指令
 * ============================================================================
 *   QuestHudShow    显示地图右上角委托追踪 HUD（状态会写入存档）
 *   QuestHudHide    隐藏地图右上角委托追踪 HUD（状态会写入存档）
 * ============================================================================
 */

(function() {
    'use strict';

    var PLUGIN_NAME = 'SimpleQuestTracker';
    var params = PluginManager.parameters(PLUGIN_NAME);
    var HUD_WIDTH = Number(params['HudWidth'] || 290);
    var HUD_MARGIN = Number(params['HudMargin'] || 12);
    var HUD_OPACITY = Number(params['HudOpacity'] || 185);
    var GUILD_SWITCH_ID = Number(params['GuildSwitchId'] || 1);
    var MENU_COMMAND_NAME = String(params['MenuCommandName'] || '委托板');
    var WATERWORKS_QUEST_ID = 11;
    // Switch and variable ids shared with the chapter plugins. Values are unchanged.
    var DECISION = 11;
    var PUBLIC_ROUTE = 1;
    var SEALED_ROUTE = 2;
    var FLOW_DIR = 12;
    var HEARING_STEP = 13;
    var LINK_COUNT = 20;
    var HELD_TYPE = 21;
    var FIRST_SLOT = 22;
    var SLOT_COUNT = 4;
    var PLATE_TIMES = ['', '21:12', '21:24', '21:27', '21:30'];
    var WORK_POS = 26;
    var WORK_ON_MAIN = 1;
    var WORK_IN_SIDING = 2;
    var CASE_CLOSED = 78;
    var WEST_VALVE = 72;
    var SLUICE_DOOR = 73;
    var SLUICE_CLUES = [74, 75, 76];
    var TESTIMONY = 77;
    var PUBLIC_HALL = 12;
    var SERVICE_CHANNEL = 13;
    var HEARING_STARTED = 80;
    var HALL_GUARDS = [81, 82];
    var SERVICE_BOLT = 83;
    var ROUTE_DONE = 79;
    var SPIKES_OFF = 84;
    var SLUICE_DONE = 86;
    var SLUICE_EXHIBITS = [87, 88, 89];
    var ROSTER_READ = 90;
    var HELD_COPY = 91;
    var DIKE_DONE = 93;
    var CART_LOADED = 94;
    var CART_ARRIVED = 95;
    var RELAY_LINKED = 96;
    var DIKE_LOGS = [97, 98, 99];
    var WARD_MAP = 18;
    var LEDGER_DONE = 101;
    var PROOF_PRINTED = 102;
    var LANTERN_TAKEN = 103;
    var RUBBINGS = [104, 105, 106];
    var ORDER_READ = 107;
    var DUTY_MAP = 21;
    var BRIDGE_DONE = 109;
    var OLD_GATE_REFUSED = 111;
    var BRIDGE_CARD = 112;
    var TRIAL_DONE = 113;
    var SURVEY_NOTES = [114, 115, 116];
    var TUBE_FOUND = 117;
    var RULE_READ = 118;
    var OFFICE_MAP = 24;
    var TURNOUT_SWITCHED = 110;

    function countSwitches(ids) {
        var total = 0;
        for (var i = 0; i < ids.length; i++) total += Number($gameSwitches.value(ids[i]));
        return total;
    }

    function filledSlots() {
        var total = 0;
        for (var id = FIRST_SLOT; id < FIRST_SLOT + SLOT_COUNT; id++) {
            if ($gameVariables.value(id) > 0) total++;
        }
        return total;
    }

    function getMaxCount(varId, itemId) {
        var v = $gameVariables ? $gameVariables.value(varId) : 0;
        var itemCount = ($gameParty && $dataItems && $dataItems[itemId]) ? $gameParty.numItems($dataItems[itemId]) : 0;
        return Math.max(v, itemCount);
    }

    //=========================================================================
    // 委托数据定义（支持按相同结构继续向数组追加新委托）
    //=========================================================================
    var QUEST_DATABASE = [
        {
            id: 1,
            title: '清理东郊史莱姆',
            giver: '公会接待员',
            acceptSwitch: 4,
            completeSwitch: 5,
            reward: '25 EXP / 100 G / 精制铁剑 ×1',
            description: '东郊森林最近涌出大量史莱姆，张雪峰看了都连夜劝商队改行。请砍掉史莱姆并带回 4 份凝胶，练满一坤分钟就搞定！',
            getProgressInfo: function() {
                var current = Math.min(4, getMaxCount(3, 7));
                var target = 4;
                var ready = current >= target;
                var text = '收集史莱姆凝胶 (' + current + '/' + target + ')';
                if (ready) {
                    text += ' 可回公会交付';
                }
                return {
                    text: text,
                    ready: ready
                };
            }
        },
        {
            id: 2,
            title: '月光下的药草',
            giver: '公会接待员',
            acceptSwitch: 6,
            completeSwitch: 7,
            reward: '30 EXP / 180 G / 天际线魔导徽章',
            description: '教会存货只够撑一坤天了，急需东郊深处的 3 株月光草。遇到野猪请果断“元神启动”用冰锥风筝！',
            getProgressInfo: function() {
                var current = Math.min(3, getMaxCount(4, 8));
                var target = 3;
                var ready = current >= target;
                var text = '采集月光草 (' + current + '/' + target + ')';
                if (ready) {
                    text += ' 可回公会交付';
                }
                return {
                    text: text,
                    ready: ready
                };
            }
        },
        {
            id: 3,
            title: '调查矿坑异变',
            giver: '公会会长',
            acceptSwitch: 10,
            completeSwitch: 12,
            reward: '500 G / 晋升 E 级冒险者',
            description: '北方矿坑最近频传 114514 分贝怪响且魔像当街跳社会摇。单刷掉暴走巨像让它“曼巴 out”，即可晋升 E 级！',
            getProgressInfo: function() {
                var bossDefeated = $gameSwitches ? $gameSwitches.value(11) : false;
                if (!bossDefeated) {
                    return {
                        text: '深入矿坑击败巨像 (0/1)',
                        ready: false
                    };
                }
                return {
                    text: '带回核心向会长汇报 (1/1)',
                    ready: true
                };
            }
        },
        {
            id: 4,
            title: '连招特训：木桩试炼',
            giver: '连招试炼教官',
            acceptSwitch: 30,
            completeSwitch: 31,
            reward: '120 G / 木桩破限徽章 (暴击+10%)',
            description: '灰橡镇西南训练场立着一尊「战术连击木桩」，尝试用连砍 + 蓄力旋风斩 + 魔法一口气打出 8 连击或 320 爆发伤害！',
            getProgressInfo: function() {
                var best = $gameVariables ? $gameVariables.value(8) : 0;
                return {
                    text: '木桩爆发/8连击试炼 (最高 ' + best + ' 伤)',
                    ready: false
                };
            }
        },
        {
            id: 5,
            title: '切磋两年半坤剑客',
            giver: '鸡哥魔剑练习生',
            acceptSwitch: 42,
            completeSwitch: 33,
            reward: '背带破风剑 (ATK+16/AGI+6) / 85 EXP',
            description: '灰橡镇东河畔有位练了两年半铁山靠的魔剑练习生，用 L 举盾弹反他的紫球再一口气击败他！',
            getProgressInfo: function() {
                return {
                    text: '河畔比武切磋进行中 (0/1)',
                    ready: false
                };
            }
        },
        {
            id: 6,
            title: '夺回战术护具包',
            giver: '战术顾问艾琳',
            acceptSwitch: 30,
            completeSwitch: 36,
            reward: '120 G / 秘制红茶×2 / 战地干粮×2',
            description: '战术顾问艾琳委托你前往东郊森林击败哥布林投矛手，夺回被抢走的 2 份【战术护具补给包】！',
            getProgressInfo: function() {
                var cnt = ($gameParty && $dataItems && $dataItems[14]) ? $gameParty.numItems($dataItems[14]) : 0;
                var cur = Math.min(2, cnt);
                return {
                    text: '战术护具补给包 (' + cur + '/2)' + (cur >= 2 ? ' 可交任务' : ''),
                    ready: cur >= 2
                };
            }
        },
        {
            id: 7,
            title: '黑森林霸主讨伐',
            giver: '镇内悬赏传闻',
            acceptSwitch: 4,
            completeSwitch: 35,
            reward: '天际线·赤霄 (ATK+22) / 150 G',
            description: '东郊森林东南隐秘林地藏着一头会蓄力冲锋的【狂暴野猪领主】，用冰锥减速配合 Shift 闪避/L 举盾将其讨伐！',
            getProgressInfo: function() {
                return {
                    text: '东郊东南林地讨伐野猪领主 (0/1)',
                    ready: false
                };
            }
        },
        {
            id: 8,
            title: '王都遗迹机关调查',
            giver: '会长张雪峰',
            acceptSwitch: 43,
            completeSwitch: 52,
            reward: '圣堂皇家重盾 (全能弹反)',
            description: '从落日风车古道进入王都水门。引水所的结案决定走正门公验还是检修支渠。进入机关回廊后，启动金星和蓝月石板，前往星象中枢。',
            getProgressInfo: function() {
                var mapId = $gameMap ? $gameMap.mapId() : 0;
                var result = $gameVariables.value(DECISION);
                var routeDone = $gameSwitches.value(ROUTE_DONE);
                var hearing = $gameSwitches.value(HEARING_STARTED) ||
                    $gameSwitches.value(HALL_GUARDS[0]) ||
                    $gameSwitches.value(HALL_GUARDS[1]);
                if (!routeDone && (mapId === PUBLIC_HALL || (result === PUBLIC_ROUTE && hearing))) {
                    var cleared = countSwitches(HALL_GUARDS);
                    return { text: cleared === HALL_GUARDS.length ? '经公验铜门进入回廊' :
                        $gameSwitches.value(HEARING_STARTED) ? '击退守档卫兵 (' + cleared + '/2)' : '到正门公验台递交回执', ready: false };
                }
                var flow = $gameVariables.value(FLOW_DIR);
                var bolt = $gameSwitches.value(SERVICE_BOLT);
                if (!routeDone && (mapId === SERVICE_CHANNEL || (result === SEALED_ROUTE && (bolt || flow !== 0)))) {
                    if (!bolt) {
                        return { text: flow === 1 ? '到西室打开检修插销' : '引水向东，抬起西桥', ready: false };
                    }
                    return { text: flow === 2 ? '过东桥，打开检修盖板' : '引水向西，抬起东桥', ready: false };
                }
                if ($gameSwitches.value(CASE_CLOSED) && !routeDone) {
                    return { text: result === PUBLIC_ROUTE ? '去古道西门参加公验' : '去古道西门找检修支渠', ready: false };
                }
                if (mapId === 8 && routeDone && result === PUBLIC_ROUTE && !$gameSwitches.value(SPIKES_OFF)) {
                    return { text: '可拉动公验检修柄停用地刺', ready: false };
                }
                var doorA = ($gameSwitches && $gameSwitches.value(46) && $gameSwitches.value(47)) ? 1 : 0;
                var doorB = ($gameSwitches && $gameSwitches.value(49) && $gameSwitches.value(50)) ? 1 : 0;
                var boss = ($gameSwitches && $gameSwitches.value(52)) ? 1 : 0;
                return {
                    text: '解开机关门(' + (doorA + doorB) + '/2) 讨伐星象领主(' + boss + '/1)',
                    ready: boss === 1
                };
            }
        },
        {
            id: 9,
            title: '终极讨伐：深渊魔神',
            giver: '会长张雪峰 / 古老碑文',
            acceptSwitch: 52,
            completeSwitch: 53,
            reward: '黑·天际线·终焉 / D级勋章 / 1000 G',
            description: '击败星象暗影领主后开启王座传送门，装备【圣堂皇家重盾】弹反深渊魔神的暗黑魔球，彻底终结异世界危机！',
            getProgressInfo: function() {
                var done = ($gameSwitches && $gameSwitches.value(53)) ? 1 : 0;
                return {
                    text: '讨伐王座之间·远古深渊魔神 (' + done + '/1)',
                    ready: done === 1
                };
            }
        },
        {
            id: 10,
            title: '失落的王室铭牌',
            giver: '星象中枢石碑',
            acceptSwitch: 43,
            completeSwitch: 54,
            reward: '星辰魔导典 (+MP与秘法)',
            description: '王都遗迹·机关回廊东侧隐秘石室内藏有一块【王室铭牌】，在裂纹巨石与风车小径附近细心搜寻并带回给会长或交付碑文！',
            getProgressInfo: function() {
                var hasPlaque = ($gameSwitches && $gameSwitches.value(51)) || ($gameParty && $gameParty.hasItem($dataItems[17]));
                var delivered = ($gameSwitches && $gameSwitches.value(54)) ? 1 : 0;
                if (delivered) {
                    return { text: '已上交王室铭牌', ready: true };
                }
                return {
                    text: hasPlaque ? '已拾取王室铭牌，可返回公会交付' : '机关回廊隐秘石室搜寻铭牌 (0/1)',
                    ready: !!hasPlaque
                };
            }
        },
        {
            id: WATERWORKS_QUEST_ID,
            title: '那晚没有钟声',
            giver: '档案员米拉',
            acceptSwitch: 71,
            completeSwitch: CASE_CLOSED,
            reward: '80 G / 初级治疗药 ×1',
            description: '循公会左侧的铁梯进入旧引水所。查清洪水当夜的第三名值班员，再把证词带回米拉身边。',
            getProgressInfo: function() {
                if ($gameSwitches.value(CASE_CLOSED)) {
                    return { text: '已更正旧引水所事故记录', ready: true };
                }
                if ($gameSwitches.value(TESTIMONY)) {
                    return { text: '带着证词回公会找米拉', ready: true };
                }
                if (!$gameSwitches.value(SLUICE_DOOR)) {
                    return {
                        text: $gameSwitches.value(WEST_VALVE) ? '关闭东阀，打开检修门' : '打开西阀，放走管内压力',
                        ready: false
                    };
                }
                var clues = countSwitches(SLUICE_CLUES);
                return {
                    text: clues === SLUICE_CLUES.length ? '三处线索已齐，询问露珂' : '记录现场线索 (' + clues + '/3)',
                    ready: false
                };
            }
        },
        {
            id: 12,
            title: '第三章 · 落闸人',
            giver: '档案员米拉',
            acceptSwitch: 85,
            completeSwitch: SLUICE_DONE,
            reward: '落闸令调查结案',
            description: '查清谁签发了提前落闸令。公开署名可进覆核庭质证，封存署名可进转运库核对底联。',
            getProgressInfo: function() {
                if ($gameSwitches.value(SLUICE_DONE)) {
                    return { text: '落闸案已归档', ready: true };
                }
                if ($gameVariables.value(DECISION) === PUBLIC_ROUTE) {
                    var found = countSwitches(SLUICE_EXHIBITS);
                    return { text: found < SLUICE_EXHIBITS.length ? '核对三件证物 (' + found + '/3)' :
                        '覆核庭入卷 (' + $gameVariables.value(HEARING_STEP) + '/3)', ready: false };
                }
                var next = $gameSwitches.value(HELD_COPY) ? '绕开巡灯，抄件送回南侧' :
                    $gameSwitches.value(ROSTER_READ) ? '穿过巡灯，去北室取底联' : '从西口查夜班交接簿';
                return { text: next, ready: false };
            }
        },
        {
            id: 13,
            title: '第四章 · 那晚的三副担架',
            giver: '档案员米拉',
            acceptSwitch: 92,
            completeSwitch: DIKE_DONE,
            reward: '北堤撤离记录',
            description: '查阅北堤接运坡或三站联络亭的记录，找到那晚的三副担架，向医师秦禾核对经过。',
            getProgressInfo: function() {
                if ($gameSwitches.value(DIKE_DONE)) return { text: '北堤医棚已归档', ready: true };
                if ($gameMap && $gameMap.mapId() === WARD_MAP) return { text: '向医师秦禾核对当夜记录', ready: true };
                if ($gameVariables.value(DECISION) === PUBLIC_ROUTE) {
                    var task = $gameSwitches.value(CART_ARRIVED) ? '去高台门找医师秦禾' :
                        $gameSwitches.value(CART_LOADED) ? '推着担架上高台格' : '把空担架推到中转格';
                    return { text: task, ready: false };
                }
                if (!$gameSwitches.value(RELAY_LINKED)) {
                    return { text: '转片接通三站 (' + $gameVariables.value(LINK_COUNT) + '/3)', ready: false };
                }
                var logs = countSwitches(DIKE_LOGS);
                return { text: logs === DIKE_LOGS.length ? '经维护门去找秦禾' : '收下三站原记 (' + logs + '/3)', ready: false };
            }
        },
        {
            id: 14,
            title: '第五章 · 夜签空栏',
            giver: '北堤医棚',
            acceptSwitch: 100,
            completeSwitch: LEDGER_DONE,
            reward: '夜签补写核验',
            description: '追查高台药车的放行记录，向岑望核对「人员已清」的笔迹和用途。',
            getProgressInfo: function() {
                if ($gameSwitches.value(LEDGER_DONE)) return { text: '夜签补写已归档', ready: true };
                if ($gameSwitches.value(ORDER_READ)) return { text: '向岑望核对补写经过', ready: true };
                var mapId = $gameMap ? $gameMap.mapId() : 0;
                if (mapId === DUTY_MAP) return { text: '查右桌的高台补药签', ready: false };
                if ($gameVariables.value(DECISION) === PUBLIC_ROUTE) {
                    if ($gameSwitches.value(PROOF_PRINTED)) return { text: '带校样从北门进值房', ready: false };
                    var filled = filledSlots();
                    var time = PLATE_TIMES[$gameVariables.value(HELD_TYPE)];
                    var proof = time ? '手持 ' + time + ' · ' + filled + '/4' :
                        filled === SLOT_COUNT ? '用手摇校印机试印' : '排四块字模 (' + filled + '/4)';
                    return { text: proof, ready: false };
                }
                if (!$gameSwitches.value(LANTERN_TAKEN)) return { text: '到值房副库领取侧照灯', ready: false };
                var traces = countSwitches(RUBBINGS);
                return { text: traces === RUBBINGS.length ? '从侧门去值房问岑望' : '侧照拓印 (' + traces + '/3)', ready: false };
            }
        },
        {
            id: 15,
            title: '第六章 · 桥上有车',
            giver: '北堤夜班值房',
            acceptSwitch: 108,
            completeSwitch: BRIDGE_DONE,
            reward: '北汛桥通行记录',
            description: '循第二趟药车的放行单追查单桥临规，向沈栖核对临规和续签的来历。',
            getProgressInfo: function() {
                if ($gameSwitches.value(BRIDGE_DONE)) return { text: '单桥临规已归档', ready: true };
                if ($gameSwitches.value(RULE_READ)) return { text: '向沈栖核对旧规', ready: true };
                var mapId = $gameMap ? $gameMap.mapId() : 0;
                if (mapId === OFFICE_MAP) return { text: '去右桌读夜规续签单', ready: false };
                if ($gameVariables.value(DECISION) === PUBLIC_ROUTE) {
                    if ($gameSwitches.value(TRIAL_DONE)) return { text: '带试行记录进值房', ready: false };
                    var pos = $gameVariables.value(WORK_POS);
                    if (pos === WORK_ON_MAIN) return { text: '把检修车退回轨岔', ready: false };
                    if (pos !== WORK_IN_SIDING) {
                        return {
                            text: $gameSwitches.value(TURNOUT_SWITCHED) ? '调检修车进北侧避让湾' : '把轨岔拨向北侧避让湾',
                            ready: false
                        };
                    }
                    if (!$gameSwitches.value(OLD_GATE_REFUSED)) return { text: '试旧闸，留下拒放记录', ready: false };
                    return { text: $gameSwitches.value(BRIDGE_CARD) ? '用桥牌放行药车' : '在凭据夹换用桥牌', ready: false };
                }
                if ($gameSwitches.value(TUBE_FOUND)) return { text: '带临规原稿进值房', ready: false };
                var notes = countSwitches(SURVEY_NOTES);
                return { text: notes === SURVEY_NOTES.length ? '对照三份测记勘验桥砖' : '核对三站测记 (' + notes + '/3)', ready: false };
            }
        }
    ];

    //=========================================================================
    // 委托状态计算工具
    //=========================================================================
    var QuestManager = {
        getQuestState: function(quest) {
            if (!$gameSwitches) {
                return 'unaccepted';
            }
            var accepted = $gameSwitches.value(quest.acceptSwitch);
            var completed = $gameSwitches.value(quest.completeSwitch);
            if (completed) {
                return 'completed';
            }
            if (accepted) {
                var info = quest.getProgressInfo();
                return info.ready ? 'ready' : 'in_progress';
            }
            return 'unaccepted';
        },

        isQuestActive: function(quest) {
            var state = this.getQuestState(quest);
            return state === 'in_progress' || state === 'ready';
        },

        getActiveQuests: function() {
            var list = [];
            for (var i = 0; i < QUEST_DATABASE.length; i++) {
                if (this.isQuestActive(QUEST_DATABASE[i])) {
                    list.push(QUEST_DATABASE[i]);
                }
            }
            return list;
        },

        getBoardQuests: function() {
            var list = [];
            for (var i = 0; i < QUEST_DATABASE.length; i++) {
                var state = this.getQuestState(QUEST_DATABASE[i]);
                if (state !== 'unaccepted') {
                    list.push(QUEST_DATABASE[i]);
                }
            }
            return list;
        },

        getPrimaryActiveQuest: function() {
            var activeList = this.getActiveQuests();
            if (activeList.length === 0) {
                return null;
            }
            if ($gameSystem) {
                var trackedId = $gameSystem.getTrackedQuestId();
                if (trackedId) {
                    for (var i = 0; i < activeList.length; i++) {
                        if (activeList[i].id === trackedId) {
                            return activeList[i];
                        }
                    }
                }
            }
            return activeList[0];
        },

        getStateLabel: function(state) {
            switch (state) {
                case 'ready':
                    return '可交付';
                case 'in_progress':
                    return '进行中';
                case 'completed':
                    return '已完成';
                default:
                    return '未接取';
            }
        },

        getStateColor: function(state) {
            switch (state) {
                case 'ready':
                    return '#ffd700';
                case 'in_progress':
                    return '#66d9ff';
                case 'completed':
                    return '#7ae582';
                default:
                    return '#aaaaaa';
            }
        }
    };

    //=========================================================================
    // 开关 / 变量 / 物品变更脏标记（避免每帧重绘）
    //=========================================================================
    var _questDataRevision = 1;

    var _Game_Switches_onChange = Game_Switches.prototype.onChange;
    Game_Switches.prototype.onChange = function() {
        _Game_Switches_onChange.call(this);
        _questDataRevision++;
    };

    var _Game_Switches_setValue = Game_Switches.prototype.setValue;
    Game_Switches.prototype.setValue = function(switchId, value) {
        var oldVal = this.value(switchId);
        _Game_Switches_setValue.call(this, switchId, value);
        if (!oldVal && Boolean(value) && $gameSystem) {
            for (var i = 0; i < QUEST_DATABASE.length; i++) {
                if (QUEST_DATABASE[i].acceptSwitch === switchId) {
                    $gameSystem.setTrackedQuestId(QUEST_DATABASE[i].id);
                    break;
                }
            }
        }
    };

    var _Game_Variables_onChange = Game_Variables.prototype.onChange;
    Game_Variables.prototype.onChange = function() {
        _Game_Variables_onChange.call(this);
        _questDataRevision++;
    };

    var _Game_Party_gainItem = Game_Party.prototype.gainItem;
    Game_Party.prototype.gainItem = function(item, amount, includeEquip) {
        _Game_Party_gainItem.call(this, item, amount, includeEquip);
        _questDataRevision++;
    };

    //=========================================================================
    // $gameSystem 存档兼容扩展
    //=========================================================================
    var _Game_System_initialize = Game_System.prototype.initialize;
    Game_System.prototype.initialize = function() {
        _Game_System_initialize.call(this);
        this._questHudVisible = true;
        this._trackedQuestId = null;
    };

    Game_System.prototype.isQuestHudVisible = function() {
        if (this._questHudVisible === undefined) {
            this._questHudVisible = true;
        }
        return this._questHudVisible;
    };

    Game_System.prototype.setQuestHudVisible = function(visible) {
        this._questHudVisible = Boolean(visible);
        _questDataRevision++;
    };

    Game_System.prototype.getTrackedQuestId = function() {
        return this._trackedQuestId || null;
    };

    Game_System.prototype.setTrackedQuestId = function(questId) {
        this._trackedQuestId = questId;
        _questDataRevision++;
    };

    //=========================================================================
    // 插件指令
    //=========================================================================
    var _Game_Interpreter_pluginCommand = Game_Interpreter.prototype.pluginCommand;
    Game_Interpreter.prototype.pluginCommand = function(command, args) {
        _Game_Interpreter_pluginCommand.call(this, command, args);
        if (!command) {
            return;
        }
        var cmd = command.trim();
        if (cmd === 'QuestHudShow') {
            if ($gameSystem) {
                $gameSystem.setQuestHudVisible(true);
            }
        } else if (cmd === 'QuestHudHide') {
            if ($gameSystem) {
                $gameSystem.setQuestHudVisible(false);
            }
        }
    };

    //=========================================================================
    // 地图右上角委托追踪小窗：Window_QuestHud
    //=========================================================================
    function Window_QuestHud() {
        this.initialize.apply(this, arguments);
    }

    Window_QuestHud.prototype = Object.create(Window_Base.prototype);
    Window_QuestHud.prototype.constructor = Window_QuestHud;

    Window_QuestHud.prototype.initialize = function() {
        var width = HUD_WIDTH;
        var height = this.fittingHeight(2) + 8;
        var x = Graphics.boxWidth - width - HUD_MARGIN;
        var y = HUD_MARGIN;
        Window_Base.prototype.initialize.call(this, x, y, width, height);
        this.opacity = HUD_OPACITY;
        this._lastRevision = -1;
        this._lastSnapshot = '';
        this.visible = false;
        this.refreshIfNeeded();
    };

    Window_QuestHud.prototype.standardPadding = function() {
        return 10;
    };

    Window_QuestHud.prototype.lineHeight = function() {
        return 26;
    };

    Window_QuestHud.prototype.standardFontSize = function() {
        return 18;
    };

    Window_QuestHud.prototype.update = function() {
        Window_Base.prototype.update.call(this);
        if ($gameMessage.scrollMode()) {
            this.visible = false;
            this._lastRevision = -1;
            return;
        }
        if (this._lastRevision !== _questDataRevision) {
            this.refreshIfNeeded();
        }
    };

    Window_QuestHud.prototype.refreshIfNeeded = function() {
        this._lastRevision = _questDataRevision;

        var hudEnabled = $gameSystem ? $gameSystem.isQuestHudVisible() : true;
        var guildRegistered = $gameSwitches ? $gameSwitches.value(GUILD_SWITCH_ID) : false;
        var quest = hudEnabled ? QuestManager.getPrimaryActiveQuest() : null;
        if (quest && !guildRegistered && quest.id !== WATERWORKS_QUEST_ID) quest = null;

        if (!quest) {
            this.visible = false;
            this._lastSnapshot = 'HIDDEN';
            return;
        }

        var progress = quest.getProgressInfo();
        var activeCount = QuestManager.getActiveQuests().length;
        var snapshot = [
            'VISIBLE',
            quest.id,
            quest.title,
            progress.text,
            progress.ready ? '1' : '0',
            activeCount
        ].join('|');

        this.visible = true;
        if (this._lastSnapshot !== snapshot) {
            this._lastSnapshot = snapshot;
            this.drawQuestContent(quest, progress, activeCount);
        }
    };

    Window_QuestHud.prototype.drawQuestContent = function(quest, progress, activeCount) {
        this.contents.clear();
        var cw = this.contentsWidth();
        var lh = this.lineHeight();

        this.contents.gradientFillRect(0, 0, cw, lh, 'rgba(255, 215, 0, 0.16)', 'rgba(255, 215, 0, 0.02)', false);
        this.contents.fillRect(0, lh + 1, cw, 1, 'rgba(255, 255, 255, 0.22)');

        this.contents.fontSize = 18;
        this.changeTextColor('#ffd700');
        var badgeText = activeCount > 1 ? (' [+' + (activeCount - 1) + ']') : '';
        var badgeWidth = badgeText ? this.textWidth(badgeText) : 0;
        this.drawText('◆ ' + quest.title, 2, 0, cw - badgeWidth - 4, 'left');

        if (badgeText) {
            this.contents.fontSize = 14;
            this.changeTextColor('#b0c4de');
            this.drawText(badgeText, 0, 1, cw - 2, 'right');
        }

        this.contents.fontSize = 16;
        this.changeTextColor(progress.ready ? '#7ae582' : '#ffffff');
        this.drawText(progress.text, 2, lh + 5, cw - 4, 'left');

        this.resetFontSettings();
    };

    //=========================================================================
    // Scene_Map 挂载 HUD（置于消息窗口下方，避免遮挡对话）
    //=========================================================================
    var _Scene_Map_createAllWindows = Scene_Map.prototype.createAllWindows;
    Scene_Map.prototype.createAllWindows = function() {
        _Scene_Map_createAllWindows.call(this);
        this.createQuestHudWindow();
    };

    Scene_Map.prototype.createQuestHudWindow = function() {
        this._questHudWindow = new Window_QuestHud();
        var msgIndex = this._windowLayer.children.indexOf(this._messageWindow);
        if (msgIndex >= 0) {
            this._windowLayer.addChildAt(this._questHudWindow, msgIndex);
        } else {
            this.addWindow(this._questHudWindow);
        }
    };

    //=========================================================================
    // 主菜单增加「委托板」命令
    //=========================================================================
    var _Window_MenuCommand_addOriginalCommands = Window_MenuCommand.prototype.addOriginalCommands;
    Window_MenuCommand.prototype.addOriginalCommands = function() {
        _Window_MenuCommand_addOriginalCommands.call(this);
        this.addCommand(MENU_COMMAND_NAME, 'questBoard', true);
    };

    var _Scene_Menu_createCommandWindow = Scene_Menu.prototype.createCommandWindow;
    Scene_Menu.prototype.createCommandWindow = function() {
        _Scene_Menu_createCommandWindow.call(this);
        this._commandWindow.setHandler('questBoard', this.commandQuestBoard.bind(this));
    };

    Scene_Menu.prototype.commandQuestBoard = function() {
        SceneManager.push(Scene_QuestBoard);
    };

    //=========================================================================
    // 委托板左侧列表窗口：Window_QuestList
    //=========================================================================
    function Window_QuestList() {
        this.initialize.apply(this, arguments);
    }

    Window_QuestList.prototype = Object.create(Window_Selectable.prototype);
    Window_QuestList.prototype.constructor = Window_QuestList;

    Window_QuestList.prototype.initialize = function(x, y, width, height) {
        Window_Selectable.prototype.initialize.call(this, x, y, width, height);
        this._data = [];
        this._detailWindow = null;
        this.refresh();
        if (this._data.length > 0) {
            this.select(0);
        } else {
            this.select(-1);
        }
        this.activate();
    };

    Window_QuestList.prototype.setDetailWindow = function(detailWindow) {
        this._detailWindow = detailWindow;
        this.updateDetail();
    };

    Window_QuestList.prototype.maxItems = function() {
        return this._data ? this._data.length : 0;
    };

    Window_QuestList.prototype.item = function() {
        var index = this.index();
        return (this._data && index >= 0) ? this._data[index] : null;
    };

    Window_QuestList.prototype.refresh = function() {
        this._data = QuestManager.getBoardQuests();
        this.createContents();
        this.drawAllItems();
    };

    Window_QuestList.prototype.drawItem = function(index) {
        var quest = this._data[index];
        if (!quest) {
            return;
        }
        var rect = this.itemRectForText(index);
        var state = QuestManager.getQuestState(quest);
        var stateLabel = '[' + QuestManager.getStateLabel(state) + ']';
        var stateColor = QuestManager.getStateColor(state);

        this.contents.fontSize = 18;
        this.changeTextColor(stateColor);
        var labelWidth = this.textWidth(stateLabel);
        this.drawText(stateLabel, rect.x, rect.y, rect.width, 'right');

        this.contents.fontSize = 20;
        this.changeTextColor(state === 'completed' ? '#bbbbbb' : '#ffffff');
        this.drawText(quest.title, rect.x, rect.y, rect.width - labelWidth - 8, 'left');
        this.resetFontSettings();
    };

    Window_QuestList.prototype.select = function(index) {
        Window_Selectable.prototype.select.call(this, index);
        this.updateDetail();
    };

    Window_QuestList.prototype.updateDetail = function() {
        if (this._detailWindow) {
            this._detailWindow.setQuest(this.item());
        }
    };

    //=========================================================================
    // 委托板右侧详情窗口：Window_QuestDetail
    //=========================================================================
    function Window_QuestDetail() {
        this.initialize.apply(this, arguments);
    }

    Window_QuestDetail.prototype = Object.create(Window_Base.prototype);
    Window_QuestDetail.prototype.constructor = Window_QuestDetail;

    Window_QuestDetail.prototype.initialize = function(x, y, width, height) {
        Window_Base.prototype.initialize.call(this, x, y, width, height);
        this._quest = null;
        this.refresh();
    };

    Window_QuestDetail.prototype.setQuest = function(quest) {
        if (this._quest !== quest) {
            this._quest = quest;
            this.refresh();
        }
    };

    Window_QuestDetail.prototype.refresh = function() {
        this.contents.clear();
        var cw = this.contentsWidth();
        var ch = this.contentsHeight();

        if (!this._quest) {
            this.changeTextColor('#aaaaaa');
            var emptyMsg = ($gameSwitches && !$gameSwitches.value(GUILD_SWITCH_ID))
                ? '尚未在冒险者公会注册，请先前往公会登记。'
                : '当前暂无已接取或已完成的委托。';
            this.drawText(emptyMsg, 0, Math.floor((ch - this.lineHeight()) / 2), cw, 'center');
            this.resetFontSettings();
            return;
        }

        var quest = this._quest;
        var state = QuestManager.getQuestState(quest);
        var stateLabel = '【' + QuestManager.getStateLabel(state) + '】';
        var stateColor = QuestManager.getStateColor(state);
        var y = 4;
        var lh = this.lineHeight();

        this.contents.fontSize = 24;
        this.changeTextColor(stateColor);
        var badgeW = this.textWidth(stateLabel);
        this.drawText(stateLabel, 0, y, cw, 'right');

        this.changeTextColor('#ffd700');
        this.drawText(quest.title, 0, y, cw - badgeW - 8, 'left');
        y += lh + 6;

        this.contents.fillRect(0, y, cw, 2, 'rgba(255, 215, 0, 0.35)');
        y += 12;

        this.contents.fontSize = 20;
        this.changeTextColor('#8ecae6');
        this.drawText('发布人：', 0, y, 100, 'left');
        this.changeTextColor('#ffffff');
        this.drawText(quest.giver, 96, y, cw - 96, 'left');
        y += lh + 4;

        this.changeTextColor('#8ecae6');
        this.drawText('委托报酬：', 0, y, 115, 'left');
        this.changeTextColor('#ffd166');
        this.drawText(quest.reward, 112, y, cw - 112, 'left');
        y += lh + 8;

        this.changeTextColor('#8ecae6');
        this.drawText('委托详情：', 0, y, cw, 'left');
        y += lh;

        this.contents.fontSize = 19;
        this.changeTextColor('#e8e8e8');
        y = this.drawWrappedText(quest.description, 8, y, cw - 16, 28);
        y += 14;

        this.contents.fillRect(0, y, cw, 1, 'rgba(255, 255, 255, 0.2)');
        y += 12;

        this.contents.fontSize = 20;
        this.changeTextColor('#8ecae6');
        this.drawText('当前进度：', 0, y, cw, 'left');
        y += lh;

        if (state === 'completed') {
            this.changeTextColor('#7ae582');
            this.drawText('✔ 该委托已圆满完成并交付。', 8, y, cw - 16, 'left');
        } else {
            var info = quest.getProgressInfo();
            this.changeTextColor(info.ready ? '#ffd700' : '#ffffff');
            this.drawText('• ' + info.text, 8, y, cw - 16, 'left');
        }

        this.resetFontSettings();
    };

    Window_QuestDetail.prototype.drawWrappedText = function(text, x, y, maxWidth, lineHeight) {
        var str = String(text || '');
        var line = '';
        var currentY = y;
        for (var i = 0; i < str.length; i++) {
            var ch = str.charAt(i);
            if (ch === '\n') {
                this.drawText(line, x, currentY, maxWidth, 'left');
                currentY += lineHeight;
                line = '';
                continue;
            }
            var testLine = line + ch;
            if (this.textWidth(testLine) > maxWidth && line.length > 0) {
                this.drawText(line, x, currentY, maxWidth, 'left');
                currentY += lineHeight;
                line = ch;
            } else {
                line = testLine;
            }
        }
        if (line.length > 0) {
            this.drawText(line, x, currentY, maxWidth, 'left');
            currentY += lineHeight;
        }
        return currentY;
    };

    //=========================================================================
    // 委托板场景：Scene_QuestBoard
    //=========================================================================
    function Scene_QuestBoard() {
        this.initialize.apply(this, arguments);
    }

    Scene_QuestBoard.prototype = Object.create(Scene_MenuBase.prototype);
    Scene_QuestBoard.prototype.constructor = Scene_QuestBoard;

    Scene_QuestBoard.prototype.initialize = function() {
        Scene_MenuBase.prototype.initialize.call(this);
    };

    Scene_QuestBoard.prototype.create = function() {
        Scene_MenuBase.prototype.create.call(this);
        this.createHeaderWindow();
        this.createBoardWindows();
    };

    Scene_QuestBoard.prototype.createHeaderWindow = function() {
        var height = this.calcWindowHeight(1, false);
        this._headerWindow = new Window_Base(0, 0, Graphics.boxWidth, height);
        this._headerWindow.contents.fontSize = 22;
        this._headerWindow.changeTextColor('#ffd700');
        this._headerWindow.drawText('冒险者公会 · 委托板', 8, 0, this._headerWindow.contentsWidth() - 16, 'left');
        this._headerWindow.contents.fontSize = 16;
        this._headerWindow.changeTextColor('#cccccc');
        this._headerWindow.drawText('↑↓ 选择委托   ESC / 右键 返回', 8, 2, this._headerWindow.contentsWidth() - 16, 'right');
        this._headerWindow.resetFontSettings();
        this.addWindow(this._headerWindow);
    };

    Scene_QuestBoard.prototype.createBoardWindows = function() {
        var topY = this._headerWindow.height;
        var bodyHeight = Graphics.boxHeight - topY;
        var listWidth = Math.floor(Graphics.boxWidth * 0.38);
        var detailWidth = Graphics.boxWidth - listWidth;

        this._listWindow = new Window_QuestList(0, topY, listWidth, bodyHeight);
        this._detailWindow = new Window_QuestDetail(listWidth, topY, detailWidth, bodyHeight);

        this._listWindow.setDetailWindow(this._detailWindow);
        this._listWindow.setHandler('ok', this.onQuestOk.bind(this));
        this._listWindow.setHandler('cancel', this.popScene.bind(this));

        this.addWindow(this._listWindow);
        this.addWindow(this._detailWindow);
    };

    Scene_QuestBoard.prototype.onQuestOk = function() {
        var quest = this._listWindow.item();
        if (quest && QuestManager.isQuestActive(quest) && $gameSystem) {
            $gameSystem.setTrackedQuestId(quest.id);
        }
        this._listWindow.activate();
    };

    if (typeof globalThis !== 'undefined' && globalThis.__SIMPLE_QUEST_TRACKER_TEST__) {
        globalThis.__SIMPLE_QUEST_TRACKER_TEST__ = {
            QUEST_DATABASE: QUEST_DATABASE,
            QuestManager: QuestManager,
            Window_QuestHud: Window_QuestHud,
            questDataRevision: function() { return _questDataRevision; }
        };
    }
})();
