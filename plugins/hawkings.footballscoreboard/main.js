// 足球比分牌 · 岛仔插件（api 1 / runtime js / owner status）
// 数据：ESPN 公开足球记分板 + 打包在本插件里的 2026-27 赛季赛程。
// 关注球队在比分牌详情页的「选球队」里点选，支持全部 112 支球队与队徽。

const ACCENT = "#35D07F";
const SELECTED_FILL = "#D6F5E3";
const SELECTED_INK = "#07301E";
const PRE_COLOR = "#63A9FF";
const DANGER = "#FF7A7A";
const MINUTE = 60;
const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const CACHE_TTL_MS = 20 * 60 * 1000;
const LIVE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
// 一支球队的比赛开球后，赛程快照里没有对应实时数据时，按这个窗口判断「可能正在进行」。
const LIVE_WINDOW_MS = 120 * 60 * 1000;
const FOLLOW_LIMIT = 6;
// 主卡下面最多同屏展示这么多场直播；关注几支就看几场，不再固定砍到 3 场。
const LIVE_CHUNK_LIMIT = FOLLOW_LIMIT;
const PRE_TODAY_LIMIT = FOLLOW_LIMIT;
// 选球队页点满 6 支后，再点未关注的球队会给一句提示；提示只在这段时间内显示。
const PICKER_HINT_MS = 120 * 1000;

// 中文名 -> ESPN 英文队名关键字。英文名可直接填，不必查表。
const ALIASES = {
    "曼城": ["manchester city", "man city"],
    "曼联": ["manchester united", "man united"],
    "利物浦": ["liverpool"],
    "阿森纳": ["arsenal"],
    "切尔西": ["chelsea"],
    "热刺": ["tottenham", "spurs"],
    "纽卡": ["newcastle"],
    "纽卡斯尔": ["newcastle"],
    "维拉": ["aston villa"],
    "布莱顿": ["brighton"],
    "西汉姆": ["west ham"],
    "水晶宫": ["crystal palace"],
    "埃弗顿": ["everton"],
    "富勒姆": ["fulham"],
    "狼队": ["wolves", "wolverhampton"],
    "伯恩茅斯": ["bournemouth"],
    "布伦特福德": ["brentford"],
    "诺丁汉森林": ["nottingham forest"],
    "利兹联": ["leeds"],
    "伯恩利": ["burnley"],
    "桑德兰": ["sunderland"],
    "皇马": ["real madrid"],
    "巴萨": ["barcelona"],
    "马竞": ["atletico madrid", "atletico"],
    "塞维利亚": ["sevilla"],
    "皇家社会": ["real sociedad"],
    "毕尔巴鄂": ["athletic bilbao", "athletic club"],
    "瓦伦西亚": ["valencia"],
    "比利亚雷亚尔": ["villarreal"],
    "贝蒂斯": ["real betis", "betis"],
    "尤文": ["juventus", "juve"],
    "国米": ["inter milan", "internazionale"],
    "国际米兰": ["inter milan", "internazionale"],
    "米兰": ["ac milan", "milan"],
    "那不勒斯": ["napoli"],
    "罗马": ["as roma", "roma"],
    "拉齐奥": ["lazio"],
    "亚特兰大": ["atalanta"],
    "佛罗伦萨": ["fiorentina"],
    "拜仁": ["bayern munich", "bayern"],
    "多特": ["borussia dortmund", "dortmund"],
    "勒沃库森": ["bayer leverkusen", "leverkusen"],
    "莱比锡": ["rb leipzig", "leipzig"],
    "法兰克福": ["eintracht frankfurt", "frankfurt"],
    "斯图加特": ["stuttgart"],
    "门兴": ["monchengladbach", "gladbach"],
    "不莱梅": ["werder bremen", "bremen"],
    "巴黎": ["paris saint germain", "psg"],
    "巴黎圣日耳曼": ["paris saint germain", "psg"],
    "马赛": ["marseille"],
    "里昂": ["lyon"],
    "摩纳哥": ["monaco"],
    "里尔": ["lille"],
    "本菲卡": ["benfica"],
    "波尔图": ["porto"],
    "葡萄牙体育": ["sporting cp", "sporting lisbon"],
    "阿贾克斯": ["ajax"],
    "埃因霍温": ["psv"],
    "费耶诺德": ["feyenoord"],
    "凯尔特人": ["celtic"],
    "流浪者": ["rangers"],
    "加拉塔萨雷": ["galatasaray"],
    "费内巴切": ["fenerbahce"],
    "贝西克塔斯": ["besiktas"],
    "上海海港": ["shanghai port"],
    "上海申花": ["shanghai shenhua"],
    "北京国安": ["beijing guoan"],
    "山东泰山": ["shandong taishan"],
    "成都蓉城": ["chengdu rongcheng"],
    "武汉三镇": ["wuhan three towns"],
    "天津津门虎": ["tianjin jinmen tiger"],
    "浙江队": ["zhejiang"],
    "青岛西海岸": ["qingdao west coast"],
    "青岛海牛": ["qingdao hainiu"],
    "长春亚泰": ["changchun yatai"],
    "深圳新鹏城": ["shenzhen peng city"],
    "梅州客家": ["meizhou hakka"],
    "南通支云": ["nantong zhiyun"],
    "国足": ["china", "china pr"],
    "中国队": ["china", "china pr"],
    "中国": ["china", "china pr"],
    "日本": ["japan"],
    "韩国": ["korea"],
    "阿根廷": ["argentina"],
    "巴西": ["brazil"],
    "法国": ["france"],
    "英格兰": ["england"],
    "西班牙": ["spain"],
    "德国": ["germany"],
    "意大利": ["italy"],
    "葡萄牙": ["portugal"],
    "荷兰": ["netherlands"],
    "比利时": ["belgium"],
    "克罗地亚": ["croatia"],
    "乌拉圭": ["uruguay"],
    "墨西哥": ["mexico"],
    "美国": ["usa", "united states"],
    "摩洛哥": ["morocco"],
    "瑞士": ["switzerland"],
    "丹麦": ["denmark"],
    "波兰": ["poland"],
    "塞尔维亚": ["serbia"],
    "土耳其": ["turkiye", "turkey"],
    "澳大利亚": ["australia"]
};

// 112 支球队（英超/西甲/意甲/德甲/法甲/中超），沙特联已移除。
const TEAM_CN = {
    "349": "伯恩茅斯", "359": "阿森纳", "362": "阿斯顿维拉", "337": "布伦特福德", "331": "布莱顿", "363": "切尔西", "388": "考文垂", "384": "水晶宫", "368": "埃弗顿", "370": "富勒姆", "306": "赫尔城", "373": "伊普斯维奇", "357": "利兹联", "364": "利物浦", "382": "曼城", "360": "曼联", "361": "纽卡斯尔", "393": "诺丁汉森林", "366": "桑德兰", "367": "热刺",
    "96": "阿拉维斯", "93": "毕尔巴鄂竞技", "1068": "马德里竞技", "83": "巴塞罗那", "85": "塞尔塔", "90": "拉科鲁尼亚", "3751": "埃尔切", "88": "西班牙人", "2922": "赫塔菲", "1538": "莱万特", "99": "马拉加", "97": "奥萨苏纳", "87": "桑坦德竞技", "101": "巴列卡诺", "244": "皇家贝蒂斯", "86": "皇家马德里", "89": "皇家社会", "243": "塞维利亚", "94": "瓦伦西亚", "102": "比利亚雷亚尔",
    "103": "AC米兰", "104": "罗马", "105": "亚特兰大", "107": "博洛尼亚", "2925": "卡利亚里", "2572": "科莫", "109": "佛罗伦萨", "4057": "弗洛西诺内", "3263": "热那亚", "110": "国际米兰", "111": "尤文图斯", "112": "拉齐奥", "113": "莱切", "4007": "蒙扎", "114": "那不勒斯", "115": "帕尔马", "3997": "萨索洛", "239": "都灵", "118": "乌迪内斯", "17530": "威尼斯",
    "598": "柏林联合", "131": "勒沃库森", "132": "拜仁慕尼黑", "124": "多特蒙德", "268": "门兴格拉德巴赫", "125": "法兰克福", "3841": "奥格斯堡", "122": "科隆", "127": "汉堡", "2950": "美因茨", "11420": "莱比锡", "126": "弗赖堡", "3307": "帕德博恩", "10388": "埃尔弗斯贝格", "133": "沙尔克04", "7911": "霍芬海姆", "134": "斯图加特", "137": "不莱梅",
    "172": "欧塞尔", "174": "摩纳哥", "7868": "昂热", "6997": "布雷斯特", "3236": "勒阿弗尔", "2697": "勒芒", "175": "朗斯", "166": "里尔", "273": "洛里昂", "167": "里昂", "176": "马赛", "2502": "尼斯", "6851": "巴黎FC", "160": "巴黎圣日耳曼", "169": "雷恩", "180": "斯特拉斯堡", "179": "图卢兹", "170": "特鲁瓦",
    "2052": "北京国安", "21355": "成都蓉城", "131704": "重庆铜梁龙", "22537": "大连英博", "8240": "河南队", "131705": "辽宁铁人", "21910": "青岛海牛", "22198": "青岛西海岸", "7521": "山东泰山", "15515": "上海海港", "977": "上海申花", "22199": "深圳新鹏城", "8239": "天津津门虎", "21506": "武汉三镇", "22536": "云南玉昆", "18203": "浙江队"
};
// 选球队页展示正式全名；状态页仍用上面的常用简称，避免比分卡过挤。
const TEAM_FULL = Object.assign({}, TEAM_CN, {
    "349": "伯恩茅斯", "331": "布莱顿", "388": "考文垂城",
    "373": "伊普斯维奇城", "382": "曼彻斯特城", "360": "曼彻斯特联",
    "361": "纽卡斯尔联", "367": "托特纳姆热刺",
    "127": "汉堡SV", "2950": "美因茨05", "11420": "RB莱比锡",
    "137": "云达不莱梅", "3307": "帕德博恩07", "7911": "TSG霍芬海姆",
    "8240": "河南", "18203": "浙江"
});
// 首页比分卡对这批球队也使用正式中文名，其余球队继续用简称保持紧凑。
const FULL_NAME_IDS = new Set([
    "362", "361", "393", "86", "1068", "89", "83", "244", "90", "102",
    "110", "103", "111", "124", "132", "11420", "131", "137", "160", "180",
    "2052", "21355", "131704", "22198", "7521", "15515", "977", "22199", "8239", "21506"
]);
const CUP_TEAMS = {
    "100": "努曼西亚",
    "119": "维罗纳",
    "121": "波鸿",
    "129": "柏林赫塔",
    "130": "凯泽斯劳滕",
    "139": "阿贾克斯",
    "142": "费耶诺德",
    "147": "奈梅亨",
    "148": "埃因霍温",
    "152": "特温特",
    "256": "凯尔特人",
    "262": "哈茨",
    "387": "布拉德福德城",
    "432": "加拉塔萨雷",
    "433": "布拉格斯巴达",
    "435": "奥林匹亚科斯",
    "436": "费内巴切",
    "437": "波尔图",
    "441": "安德莱赫特",
    "443": "帕纳辛奈科斯",
    "490": "索菲亚列夫斯基",
    "493": "顿涅茨克矿工",
    "494": "布拉格斯拉维亚",
    "510": "维京",
    "521": "布拉迪斯拉发",
    "570": "布鲁日",
    "597": "萨格勒布迪纳摩",
    "617": "奥莫尼亚",
    "622": "费伦茨瓦罗斯",
    "887": "AEK雅典",
    "987": "利勒斯特罗姆",
    "1895": "贝西克塔斯",
    "2250": "葡萄牙体育",
    "2790": "萨尔茨堡红牛",
    "2923": "巴勒莫",
    "2980": "博德闪耀",
    "3746": "格拉茨风暴",
    "3812": "达姆施塔特",
    "3891": "弗利特伍德",
    "4050": "克雷莫内塞",
    "4411": "林茨",
    "5401": "哈恩",
    "5419": "卡塔赫纳",
    "5464": "波图加莱特",
    "5807": "圣吉罗斯联合",
    "6856": "塞斯陶",
    "7017": "德累斯顿迪纳摩",
    "7884": "荷尔斯泰因基尔",
    "8089": "克拉约瓦大学",
    "9449": "安特克拉",
    "11505": "雅盖隆",
    "11706": "比尔森胜利",
    "12587": "阿莫雷别塔",
    "13083": "贝尔谢巴工人",
    "17570": "托雷拉韦加",
    "17856": "林肯红魔",
    "19246": "里加",
    "20024": "亚美尼亚阿拉拉特",
    "20025": "伊比利亚1999",
    "20028": "考纳斯绿林",
    "20301": "米亚尔比",
    "20703": "埃斯卡尔德斯国际",
    "20710": "巴尼亚卢卡战士",
    "20821": "科里亚",
    "21290": "欧罗巴",
    "21615": "托雷嫩塞",
    "21717": "帕索竞技",
    "21922": "萨巴赫",
    "22080": "阿罗萨",
    "22430": "埃斯特雷马杜拉",
    "22439": "阿维拉",
    "131470": "雷乌斯"
};

const MISSING_CREST = "crests/_missing.png";
// 包里实际带了的队徽（crests/ 目录里存在的 id）。不在名单里的一律走占位图，
// 保证画布不会引用包里不存在的图片（缺图会让整页校验失败、整页不渲染）。
const CREST_FILES = new Set(["100", "101", "102", "103", "10388", "104", "105", "1068", "107", "109", "110", "111", "112", "113", "114", "11420", "115", "11505", "11706", "118", "119", "121", "122", "124", "125", "12587", "126", "127", "129", "130", "13083", "131", "131704", "131705", "132", "133", "134", "137", "139", "142", "147", "148", "152", "1538", "15515", "160", "166", "167", "169", "170", "172", "174", "175", "17530", "176", "17856", "179", "180", "18203", "1895", "19246", "20024", "20025", "20028", "20301", "2052", "20703", "20710", "21355", "21506", "21615", "21910", "21922", "22198", "22199", "2250", "22536", "22537", "239", "243", "244", "2502", "256", "2572", "262", "268", "2697", "273", "2790", "2922", "2923", "2925", "2950", "2980", "306", "3236", "3263", "3307", "331", "337", "349", "357", "359", "360", "361", "362", "363", "364", "366", "367", "368", "370", "373", "3746", "3751", "3812", "382", "384", "3841", "387", "388", "3891", "393", "3997", "4007", "4050", "4057", "432", "433", "435", "436", "437", "441", "4411", "443", "490", "493", "494", "510", "521", "5419", "570", "5807", "597", "598", "617", "622", "6851", "6997", "7017", "7521", "7868", "7884", "7911", "8089", "8239", "8240", "83", "85", "86", "87", "88", "887", "89", "90", "93", "94", "96", "97", "977", "987", "99"]);
function crestAsset(id) {
    const key = id == null ? "" : String(id);
    return CREST_FILES.has(key) ? `crests/${key}.png` : "";
}

const TEAM_LEAGUE = {"349":"epl","359":"epl","362":"epl","337":"epl","331":"epl","363":"epl","388":"epl","384":"epl","368":"epl","370":"epl","306":"epl","373":"epl","357":"epl","364":"epl","382":"epl","360":"epl","361":"epl","393":"epl","366":"epl","367":"epl","96":"laliga","93":"laliga","1068":"laliga","83":"laliga","85":"laliga","90":"laliga","3751":"laliga","88":"laliga","2922":"laliga","1538":"laliga","99":"laliga","97":"laliga","87":"laliga","101":"laliga","244":"laliga","86":"laliga","89":"laliga","243":"laliga","94":"laliga","102":"laliga","103":"seriea","104":"seriea","105":"seriea","107":"seriea","2925":"seriea","2572":"seriea","109":"seriea","4057":"seriea","3263":"seriea","110":"seriea","111":"seriea","112":"seriea","113":"seriea","4007":"seriea","114":"seriea","115":"seriea","3997":"seriea","239":"seriea","118":"seriea","17530":"seriea","598":"bundesliga","131":"bundesliga","132":"bundesliga","124":"bundesliga","268":"bundesliga","125":"bundesliga","3841":"bundesliga","122":"bundesliga","127":"bundesliga","2950":"bundesliga","11420":"bundesliga","126":"bundesliga","3307":"bundesliga","10388":"bundesliga","133":"bundesliga","7911":"bundesliga","134":"bundesliga","137":"bundesliga","172":"ligue1","174":"ligue1","7868":"ligue1","6997":"ligue1","3236":"ligue1","2697":"ligue1","175":"ligue1","166":"ligue1","273":"ligue1","167":"ligue1","176":"ligue1","2502":"ligue1","6851":"ligue1","160":"ligue1","169":"ligue1","180":"ligue1","179":"ligue1","170":"ligue1","2052":"csl","21355":"csl","131704":"csl","22537":"csl","8240":"csl","131705":"csl","21910":"csl","22198":"csl","7521":"csl","15515":"csl","977":"csl","22199":"csl","8239":"csl","21506":"csl","22536":"csl","18203":"csl"};
const LEAGUE_TEAMS = {
    "epl": ["349", "359", "362", "337", "331", "363", "388", "384", "368", "370", "306", "373", "357", "364", "382", "360", "361", "393", "366", "367"],
    "laliga": ["96", "93", "1068", "83", "85", "90", "3751", "88", "2922", "1538", "99", "97", "87", "101", "244", "86", "89", "243", "94", "102"],
    "seriea": ["103", "104", "105", "107", "2925", "2572", "109", "4057", "3263", "110", "111", "112", "113", "4007", "114", "115", "3997", "239", "118", "17530"],
    "bundesliga": ["598", "131", "132", "124", "268", "125", "3841", "122", "127", "2950", "11420", "126", "3307", "10388", "133", "7911", "134", "137"],
    "ligue1": ["172", "174", "7868", "6997", "3236", "2697", "175", "166", "273", "167", "176", "2502", "6851", "160", "169", "180", "179", "170"],
    "csl": ["2052", "21355", "131704", "22537", "8240", "131705", "21910", "22198", "7521", "15515", "977", "22199", "8239", "21506", "22536", "18203"]
};
const LEAGUE_LABEL = { epl: "英超", laliga: "西甲", seriea: "意甲", bundesliga: "德甲", ligue1: "法甲", csl: "中超" };
const PICKER_LEAGUES = ["epl", "laliga", "seriea", "bundesliga", "ligue1", "csl"];

const LEAGUE_RULES = [
    ["uefa-champions-league", "欧冠"],
    ["uefa-europa-conference", "欧协联"],
    ["uefa-europa-league", "欧联"],
    ["uefa-nations", "欧国联"],
    ["uefa-euro", "欧洲杯"],
    ["fifa-world-cup", "世界杯"],
    ["fifa-club", "世俱杯"],
    ["english-premier-league", "英超"],
    ["english-fa-cup", "足总杯"],
    ["english-league-cup", "联赛杯"],
    ["english-championship", "英冠"],
    ["spanish-la-liga", "西甲"],
    ["spanish-copa", "国王杯"],
    ["italian-serie-a", "意甲"],
    ["italian-coppa", "意大利杯"],
    ["german-bundesliga", "德甲"],
    ["german-dfb", "德国杯"],
    ["french-ligue-1", "法甲"],
    ["french-coupe", "法国杯"],
    ["chinese-super-league", "中超"],
    ["afc-champions", "亚冠"],
    ["american-major-league-soccer", "美职联"],
    ["liga-mx", "墨超"],
    ["brazilian-serie-a", "巴甲"],
    ["argentine", "阿甲"],
    ["japanese-j1", "J1 联赛"],
    ["k-league", "K 联赛"],
    ["australian-a-league", "澳超"],
    ["copa-libertadores", "解放者杯"],
    ["concacaf", "中北美"]
];

const STATE_LABEL = { in: "进行中", pre: "未开赛", post: "完场", cached: "比分缓存", canceled: "已取消", postponed: "已延期" };
const STATE_RANK = { in: 0, pre: 1, cached: 2, post: 3, canceled: 4, postponed: 4 };

const CN_BY_ALIAS = {};
for (const name of Object.keys(ALIASES)) {
    for (const alias of ALIASES[name]) {
        const key = norm(alias);
        if (key && !CN_BY_ALIAS[key]) CN_BY_ALIAS[key] = name;
    }
}
CN_BY_ALIAS["china"] = "中国";
CN_BY_ALIAS["china pr"] = "中国";

function cnName(team) {
    if (team && team.id) {
        if (TEAM_CN[team.id]) return TEAM_CN[team.id];
        if (CUP_TEAMS[team.id]) return CUP_TEAMS[team.id];
    }
    const hay = norm([team.name, team.short].join(" "));
    let best = "";
    let bestLength = 0;
    for (const key of Object.keys(CN_BY_ALIAS)) {
        if (key.length > bestLength && hay.includes(key)) {
            best = CN_BY_ALIAS[key];
            bestLength = key.length;
        }
    }
    return best;
}

function clean(value) {
    return String(value == null ? "" : value).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
}

function deaccent(text) {
    try {
        return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (error) {
        return text;
    }
}

function norm(value) {
    return deaccent(clean(value).toLowerCase())
        .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function isCJK(value) {
    return /[\u4e00-\u9fff]/.test(value);
}

function pad(value) {
    return String(value).padStart(2, "0");
}

function cut(value, max) {
    const chars = [...clean(value)];
    return chars.length <= max ? chars.join("") : chars.slice(0, max - 1).join("") + "…";
}

function dayNumber(day) {
    const ms = Date.parse(day + "T00:00:00Z");
    return Number.isFinite(ms) ? Math.floor(ms / DAY_MS) : NaN;
}

function shiftDay(day, amount) {
    return new Date((dayNumber(day) + amount) * DAY_MS).toISOString().slice(0, 10);
}

function validDay(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(dayNumber(value));
}

function localParts(iso, offsetMinutes) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return { day: "", time: "" };
    const local = new Date(ms + offsetMinutes * 60000);
    return { day: local.toISOString().slice(0, 10), time: local.toISOString().slice(11, 16) };
}

function clockText(ms, offsetMinutes) {
    const local = new Date(ms + offsetMinutes * 60000);
    return pad(local.getUTCHours()) + ":" + pad(local.getUTCMinutes());
}

function dayTitle(day) {
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
}

function dateHead(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    return diff === 0 || diff === 1 ? `${dayLabel(day, today)} · ${dayTitle(day)}` : dayTitle(day);
}

function dayLabel(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今天";
    if (diff === 1) return "明天";
    if (diff === -1) return "昨天";
    return dayTitle(day);
}

function shortDay(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今天";
    if (diff === 1) return "明天";
    if (diff === -1) return "昨天";
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

function listRows(value) {
    if (Array.isArray(value)) return value;
    try {
        const rows = JSON.parse(String(value == null ? "" : value));
        return Array.isArray(rows) ? rows : [];
    } catch (error) {
        return [];
    }
}

function teamFromId(id) {
    const key = clean(id);
    const name = TEAM_CN[key] || CUP_TEAMS[key] || "未知球队";
    return {
        id: key,
        name,
        short: TEAM_CN[key] || CUP_TEAMS[key] || "未知",
        abbr: "",
        location: "",
        score: 0,
        pens: 0,
        crest: crestAsset(key)
    };
}

function selectedTeams(settings, storage) {
    const teams = [];
    const add = id => {
        const key = clean(id);
        if (!key || key === "0" || key === "more" || !TEAM_CN[key]) return;
        if (teams.length >= FOLLOW_LIMIT || teams.some(team => team.id === key)) return;
        teams.push({
            id: key,
            raw: TEAM_CN[key],
            cjk: true,
            label: TEAM_CN[key],
            aliases: (ALIASES[TEAM_CN[key]] || []).slice(),
            tokens: [],
            known: true,
            crest: crestAsset(key)
        });
    };
    // 球队只在岛体页面的「选球队」里选，设置页不再读取任何球队设置。
    for (const id of (storage && storage.following) || []) add(id);
    return teams;
}

function parseLegacyTeams(raw) {
    const names = String(raw == null ? "" : raw).split(/[,，、;；\n\r]+/).map(clean).filter(Boolean);
    const seen = [];
    const teams = [];
    for (const name of names) {
        const key = norm(name);
        if (!key || seen.includes(key)) continue;
        seen.push(key);
        teams.push(prepareTeam(name));
        if (teams.length >= 4) break;
    }
    return teams;
}

function prepareTeam(name) {
    const cjk = isCJK(name);
    let aliases = [];
    if (ALIASES[name]) {
        aliases = ALIASES[name].slice();
    } else if (cjk) {
        for (const key of Object.keys(ALIASES)) {
            if (name.includes(key) || key.includes(name)) aliases.push(...ALIASES[key]);
        }
    }
    return {
        id: "",
        raw: name,
        cjk,
        label: cjk ? name : "",
        aliases: [...new Set(aliases)],
        tokens: cjk ? [] : norm(name).split(" ").filter(token => token.length >= 2),
        known: !cjk || aliases.length > 0,
        crest: ""
    };
}

function teamHit(team, who) {
    if (who.id && team.id) return team.id === who.id;
    const hay = norm([team.name, team.short, team.abbr, team.location].join(" "));
    if (!hay) return false;
    for (const alias of who.aliases) {
        const key = norm(alias);
        if (key && hay.includes(key)) return true;
    }
    if (who.tokens.length && who.tokens.every(token => hay.includes(token))) return true;
    return false;
}

function scoreOf(value) {
    const number = parseInt(String(value == null ? "" : value), 10);
    return Number.isFinite(number) ? number : 0;
}

function teamOf(competitor) {
    const team = competitor.team || {};
    const id = clean(team.id);
    const cn = TEAM_CN[id] || CUP_TEAMS[id] || "";
    return {
        id,
        name: cn || clean(team.displayName) || clean(team.name) || "未知球队",
        short: cn || clean(team.shortDisplayName) || clean(team.displayName) || "未知",
        abbr: clean(team.abbreviation),
        location: clean(team.location),
        score: scoreOf(competitor.score),
        pens: scoreOf(competitor.shootoutScore),
        crest: ""
    };
}

// 未知球队（多是杯赛里的低级别对手）回退到包内实有的灰色盾牌图 crests/_missing.png。
function crestOf(team) {
    if (!team) return MISSING_CREST;
    return crestAsset(team.id) || MISSING_CREST;
}

function matchState(status) {
    const type = String(status.name || "").toUpperCase();
    if (type.includes("CANCELED")) return "canceled";
    if (type.includes("POSTPONED") || type.includes("SUSPENDED")) return "postponed";
    return status.state === "in" ? "in" : status.state === "post" ? "post" : "pre";
}

function leagueOf(event, competition) {
    const slug = String((event.season && event.season.slug) || "").toLowerCase();
    for (const [key, name] of LEAGUE_RULES) {
        if (slug.includes(key)) return name;
    }
    const note = clean(competition.altGameNote);
    const lower = note.toLowerCase();
    if (lower.includes("premier league")) return "英超";
    if (lower.includes("la liga") || lower.includes("laliga")) return "西甲";
    if (lower.includes("serie a")) return "意甲";
    if (lower.includes("bundesliga")) return "德甲";
    if (lower.includes("ligue 1")) return "法甲";
    if (lower.includes("champions league")) return "欧冠";
    if (lower.includes("europa league")) return "欧联";
    if (lower.includes("conference league")) return "欧协联";
    if (lower.includes("copa del rey")) return "国王杯";
    if (lower.includes("coppa italia")) return "意大利杯";
    if (lower.includes("dfb pokal")) return "德国杯";
    if (lower.includes("coupe de france")) return "法国杯";
    if (lower.includes("league cup") || lower.includes("carabao")) return "联赛杯";
    if (lower.includes("fa cup")) return "足总杯";
    if (lower.includes("afc champions")) return "亚冠";
    if (lower.includes("world cup")) return "世界杯";
    if (lower.includes("super league")) return "中超";
    return note ? cut(note, 14) : "国际赛事";
}

const ROUND_LEAGUES = new Set(["英超", "西甲", "意甲", "德甲", "法甲", "中超"]);

const CUP_ROUND_TEXT = {
    "league-phase": "联赛阶段",
    "group-stage": "小组赛",
    "round-of-64": "64强",
    "round-of-32": "32强",
    "round-of-16": "16强",
    "quarterfinals": "1/4决赛",
    "quarter-finals": "1/4决赛",
    "semifinals": "半决赛",
    "semi-finals": "半决赛",
    "final": "决赛",
    "playoffs": "附加赛",
    "play-off": "附加赛",
    "qualifying": "资格赛"
};
const CUP_ROUND_NUM = {
    first: "1", second: "2", third: "3", fourth: "4",
    fifth: "5", sixth: "6", seventh: "7", eighth: "8"
};

// 内置赛程里杯赛没有单独存轮次；按 ESPN 赛程日期补上阶段，避免首页只显示杯赛名。
const CUP_STAGE_BY_DATE = {
    "德国杯|20261201": "16强",
    "德国杯|20261202": "16强",
    "国王杯|20261201": "第2轮",
    "国王杯|20261202": "第2轮",
    "国王杯|20261203": "第2轮",
    "联赛杯|20261215": "1/4决赛",
    "联赛杯|20261216": "1/4决赛",
    "联赛杯|20261217": "1/4决赛",
    "欧冠|20261208": "联赛阶段",
    "欧冠|20261209": "联赛阶段",
    "欧冠|20270119": "联赛阶段",
    "欧冠|20270120": "联赛阶段",
    "欧冠|20270127": "联赛阶段",
    "欧联|20261126": "联赛阶段",
    "欧联|20261210": "联赛阶段",
    "欧联|20270121": "联赛阶段",
    "欧联|20270128": "联赛阶段",
    "欧协联|20261126": "联赛阶段",
    "欧协联|20261210": "联赛阶段",
    "欧协联|20261217": "联赛阶段",
    "意大利杯|20261201": "16强",
    "意大利杯|20261202": "16强",
    "意大利杯|20261203": "16强",
    "意大利杯|20261215": "16强",
    "意大利杯|20261216": "16强",
    "意大利杯|20270112": "16强",
    "意大利杯|20270113": "16强",
    "意大利杯|20270126": "16强"
};

function cupRoundText(event) {
    const slug = String((event && event.season && event.season.slug) || "").toLowerCase();
    if (CUP_ROUND_TEXT[slug]) return CUP_ROUND_TEXT[slug];
    const ordinal = slug.match(/^([a-z]+)-round$/);
    if (ordinal && CUP_ROUND_NUM[ordinal[1]]) return `第${CUP_ROUND_NUM[ordinal[1]]}轮`;
    return "";
}

function roundTextOf(league, event, round) {
    if (round > 0) return `第${round}轮`;
    if (!ROUND_LEAGUES.has(league)) return cupRoundText(event);
    return "";
}

function recordRound(competition) {
    const competitors = competition && Array.isArray(competition.competitors) ? competition.competitors : [];
    for (const competitor of competitors) {
        const records = Array.isArray(competitor.record) ? competitor.record : [];
        const total = records.find(row => String(row && row.type).toLowerCase() === "total") || records[0];
        const parts = clean(total && total.summary).split("-").map(value => Number(value));
        if (parts.length === 3 && parts.every(value => Number.isFinite(value))) {
            return parts[0] + parts[1] + parts[2] + 1;
        }
    }
    return 0;
}

function fixtureRound(homeId, awayId, date) {
    const iso = String(date || "");
    const dayKey = Number(iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10));
    for (const row of fixtureRows(homeId)) {
        if (Math.floor(row.k / 10000) !== dayKey) continue;
        if (row.h === homeId && row.a === awayId) return Number(row.r) || 0;
    }
    return 0;
}

function buildMatch(event, whoList, today, offset, now, whoById) {
    if (!event || !Array.isArray(event.competitions) || !event.competitions[0]) return null;
    const competition = event.competitions[0] || {};
    const status = (event.status && event.status.type) || (competition.status && competition.status.type) || {};
    const competitors = Array.isArray(competition.competitors) ? competition.competitors : [];
    const homeCompetitor = competitors.find(item => item && item.homeAway === "home") || competitors[0];
    const awayCompetitor = competitors.find(item => item && item.homeAway === "away") || competitors[1];
    if (!homeCompetitor || !awayCompetitor) return null;

    const home = teamOf(homeCompetitor);
    const away = teamOf(awayCompetitor);
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const homeWho = (whoById && whoById.get(String(home.id))) || whoList.find(who => teamHit(home, who));
    const awayWho = (whoById && whoById.get(String(away.id))) || whoList.find(who => teamHit(away, who));
    if (!homeWho && !awayWho) return null;

    const state = matchState(status);
    const kickoff = Date.parse(event.date);
    const local = localParts(event.date, offset);
    // 进行中的比赛不按开球日筛选：跨午夜的比赛仍要保留。
    // 未开赛的比赛允许落在未来一周内，方便直接计算「下一场」；完场仍只看今天/明天。
    if (state === "pre") {
        if (local.day < today || local.day > shiftDay(today, 7)) return null;
    } else if (state !== "in") {
        // 完场放宽到昨天：跨午夜的比赛结束后，主卡还要继续显示 12 小时。
        if (local.day !== today && local.day !== shiftDay(today, 1) &&
            !(state === "post" && local.day === shiftDay(today, -1))) return null;
    }
    if (state === "in" && Number.isFinite(kickoff) && now && now - kickoff > LIVE_MAX_AGE_MS) return null;
    const detail = clean(status.detail) || clean(status.shortDetail);
    const league = leagueOf(event, competition);
    const round = state === "pre" && ROUND_LEAGUES.has(league)
        ? (fixtureRound(home.id, away.id, event.date) || recordRound(competition))
        : 0;
    const roundText = roundTextOf(league, event, round);
    // 进球流水：只取有进球的事件，用英文名 + 分钟，主卡直播时滚动显示。
    let goals = [];
    const detailList = (competition && competition.details) || [];
    if (detailList.length) {
        const scored = [];
        for (const item of detailList) {
            if (!item || !item.scoringPlay || item.shootout) continue;
            const who = item.athletesInvolved && item.athletesInvolved[0];
            const name = clean(who && (who.shortName || who.displayName));
            const time = clean(item.clock && item.clock.displayValue);
            if (!name) continue;
            scored.push(time ? `${name} ${time}` : name);
        }
        if (scored.length > 10) scored.splice(0, scored.length - 10);
        goals = scored;
    }
    return {
        id: String(event.id || competition.id || `${local.day}-${home.abbr}-${away.abbr}`),
        day: local.day,
        time: local.time,
        kickoff: Number.isFinite(kickoff) ? kickoff : 0,
        state,
        detail: detail.replace(/′/g, "'").replace(/'/g, "′"),
        clock: Number((event.status && event.status.clock) || (competition.status && competition.status.clock)) || 0,
        league,
        round,
        roundText,
        goals,
        venue: clean(competition.venue && competition.venue.fullName),
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || cnName(home) || home.short) : (cnName(home) || home.short),
        labelAway: awayWho ? (awayWho.label || cnName(away) || away.short) : (cnName(away) || away.short)
    };
}

// 主记分板 17 场覆盖英超/西甲/意甲/德甲（欧冠比赛日会被欧冠占满），中超、法甲各走一路独立分片；
// 只解析关注球队所在的直播事件，避免整块 JSON 解析。
const BOARD_KEYS = ["board", "chn", "fra"];
// chn 只装中超 16 队、fra 只装法甲 18 队。关注球队里没有这两个联赛的球队时，这两路响应不必解析：
// 省掉一次几十 KB 的字符串扫描，给单次刷新的 30 ms 计算预算留余量。
const SOURCE_LEAGUE = { chn: "csl", fra: "ligue1" };

function neededSourceKeys(teams) {
    const keys = ["board"];
    const ids = new Set((teams || []).map(team => String(team.id)));
    for (const key of BOARD_KEYS) {
        const league = SOURCE_LEAGUE[key];
        if (!league) continue;
        for (const id of LEAGUE_TEAMS[league] || []) {
            if (ids.has(String(id))) {
                keys.push(key);
                break;
            }
        }
    }
    return keys;
}

function cacheAgeText(at, now) {
    const minutes = Math.max(1, Math.floor((now - at) / 60000));
    if (minutes < 60) return `${minutes} 分钟前`;
    return `${Math.floor(minutes / 60)} 小时前`;
}

function parseSources(sources, whoList, today, offset, now, storage, wantPreToday, wantKeys) {
    const bag = sources && typeof sources === "object" ? sources : {};
    const cacheBag = storage && storage.sourceCache && typeof storage.sourceCache === "object" ? storage.sourceCache : {};
    const byId = new Map();
    const whoById = new Map(whoList.map(who => [String(who.id), who]));
    const sourceCache = {};
    const sourceStates = {};
    let validCount = 0;
    let cachedCount = 0;
    let invalidCount = 0;
    let unconfigured = false;
    let cacheAt = 0;
    let events = 0;
    const preToday = [];

    const add = (match, fromCache) => {
        const old = byId.get(match.id);
        if (!old) {
            byId.set(match.id, match);
            return;
        }
        // 有效实时数据永远优先于缓存；两路都有效时，进行中的状态优先。
        if (!fromCache && (old.cached || (old.state !== "in" && match.state === "in"))) {
            byId.set(match.id, match);
        }
    };

    const wanted = wantKeys && typeof wantKeys.indexOf === "function" ? wantKeys : BOARD_KEYS;

    for (const key of BOARD_KEYS) {
        // 关注球队不涉及这个联赛，分片整块跳过；既不算有效也不算故障，不覆盖上一份缓存。
        if (wanted.indexOf(key) < 0) {
            sourceStates[key] = { status: "skipped", at: 0 };
            continue;
        }
        const source = bag[key];
        const status = source && typeof source.status === "string" ? source.status : "unconfigured";
        if (status === "unconfigured") unconfigured = true;
        let valid = false;
        let list = [];
        let preList = [];

        if (status === "ready") {
            let data = null;
            try {
                // 当天没开赛的比赛要进首页列表，所以每次都顺手收集，不再只在提醒前才收集。
                data = pickEvents(source.text || "", whoList, true, today, now);
            } catch (error) {
                data = null;
            }
            if (data && typeof data === "object" && Array.isArray(data.events)) {
                valid = true;
                list = data.events;
                preList = Array.isArray(data.preToday) ? data.preToday : [];
            } else {
                invalidCount += 1;
                sourceStates[key] = { status: "invalid", at: 0 };
            }
        } else {
            sourceStates[key] = { status, at: 0 };
        }

        if (valid) {
            validCount += 1;
            events += list.length;
            const matches = [];
            for (const event of list) {
                const match = buildMatch(event, whoList, today, offset, now, whoById);
                if (!match) continue;
                match.sourceKey = key;
                matches.push(match);
                add(match, false);
            }
            for (const event of preList) {
                if (preToday.length >= PRE_TODAY_LIMIT) break;
                const match = preMatchStub(event, whoList, offset, today);
                if (!match) continue;
                preToday.push(match);
            }
            // 有效但为空也是有效快照，要把旧缓存清掉，不能当成接口故障。
            sourceCache[key] = { at: now, matches: matches.slice(0, 20) };
            sourceStates[key] = { status: "ready", at: now, events: list.length };
            continue;
        }

        const previous = cacheBag[key];
        const at = previous && Number(previous.at) || 0;
        const rows = previous && Array.isArray(previous.matches) ? previous.matches : [];
        const relevant = rows.filter(item =>
            item && item.home && item.away &&
            whoList.some(who => teamHit(item.home, who) || teamHit(item.away, who))
        );
        if (status !== "unconfigured" && at > 0 && relevant.length && now - at <= CACHE_TTL_MS) {
            cachedCount += 1;
            cacheAt = cacheAt ? Math.min(cacheAt, at) : at;
            sourceCache[key] = previous;
            sourceStates[key] = { status: "cached", at, events: relevant.length };
            const age = cacheAgeText(at, now);
            for (const item of relevant) {
                const match = Object.assign({}, item, {
                    sourceKey: key,
                    cached: true,
                    cacheAt: at,
                    cacheAge: age
                });
                if (match.state === "in") {
                    match.state = "cached";
                    match.detail = `缓存 · ${age}`;
                }
                add(match, true);
            }
        }
    }

    return {
        ready: validCount > 0 || cachedCount > 0,
        parsed: invalidCount === 0,
        status: validCount ? "ready" : cachedCount ? "cached" : invalidCount ? "invalid" : unconfigured ? "unconfigured" : "offline",
        matches: [...byId.values()],
        preToday,
        events,
        sourceCache,
        sourceStates,
        cached: cachedCount > 0,
        cacheAt
    };
}

// ESPN 当天返回、包内赛程没有的未开赛比赛：只给「比赛提醒」用，所以只取时间与队名，不算队徽和轮次。
function preMatchStub(event, whoList, offset, today) {
    const comp = event.competitions && event.competitions[0];
    const rows = comp && Array.isArray(comp.competitors) ? comp.competitors : [];
    if (rows.length < 2) return null;
    const kickoff = Date.parse(event.date);
    if (!Number.isFinite(kickoff)) return null;
    const local = localParts(event.date, offset);
    if (local.day !== today) return null;
    const homeRow = rows.find(item => item && item.homeAway === "home") || rows[0];
    const awayRow = rows.find(item => item && item.homeAway === "away") || rows[1];
    const teamOf = row => {
        const team = (row && row.team) || {};
        const id = team.id == null ? "" : String(team.id);
        return { id, name: team.displayName || team.name || id, short: team.shortDisplayName || team.abbreviation || id };
    };
    const home = teamOf(homeRow);
    const away = teamOf(awayRow);
    const homeWho = whoList.find(who => who.id && who.id === home.id);
    const awayWho = whoList.find(who => who.id && who.id === away.id);
    if (!homeWho && !awayWho) return null;
    return {
        id: String(event.id || `${local.day}-${home.id}-${away.id}`),
        day: local.day,
        time: local.time,
        kickoff,
        state: "pre",
        detail: "未开赛",
        clock: 0,
        league: leagueOf(event, comp),
        roundText: roundTextOf(leagueOf(event, comp), event, 0),
        home,
        away,
        labelHome: (homeWho && homeWho.label) || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short,
        labelAway: (awayWho && awayWho.label) || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short
    };
}

function fixtureMatch(item, whoList, offset) {
    const iso = rowDate(item);
    const kickoff = Date.parse(iso);
    if (!Number.isFinite(kickoff)) return null;
    const home = teamFromId(item.h);
    const away = teamFromId(item.a);
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const homeWho = whoList.find(who => who.id && who.id === item.h);
    const awayWho = whoList.find(who => who.id && who.id === item.a);
    if (!homeWho && !awayWho) return null;
    const league = clean(item.l) || "联赛";
    const local = localParts(iso, offset);
    const round = Number(item.r) || 0;
    const fixtureStage = ROUND_LEAGUES.has(league)
        ? roundTextOf(league, null, round)
        : (CUP_STAGE_BY_DATE[`${league}|${local.day.replace(/-/g, "")}`] || "");
    return {
        id: String(item.id || `${iso}-${item.h}-${item.a}`),
        day: local.day,
        time: local.time,
        kickoff,
        state: "pre",
        detail: "未开赛",
        clock: 0,
        league,
        round,
        roundText: fixtureStage,
        venue: "",
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short) : (TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short),
        labelAway: awayWho ? (awayWho.label || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short) : (TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short),
        bundled: true
    };
}

// 关注球队的比赛按打包赛程该在踢，实时源里却没有这场（例如 ESPN 聚合记分板没覆盖到这个联赛）：
// 不能退回「下一场」，否则看起来像没在踢。这里把这场按进行中标出来，比分留空并缩短刷新周期。
function liveGapMatch(teams, board, offset, now) {
    // 打包赛程的时间串是 UTC 的 "YYYY-MM-DDTHH:MMZ"，直接比字符串比逐行 Date.parse 省时间。
    const nowKey = stampKey(now);
    const openKey = stampKey(now - LIVE_WINDOW_MS);
    for (const team of teams) {
        const rows = fixtureRows(team.id);
        for (const item of rows) {
            if (item.k > nowKey) break;
            if (item.k < openKey) continue;
            const kickoff = Date.parse(rowDate(item));
            if (!Number.isFinite(kickoff)) continue;
            const known = board.matches.some(match =>
                (String(match.home.id) === String(team.id) || String(match.away.id) === String(team.id)) &&
                Number.isFinite(match.kickoff) && Math.abs(match.kickoff - kickoff) < 12 * 60 * 60 * 1000);
            if (known) continue;
            const match = fixtureMatch(item, teams, offset);
            if (!match) continue;
            match.state = "in";
            match.detail = "";
            match.clock = 0;
            match.liveGap = true;
            match.home.score = null;
            match.away.score = null;
            return match;
        }
    }
    return null;
}

// 完赛保留：主卡在比赛结束后继续显示最终比分 12 小时，之后才切回下一场。
const FINISH_RETAIN_MS = 12 * 60 * 60 * 1000;
// 记录留存要比保留期长，否则 12 小时还没到就把终场比分从 storage 里清掉了。
const FINISH_KEEP_MS = 24 * 60 * 60 * 1000;

function trackFinished(storage, board, now) {
    const byId = {};
    for (const rec of storage.finished) byId[rec.id] = rec;
    for (const match of board.matches) {
        if (match.state !== "post" || match.cached) continue;
        if (!match.homeWho && !match.awayWho) continue;
        if (!Number.isFinite(match.home.score) || !Number.isFinite(match.away.score)) continue;
        const id = String(match.id);
        const kickoff = Number(match.kickoff);
        const rec = byId[id];
        if (rec) {
            rec.hs = match.home.score;
            rec.as = match.away.score;
            if (Array.isArray(match.goals)) rec.goals = match.goals;
            continue;
        }
        byId[id] = {
            id,
            h: String(match.home.id),
            a: String(match.away.id),
            hs: match.home.score,
            as: match.away.score,
            league: String(match.league || ""),
            round: Number(match.round) || 0,
            roundText: String(match.roundText || ""),
            kickoff: Number.isFinite(kickoff) ? kickoff : now,
            // 结束时刻按开球 + 120 分钟估算，首次看到完赛时定格，避免一直往后推。
            end: Math.min(now, (Number.isFinite(kickoff) ? kickoff : now) + 120 * 60000),
            goals: Array.isArray(match.goals) ? match.goals : []
        };
    }
    return Object.keys(byId).map(key => byId[key])
        .filter(rec => now - rec.end < FINISH_KEEP_MS)
        .sort((a, b) => b.end - a.end)
        .slice(0, 8);
}

function finishedCard(rec, whoList, offset) {
    const home = teamFromId(rec.h);
    const away = teamFromId(rec.a);
    home.score = rec.hs;
    away.score = rec.as;
    home.crest = crestOf(home);
    away.crest = crestOf(away);
    const iso = new Date(rec.kickoff).toISOString();
    const local = localParts(iso, offset);
    const homeWho = whoList.find(who => who.id && who.id === rec.h) || null;
    const awayWho = whoList.find(who => who.id && who.id === rec.a) || null;
    return {
        id: rec.id,
        day: local.day,
        time: local.time,
        kickoff: rec.kickoff,
        state: "post",
        detail: "完场",
        clock: 0,
        league: rec.league || "联赛",
        round: rec.round,
        roundText: rec.roundText,
        venue: "",
        home,
        away,
        homeWho,
        awayWho,
        labelHome: homeWho ? (homeWho.label || TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short) : (TEAM_CN[home.id] || CUP_TEAMS[home.id] || home.short),
        labelAway: awayWho ? (awayWho.label || TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short) : (TEAM_CN[away.id] || CUP_TEAMS[away.id] || away.short),
        goals: Array.isArray(rec.goals) ? rec.goals : [],
        finishedRetain: true
    };
}

function fixtureNextMatches(teams, today, offset, now, seenIds, maxKick) {
    const out = [];
    // 打包赛程的时间串是 UTC 的 "YYYY-MM-DDTHH:MMZ"，先按字符串筛掉不可能的行，省下逐行 Date.parse。
    const nowKey = stampKey(now);
    const maxKey = stampKey(maxKick);
    for (const team of teams) {
        const rows = fixtureRows(team.id);
        for (const item of rows) {
            if (item.k < nowKey) continue;
            if (item.k > maxKey) break;
            const kickoff = Date.parse(rowDate(item));
            if (!Number.isFinite(kickoff)) continue;
            // 只认未来一周内的比赛；刚好过了开球时间的不能算「下一场」。
            if (kickoff < now || kickoff > maxKick) continue;
            const match = fixtureMatch(item, teams, offset);
            if (!match) continue;
            const key = `${match.day}-${match.home.id}-${match.away.id}`;
            if (seenIds.has(match.id) || seenIds.has(key)) continue;
            seenIds.add(match.id);
            seenIds.add(key);
            out.push(match);
            break;
        }
        // 每支关注球队都要有「下一场」，不再按行数提前截断（最多到关注上限）。
        if (out.length >= FOLLOW_LIMIT) break;
    }
    return out;
}

function rankMatch(match) {
    return STATE_RANK[match.state] == null ? 9 : STATE_RANK[match.state];
}

function sortMatches(matches) {
    matches.sort((a, b) => {
        const rank = rankMatch(a) - rankMatch(b);
        if (rank) return rank;
        return a.state === "post" ? b.kickoff - a.kickoff : a.kickoff - b.kickoff;
    });
}

function summarize(match, today) {
    if (match.state === "in") {
        if (match.liveGap) return `${match.labelHome} vs ${match.labelAway} · 进行中`.trim();
        return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} ${match.detail || "LIVE"}`.trim();
    }
    if (match.state === "pre") {
        return `${match.labelHome} vs ${match.labelAway} ${shortDay(match.day, today)} ${match.time}${match.cached ? ` · 缓存 ${match.cacheAge || ""}` : ""}`.trim();
    }
    if (match.state === "cached") {
        return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} · 缓存 ${match.cacheAge || ""}`.trim();
    }
    return `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} 完场${match.cached ? ` · 缓存 ${match.cacheAge || ""}` : ""}`.trim();
}

function charWidth(code, size) {
    if ((code >= 0x2e80 && code <= 0x9fff) || (code >= 0xff00 && code <= 0xffef)) return size;
    if (code === 32 || code === 105 || code === 108 || code === 73 || code === 49 ||
        code === 46 || code === 44 || code === 58 || code === 59 || code === 39 || code === 124) return size * 0.32;
    return size * 0.58;
}

// 逐字码判断宽度：不逐字符跑正则，QuickJS 里快很多。
function measure(text, size) {
    const value = String(text);
    let width = 0;
    for (let i = 0; i < value.length; i += 1) width += charWidth(value.charCodeAt(i), size);
    return width;
}

function textNode(text, x, y, size, fill, extra) {
    return Object.assign({ text: String(text), at: [x, y], size, fill: fill || "$text" }, extra || {});
}

function statePill(match, today) {
    if (match.state === "cached") return { text: `比分缓存 · ${match.cacheAge || "最近一次"}`, tone: "dead" };
    if (match.cached) return { text: `缓存 · ${match.cacheAge || "最近一次"}`, tone: "dead" };
    if (match.state === "in") return { text: match.detail ? `进行中 ${match.detail}` : "进行中", tone: "live" };
    if (match.state === "pre") return { text: `${dayLabel(match.day, today)} ${match.time}`, tone: "pre" };
    if (match.state === "post") return { text: match.detail && match.detail !== "FT" ? match.detail : "完场", tone: "post" };
    return { text: STATE_LABEL[match.state] || "未开赛", tone: "dead" };
}

function fitLabel(value, maxWidth, size) {
    const text = clean(value);
    const total = measure(text, size);
    if (total <= maxWidth) return text;
    const tail = measure("…", size);
    let width = 0;
    let cut = 0;
    for (let i = 0; i < text.length; i += 1) {
        const next = width + charWidth(text.charCodeAt(i), size);
        if (next + tail > maxWidth) break;
        width = next;
        cut += 1;
    }
    return text.slice(0, cut) + "…";
}

function pinDay(day, today) {
    const diff = dayNumber(day) - dayNumber(today);
    if (diff === 0) return "今";
    if (diff === 1) return "明";
    if (diff === -1) return "昨";
    const date = new Date(day + "T00:00:00Z");
    return `${date.getUTCMonth() + 1}.${date.getUTCDate()}`;
}

const SHORT_CN = {
    "拜仁慕尼黑": "拜仁", "多特蒙德": "多特", "巴黎圣日耳曼": "巴黎", "曼彻斯特联": "曼联", "曼彻斯特城": "曼城",
    "托特纳姆热刺": "热刺", "纽卡斯尔联": "纽卡", "阿斯顿维拉": "维拉", "西汉姆联": "西汉姆", "诺丁汉森林": "森林",
    "皇家马德里": "皇马", "巴塞罗那": "巴萨", "马德里竞技": "马竞", "国际米兰": "国米", "AC米兰": "米兰",
    "皇家社会": "皇社", "皇家贝蒂斯": "贝蒂斯", "比利亚雷亚尔": "黄潜", "门兴格拉德巴赫": "门兴", "沃尔夫斯堡": "狼堡",
    "尤文图斯": "尤文", "勒沃库森": "药厂", "RB莱比锡": "莱比锡", "格拉斯哥流浪者": "流浪者",
    "加拉塔萨雷": "加拉塔", "费内巴切": "费内",
    "上海海港": "海港", "上海申花": "申花", "北京国安": "国安", "山东泰山": "泰山", "成都蓉城": "蓉城", "武汉三镇": "三镇",
    "毕尔巴鄂竞技": "毕尔巴鄂", "桑坦德竞技": "桑坦德", "拉科鲁尼亚": "拉科", "弗洛西诺内": "弗洛西",
    "埃尔弗斯贝格": "埃尔弗", "巴黎FC": "巴黎FC", "斯特拉斯堡": "斯特拉斯",
    "重庆铜梁龙": "铜梁龙", "深圳新鹏城": "新鹏城", "天津津门虎": "津门虎", "青岛西海岸": "西海岸",
    "索菲亚列夫斯基": "列夫斯基", "布拉格斯拉维亚": "斯拉维亚", "萨格勒布迪纳摩": "迪纳摩",
    "埃斯卡尔德斯国际": "埃斯卡尔德斯", "亚美尼亚阿拉拉特": "阿拉拉特", "巴尼亚卢卡战士": "巴尼亚卢卡",
    "埃斯特雷马杜拉": "埃斯特雷", "贝尔谢巴工人": "贝尔谢巴", "布拉德福德城": "布拉德福德",
    "克拉约瓦大学": "克拉约瓦", "荷尔斯泰因基尔": "基尔", "德累斯顿迪纳摩": "德累斯顿", "考纳斯绿林": "考纳斯"
};

function shortCn(label) {
    const text = clean(label);
    return SHORT_CN[text] || text;
}

function pinnedPair(home, away, scoreText, tone, live) {
    const nodes = [];
    const homeCrest = crestOf(home);
    const awayCrest = crestOf(away);
    nodes.push({ rect: [29, 2, 38, 18], r: 9, fill: "$track" });
    nodes.push({ circle: [15.5, 11, 9], fill: "$track" });
    nodes.push({ image: homeCrest, rect: [8, 3.5, 15, 15], fit: "contain" });
    nodes.push({ circle: [80.5, 11, 9], fill: "$track" });
    nodes.push({ image: awayCrest, rect: [73, 3.5, 15, 15], fit: "contain" });
    const scoreSize = scoreText === "VS" ? 10 : 13;
    nodes.push(textNode(scoreText, 48, 15.5, scoreSize, "$text", {
        align: "center", weight: 800, max_width: 34
    }));
    return { canvas: { width: 96, height: 22, fit_width: true, nodes } };
}

function pinnedCanvas(match, today) {
    const live = match.state === "in";
    const scoreText = match.state === "pre" ? "VS" : (match.home.score == null ? "–" : `${match.home.score}-${match.away.score}`);
    const tone = live ? ACCENT : match.state === "pre" ? "$muted" : "$text";
    return pinnedPair(match.home, match.away, scoreText, tone, live);
}

function waitingPinned(teams, view) {
    if (teams.length >= 2) return pinnedPair(teams[0], teams[1], "—", "$muted", false);
    if (teams.length === 1) return pinnedPair(teams[0], null, "—", "$muted", false);
    return emptyPinned(teams, view);
}

function emptyPinned(teams, view) {
    const warn = teams.length > 0 && !view.ready;
    const body = warn ? "比分服务暂不可用" : "点岛选球队";
    const max = 126;
    return {
        canvas: {
            width: 148,
            height: 22,
            fit_width: true,
            nodes: [
                { rect: [0, 0, 148, 22], r: 11, fill: "$track" },
                { circle: [10, 11, 3], fill: warn ? DANGER : "$muted" },
                textNode(fitLabel(body, max, 10), 18, 15.5, 10, "$text", { max_width: max })
            ]
        }
    };
}

function footer(nodes, height, view, now, offset, extraText) {
    const base = height - 7;
    const extra = typeof extraText === "string" ? extraText
        : (view.matches.length > 4 ? ` · 还有 ${view.matches.length - 4} 场` : "");
    const stamp = view.cached && view.dataAt
        ? `缓存 ${clockText(view.dataAt, offset)}`
        : `更新 ${clockText(now, offset)}`;
    nodes.push(textNode(`${stamp}${extra}`, 8, base, 8.5, "$muted", { max_width: 210 }));
    nodes.push({
        rect: [242, base - 13, 58, 18], r: 5, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "open-picker" }
    });
    nodes.push(textNode("选球队", 271, base - 1, 9, "$text", { align: "center" }));
    nodes.push({
        rect: [309, base - 13, 58, 18], r: 5, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "refresh" }
    });
    nodes.push(textNode("刷新", 338, base - 1, 9, "$text", { align: "center" }));
}

function pickerCanvas(view, now, offset) {
    const nodes = [];
    const league = view.pickerLeague;
    const ids = LEAGUE_TEAMS[league] || [];
    const following = view.following || [];
    const full = following.length >= FOLLOW_LIMIT;
    const hintFresh = !!view.pickerHint && now - (view.pickerHintAt || 0) < PICKER_HINT_MS;
    nodes.push(textNode("关注球队", 12, 22, 17, "$text", { weight: 800 }));
    nodes.push(textNode(`已选 ${following.length}/${FOLLOW_LIMIT}`, 375, 22, 9.5,
        full ? "#8A4A12" : "$muted", { align: "right", weight: full ? 700 : 400 }));
    nodes.push(textNode(hintFresh ? view.pickerHint
        : full ? "已满 6 支，点已关注的球队取消一支，再选新的" : "点队徽加入或移除，可跨联赛多选",
    12, 38, 9, hintFresh || full ? "#8A4A12" : "$muted", {
        max_width: 340, weight: hintFresh ? 700 : 400
    }));

    for (let i = 0; i < PICKER_LEAGUES.length; i++) {
        const key = PICKER_LEAGUES[i];
        const x = 6 + i * 63;
        const active = key === league;
        nodes.push({
            rect: [x, 46, 58, 22], r: 6, fill: active ? SELECTED_FILL : "$track",
            hover: { fill: active ? "#C6EED8" : "$card" }, hit: { action: `league_${key}` }
        });
        if (active) nodes.push({ rect: [x + 8, 65, 42, 2], r: 1, fill: SELECTED_INK });
        nodes.push(textNode(LEAGUE_LABEL[key], x + 29, 60, 9.5, active ? SELECTED_INK : "$text", { align: "center", weight: active ? 700 : 400 }));
    }

    const startY = 72;
    const cellW = 123;
    const cellH = 35;
    const gapX = 4;
    const gapY = 2;
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = 6 + col * (cellW + gapX);
        const y = startY + row * (cellH + gapY);
        const on = following.includes(id);
        // 选满 6 支后，未关注的球队不再可加：名字变灰，避免点了像没反应。
        const dim = full && !on;
        nodes.push({
            rect: [x, y, cellW, cellH], r: 7, fill: on ? SELECTED_FILL : "$track",
            hover: { fill: on ? "#C6EED8" : "$card" }, hit: { action: `pick_${id}` }
        });
        if (on) nodes.push({ rect: [x, y, 3, cellH], r: 1.5, fill: SELECTED_INK });
        const crest = crestAsset(id);
        if (crest) nodes.push({ image: crest, rect: [x + 6, y + 7, 20, 20], fit: "contain" });
        else nodes.push({ circle: [x + 16, y + 17, 9], fill: "$muted" });
        nodes.push(textNode(TEAM_FULL[id] || TEAM_CN[id] || id, x + 32, y + 15, 9, on ? SELECTED_INK : dim ? "$muted" : "$text", {
            weight: on ? 700 : 400, max_width: 87
        }));
        nodes.push(textNode(LEAGUE_LABEL[TEAM_LEAGUE[id]] || "", x + 32, y + 28, 7.5,
            on ? "#2F6B4C" : "$muted", { max_width: 87 }));
    }

    const base = 338;
    nodes.push(textNode(following.length ? `已关注：${cut(following.map(id => TEAM_CN[id]).join("、"), 22)}` : "还没有关注球队", 12, base, 9, "$muted", { max_width: 250 }));
    nodes.push({
        rect: [256, base - 13, 58, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "clear-following" }
    });
    nodes.push(textNode("清空", 285, base + 1, 9.5, "$text", { align: "center" }));
    nodes.push({
        rect: [319, base - 13, 62, 21], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "close-picker" }
    });
    nodes.push({ rect: [327, base + 8, 46, 2], r: 1, fill: ACCENT });
    nodes.push(textNode("完成", 350, base + 1, 9.5, "$text", { align: "center", weight: 700 }));
    return { height: 352, nodes };
}

function pageTeamName(team, fallback) {
    const id = clean(team && team.id);
    if (id && FULL_NAME_IDS.has(id)) return TEAM_FULL[id] || fallback;
    return shortCn(fallback);
}

function pageCanvas(view, now, offset) {
    if (view.picker) return pickerCanvas(view, now, offset);
    const nodes = [];
    if (!view.ready || !view.focus) {
        return emptyPage(view, now, offset);
    }

    const match = view.focus;
    const today = view.today;
    const stage = `${match.league}${match.roundText ? ` · ${match.roundText}` : ""}`;
    nodes.push(textNode(stage, 193.5, 16, 12.5, "$text", {
        align: "center", weight: 700, max_width: 290
    }));

    // 队徽直接平面贴在页面上，不再加圆环托底或底影。
    const homeCrest = crestOf(match.home);
    const awayCrest = crestOf(match.away);
    nodes.push({ image: homeCrest, rect: [11, 5, 54, 54], fit: "contain" });
    nodes.push({ image: awayCrest, rect: [322, 5, 54, 54], fit: "contain" });

    nodes.push(textNode(pageTeamName(match.home, match.labelHome), 8, 89, 23, "$text", {
        weight: 800, max_width: 150
    }));
    nodes.push(textNode(pageTeamName(match.away, match.labelAway), 379, 89, 23, "$text", {
        weight: 800, align: "right", max_width: 150
    }));

    const preMatch = match.state === "pre";
    const scoreBig = preMatch ? "VS" : (match.home.score == null ? "–" : `${match.home.score} - ${match.away.score}`);
    nodes.push(textNode(scoreBig, 193.5, 50,
        preMatch ? 24 : 34, "$text", {
            align: "center", weight: 800, max_width: 120,
            ...(match.state === "in" ? { id: `score-${match.id}`, animate: { ms: 220, ease: "linear" } } : {})
        }));

    // 开赛时间/比赛状态放在 VS 或比分正下方，无灰底。
    const status = statePill(match, today);
    if (status.tone === "live") {
        const textWidth = measure(status.text, 9.5);
        const left = 193.5 - (textWidth + 12) / 2;
        nodes.push({ circle: [left + 3, 63, 3], fill: ACCENT });
        nodes.push(textNode(status.text, left + 12, 67, 9.5, "$muted", {
            weight: 700, max_width: 160
        }));
    } else {
        nodes.push(textNode(status.text, 193.5, 67, 9.5, "$muted", {
            align: "center", weight: 700, max_width: 180
        }));
    }

    let subline = "";
    let goalList = [];
    if (match.cached) subline = `缓存数据 · ${match.cacheAge || "最近一次"}`;
    else if (match.liveGap) subline = "比分暂未取到，稍后自动重试";
    else if (match.state === "in" || match.state === "post") goalList = Array.isArray(match.goals) ? match.goals : [];
    else subline = match.venue || "";

    // 进球纵向排列在“进行中”下方居中：行多时压缩行距与字号，保证整场进球全部可见。
    let goalShift = 0;
    if (goalList.length) {
        const count = Math.min(goalList.length, 10);
        const lineH = count <= 4 ? 12 : (count <= 6 ? 10 : 9);
        const size = count <= 6 ? 9 : 8.5;
        const top = 80;
        for (let index = 0; index < count; index++) {
            nodes.push(textNode(goalList[index], 193.5, top + index * lineH, size, "$muted", { align: "center", max_width: 132 }));
        }
        const last = top + (count - 1) * lineH + 10;
        if (last > 114) goalShift = last - 114;
    } else if (subline) {
        nodes.push(textNode(subline, 193.5, 102, 9.5, "$muted", { align: "center", max_width: 340 }));
    }

    if (match.state === "in") {
        const clock = Number(match.clock);
        const progress = Number.isFinite(clock) ? Math.max(0, Math.min(1, clock / 5400)) : 0;
        const trackY = 114 + goalShift;
        nodes.push({ rect: [16, trackY, 355, 3], r: 1.5, fill: "$track" });
        if (progress > 0) {
            nodes.push({ rect: [16, trackY, Math.max(3, 355 * progress), 3], r: 1.5, fill: ACCENT });
        }
    }

    // 关注球队多时不再砍掉后面的比赛：4 场以内用整行列表，更多时改两列紧凑排布，把 6 支球队都塞进宿主能显示的高度里。
    const others = view.matches.filter(row => row !== match && row.id !== match.id &&
        (row.state !== "post" || row.finishedRetain));
    const listTop = 122 + goalShift;
    let height;
    if (others.length <= 3) {
        const rowH = 32;
        let y = listTop;
        for (const row of others) {
            const live = row.state === "in";
            const score = row.state === "pre" ? "VS" : (row.home.score == null ? "–" : `${row.home.score}-${row.away.score}`);
            nodes.push({ image: crestOf(row.home), rect: [8, y + 15, 13, 13], fit: "contain" });
            nodes.push({ image: crestOf(row.away), rect: [366, y + 15, 13, 13], fit: "contain" });
            nodes.push(textNode(`${row.league} · ${shortDay(row.day, today)} ${row.time}`, 8, y + 9, 8.5, "$muted", { max_width: 220 }));
            nodes.push(textNode(row.cached ? `缓存 · ${row.cacheAge || ""}` : live ? (row.detail || "进行中") : STATE_LABEL[row.state], 379, y + 9, 8.5,
                "$muted", { align: "right", max_width: 90 }));
            nodes.push(textNode(shortCn(row.labelHome), 24, y + 25, 11.5, "$text", { max_width: 118 }));
            nodes.push(textNode(shortCn(row.labelAway), 363, y + 25, 11.5, "$text", { align: "right", max_width: 118 }));
            nodes.push(textNode(score, 193.5, y + 25, 12.5, "$text", { align: "center", weight: 800, max_width: 70 }));
            nodes.push({ rect: [8, y + 32, 371, 1], r: 0.5, fill: "$track" });
            y += rowH;
        }
        height = (others.length ? listTop + others.length * rowH + 24 : 142) + goalShift;
        footer(nodes, height, view, now, offset);
    } else {
        const cellW = 187;
        const gapX = 6;
        const cellH = 30;
        const cols = 2;
        // 只排 3 行（6 格），保证整卡不超过 236，宿主卡片高度有限，排满也只能显示这些。
        const maxRows = 3;
        const visible = Math.min(others.length, cols * maxRows);
        const hidden = others.length - visible;
        for (let index = 0; index < visible; index++) {
            const row = others[index];
            const col = index % cols;
            const gridRow = Math.floor(index / cols);
            const x = 6 + col * (cellW + gapX);
            const y = listTop + gridRow * cellH;
            const live = row.state === "in";
            const score = row.state === "pre" ? "VS" : (row.home.score == null ? "–" : `${row.home.score}-${row.away.score}`);
            nodes.push({ image: crestOf(row.home), rect: [x + 3, y + 15, 12, 12], fit: "contain" });
            nodes.push({ image: crestOf(row.away), rect: [x + cellW - 15, y + 15, 12, 12], fit: "contain" });
            nodes.push(textNode(`${shortDay(row.day, today)} ${row.time}`, x + 19, y + 10, 7, "$muted", { max_width: 70 }));
            nodes.push(textNode(live ? (row.detail || "进行中") : row.cached ? "缓存" : row.league, x + cellW - 19, y + 10, 7,
                "$muted", { align: "right", max_width: 66 }));
            nodes.push(textNode(shortCn(row.labelHome), x + 19, y + 25, 9.5, "$text", { max_width: 55 }));
            nodes.push(textNode(shortCn(row.labelAway), x + cellW - 19, y + 25, 9.5, "$text", { align: "right", max_width: 55 }));
            nodes.push(textNode(score, x + cellW / 2 - 8, y + 25, 10.5, "$text", { align: "center", weight: 800, max_width: 40 }));
            nodes.push({ rect: [x, y + cellH - 1, cellW, 1], r: 0.5, fill: "$track" });
        }
        height = listTop + Math.ceil(visible / cols) * cellH + 24;
        footer(nodes, height, view, now, offset, hidden > 0 ? ` · 还有 ${hidden} 场` : "");
    }
    return { height, nodes };
}

function emptyPage(view, now, offset) {
    const nodes = [];
    const teams = view.teams;
    const title = teams.length ? cut(teams.map(team => team.label || team.raw).join("、"), 14) : "还没有关注球队";
    const note = teams.length
        ? (!view.boardReady && !view.hasFixtures ? "比分服务暂不可用" : "下一场待公布")
        : "支持英超 / 西甲 / 意甲 / 德甲 / 法甲 / 中超";
    nodes.push(textNode(title, 193.5, 38, 16, "$text", { align: "center", weight: 800, max_width: 350 }));
    nodes.push(textNode(note, 193.5, 62, 10, "$muted", { align: "center", max_width: 340 }));
    nodes.push({
        rect: [132, 76, 124, 22], r: 6, fill: "$track",
        hover: { fill: "$card" }, hit: { action: "open-picker" }
    });
    nodes.push(textNode("点岛选球队", 194, 91, 10, "$text", { align: "center", weight: 700 }));
    footer(nodes, 130, view, now, offset);
    return { height: 130, nodes };
}

function normalizeStorage(input) {
    const storage = input && input.storage && typeof input.storage === "object" ? input.storage : {};
    return {
        seen: storage.seen && typeof storage.seen === "object" ? storage.seen : {},
        sent: Array.isArray(storage.sent) ? storage.sent.slice(-12) : [],
        pending: Array.isArray(storage.pending) ? storage.pending.slice(-4) : [],
        lastNoticeAt: Number(storage.lastNoticeAt) || 0,
        following: Array.isArray(storage.following) ? storage.following.filter(id => TEAM_CN[clean(id)]).slice(0, FOLLOW_LIMIT).map(clean) : [],
        picker: !!storage.picker,
        pickerLeague: PICKER_LEAGUES.includes(storage.pickerLeague) ? storage.pickerLeague : "epl",
        pickerHint: typeof storage.pickerHint === "string" ? storage.pickerHint.slice(0, 60) : "",
        pickerHintAt: Number(storage.pickerHintAt) || 0,
        cache: Array.isArray(storage.cache) ? storage.cache.slice(0, 20) : [],
        cacheAt: Number(storage.cacheAt) || 0,
        sourceCache: storage.sourceCache && typeof storage.sourceCache === "object" ? storage.sourceCache : {},
        finished: Array.isArray(storage.finished) ? storage.finished.filter(item => item && item.id).slice(0, 8) : [],
        remindDay: typeof storage.remindDay === "string" ? storage.remindDay : ""
    };
}

function goalNotice(match) {
    const mineHome = !!match.homeWho;
    const mine = mineHome ? match.home : match.away;
    const other = mineHome ? match.away : match.home;
    return {
        id: `goal-${match.id}-${match.home.score}-${match.away.score}`,
        title: `进球 · ${match.league}`,
        body: `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway} · ${match.detail || ""}`.trim()
    };
}

function finiteNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

// 宿主对画布节点做严格校验；任何 NaN / Infinity 或尺寸为 0 的节点都会让整页报
// 「状态数据格式无效」。这里在输出前统一兜底，避免单个坏字段拖垮整张状态页。
function sanitizeNode(node) {
    if (!node || typeof node !== "object" || Array.isArray(node)) return null;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        if (typeof value === "number") {
            out[key] = Number.isFinite(value) ? value
                : key === "size" ? 10 : key === "opacity" ? 1 : 0;
        } else {
            out[key] = value;
        }
    }
    for (const key of ["rect", "circle", "line", "at", "translate", "clip"]) {
        if (!(key in out)) continue;
        if (!Array.isArray(out[key])) {
            delete out[key];
            continue;
        }
        out[key] = out[key].map(value => finiteNumber(value, 0));
        if (key === "rect" || key === "clip") {
            if (out[key].length !== 4) {
                delete out[key];
                continue;
            }
            if (out[key][2] <= 0) out[key][2] = 1;
            if (out[key][3] <= 0) out[key][3] = 1;
        } else if (key === "circle") {
            if (out[key].length !== 3) {
                delete out[key];
                continue;
            }
            if (out[key][2] <= 0) out[key][2] = 1;
        } else if (key === "line" && out[key].length !== 4) {
            delete out[key];
        } else if ((key === "at" || key === "translate") && out[key].length !== 2) {
            delete out[key];
        }
    }
    if (Array.isArray(out.group)) out.group = out.group.map(sanitizeNode).filter(Boolean);
    else if (out.group && typeof out.group === "object") out.group = sanitizeNode(out.group);
    return out;
}

function sanitizeCanvas(canvas) {
    if (!canvas || typeof canvas !== "object") {
        return { height: 130, nodes: [] };
    }
    const out = {
        height: Math.max(1, finiteNumber(canvas.height, 130)),
        nodes: Array.isArray(canvas.nodes) ? canvas.nodes.map(sanitizeNode).filter(Boolean) : []
    };
    if (Array.isArray(canvas.binds)) out.binds = canvas.binds;
    return out;
}

function sanitizePinnedCanvas(canvas) {
    const out = sanitizeCanvas(canvas);
    if (canvas && typeof canvas === "object" && finiteNumber(canvas.width, 0) > 0) {
        out.width = Math.max(1, finiteNumber(canvas.width, 96));
    }
    if (canvas && typeof canvas === "object" && canvas.fit_width === true) out.fit_width = true;
    return out;
}

function sanitizePinned(pinned) {
    if (!pinned || typeof pinned !== "object") return null;
    if (Array.isArray(pinned.canvas)) {
        const slides = pinned.canvas.map(sanitizePinnedCanvas).filter(Boolean);
        return slides.length ? { canvas: slides } : null;
    }
    if (pinned.canvas && typeof pinned.canvas === "object") {
        return { canvas: sanitizePinnedCanvas(pinned.canvas) };
    }
    return sanitizePinnedCanvas(pinned);
}

function fallbackResult(input) {
    const now = Number(input && input.now) || Date.now();
    const offset = Number(input && input.tz && input.tz.offset_minutes) || 0;
    let source = {};
    try {
        source = input && input.storage && typeof input.storage === "object" ? input.storage : {};
    } catch (error) {
        source = {};
    }
    const following = Array.isArray(source.following)
        ? source.following.filter(id => TEAM_CN[clean(id)]).slice(0, FOLLOW_LIMIT).map(clean) : [];
    const teams = following.map(id => ({
        id, raw: TEAM_CN[id], cjk: true, label: TEAM_CN[id],
        aliases: (ALIASES[TEAM_CN[id]] || []).slice(), tokens: [], known: true,
        crest: crestAsset(id)
    }));
    const view = {
        ready: false, boardReady: false, parsed: false, status: "invalid",
        cached: false, dataAt: now, hasFixtures: false, matches: [],
        teams, following, focus: null, today: new Date(now + offset * 60000).toISOString().slice(0, 10),
        picker: false, pickerLeague: "epl"
    };
    const nodes = [
        textNode("比分数据读取失败", 193.5, 38, 16, "$text", { align: "center", weight: 800, max_width: 340 }),
        textNode("已拦截异常结果，稍后会自动重试", 193.5, 62, 10, "$muted", { align: "center", max_width: 340 }),
        { rect: [132, 76, 124, 22], r: 6, fill: "$track", hover: { fill: "$card" }, hit: { action: "refresh" } },
        textNode("重试", 194, 91, 10, "$text", { align: "center", weight: 700 })
    ];
    footer(nodes, 130, view, now, offset);
    return {
        status: {
            state: "offline", label: "足球比分",
            summary: "比分数据读取失败，正在自动重试", observed_at: Math.floor(now / 1000)
        },
        canvas: sanitizeCanvas({ width: 387, height: 130, nodes }),
        pinned: sanitizePinned(emptyPinned(teams, view)),
        notice: undefined,
        storage: {
            seen: {}, sent: [], pending: [], lastNoticeAt: 0,
            following, picker: false, pickerLeague: "epl",
            cache: [], cacheAt: 0, sourceCache: {}
        },
        next_refresh_at: Math.floor(now / 1000) + 60
    };
}

function compute(input) {
    const settings = (input && input.settings) || {};
    const storage = normalizeStorage(input);
    const now = Number(input && input.now) || Date.now();
    const offset = Number(input && input.tz && input.tz.offset_minutes) || 0;
    const today = validDay(input && input.today) ? input.today
        : new Date(now + offset * 60000).toISOString().slice(0, 10);
    const teams = selectedTeams(settings, storage);
    const maxKick = now + WEEK_MS;
    // 当天赛程提醒只在「该发还没发」的那次刷新去解析 ESPN 未开赛赛事，省掉平时的开销。
    const remindDay = settings.date;
    const dailyOn = String(settings.daily) === "true";
    const dayId = `day-${today}`;
    const wantPreToday = (dailyOn || (validDay(remindDay) && remindDay === today)) &&
        storage.remindDay !== today && !storage.sent.includes(dayId) &&
        new Date(now + offset * 60000).getUTCHours() >= 8;

    const board = parseSources(input && input.sources, teams, today, offset, now, storage, wantPreToday,
        neededSourceKeys(teams));
    const gapMatch = liveGapMatch(teams, board, offset, now);
    const finishedList = trackFinished(storage, board, now);
    const liveBoard = board.matches.some(match => match.state === "in");
    // 正在踢、或者刚结束（还在 12 小时保留期内）的球队，不再列出它的下一场：
    // 否则主卡显示这场的比分，下面的列表却出现同一支球队的下一场。
    const busyTeams = new Set();
    const markBusy = (home, away) => {
        if (home && home.id) busyTeams.add(String(home.id));
        if (away && away.id) busyTeams.add(String(away.id));
    };
    for (const match of board.matches) if (match.state === "in") markBusy(match.home, match.away);
    if (gapMatch) markBusy(gapMatch.home, gapMatch.away);
    for (const rec of finishedList) {
        if (now - rec.end >= FINISH_RETAIN_MS) continue;
        busyTeams.add(rec.h);
        busyTeams.add(rec.a);
    }
    // 今天还没开赛的比赛也要进列表；这些球队今天就有球，不要再给它们补「下一场」，否则同一支队会出现两行。
    const preRows = (board.preToday || []).filter(row =>
        row.state === "pre" && row.day === today && row.kickoff >= now);
    for (const row of preRows) markBusy(row.home, row.away);
    const fixtureTeams = teams.filter(team => !busyTeams.has(String(team.id)));
    const seenIds = new Set();
    for (const match of board.matches) {
        seenIds.add(match.id);
        seenIds.add(`${match.day}-${match.home.id}-${match.away.id}`);
    }
    const fixtures = fixtureNextMatches(fixtureTeams, today, offset, now, seenIds, maxKick);
    for (const match of fixtures) {
        seenIds.add(match.id);
        seenIds.add(`${match.day}-${match.home.id}-${match.away.id}`);
    }
    const matches = [...board.matches, ...fixtures]
        .filter(match => match.state !== "pre" || (match.kickoff && match.kickoff >= now));
    // 已由赛程快照或直播卡片覆盖的场次不重复加。
    for (const row of preRows) {
        const key = `${row.day}-${row.home.id}-${row.away.id}`;
        if (seenIds.has(row.id) || seenIds.has(key)) continue;
        seenIds.add(row.id);
        seenIds.add(key);
        matches.push(row);
    }
    if (gapMatch) matches.push(gapMatch);
    // 保留期内的完赛比分也要留在列表里：主卡是另一场直播时，不能把刚结束的比赛藏掉。
    for (const rec of finishedList) {
        if (now - rec.end >= FINISH_RETAIN_MS) continue;
        if (seenIds.has(rec.id)) continue;
        matches.push(finishedCard(rec, teams, offset));
    }
    // 主记分板里已经解析到的完场，也按保留期决定能不能留在列表里。
    for (const match of matches) {
        if (match.state !== "post" || match.finishedRetain) continue;
        const rec = finishedList.find(item => item.id === match.id);
        if (rec && now - rec.end < FINISH_RETAIN_MS) match.finishedRetain = true;
    }
    sortMatches(matches);
    const liveMatches = matches.filter(match => match.state === "in");
    const cachedMatches = matches.filter(match => match.cached);
    const nextMatch = matches.filter(match => match.state === "pre" && match.kickoff >= now && match.kickoff <= maxKick)
        .sort((a, b) => a.kickoff - b.kickoff)[0] || null;
    const focusLive = liveMatches.find(match => !match.liveGap) || liveMatches[0] || null;
    const finishedMine = focusLive ? null : (finishedList.find(rec =>
        now - rec.end < FINISH_RETAIN_MS && teams.some(team => String(team.id) === rec.h || String(team.id) === rec.a)) || null);
    const focusFinished = finishedMine ? finishedCard(finishedMine, teams, offset) : null;
    const focus = focusLive || focusFinished || nextMatch || cachedMatches[0] || null;

    // 进球与完场提醒：只比较上一次看到的同一场比赛，避免首次加载就推送。
    const seen = {};
    for (const match of board.matches) {
        if (match.cached) continue;
        seen[match.id] = { h: match.home.score, a: match.away.score, state: match.state };
    }
    const sent = storage.sent.slice();
    const pending = storage.pending.slice();
    // 比分通知默认开；关掉后进球和完场提醒都不再推送。
    const goalsOn = String(settings.goals) !== "false";
    // 关掉开关时，把还没发出去的进球/完场提醒清掉；赛程提醒不受影响。
    if (!goalsOn) {
        for (let i = pending.length - 1; i >= 0; i -= 1) {
            const queuedId = String((pending[i] && pending[i].id) || "");
            if (queuedId.indexOf("goal-") === 0 || queuedId.indexOf("ft-") === 0) pending.splice(i, 1);
        }
    }
    if (board.ready && !board.cached) {
        for (const match of board.matches) {
            if (match.cached) continue;
            const before = storage.seen[match.id];
            if (!before) continue;
            if (match.state === "in" && (match.home.score > before.h || match.away.score > before.a)) {
                const notice = goalNotice(match);
                if (goalsOn && !sent.includes(notice.id)) pending.push(notice);
            } else if (before.state === "in" && match.state === "post") {
                const id = `ft-${match.id}`;
                if (goalsOn && !sent.includes(id)) {
                    pending.push({
                        id,
                        title: `完场 · ${match.league}`,
                        body: `${match.labelHome} ${match.home.score}-${match.away.score} ${match.labelAway}`
                    });
                }
            }
        }
    }
    // 比赛提醒日：设置里的日期走到当天时，推送一条关注球队的当日赛程，同一天只推一次。
    // 「每天提醒」打开后不用设日期；关着时只有日期走到当天才提醒。
    if ((dailyOn || (validDay(remindDay) && remindDay === today)) && storage.remindDay !== today) {
        const localHour = new Date(now + offset * 60000).getUTCHours();
        // 深夜不推送；等当天 8 点后的第一次刷新再提醒。
        if (localHour >= 8 && !sent.includes(dayId) && !pending.some(item => item.id === dayId)) {
            // 只提醒今天还没开赛的比赛；ESPN 当天已返回、包内赛程没有的（board.preToday）也一起算。
            const todayIds = new Set();
            const todayMatches = matches.concat(board.preToday || [])
                .filter(match => {
                    if (match.state !== "pre" || match.day !== today || !(match.kickoff >= now)) return false;
                    const fixtureKey = `${match.day}-${match.home.id}-${match.away.id}`;
                    if (todayIds.has(match.id) || todayIds.has(fixtureKey)) return false;
                    todayIds.add(match.id);
                    todayIds.add(fixtureKey);
                    return true;
                })
                .sort((a, b) => a.kickoff - b.kickoff);
            if (todayMatches.length) {
                const lines = todayMatches.slice(0, 3).map(match =>
                    `${match.time} ${match.labelHome} vs ${match.labelAway}`);
                const more = todayMatches.length > 3 ? ` 另有 ${todayMatches.length - 3} 场` : "";
                pending.push({
                    id: dayId,
                    title: `比赛提醒 · ${dayTitle(today)}`,
                    body: `${lines.join(" · ")}${more}`
                });
                storage.remindDay = today;
            }
        }
    }

    let notice;
    let lastNoticeAt = storage.lastNoticeAt;
    const nowSeconds = Math.floor(now / 1000);
    if (pending.length && nowSeconds - lastNoticeAt >= MINUTE) {
        notice = pending.shift();
        sent.push(notice.id);
        lastNoticeAt = nowSeconds;
    }

    const ready = board.ready || fixtures.length > 0;
    const focusCached = !!(focus && focus.cached);
    const view = {
        ready,
        boardReady: board.ready,
        parsed: board.parsed,
        status: board.status,
        cached: focusCached,
        dataAt: focusCached ? focus.cacheAt : now,
        hasFixtures: fixtures.length > 0,
        events: board.events,
        teams,
        following: storage.following,
        matches,
        cachedMatches,
        liveMatches,
        nextMatch,
        focusFinished,
        finished: finishedList,
        focus,
        today,
        picker: storage.picker,
        pickerLeague: storage.pickerLeague,
        pickerHint: storage.pickerHint,
        pickerHintAt: storage.pickerHintAt
    };

    const live = liveMatches.length > 0;
    const summary = focusLive ? summarize(focusLive, today)
        : focusFinished ? summarize(focusFinished, today)
        : nextMatch ? summarize(nextMatch, today)
        : cachedMatches.length ? summarize(cachedMatches[0], today)
        : teams.length ? (ready ? "下一场待公布" : "比分服务暂不可用") : "先选关注球队";

    // 终场比分要留 12 小时，但只有刚结束的半小时需要 1 分钟一刷，之后降回 5 分钟，别为一张静态比分整夜空转。
    const finishFresh = !!(finishedMine && now - finishedMine.end < 30 * 60000);
    const nextRefresh = live || board.cached || finishFresh ? 60 : (gapMatch ? 60 : 300);
    const rotate = liveMatches.slice().sort((a, b) => (a.liveGap ? 1 : 0) - (b.liveGap ? 1 : 0) || a.kickoff - b.kickoff).slice(0, 3);
    let pinned;
    if (rotate.length > 1) {
        pinned = { canvas: rotate.map(match => pinnedCanvas(match, today).canvas) };
    } else if (rotate.length === 1) {
        pinned = pinnedCanvas(rotate[0], today);
    } else if (focusFinished) {
        pinned = pinnedCanvas(focusFinished, today);
    } else if (nextMatch) {
        pinned = pinnedCanvas(nextMatch, today);
    } else if (cachedMatches.length) {
        pinned = pinnedCanvas(cachedMatches[0], today);
    } else if (teams.length && ready) {
        pinned = waitingPinned(teams, view);
    } else {
        pinned = emptyPinned(teams, view);
    }

    return {
        status: {
            state: ready ? "succeeded" : "offline",
            label: "足球比分",
            summary,
            observed_at: nowSeconds
        },
        canvas: sanitizeCanvas(pageCanvas(view, now, offset)),
        pinned: sanitizePinned(pinned),
        notice,
        storage: {
            seen,
            sent: sent.slice(-12),
            pending: pending.slice(-4),
            lastNoticeAt,
            following: storage.following,
            picker: storage.picker,
            pickerLeague: storage.pickerLeague,
            pickerHint: storage.pickerHint,
            pickerHintAt: storage.pickerHintAt,
            finished: finishedList,
            cache: board.matches.slice(0, 20),
            cacheAt: board.cached ? (storage.cacheAt || board.cacheAt) : (board.ready ? now : storage.cacheAt),
            sourceCache: board.sourceCache,
            remindDay: storage.remindDay || ""
        },
        next_refresh_at: nowSeconds + nextRefresh
    };
}

function refresh(input) {
    try {
        return compute(input);
    } catch (error) {
        return fallbackResult(input);
    }
}

function action(input) {
    try {
    const storage = normalizeStorage(input);
    const id = clean(input && input.action && input.action.id);
    const clearHint = () => { storage.pickerHint = ""; storage.pickerHintAt = 0; };
    if (id === "open-picker") {
        storage.picker = true;
        if (input.settings && input.settings.epl === "more") storage.pickerLeague = "epl";
        clearHint();
    } else if (id === "close-picker") {
        storage.picker = false;
        clearHint();
    } else if (id === "clear-following") {
        storage.following = [];
        storage.picker = true;
        clearHint();
    } else if (id.startsWith("league_")) {
        const league = id.slice(7);
        if (PICKER_LEAGUES.includes(league)) {
            storage.picker = true;
            storage.pickerLeague = league;
            clearHint();
        }
    } else if (id.startsWith("pick_")) {
        const teamId = clean(id.slice(5));
        if (TEAM_CN[teamId]) {
            const following = storage.following.slice();
            const index = following.indexOf(teamId);
            if (index >= 0) {
                following.splice(index, 1);
                storage.pickerHint = "";
                storage.pickerHintAt = 0;
            } else if (following.length < FOLLOW_LIMIT) {
                following.push(teamId);
                storage.pickerHint = "";
                storage.pickerHintAt = 0;
            } else {
                // 点满 6 支后再点新的球队，以前是静默忽略，看起来就像「这支点不动」。
                // 这里留一句明确提示，并让画布把未关注的球队变灰。
                storage.pickerHint = `已满 ${FOLLOW_LIMIT} 支，先点已关注的球队取消一支`;
                storage.pickerHintAt = Number(input && input.now) || Date.now();
            }
            storage.following = following;
            storage.picker = true;
        }
    } else if (id === "refresh") {
        storage.picker = false;
        storage.pickerHint = "";
        storage.pickerHintAt = 0;
    }
    return compute(Object.assign({}, input, { storage }));
    } catch (error) {
        return fallbackResult(input);
    }
}

// 2026-27 赛季赛程（打包数据，避免刷新时再占一个网络源）
/* ===== 未来赛程（ESPN 2026-11-26 至 2027-05-31，6 大联赛 + 欧战 + 各国杯赛） ===== */
// 2,578 场赛程压缩成按球队分块的字符串；首次查下一场时才按球队解析，避免启动阶段一次性构建整张赛程表。
const FIXTURE_LEAGUES = ["西甲","欧冠","欧联","国王杯","意甲","意大利杯","欧协联","德甲","德国杯","法甲","英超","联赛杯"];
const FIXTURE_DATA = '|83@90,83,2611291515,0,14;83,1068,2612022030,0,15;83,85,2612052000,0,16;83,382,2612082000,1,;99,83,2612121730,0,17;83,89,2612202000,0,18;88,83,2701032000,0,19;97,83,2701102000,0,20;83,3751,2701172000,0,21;2250,83,2701202000,1,;96,83,2701242000,0,22;83,2572,2701272000,1,;83,94,2701312000,0,23;102,83,2702142000,0,24;83,1538,2702212000,0,25;93,83,2702282000,0,26;83,244,2703072000,0,27;83,90,2703141800,0,28;101,83,2703211800,0,29;83,243,2704041800,0,30;87,83,2704111800,0,31;83,88,2704181800,0,32;85,83,2704211800,0,33;83,97,2705021800,0,34;86,83,2705091800,0,35;89,83,2705161800,0,36;83,99,2705231800,0,37;2922,83,2705301800,0,38|85@85,349,2611261745,2,;85,102,2611291730,0,14;22080,85,2612022000,3,;83,85,2612052000,0,16;176,85,2612101745,2,;88,85,2612142000,0,16;85,1068,2612202000,0,18;85,90,2701032000,0,18;243,85,2701102000,0,19;85,94,2701172000,0,20;13083,85,2701212000,2,;87,85,2701242000,0,21;85,987,2701282000,2,;85,2922,2701312000,0,22;96,85,2702072000,0,23;85,101,2702142000,0,24;93,85,2702212000,0,25;85,88,2702282000,0,26;1068,85,2703072000,0,27;97,85,2703141800,0,28;85,86,2703211800,0,29;244,85,2704041800,0,30;85,3751,2704111800,0,31;90,85,2704181800,0,32;85,83,2704211800,0,33;85,243,2705021800,0,34;102,85,2705091800,0,35;99,85,2705161800,0,36;85,89,2705231800,0,37;1538,85,2705301800,0,38|86@86,96,2611282000,0,14;89,86,2612021800,0,15;93,86,2612061515,0,16;359,86,2612092000,1,;86,97,2612132000,0,17;90,86,2612202000,0,18;86,2922,2701032000,0,19;86,1538,2701102000,0,20;99,86,2701172000,0,21;86,4411,2701192000,1,;86,244,2701242000,0,22;493,86,2701272000,1,;101,86,2701312000,0,23;86,93,2702142000,0,24;243,86,2702212000,0,25;86,94,2702282000,0,26;102,86,2703072000,0,27;86,88,2703141800,0,28;85,86,2703211800,0,29;86,1068,2704041800,0,30;97,86,2704111800,0,31;2922,86,2704181800,0,32;86,3751,2704211800,0,33;1538,86,2705021800,0,34;86,83,2705091800,0,35;86,87,2705161800,0,36;96,86,2705231800,0,37;86,90,2705301800,0,38|87@1538,87,2611272000,0,14;131470,87,2612011800,3,;87,90,2612051300,0,15;244,87,2612122000,0,16;243,87,2612202000,0,17;87,93,2701032000,0,18;1068,87,2701102000,0,20;87,97,2701172000,0,20;87,85,2701242000,0,21;102,87,2701312000,0,22;94,87,2702072000,0,23;87,2922,2702142000,0,24;96,87,2702212000,0,25;87,101,2702282000,0,26;88,87,2703072000,0,27;87,1068,2703141800,0,28;87,244,2703211800,0,29;93,87,2704041800,0,30;87,83,2704111800,0,31;89,87,2704181800,0,32;87,99,2704211800,0,;90,87,2705021800,0,34;87,243,2705091800,0,35;86,87,2705161800,0,36;87,1538,2705231800,0,37;3751,87,2705301800,0,38|88@88,2922,2611302000,0,14;96,88,2612042000,0,15;88,85,2612142000,0,16;94,88,2612202000,0,17;88,83,2701032000,0,19;88,244,2701102000,0,19;1538,88,2701172000,0,20;88,102,2701242000,0,21;1068,88,2701312000,0,23;88,101,2702072000,0,23;243,88,2702142000,0,24;88,97,2702212000,0,25;85,88,2702282000,0,26;88,87,2703072000,0,27;86,88,2703141800,0,28;88,93,2703211800,0,29;2922,88,2704041800,0,30;88,99,2704111800,0,31;83,88,2704181800,0,32;88,89,2704211800,0,33;3751,88,2705021800,0,34;244,88,2705091800,0,35;88,94,2705161800,0,36;90,88,2705231800,0,37;88,96,2705301800,0,38|89@384,89,2611262000,2,;89,243,2611292000,0,14;89,86,2612021800,0,15;102,89,2612051730,0,16;89,21615,2612102000,2,;89,2922,2612131730,0,17;83,89,2612202000,0,18;89,97,2701032000,0,19;96,89,2701102000,0,20;1068,89,2701172000,0,21;89,11706,2701211745,2,;89,99,2701242000,0,22;111,89,2701282000,2,;1538,89,2701312000,0,23;89,244,2702142000,0,24;90,89,2702212000,0,25;89,3751,2702282000,0,26;243,89,2703072000,0,27;2922,89,2703141800,0,28;89,96,2703211800,0,29;89,94,2704041800,0,30;101,89,2704111800,0,31;89,87,2704181800,0,32;88,89,2704211800,0,33;89,93,2705021800,0,34;97,89,2705091800,0,35;89,83,2705161800,0,36;85,89,2705231800,0,37;89,102,2705301800,0,38|90@90,83,2611291515,0,14;5464,90,2612021800,3,;87,90,2612051300,0,15;90,93,2612131515,0,16;90,86,2612202000,0,18;85,90,2701032000,0,18;90,101,2701102000,0,19;244,90,2701172000,0,20;90,1068,2701242000,0,22;97,90,2701312000,0,22;90,99,2702072000,0,23;3751,90,2702142000,0,24;90,89,2702212000,0,25;1538,90,2702282000,0,26;90,2922,2703072000,0,27;83,90,2703141800,0,28;94,90,2703211800,0,29;90,102,2704041800,0,30;243,90,2704111800,0,31;90,85,2704181800,0,32;93,90,2704211800,0,33;90,87,2705021800,0,34;101,90,2705091800,0,35;90,96,2705161800,0,36;90,88,2705231800,0,37;86,90,2705301800,0,38|93@99,93,2611281515,0,13;100,93,2612012000,3,;93,86,2612061515,0,16;101,93,2612091900,0,15;90,93,2612131515,0,16;93,244,2612202000,0,17;87,93,2701032000,0,18;93,102,2701102000,0,19;2922,93,2701172000,0,20;93,1538,2701242000,0,21;243,93,2701312000,0,22;93,97,2702072000,0,23;86,93,2702142000,0,24;93,85,2702212000,0,25;93,83,2702282000,0,26;96,93,2703072000,0,27;93,94,2703141800,0,28;88,93,2703211800,0,29;93,87,2704041800,0,30;102,93,2704111800,0,31;244,93,2704181800,0,32;93,90,2704211800,0,33;89,93,2705021800,0,34;93,99,2705091800,0,35;3751,93,2705161800,0,36;1068,93,2705231800,0,37;93,101,2705301800,0,38|94@94,97,2611291300,0,14;5401,94,2612032000,3,;2922,94,2612061730,0,15;1068,94,2612131300,0,17;94,88,2612202000,0,17;1538,94,2701032000,0,18;94,99,2701102000,0,19;85,94,2701172000,0,20;94,243,2701242000,0,21;83,94,2701312000,0,23;94,87,2702072000,0,23;94,96,2702142000,0,24;102,94,2702212000,0,25;86,94,2702282000,0,26;94,1538,2703072000,0,27;93,94,2703141800,0,28;94,90,2703211800,0,29;89,94,2704041800,0,30;94,2922,2704111800,0,31;99,94,2704181800,0,32;94,101,2704211800,0,33;244,94,2705021800,0,34;94,1068,2705091800,0,35;88,94,2705161800,0,36;94,3751,2705231800,0,37;97,94,2705301800,0,38|96@86,96,2611282000,0,14;17570,96,2612012000,3,;96,88,2612042000,0,15;1538,96,2612121300,0,16;96,3751,2612202000,0,17;244,96,2701032000,0,18;96,89,2701102000,0,20;102,96,2701172000,0,20;96,83,2701242000,0,22;99,96,2701312000,0,22;96,85,2702072000,0,23;94,96,2702142000,0,24;96,87,2702212000,0,25;2922,96,2702282000,0,26;96,93,2703072000,0,27;96,243,2703141800,0,28;89,96,2703211800,0,29;3751,96,2704041800,0,30;96,244,2704111800,0,31;96,101,2704181800,0,32;97,96,2704211800,0,33;1068,96,2705021800,0,34;96,1538,2705091800,0,35;90,96,2705161800,0,36;96,86,2705231800,0,37;88,96,2705301800,0,38|97@94,97,2611291300,0,14;12587,97,2612032000,3,;97,3751,2612061300,0,15;86,97,2612132000,0,17;97,102,2612202000,0,17;89,97,2701032000,0,19;97,83,2701102000,0,20;87,97,2701172000,0,20;2922,97,2701242000,0,21;97,90,2701312000,0,22;93,97,2702072000,0,23;97,1068,2702142000,0,24;88,97,2702212000,0,25;97,243,2702282000,0,26;101,97,2703072000,0,27;97,85,2703141800,0,28;1538,97,2703211800,0,29;99,97,2704041800,0,30;97,86,2704111800,0,31;3751,97,2704181800,0,32;97,96,2704211800,0,33;83,97,2705021800,0,34;97,89,2705091800,0,35;97,244,2705161800,0,36;102,97,2705231800,0,37;97,94,2705301800,0,38|99@99,93,2611281515,0,13;20821,99,2612032000,3,;243,99,2612072000,0,15;99,83,2612121730,0,17;101,99,2612202000,0,17;99,3751,2701032000,0,18;94,99,2701102000,0,19;99,86,2701172000,0,21;89,99,2701242000,0,22;99,96,2701312000,0,22;90,99,2702072000,0,23;1538,99,2702142000,0,24;99,244,2702212000,0,25;99,1068,2702282000,0,26;3751,99,2703072000,0,27;99,101,2703141800,0,28;102,99,2703211800,0,29;99,97,2704041800,0,30;88,99,2704111800,0,31;99,94,2704181800,0,32;87,99,2704211800,0,;99,2922,2705021800,0,34;93,99,2705091800,0,35;99,85,2705161800,0,36;83,99,2705231800,0,37;99,243,2705301800,0,38|101@244,101,2611281300,0,14;21290,101,2612012000,3,;101,1538,2612051515,0,15;101,93,2612091900,0,15;102,101,2612121515,0,16;101,99,2612202000,0,17;101,1068,2701032000,0,19;90,101,2701102000,0,19;101,243,2701172000,0,20;3751,101,2701242000,0,21;101,86,2701312000,0,23;88,101,2702072000,0,23;85,101,2702142000,0,24;101,2922,2702212000,0,25;87,101,2702282000,0,26;101,97,2703072000,0,27;99,101,2703141800,0,28;101,83,2703211800,0,29;1538,101,2704041800,0,30;101,89,2704111800,0,31;96,101,2704181800,0,32;94,101,2704211800,0,33;101,102,2705021800,0,34;101,90,2705091800,0,35;1068,101,2705161800,0,36;101,244,2705231800,0,37;93,101,2705301800,0,38|102@85,102,2611291730,0,14;6856,102,2612022000,3,;102,89,2612051730,0,16;102,21922,2612081745,1,;102,101,2612121515,0,16;97,102,2612202000,0,17;102,243,2701032000,0,18;93,102,2701102000,0,19;102,96,2701172000,0,20;436,102,2701201745,1,;88,102,2701242000,0,21;102,360,2701272000,1,;102,87,2701312000,0,22;2922,102,2702072000,0,23;102,83,2702142000,0,24;102,94,2702212000,0,25;244,102,2702282000,0,26;102,86,2703072000,0,27;3751,102,2703141800,0,28;102,99,2703211800,0,29;90,102,2704041800,0,30;102,93,2704111800,0,31;1538,102,2704181800,0,32;102,1068,2704211800,0,33;101,102,2705021800,0,34;102,85,2705091800,0,35;243,102,2705161800,0,36;102,97,2705231800,0,37;89,102,2705301800,0,38|103@435,103,2611261745,2,;2925,103,2611301945,4,13;103,115,2612061945,4,14;103,366,2612102000,2,;114,103,2612131945,4,15;103,2572,2612191700,4,16;4007,103,2701021945,4,17;103,109,2701051945,4,18;104,103,2701091700,4,19;103,4007,2701132000,5,;103,239,2701172000,4,20;490,103,2701212000,2,;4057,103,2701242000,4,21;103,20024,2701282000,2,;103,111,2701312000,4,22;107,103,2702072000,4,23;110,103,2702142000,4,24;103,3263,2702212000,4,25;2572,103,2702282000,4,26;103,2925,2703072000,4,27;103,3997,2703141800,4,28;105,103,2703211800,4,29;103,4007,2704041800,4,30;109,103,2704111800,4,31;103,114,2704181800,4,32;113,103,2704251800,4,33;103,112,2705021800,4,34;115,103,2705091800,4,35;103,104,2705161800,4,36;17530,103,2705231800,4,37;103,118,2705301800,4,38|104@104,4007,2611291700,4,13;107,104,2612041945,4,14;104,2250,2612082000,1,;112,104,2612131130,4,15;104,111,2612191945,4,16;104,4057,2701021700,4,17;17530,104,2701051730,4,18;104,103,2701091700,4,19;104,119,2701122000,5,;105,104,2701172000,4,20;887,104,2701192000,1,;104,118,2701242000,4,21;104,166,2701272000,1,;4007,104,2701312000,4,22;104,239,2702072000,4,23;104,115,2702142000,4,24;3997,104,2702212000,4,25;104,17530,2702282000,4,26;111,104,2703072000,4,27;3263,104,2703141800,4,28;104,113,2703211800,4,29;104,107,2704041800,4,30;110,104,2704111800,4,31;104,112,2704181800,4,32;4057,104,2704251800,4,33;104,114,2705021800,4,34;109,104,2705091800,4,35;103,104,2705161800,4,36;104,2572,2705231800,4,37;2925,104,2705301800,4,38|105@20710,105,2611262000,6,;113,105,2611301730,4,13;112,105,2612061400,4,14;19246,105,2612101745,6,;105,3263,2612141730,4,15;105,20301,2612172000,6,;105,114,2612201945,4,16;118,105,2701031400,4,17;105,2572,2701061700,4,18;239,105,2701101700,4,19;105,104,2701172000,4,20;107,105,2701242000,4,21;105,118,2701262000,5,;105,109,2701312000,4,22;105,112,2702072000,4,23;3263,105,2702142000,4,24;105,4007,2702212000,4,25;110,105,2702282000,4,26;105,239,2703072000,4,27;17530,105,2703141800,4,28;105,103,2703211800,4,29;3997,105,2704041800,4,30;2925,105,2704111800,4,31;105,118,2704181800,4,32;115,105,2704251800,4,33;105,111,2705021800,4,34;4057,105,2705091800,4,35;2572,105,2705161800,4,36;105,113,2705231800,4,37;114,105,2705301800,4,38|107@17530,107,2611271945,4,13;107,104,2612041945,4,14;2572,107,2612121945,4,15;107,2923,2612152000,5,;109,107,2612201130,4,16;107,111,2701031945,4,17;4057,107,2701061400,4,18;107,3263,2701091945,4,19;112,107,2701172000,4,20;107,105,2701242000,4,21;118,107,2701312000,4,22;107,103,2702072000,4,23;107,2572,2702142000,4,24;111,107,2702212000,4,25;107,113,2702282000,4,26;3997,107,2703072000,4,27;107,114,2703141800,4,28;4007,107,2703211800,4,29;104,107,2704041800,4,30;107,17530,2704111800,4,31;107,2925,2704181800,4,32;110,107,2704251800,4,33;107,109,2705021800,4,34;239,107,2705091800,4,35;107,4057,2705161800,4,36;3263,107,2705231800,4,37;107,115,2705301800,4,38|109@118,109,2611291130,4,13;109,2925,2612071945,4,14;115,109,2612131700,4,15;114,109,2612162000,5,;109,107,2612201130,4,16;109,112,2701021400,4,17;103,109,2701051945,4,18;109,113,2701101400,4,19;114,109,2701172000,4,20;109,3997,2701242000,4,21;105,109,2701312000,4,22;109,118,2702072000,4,23;4057,109,2702142000,4,24;109,110,2702212000,4,25;239,109,2702282000,4,26;109,17530,2703072000,4,27;2925,109,2703141800,4,28;109,3263,2703211800,4,29;2572,109,2704041800,4,30;109,103,2704111800,4,31;109,115,2704181800,4,32;111,109,2704251800,4,33;107,109,2705021800,4,34;109,104,2705091800,4,35;113,109,2705161800,4,36;109,4007,2705231800,4,37;112,109,2705301800,4,38|110@110,3263,2611281945,4,13;110,3263,2612012000,5,;4057,110,2612051700,4,14;124,110,2612092000,1,;110,239,2612131400,4,15;113,110,2612181945,4,16;110,3997,2701031130,4,17;112,110,2701061945,4,18;110,111,2701101945,4,19;115,110,2701172000,4,20;110,364,2701192000,1,;110,17530,2701242000,4,21;521,110,2701272000,1,;114,110,2701312000,4,22;110,2925,2702072000,4,23;110,103,2702142000,4,24;109,110,2702212000,4,25;110,105,2702282000,4,26;118,110,2703072000,4,27;239,110,2703141800,4,28;110,4057,2703211800,4,29;3263,110,2704041800,4,30;110,104,2704111800,4,31;4007,110,2704181800,4,32;110,107,2704251800,4,33;2572,110,2705021800,4,34;110,113,2705091800,4,35;111,110,2705161800,4,36;110,112,2705231800,4,37;3997,110,2705301800,4,38|111@111,617,2611262000,2,;2572,111,2611291945,4,13;111,3997,2612032000,5,;111,118,2612061700,4,14;13083,111,2612101745,2,;111,4007,2612141945,4,15;104,111,2612191945,4,16;107,111,2701031945,4,17;111,239,2701061130,4,18;110,111,2701101945,4,19;111,3263,2701172000,4,20;622,111,2701211745,2,;111,2925,2701242000,4,21;111,89,2701282000,2,;103,111,2701312000,4,22;111,3997,2702072000,4,23;114,111,2702142000,4,24;111,107,2702212000,4,25;4007,111,2702282000,4,26;111,104,2703072000,4,27;112,111,2703141800,4,28;111,2572,2703211800,4,29;239,111,2704041800,4,30;111,113,2704111800,4,31;17530,111,2704181800,4,32;111,109,2704251800,4,33;105,111,2705021800,4,34;118,111,2705091800,4,35;111,110,2705161800,4,36;115,111,2705231800,4,37;111,4057,2705301800,4,38|112@239,112,2611281700,4,13;112,105,2612061400,4,14;112,104,2612131130,4,15;4057,112,2612181730,4,16;109,112,2701021400,4,17;112,110,2701061945,4,18;2572,112,2701101130,4,19;112,107,2701172000,4,20;4007,112,2701242000,4,21;112,17530,2701312000,4,22;105,112,2702072000,4,23;2925,112,2702142000,4,24;112,114,2702212000,4,25;3263,112,2702282000,4,26;112,4057,2703072000,4,27;112,111,2703141800,4,28;115,112,2703211800,4,29;113,112,2704041800,4,30;112,239,2704111800,4,31;104,112,2704181800,4,32;112,2572,2704251800,4,33;103,112,2705021800,4,34;112,3997,2705091800,4,35;112,118,2705161800,4,36;110,112,2705231800,4,37;112,109,2705301800,4,38|113@113,105,2611301730,4,13;114,113,2612051945,4,14;113,3997,2612121700,4,15;113,110,2612181945,4,16;2572,113,2701031400,4,17;113,115,2701061400,4,18;109,113,2701101400,4,19;113,118,2701172000,4,20;113,239,2701242000,4,21;3263,113,2701312000,4,22;113,114,2702072000,4,23;4007,113,2702142000,4,24;113,4057,2702212000,4,25;107,113,2702282000,4,26;113,2572,2703072000,4,27;115,113,2703141800,4,28;104,113,2703211800,4,29;113,112,2704041800,4,30;111,113,2704111800,4,31;3997,113,2704181800,4,32;113,103,2704251800,4,33;113,2925,2705021800,4,34;110,113,2705091800,4,35;113,109,2705161800,4,36;105,113,2705231800,4,37;113,17530,2705301800,4,38|114@3997,114,2611291400,4,13;114,113,2612051945,4,14;114,570,2612082000,1,;114,103,2612131945,4,15;114,109,2612162000,5,;105,114,2612201945,4,16;115,114,2701031700,4,17;114,2925,2701071945,4,18;118,114,2701111945,4,19;114,109,2701172000,4,20;21922,114,2701201745,1,;2572,114,2701242000,4,21;114,510,2701272000,1,;114,110,2701312000,4,22;113,114,2702072000,4,23;114,111,2702142000,4,24;112,114,2702212000,4,25;4057,114,2702282000,4,26;114,115,2703072000,4,27;107,114,2703141800,4,28;114,17530,2703211800,4,29;2925,114,2704041800,4,30;114,3997,2704111800,4,31;103,114,2704181800,4,32;114,118,2704251800,4,33;104,114,2705021800,4,34;114,4007,2705091800,4,35;114,3263,2705161800,4,36;239,114,2705231800,4,37;114,105,2705301800,4,38|115@4057,115,2611281400,4,13;103,115,2612061945,4,14;115,109,2612131700,4,15;3997,115,2612191400,4,16;115,114,2701031700,4,17;113,115,2701061400,4,18;115,17530,2701101400,4,19;115,110,2701172000,4,20;3263,115,2701242000,4,21;2925,115,2701312000,4,22;115,4057,2702072000,4,23;104,115,2702142000,4,24;118,115,2702212000,4,25;115,3997,2702282000,4,26;114,115,2703072000,4,27;115,113,2703141800,4,28;115,112,2703211800,4,29;17530,115,2704041800,4,30;115,2572,2704111800,4,31;109,115,2704181800,4,32;115,105,2704251800,4,33;239,115,2705021800,4,34;115,103,2705091800,4,35;4007,115,2705161800,4,36;115,111,2705231800,4,37;107,115,2705301800,4,38|118@118,109,2611291130,4,13;111,118,2612061700,4,14;118,4057,2612111945,4,15;3263,118,2612201700,4,16;118,105,2701031400,4,17;3997,118,2701071730,4,18;118,114,2701111945,4,19;113,118,2701172000,4,20;104,118,2701242000,4,21;105,118,2701262000,5,;118,107,2701312000,4,22;109,118,2702072000,4,23;118,17530,2702142000,4,24;118,115,2702212000,4,25;2925,118,2702282000,4,26;118,110,2703072000,4,27;2572,118,2703141800,4,28;118,239,2703211800,4,29;4057,118,2704041800,4,30;118,4007,2704111800,4,31;105,118,2704181800,4,32;114,118,2704251800,4,33;118,3263,2705021800,4,34;118,111,2705091800,4,35;112,118,2705161800,4,36;118,3997,2705231800,4,37;103,118,2705301800,4,38|122@122,10388,2611281430,7,11;7884,122,2612011700,8,;3841,122,2612051430,7,12;122,11420,2612121430,7,13;2950,122,2612191430,7,14;122,126,2701091430,7,15;122,124,2701121930,7,16;3307,122,2701161430,7,17;7911,122,2701241830,7,18;122,134,2701302000,7,19;137,122,2702062000,7,20;122,127,2702132000,7,21;268,122,2702202000,7,22;122,125,2702272000,7,23;133,122,2703032000,7,24;122,598,2703062000,7,25;131,122,2703132000,7,26;122,132,2703201800,7,27;10388,122,2704031800,7,28;122,3841,2704101800,7,29;11420,122,2704171800,7,30;122,2950,2704241800,7,31;126,122,2705081800,7,32;124,122,2705151800,7,33;122,3307,2705221330,7,34|124@124,131,2611291830,7,11;125,124,2612021945,8,;133,124,2612061430,7,12;124,110,2612092000,1,;124,3841,2612121430,7,13;11420,124,2612191730,7,14;124,2950,2701081930,7,15;122,124,2701121930,7,16;124,126,2701161430,7,17;362,124,2701192000,1,;127,124,2701231730,7,18;124,887,2701272000,1,;124,7911,2701302000,7,19;3307,124,2702062000,7,20;124,134,2702132000,7,21;137,124,2702202000,7,22;124,598,2702272000,7,23;125,124,2703032000,7,24;124,132,2703062000,7,25;10388,124,2703132000,7,26;124,268,2703201800,7,27;131,124,2704031800,7,28;124,133,2704101800,7,29;3841,124,2704171800,7,30;124,11420,2704241800,7,31;2950,124,2705081800,7,32;124,122,2705151800,7,33;126,124,2705221330,7,34|125@134,125,2611281730,7,11;125,124,2612021945,8,;125,137,2612051730,7,12;268,125,2612121730,7,13;131,125,2612191430,7,14;125,133,2701091430,7,15;10388,125,2701131730,7,16;125,132,2701161730,7,17;125,598,2701241430,7,18;3841,125,2701302000,7,19;125,2950,2702062000,7,20;126,125,2702132000,7,21;125,11420,2702202000,7,22;122,125,2702272000,7,23;125,124,2703032000,7,24;127,125,2703062000,7,25;125,3307,2703132000,7,26;7911,125,2703201800,7,27;125,134,2704031800,7,28;137,125,2704101800,7,29;125,268,2704171800,7,30;125,131,2704241800,7,31;133,125,2705081800,7,32;125,10388,2705151800,7,33;132,125,2705221330,7,34|126@126,152,2611262000,6,;126,11420,2611291430,7,11;130,126,2612021700,8,;126,7911,2612051430,7,12;126,443,2612101745,6,;2950,126,2612131430,7,13;20028,126,2612172000,6,;126,134,2612201430,7,14;122,126,2701091430,7,15;126,127,2701131930,7,16;124,126,2701161430,7,17;137,126,2701221930,7,18;126,3307,2701302000,7,19;268,126,2702062000,7,20;126,125,2702132000,7,21;133,126,2702202000,7,22;126,131,2702272000,7,23;132,126,2703032000,7,24;126,3841,2703062000,7,25;598,126,2703132000,7,26;126,10388,2703201800,7,27;11420,126,2704031800,7,28;7911,126,2704101800,7,29;126,2950,2704171800,7,30;134,126,2704241800,7,31;126,122,2705081800,7,32;127,126,2705151800,7,33;126,124,2705221330,7,34|127@127,132,2611281430,7,11;598,127,2612051430,7,12;127,133,2612111930,7,13;10388,127,2612191430,7,14;127,131,2701101630,7,15;126,127,2701131930,7,16;127,3841,2701161430,7,17;127,124,2701231730,7,18;2950,127,2701302000,7,19;127,11420,2702062000,7,20;122,127,2702132000,7,21;127,7911,2702202000,7,22;134,127,2702272000,7,23;127,3307,2703032000,7,24;127,125,2703062000,7,25;268,127,2703132000,7,26;127,137,2703201800,7,27;132,127,2704031800,7,28;127,598,2704101800,7,29;133,127,2704171800,7,30;127,10388,2704241800,7,31;131,127,2705081800,7,32;127,126,2705151800,7,33;3841,127,2705221330,7,34|131@597,131,2611261745,2,;124,131,2611291830,7,11;131,11420,2612021700,8,;131,268,2612051430,7,12;131,1895,2612102000,2,;137,131,2612131830,7,13;131,125,2612191430,7,14;127,131,2701101630,7,15;132,131,2701131930,7,16;131,133,2701171630,7,17;131,2790,2701212000,2,;131,10388,2701241630,7,18;167,131,2701282000,2,;598,131,2701302000,7,19;131,3841,2702062000,7,20;11420,131,2702132000,7,21;131,2950,2702202000,7,22;126,131,2702272000,7,23;131,7911,2703032000,7,24;134,131,2703062000,7,25;131,122,2703132000,7,26;3307,131,2703201800,7,27;131,124,2704031800,7,28;268,131,2704101800,7,29;131,137,2704171800,7,30;125,131,2704241800,7,31;131,127,2705081800,7,32;131,132,2705151800,7,33;133,131,2705221330,7,34|132@127,132,2611281430,7,11;132,129,2612011945,8,;132,3307,2612041930,7,12;132,494,2612082000,1,;7911,132,2612131630,7,13;132,137,2612181930,7,14;268,132,2701091730,7,15;132,131,2701131930,7,16;125,132,2701161730,7,17;360,132,2701202000,1,;134,132,2701231430,7,18;132,244,2701272000,1,;132,133,2701302000,7,19;132,10388,2702062000,7,20;598,132,2702132000,7,21;132,3841,2702202000,7,22;11420,132,2702272000,7,23;132,126,2703032000,7,24;124,132,2703062000,7,25;132,2950,2703132000,7,26;122,132,2703201800,7,27;132,127,2704031800,7,28;3307,132,2704101800,7,29;132,7911,2704171800,7,30;137,132,2704241800,7,31;132,268,2705081800,7,32;131,132,2705151800,7,33;132,125,2705221330,7,34|133@3307,133,2611281430,7,11;133,124,2612061430,7,12;127,133,2612111930,7,13;133,268,2612201830,7,14;125,133,2701091430,7,15;133,137,2701141930,7,16;131,133,2701171630,7,17;133,3841,2701231430,7,18;132,133,2701302000,7,19;133,598,2702062000,7,20;10388,133,2702132000,7,21;133,126,2702202000,7,22;2950,133,2702272000,7,23;133,122,2703032000,7,24;11420,133,2703062000,7,25;133,7911,2703132000,7,26;134,133,2703201800,7,27;133,3307,2704031800,7,28;124,133,2704101800,7,29;133,127,2704171800,7,30;268,133,2704241800,7,31;133,125,2705081800,7,32;137,133,2705151800,7,33;133,131,2705221330,7,34|134@134,125,2611281730,7,11;134,7017,2612011700,8,;10388,134,2612061630,7,12;134,166,2612092000,1,;134,598,2612121430,7,13;126,134,2612201430,7,14;134,3841,2701091430,7,15;11420,134,2701121730,7,16;134,2950,2701151930,7,17;134,570,2701192000,1,;134,132,2701231430,7,18;148,134,2701272000,1,;122,134,2701302000,7,19;134,7911,2702062000,7,20;124,134,2702132000,7,21;134,3307,2702202000,7,22;134,127,2702272000,7,23;268,134,2703032000,7,24;134,131,2703062000,7,25;137,134,2703132000,7,26;134,133,2703201800,7,27;125,134,2704031800,7,28;134,10388,2704101800,7,29;598,134,2704171800,7,30;134,126,2704241800,7,31;3841,134,2705081800,7,32;134,11420,2705151800,7,33;2950,134,2705221330,7,34|137@137,268,2611271930,7,11;125,137,2612051730,7,12;137,131,2612131830,7,13;132,137,2612181930,7,14;137,598,2701101430,7,15;133,137,2701141930,7,16;137,10388,2701171430,7,17;137,126,2701221930,7,18;11420,137,2701302000,7,19;137,122,2702062000,7,20;3841,137,2702132000,7,21;137,124,2702202000,7,22;3307,137,2702272000,7,23;137,2950,2703032000,7,24;7911,137,2703062000,7,25;137,134,2703132000,7,26;127,137,2703201800,7,27;268,137,2704031800,7,28;137,125,2704101800,7,29;131,137,2704171800,7,30;137,132,2704241800,7,31;598,137,2705081800,7,32;137,133,2705151800,7,33;10388,137,2705221330,7,34|160@160,273,2611281945,9,12;179,160,2612041945,9,13;362,160,2612082000,1,;160,6851,2612121615,9,14;175,160,2701031945,9,15;7868,160,2701161615,9,16;2572,160,2701202000,1,;160,172,2701231945,9,17;160,432,2701272000,1,;174,160,2701301615,9,18;160,176,2702071945,9,19;2697,160,2702132000,9,20;160,6997,2702202000,9,21;160,175,2702281945,9,22;160,169,2703062000,9,23;172,160,2703132000,9,24;160,180,2703201800,9,25;6851,160,2704031800,9,26;160,3236,2704101800,9,27;160,166,2704171800,9,28;273,160,2704241800,9,29;160,7868,2705011800,9,30;167,160,2705091845,9,31;160,2502,2705161800,9,32;170,160,2705221800,9,33;160,179,2705291800,9,34|166@2697,166,2611281945,9,12;166,172,2612051615,9,13;134,166,2612092000,1,;273,166,2612131400,9,14;166,180,2701031615,9,15;176,166,2701151945,9,16;166,521,2701192000,1,;166,6851,2701231615,9,17;104,166,2701272000,1,;167,166,2701311945,9,18;170,166,2702062000,9,19;166,2502,2702132000,9,20;166,273,2702202000,9,21;172,166,2702272000,9,22;166,176,2703062000,9,23;6997,166,2703132000,9,24;175,166,2703201800,9,25;166,169,2704031800,9,26;166,179,2704101800,9,27;160,166,2704171800,9,28;166,174,2704241800,9,29;180,166,2705011800,9,30;6851,166,2705081800,9,31;166,7868,2705161800,9,32;3236,166,2705221800,9,33;166,2697,2705291800,9,34|167@167,987,2611262000,2,;167,174,2611291945,9,12;170,167,2612061400,9,13;167,5807,2612102000,2,;167,176,2612131945,9,14;2697,167,2701031400,9,15;167,273,2701171945,9,16;11505,167,2701211745,2,;180,167,2701241945,9,17;167,131,2701282000,2,;167,166,2701311945,9,18;169,167,2702062000,9,19;167,175,2702132000,9,20;3236,167,2702202000,9,21;167,179,2702272000,9,22;174,167,2703062000,9,23;167,170,2703132000,9,24;176,167,2703211945,9,25;2502,167,2704031800,9,26;167,180,2704101800,9,27;7868,167,2704171800,9,28;167,6997,2704241800,9,29;172,167,2705011800,9,30;167,160,2705091845,9,31;167,2697,2705161800,9,32;273,167,2705221800,9,33;167,6851,2705291800,9,34|169@147,169,2611262000,2,;179,169,2611291615,9,12;169,6997,2612061615,9,13;169,597,2612101745,2,;169,174,2612131615,9,14;170,169,2701022000,9,15;169,175,2701161945,9,16;169,617,2701212000,2,;3236,169,2701241400,9,17;433,169,2701282000,2,;169,273,2701311400,9,18;169,167,2702062000,9,19;6997,169,2702132000,9,20;169,179,2702202000,9,21;176,169,2702272000,9,22;160,169,2703062000,9,23;2697,169,2703132000,9,24;169,6851,2703201800,9,25;166,169,2704031800,9,26;174,169,2704101800,9,27;169,170,2704171800,9,28;180,169,2704241800,9,29;169,2502,2705011800,9,30;169,3236,2705081800,9,31;172,169,2705161800,9,32;175,169,2705221800,9,33;169,7868,2705291800,9,34|170@2502,170,2611281945,9,12;170,167,2612061400,9,13;6997,170,2612121945,9,14;170,169,2701022000,9,15;172,170,2701161945,9,16;170,174,2701221945,9,17;176,170,2701311615,9,18;170,166,2702062000,9,19;6851,170,2702132000,9,20;175,170,2702202000,9,21;170,2502,2702272000,9,22;170,273,2703062000,9,23;167,170,2703132000,9,24;170,172,2703201800,9,25;3236,170,2704031800,9,26;170,7868,2704101800,9,27;169,170,2704171800,9,28;170,179,2704241800,9,29;170,6997,2705011800,9,30;2697,170,2705081800,9,31;180,170,2705161800,9,32;170,160,2705221800,9,33;174,170,2705291800,9,34|172@172,176,2611291400,9,12;166,172,2612051615,9,13;172,179,2612111945,9,14;273,172,2701022000,9,15;172,170,2701161945,9,16;160,172,2701231945,9,17;6851,172,2701301945,9,18;172,174,2702062000,9,19;172,180,2702132000,9,20;2502,172,2702202000,9,21;172,166,2702272000,9,22;7868,172,2703062000,9,23;172,160,2703132000,9,24;170,172,2703201800,9,25;172,175,2704031800,9,26;2697,172,2704101800,9,27;172,273,2704171800,9,28;176,172,2704241800,9,29;172,167,2705011800,9,30;6997,172,2705081800,9,31;172,169,2705161800,9,32;179,172,2705221800,9,33;172,3236,2705291800,9,34|174@262,174,2611261745,6,;167,174,2611291945,9,12;174,7868,2612051945,9,13;331,174,2612102000,6,;169,174,2612131615,9,14;174,17856,2612172000,6,;174,2502,2701022000,9,15;174,6997,2701171615,9,16;170,174,2701221945,9,17;174,160,2701301615,9,18;172,174,2702062000,9,19;179,174,2702132000,9,20;174,2697,2702202000,9,21;6997,174,2702272000,9,22;174,167,2703062000,9,23;176,174,2703132000,9,24;174,3236,2703201800,9,25;7868,174,2704031800,9,26;174,169,2704101800,9,27;174,180,2704171800,9,28;166,174,2704241800,9,29;174,273,2705011800,9,30;175,174,2705081800,9,31;174,6851,2705161800,9,32;2502,174,2705221800,9,33;174,170,2705291800,9,34|175@7868,175,2611281615,9,12;175,3236,2612051945,9,13;175,2980,2612092000,1,;2502,175,2612121945,9,14;175,160,2701031945,9,15;169,175,2701161945,9,16;175,382,2701202000,1,;175,6997,2701231945,9,17;364,175,2701272000,1,;179,175,2701301945,9,18;175,7868,2702062000,9,19;167,175,2702132000,9,20;175,170,2702202000,9,21;160,175,2702281945,9,22;175,180,2703062000,9,23;3236,175,2703132000,9,24;175,166,2703201800,9,25;172,175,2704031800,9,26;273,175,2704101800,9,27;175,2502,2704171800,9,28;6851,175,2704241800,9,29;175,2697,2705011800,9,30;175,174,2705081800,9,31;176,175,2705161800,9,32;175,169,2705221800,9,33;6997,175,2705291800,9,34|176@176,490,2611261745,2,;172,176,2611291400,9,12;176,2502,2612061945,9,13;176,85,2612101745,2,;167,176,2612131945,9,14;6997,176,2701021600,9,15;176,166,2701151945,9,16;256,176,2701212000,2,;273,176,2701241615,9,17;176,441,2701282000,2,;176,170,2701311615,9,18;160,176,2702071945,9,19;176,7868,2702132000,9,20;180,176,2702202000,9,21;176,169,2702272000,9,22;166,176,2703062000,9,23;176,174,2703132000,9,24;176,167,2703211945,9,25;2697,176,2704031800,9,26;176,6997,2704101800,9,27;3236,176,2704171800,9,28;176,172,2704241800,9,29;179,176,2705011800,9,30;2502,176,2705081800,9,31;176,175,2705161800,9,32;6851,176,2705221800,9,33;176,273,2705291800,9,34|179@179,169,2611291615,9,12;179,160,2612041945,9,13;172,179,2612111945,9,14;179,7868,2701022000,9,15;6851,179,2701171400,9,16;179,2502,2701231945,9,17;179,175,2701301945,9,18;3236,179,2702062000,9,19;179,174,2702132000,9,20;169,179,2702202000,9,21;167,179,2702272000,9,22;179,2697,2703062000,9,23;2502,179,2703132000,9,24;179,6997,2703201800,9,25;180,179,2704031800,9,26;166,179,2704101800,9,27;179,6851,2704171800,9,28;170,179,2704241800,9,29;179,176,2705011800,9,30;7868,179,2705081800,9,31;179,273,2705161800,9,32;179,172,2705221800,9,33;160,179,2705291800,9,34|180@3236,180,2611281945,9,12;180,273,2612051945,9,13;7868,180,2612121945,9,14;166,180,2701031615,9,15;180,2697,2701161945,9,16;180,167,2701241945,9,17;6997,180,2701291945,9,18;180,6851,2702062000,9,19;172,180,2702132000,9,20;180,176,2702202000,9,21;180,3236,2702272000,9,22;175,180,2703062000,9,23;180,7868,2703132000,9,24;160,180,2703201800,9,25;180,179,2704031800,9,26;167,180,2704101800,9,27;174,180,2704171800,9,28;180,169,2704241800,9,29;180,166,2705011800,9,30;273,180,2705081800,9,31;180,170,2705161800,9,32;2697,180,2705221800,9,33;180,2502,2705291800,9,34|239@239,112,2611281700,4,13;3263,239,2612061130,4,14;110,239,2612131400,4,15;239,2925,2612201400,4,16;239,17530,2701021400,4,17;111,239,2701061130,4,18;239,105,2701101700,4,19;103,239,2701172000,4,20;113,239,2701242000,4,21;239,4057,2701312000,4,22;104,239,2702072000,4,23;239,3997,2702142000,4,24;2572,239,2702212000,4,25;239,109,2702282000,4,26;105,239,2703072000,4,27;239,110,2703141800,4,28;118,239,2703211800,4,29;239,111,2704041800,4,30;112,239,2704111800,4,31;239,3263,2704181800,4,32;17530,239,2704251800,4,33;239,115,2705021800,4,34;239,107,2705091800,4,35;2925,239,2705161800,4,36;239,114,2705231800,4,37;4007,239,2705301800,4,38|243@89,243,2611292000,0,14;21717,243,2612031800,3,;243,99,2612072000,0,15;3751,243,2612112000,0,16;243,87,2612202000,0,17;102,243,2701032000,0,18;243,85,2701102000,0,19;101,243,2701172000,0,20;94,243,2701242000,0,21;243,93,2701312000,0,22;244,243,2702072000,0,23;243,88,2702142000,0,24;243,86,2702212000,0,25;97,243,2702282000,0,26;243,89,2703072000,0,27;96,243,2703141800,0,28;243,3751,2703211800,0,29;83,243,2704041800,0,30;243,90,2704111800,0,31;1068,243,2704181800,0,32;243,1538,2704211800,0,33;85,243,2705021800,0,34;87,243,2705091800,0,35;243,102,2705161800,0,36;243,2922,2705231800,0,37;99,243,2705301800,0,38|244@244,101,2611281300,0,14;22430,244,2612012000,3,;1068,244,2612062000,0,16;244,2572,2612091745,1,;244,87,2612122000,0,16;93,244,2612202000,0,17;244,96,2701032000,0,18;88,244,2701102000,0,19;244,90,2701172000,0,20;244,359,2701202000,1,;86,244,2701242000,0,22;132,244,2701272000,1,;244,3751,2701312000,0,22;244,243,2702072000,0,23;89,244,2702142000,0,24;99,244,2702212000,0,25;244,102,2702282000,0,26;83,244,2703072000,0,27;244,1538,2703141800,0,28;87,244,2703211800,0,29;244,85,2704041800,0,30;96,244,2704111800,0,31;244,93,2704181800,0,32;2922,244,2704211800,0,33;244,94,2705021800,0,34;244,88,2705091800,0,35;97,244,2705161800,0,36;101,244,2705231800,0,37;244,1068,2705301800,0,38|268@137,268,2611271930,7,11;268,3812,2612011945,8,;131,268,2612051430,7,12;268,125,2612121730,7,13;133,268,2612201830,7,14;268,132,2701091730,7,15;3841,268,2701121930,7,16;268,598,2701161430,7,17;268,11420,2701231430,7,18;10388,268,2701302000,7,19;268,126,2702062000,7,20;2950,268,2702132000,7,21;268,122,2702202000,7,22;7911,268,2702272000,7,23;268,134,2703032000,7,24;3307,268,2703062000,7,25;268,127,2703132000,7,26;124,268,2703201800,7,27;268,137,2704031800,7,28;268,131,2704101800,7,29;125,268,2704171800,7,30;268,133,2704241800,7,31;132,268,2705081800,7,32;268,3841,2705151800,7,33;598,268,2705221330,7,34|273@160,273,2611281945,9,12;180,273,2612051945,9,13;273,166,2612131400,9,14;273,172,2701022000,9,15;167,273,2701171945,9,16;273,176,2701241615,9,17;169,273,2701311400,9,18;273,2697,2702062000,9,19;273,3236,2702132000,9,20;166,273,2702202000,9,21;273,7868,2702272000,9,22;170,273,2703062000,9,23;6851,273,2703132000,9,24;273,2502,2703201800,9,25;6997,273,2704031800,9,26;273,175,2704101800,9,27;172,273,2704171800,9,28;273,160,2704241800,9,29;174,273,2705011800,9,30;273,180,2705081800,9,31;179,273,2705161800,9,32;273,167,2705221800,9,33;176,273,2705291800,9,34|306@384,306,2611291405,10,12;306,393,2612021930,10,13;349,306,2612051500,10,14;306,367,2612142000,10,15;382,306,2612191500,10,16;306,364,2612261730,10,17;306,357,2612291930,10,18;366,306,2701021500,10,19;393,306,2701051930,10,20;306,359,2701161500,10,21;373,306,2701231500,10,22;306,384,2701311400,10,23;331,306,2702061500,10,24;306,366,2702102000,10,25;364,306,2702201500,10,26;306,382,2702271500,10,27;357,306,2703032000,10,28;362,306,2703131500,10,29;306,363,2703201500,10,30;360,306,2704101400,10,31;306,388,2704171400,10,32;367,306,2704241400,10,33;306,349,2705011400,10,34;368,306,2705081400,10,35;306,370,2705151400,10,36;337,306,2705231400,10,37;306,361,2705301500,10,38|331@331,8089,2611261745,6,;331,361,2611291405,10,12;349,331,2612022015,10,13;393,331,2612051730,10,14;331,174,2612102000,6,;331,368,2612131400,10,15;443,331,2612172000,6,;331,373,2612201400,10,16;370,331,2612261500,10,17;367,331,2612291930,10,18;331,360,2701021230,10,19;331,349,2701051930,10,20;337,331,2701182000,10,21;331,382,2701232000,10,22;361,331,2701301500,10,23;331,306,2702061500,10,24;360,331,2702102000,10,25;331,367,2702201500,10,26;373,331,2702271500,10,27;331,370,2703032000,10,28;357,331,2703131500,10,29;331,388,2703201500,10,30;362,331,2704101400,10,31;331,363,2704171400,10,32;368,331,2704241400,10,33;331,393,2705011400,10,34;331,366,2705081400,10,35;384,331,2705151400,10,36;331,364,2705231400,10,37;359,331,2705301500,10,38|337@360,337,2611281500,10,12;337,359,2612022015,10,13;337,382,2612052000,10,14;370,337,2612121500,10,15;337,361,2612191230,10,16;373,337,2612261500,10,17;388,337,2612301930,10,18;337,384,2701021500,10,19;359,337,2701051930,10,20;337,331,2701182000,10,21;368,337,2701241400,10,22;337,360,2702012000,10,23;393,337,2702061500,10,24;384,337,2702102000,10,25;337,388,2702201500,10,26;361,337,2702271500,10,27;337,373,2703032000,10,28;366,337,2703131500,10,29;337,349,2703201500,10,30;367,337,2704101400,10,31;337,357,2704171400,10,32;337,370,2704241400,10,33;382,337,2705011400,10,34;337,362,2705081400,10,35;364,337,2705151400,10,36;337,306,2705231400,10,37;363,337,2705301500,10,38|349@85,349,2611261745,2,;370,349,2611291405,10,12;349,331,2612022015,10,13;349,306,2612051500,10,14;349,11706,2612102000,2,;359,349,2612131400,10,15;364,349,2612162000,11,;349,388,2612191500,10,16;367,349,2612261500,10,17;384,349,2612301930,10,18;349,362,2701021730,10,19;331,349,2701051930,10,20;349,373,2701171400,10,21;987,349,2701211745,2,;393,349,2701241400,10,22;349,13083,2701282000,2,;349,370,2701311400,10,23;357,349,2702061500,10,24;362,349,2702102000,10,25;349,384,2702201500,10,26;388,349,2702271500,10,27;349,367,2703032000,10,28;349,361,2703131500,10,29;337,349,2703201500,10,30;349,382,2704101400,10,31;368,349,2704171400,10,32;349,359,2704241400,10,33;306,349,2705011400,10,34;349,360,2705081400,10,35;366,349,2705151400,10,36;349,363,2705231400,10,37;364,349,2705301500,10,38|357@357,388,2611281500,10,12;382,357,2612021930,10,13;357,373,2612051500,10,14;364,357,2612121500,10,15;357,370,2612191500,10,16;362,357,2612261230,10,17;306,357,2612291930,10,18;357,368,2701012000,10,19;357,382,2701062015,10,20;367,357,2701171630,10,21;357,363,2701252000,10,22;388,357,2701311400,10,23;357,349,2702061500,10,24;368,357,2702102000,10,25;357,362,2702201500,10,26;370,357,2702271500,10,27;357,306,2703032000,10,28;357,331,2703131500,10,29;361,357,2703201500,10,30;357,393,2704101400,10,31;337,357,2704171400,10,32;357,364,2704241400,10,33;373,357,2705011400,10,34;357,359,2705081400,10,35;360,357,2705151400,10,36;357,366,2705231400,10,37;384,357,2705301500,10,38|359@359,382,2611291630,10,12;337,359,2612022015,10,13;367,359,2612061630,10,14;359,86,2612092000,1,;359,349,2612131400,10,15;359,360,2612201630,10,16;384,359,2612271900,10,17;370,359,2612301930,10,18;359,373,2701021500,10,19;359,337,2701051930,10,20;306,359,2701161500,10,21;244,359,2701202000,1,;359,361,2701231730,10,22;359,21922,2701272000,1,;382,359,2701311630,10,23;359,364,2702061500,10,24;373,359,2702102000,10,25;359,370,2702201500,10,26;360,359,2702271500,10,27;359,384,2703032000,10,28;363,359,2703131500,10,29;359,366,2703201500,10,30;388,359,2704101400,10,31;359,362,2704171400,10,32;349,359,2704241400,10,33;359,367,2705011400,10,34;357,359,2705081400,10,35;359,393,2705151400,10,36;368,359,2705231400,10,37;359,331,2705301500,10,38|360@360,337,2611281500,10,12;361,360,2612022015,10,13;360,388,2612051500,10,14;360,11420,2612082000,1,;384,360,2612131900,10,15;359,360,2612201630,10,16;360,393,2612271630,10,17;360,366,2612301930,10,18;331,360,2701021230,10,19;360,361,2701072000,10,20;362,360,2701161730,10,21;360,132,2701202000,1,;360,364,2701241630,10,22;102,360,2701272000,1,;337,360,2702012000,10,23;360,363,2702061500,10,24;360,331,2702102000,10,25;393,360,2702201500,10,26;360,359,2702271500,10,27;366,360,2703032000,10,28;360,368,2703131500,10,29;382,360,2703201500,10,30;360,306,2704101400,10,31;373,360,2704171400,10,32;360,384,2704241400,10,33;388,360,2705011400,10,34;349,360,2705081400,10,35;360,357,2705151400,10,36;367,360,2705231400,10,37;360,370,2705301500,10,38|361@331,361,2611291405,10,12;361,360,2612022015,10,13;361,366,2612061400,10,14;373,361,2612121500,10,15;337,361,2612191230,10,16;361,382,2612262000,10,17;361,393,2612301930,10,18;363,361,2701031400,10,19;360,361,2701072000,10,20;361,370,2701161500,10,21;359,361,2701231730,10,22;361,331,2701301500,10,23;368,361,2702061500,10,24;361,363,2702102000,10,25;382,361,2702201500,10,26;361,337,2702271500,10,27;393,361,2703032000,10,28;349,361,2703131500,10,29;361,357,2703201500,10,30;364,361,2704101400,10,31;361,367,2704171400,10,32;361,373,2704241400,10,33;366,361,2705011400,10,34;361,388,2705081400,10,35;362,361,2705151400,10,36;361,384,2705231400,10,37;306,361,2705301500,10,38|362@373,362,2611281730,10,12;362,368,2612022015,10,13;362,384,2612051500,10,14;362,160,2612082000,1,;388,362,2612131630,10,15;363,362,2612212000,10,16;362,357,2612261230,10,17;362,364,2612302015,10,18;349,362,2701021730,10,19;368,362,2701051930,10,20;362,360,2701161730,10,21;362,124,2701192000,1,;370,362,2701231500,10,22;494,362,2701272000,1,;362,373,2701301500,10,23;366,362,2702061500,10,24;362,349,2702102000,10,25;357,362,2702201500,10,26;362,363,2702271500,10,27;364,362,2703032000,10,28;362,306,2703131500,10,29;393,362,2703201500,10,30;362,331,2704101400,10,31;359,362,2704171400,10,32;362,388,2704241400,10,33;384,362,2705011400,10,34;337,362,2705081400,10,35;362,361,2705151400,10,36;382,362,2705231400,10,37;362,367,2705301500,10,38|363@393,363,2611272000,10,12;363,384,2612021930,10,13;363,364,2612051230,10,14;382,363,2612121730,10,15;363,362,2612212000,10,16;388,363,2612271400,10,17;373,363,2612302015,10,18;363,361,2701031400,10,19;384,363,2701061930,10,20;363,366,2701161500,10,21;357,363,2701252000,10,22;363,393,2701301730,10,23;360,363,2702061500,10,24;361,363,2702102000,10,25;363,373,2702201500,10,26;362,363,2702271500,10,27;363,388,2703032000,10,28;363,359,2703131500,10,29;306,363,2703201500,10,30;363,370,2704101400,10,31;331,363,2704171400,10,32;363,382,2704241400,10,33;364,363,2705011400,10,34;367,363,2705081400,10,35;363,368,2705151400,10,36;349,363,2705231400,10,37;363,337,2705301500,10,38|364@368,364,2611291200,10,12;364,366,2612021930,10,13;363,364,2612051230,10,14;364,437,2612092000,1,;364,357,2612121500,10,15;364,349,2612162000,11,;364,367,2612191730,10,16;306,364,2612261730,10,17;362,364,2612302015,10,18;364,388,2701021500,10,19;366,364,2701052015,10,20;364,384,2701161500,10,21;110,364,2701192000,1,;360,364,2701241630,10,22;364,175,2701272000,1,;364,368,2701301230,10,23;359,364,2702061500,10,24;388,364,2702102000,10,25;364,306,2702201500,10,26;367,364,2702271500,10,27;364,362,2703032000,10,28;364,373,2703131500,10,29;370,364,2703201500,10,30;364,361,2704101400,10,31;393,364,2704171400,10,32;357,364,2704241400,10,33;364,363,2705011400,10,34;382,364,2705081400,10,35;364,337,2705151400,10,36;331,364,2705231400,10,37;364,349,2705301500,10,38|366@366,11505,2611262000,2,;366,367,2611291405,10,12;364,366,2612021930,10,13;361,366,2612061400,10,14;103,366,2612102000,2,;366,393,2612131400,10,15;384,366,2612161930,11,;366,384,2612201400,10,16;368,366,2612261500,10,17;360,366,2612301930,10,18;366,306,2701021500,10,19;366,364,2701052015,10,20;363,366,2701161500,10,21;441,366,2701212000,2,;366,388,2701241400,10,22;366,490,2701282000,2,;367,366,2701311400,10,23;366,362,2702061500,10,24;306,366,2702102000,10,25;366,368,2702201500,10,26;384,366,2702271500,10,27;366,360,2703032000,10,28;366,337,2703131500,10,29;359,366,2703201500,10,30;366,373,2704101400,10,31;370,366,2704171400,10,32;393,366,2704241400,10,33;366,361,2705011400,10,34;331,366,2705081400,10,35;366,349,2705151400,10,36;357,366,2705231400,10,37;366,382,2705301500,10,38|367@366,367,2611291405,10,12;367,370,2612032000,10,13;367,359,2612061630,10,14;306,367,2612142000,10,15;364,367,2612191730,10,16;367,349,2612261500,10,17;367,331,2612291930,10,18;382,367,2701031630,10,19;370,367,2701061930,10,20;367,357,2701171630,10,21;384,367,2701241400,10,22;367,366,2701311400,10,23;373,367,2702061500,10,24;367,382,2702102000,10,25;331,367,2702201500,10,26;367,364,2702271500,10,27;349,367,2703032000,10,28;367,393,2703131500,10,29;368,367,2703201500,10,30;367,337,2704101400,10,31;361,367,2704171400,10,32;367,306,2704241400,10,33;359,367,2705011400,10,34;367,363,2705081400,10,35;388,367,2705151400,10,36;367,360,2705231400,10,37;362,367,2705301500,10,38|368@368,364,2611291200,10,12;362,368,2612022015,10,13;368,370,2612061400,10,14;331,368,2612131400,10,15;3891,368,2612172000,11,;393,368,2612201400,10,16;368,366,2612261500,10,17;368,382,2612292015,10,18;357,368,2701012000,10,19;368,362,2701051930,10,20;388,368,2701161230,10,21;368,337,2701241400,10,22;364,368,2701301230,10,23;368,361,2702061500,10,24;368,357,2702102000,10,25;366,368,2702201500,10,26;368,393,2702271500,10,27;382,368,2703032000,10,28;360,368,2703131500,10,29;368,367,2703201500,10,30;384,368,2704101400,10,31;368,349,2704171400,10,32;368,331,2704241400,10,33;370,368,2705011400,10,34;368,306,2705081400,10,35;363,368,2705151400,10,36;368,359,2705231400,10,37;373,368,2705301500,10,38|370@370,349,2611291405,10,12;367,370,2612032000,10,13;368,370,2612061400,10,14;370,337,2612121500,10,15;357,370,2612191500,10,16;370,331,2612261500,10,17;370,359,2612301930,10,18;393,370,2701021500,10,19;370,367,2701061930,10,20;361,370,2701161500,10,21;370,362,2701231500,10,22;349,370,2701311400,10,23;370,382,2702061500,10,24;370,393,2702102000,10,25;359,370,2702201500,10,26;370,357,2702271500,10,27;331,370,2703032000,10,28;384,370,2703131500,10,29;370,364,2703201500,10,30;363,370,2704101400,10,31;370,366,2704171400,10,32;337,370,2704241400,10,33;370,368,2705011400,10,34;370,373,2705081400,10,35;306,370,2705151400,10,36;370,388,2705231400,10,37;360,370,2705301500,10,38|373@373,362,2611281730,10,12;388,373,2612012000,10,13;357,373,2612051500,10,14;373,361,2612121500,10,15;331,373,2612201400,10,16;373,337,2612261500,10,17;373,363,2612302015,10,18;359,373,2701021500,10,19;373,388,2701061930,10,20;349,373,2701171400,10,21;373,306,2701231500,10,22;362,373,2701301500,10,23;373,367,2702061500,10,24;373,359,2702102000,10,25;363,373,2702201500,10,26;373,331,2702271500,10,27;337,373,2703032000,10,28;364,373,2703131500,10,29;373,384,2703201500,10,30;366,373,2704101400,10,31;373,360,2704171400,10,32;361,373,2704241400,10,33;373,357,2705011400,10,34;370,373,2705081400,10,35;373,382,2705151400,10,36;393,373,2705231400,10,37;373,368,2705301500,10,38|382@359,382,2611291630,10,12;382,357,2612021930,10,13;337,382,2612052000,10,14;83,382,2612082000,1,;382,363,2612121730,10,15;382,387,2612152000,11,;382,306,2612191500,10,16;361,382,2612262000,10,17;368,382,2612292015,10,18;382,367,2701031630,10,19;357,382,2701062015,10,20;382,393,2701161500,10,21;175,382,2701202000,1,;331,382,2701232000,10,22;382,2250,2701272000,1,;382,359,2701311630,10,23;370,382,2702061500,10,24;367,382,2702102000,10,25;382,361,2702201500,10,26;306,382,2702271500,10,27;382,368,2703032000,10,28;388,382,2703131500,10,29;382,360,2703201500,10,30;349,382,2704101400,10,31;382,384,2704171400,10,32;363,382,2704241400,10,33;382,337,2705011400,10,34;382,364,2705081400,10,35;373,382,2705151400,10,36;382,362,2705231400,10,37;366,382,2705301500,10,38|384@384,89,2611262000,2,;384,306,2611291405,10,12;363,384,2612021930,10,13;362,384,2612051500,10,14;11505,384,2612101745,2,;384,360,2612131900,10,15;384,366,2612161930,11,;366,384,2612201400,10,16;384,359,2612271900,10,17;384,349,2612301930,10,18;337,384,2701021500,10,19;384,363,2701061930,10,20;364,384,2701161500,10,21;384,433,2701212000,2,;384,367,2701241400,10,22;2790,384,2701282000,2,;306,384,2701311400,10,23;384,388,2702061500,10,24;384,337,2702102000,10,25;349,384,2702201500,10,26;384,366,2702271500,10,27;359,384,2703032000,10,28;384,370,2703131500,10,29;373,384,2703201500,10,30;384,368,2704101400,10,31;382,384,2704171400,10,32;360,384,2704241400,10,33;384,362,2705011400,10,34;393,384,2705081400,10,35;384,331,2705151400,10,36;361,384,2705231400,10,37;384,357,2705301500,10,38|388@357,388,2611281500,10,12;388,373,2612012000,10,13;360,388,2612051500,10,14;388,362,2612131630,10,15;349,388,2612191500,10,16;388,363,2612271400,10,17;388,337,2612301930,10,18;364,388,2701021500,10,19;373,388,2701061930,10,20;388,368,2701161230,10,21;366,388,2701241400,10,22;388,357,2701311400,10,23;384,388,2702061500,10,24;388,364,2702102000,10,25;337,388,2702201500,10,26;388,349,2702271500,10,27;363,388,2703032000,10,28;388,382,2703131500,10,29;331,388,2703201500,10,30;388,359,2704101400,10,31;306,388,2704171400,10,32;362,388,2704241400,10,33;388,360,2705011400,10,34;361,388,2705081400,10,35;388,367,2705151400,10,36;370,388,2705231400,10,37;388,393,2705301500,10,38|393@393,363,2611272000,10,12;306,393,2612021930,10,13;393,331,2612051730,10,14;366,393,2612131400,10,15;393,368,2612201400,10,16;360,393,2612271630,10,17;361,393,2612301930,10,18;393,370,2701021500,10,19;393,306,2701051930,10,20;382,393,2701161500,10,21;393,349,2701241400,10,22;363,393,2701301730,10,23;393,337,2702061500,10,24;370,393,2702102000,10,25;393,360,2702201500,10,26;368,393,2702271500,10,27;393,361,2703032000,10,28;367,393,2703131500,10,29;393,362,2703201500,10,30;357,393,2704101400,10,31;393,364,2704171400,10,32;393,366,2704241400,10,33;331,393,2705011400,10,34;393,384,2705081400,10,35;359,393,2705151400,10,36;393,373,2705231400,10,37;388,393,2705301500,10,38|598@2950,598,2611281430,7,11;598,127,2612051430,7,12;134,598,2612121430,7,13;598,7911,2612201630,7,14;137,598,2701101430,7,15;598,3307,2701131930,7,16;268,598,2701161430,7,17;125,598,2701241430,7,18;598,131,2701302000,7,19;133,598,2702062000,7,20;598,132,2702132000,7,21;10388,598,2702202000,7,22;124,598,2702272000,7,23;598,3841,2703032000,7,24;122,598,2703062000,7,25;598,126,2703132000,7,26;11420,598,2703201800,7,27;598,2950,2704031800,7,28;127,598,2704101800,7,29;598,134,2704171800,7,30;7911,598,2704241800,7,31;598,137,2705081800,7,32;3307,598,2705151800,7,33;598,268,2705221330,7,34|1068@3751,1068,2611281730,0,14;83,1068,2612022030,0,15;1068,244,2612062000,0,16;148,1068,2612092000,1,;1068,94,2612131300,0,17;85,1068,2612202000,0,18;101,1068,2701032000,0,19;1068,87,2701102000,0,20;1068,89,2701172000,0,21;2980,1068,2701191745,1,;90,1068,2701242000,0,22;1068,436,2701272000,1,;1068,88,2701312000,0,23;97,1068,2702142000,0,24;1068,3751,2702212000,0,25;99,1068,2702282000,0,26;1068,85,2703072000,0,27;87,1068,2703141800,0,28;1068,2922,2703211800,0,29;86,1068,2704041800,0,30;1068,1538,2704111800,0,31;1068,243,2704181800,0,32;102,1068,2704211800,0,33;1068,96,2705021800,0,34;94,1068,2705091800,0,35;1068,101,2705161800,0,36;1068,93,2705231800,0,37;244,1068,2705301800,0,38|1538@1538,87,2611272000,0,14;9449,1538,2612011800,3,;101,1538,2612051515,0,15;1538,96,2612121300,0,16;2922,1538,2612202000,0,17;1538,94,2701032000,0,18;86,1538,2701102000,0,20;1538,88,2701172000,0,20;93,1538,2701242000,0,21;1538,89,2701312000,0,23;3751,1538,2702072000,0,23;1538,99,2702142000,0,24;83,1538,2702212000,0,25;1538,90,2702282000,0,26;94,1538,2703072000,0,27;244,1538,2703141800,0,28;1538,97,2703211800,0,29;1538,101,2704041800,0,30;1068,1538,2704111800,0,31;1538,102,2704181800,0,32;243,1538,2704211800,0,33;1538,86,2705021800,0,34;96,1538,2705091800,0,35;1538,2922,2705161800,0,36;87,1538,2705231800,0,37;1538,85,2705301800,0,38|2502@2502,170,2611281945,9,12;176,2502,2612061945,9,13;2502,175,2612121945,9,14;174,2502,2701022000,9,15;2502,3236,2701161945,9,16;179,2502,2701231945,9,17;2697,2502,2701301945,9,18;2502,6997,2702062000,9,19;166,2502,2702132000,9,20;2502,172,2702202000,9,21;170,2502,2702272000,9,22;3236,2502,2703062000,9,23;2502,179,2703132000,9,24;273,2502,2703201800,9,25;2502,167,2704031800,9,26;2502,6851,2704101800,9,27;175,2502,2704171800,9,28;2502,7868,2704241800,9,29;169,2502,2705011800,9,30;2502,176,2705081800,9,31;160,2502,2705161800,9,32;2502,174,2705221800,9,33;180,2502,2705291800,9,34|2572@2572,111,2611291945,4,13;2572,4050,2612022000,5,;4007,2572,2612051400,4,14;244,2572,2612091745,1,;2572,107,2612121945,4,15;103,2572,2612191700,4,16;2572,113,2701031400,4,17;105,2572,2701061700,4,18;2572,112,2701101130,4,19;2925,2572,2701172000,4,20;2572,160,2701202000,1,;2572,114,2701242000,4,21;83,2572,2701272000,1,;3997,2572,2701312000,4,22;2572,4007,2702072000,4,23;107,2572,2702142000,4,24;2572,239,2702212000,4,25;2572,103,2702282000,4,26;113,2572,2703072000,4,27;2572,118,2703141800,4,28;111,2572,2703211800,4,29;2572,109,2704041800,4,30;115,2572,2704111800,4,31;2572,4057,2704181800,4,32;112,2572,2704251800,4,33;2572,110,2705021800,4,34;17530,2572,2705091800,4,35;2572,105,2705161800,4,36;104,2572,2705231800,4,37;2572,3263,2705301800,4,38|2697@2697,166,2611281945,9,12;6851,2697,2612051945,9,13;3236,2697,2612121945,9,14;2697,167,2701031400,9,15;180,2697,2701161945,9,16;2697,7868,2701231945,9,17;2697,2502,2701301945,9,18;273,2697,2702062000,9,19;2697,160,2702132000,9,20;174,2697,2702202000,9,21;2697,6851,2702272000,9,22;179,2697,2703062000,9,23;2697,169,2703132000,9,24;7868,2697,2703201800,9,25;2697,176,2704031800,9,26;2697,172,2704101800,9,27;6997,2697,2704171800,9,28;2697,3236,2704241800,9,29;175,2697,2705011800,9,30;2697,170,2705081800,9,31;167,2697,2705161800,9,32;2697,180,2705221800,9,33;166,2697,2705291800,9,34|2922@20025,2922,2611261745,6,;88,2922,2611302000,0,14;22439,2922,2612031800,3,;2922,94,2612061730,0,15;2922,20703,2612101745,6,;89,2922,2612131730,0,17;139,2922,2612172000,6,;2922,1538,2612202000,0,17;86,2922,2701032000,0,19;3751,2922,2701102000,0,19;2922,93,2701172000,0,20;2922,97,2701242000,0,21;85,2922,2701312000,0,22;2922,102,2702072000,0,23;87,2922,2702142000,0,24;101,2922,2702212000,0,25;2922,96,2702282000,0,26;90,2922,2703072000,0,27;2922,89,2703141800,0,28;1068,2922,2703211800,0,29;2922,88,2704041800,0,30;94,2922,2704111800,0,31;2922,86,2704181800,0,32;2922,244,2704211800,0,33;99,2922,2705021800,0,34;2922,3751,2705091800,0,35;1538,2922,2705161800,0,36;243,2922,2705231800,0,37;2922,83,2705301800,0,38|2925@2925,103,2611301945,4,13;109,2925,2612071945,4,14;2925,17530,2612121400,4,15;239,2925,2612201400,4,16;2925,3263,2701021130,4,17;114,2925,2701071945,4,18;2925,3997,2701111730,4,19;2925,2572,2701172000,4,20;111,2925,2701242000,4,21;2925,115,2701312000,4,22;110,2925,2702072000,4,23;2925,112,2702142000,4,24;17530,2925,2702212000,4,25;2925,118,2702282000,4,26;103,2925,2703072000,4,27;2925,109,2703141800,4,28;3997,2925,2703211800,4,29;2925,114,2704041800,4,30;2925,105,2704111800,4,31;107,2925,2704181800,4,32;2925,4007,2704251800,4,33;113,2925,2705021800,4,34;3263,2925,2705091800,4,35;2925,239,2705161800,4,36;4057,2925,2705231800,4,37;2925,104,2705301800,4,38|2950@2950,598,2611281430,7,11;11420,2950,2612051430,7,12;2950,126,2612131430,7,13;2950,122,2612191430,7,14;124,2950,2701081930,7,15;2950,7911,2701121930,7,16;134,2950,2701151930,7,17;3307,2950,2701231430,7,18;2950,127,2701302000,7,19;125,2950,2702062000,7,20;2950,268,2702132000,7,21;131,2950,2702202000,7,22;2950,133,2702272000,7,23;137,2950,2703032000,7,24;2950,10388,2703062000,7,25;132,2950,2703132000,7,26;2950,3841,2703201800,7,27;598,2950,2704031800,7,28;2950,11420,2704101800,7,29;126,2950,2704171800,7,30;122,2950,2704241800,7,31;2950,124,2705081800,7,32;7911,2950,2705151800,7,33;2950,134,2705221330,7,34|3236@3236,180,2611281945,9,12;175,3236,2612051945,9,13;3236,2697,2612121945,9,14;6851,3236,2701031615,9,15;2502,3236,2701161945,9,16;3236,169,2701241400,9,17;7868,3236,2701301945,9,18;3236,179,2702062000,9,19;273,3236,2702132000,9,20;3236,167,2702202000,9,21;180,3236,2702272000,9,22;3236,2502,2703062000,9,23;3236,175,2703132000,9,24;174,3236,2703201800,9,25;3236,170,2704031800,9,26;160,3236,2704101800,9,27;3236,176,2704171800,9,28;2697,3236,2704241800,9,29;3236,6851,2705011800,9,30;169,3236,2705081800,9,31;6997,3236,2705161800,9,32;3236,166,2705221800,9,33;172,3236,2705291800,9,34|3263@110,3263,2611281945,4,13;110,3263,2612012000,5,;3263,239,2612061130,4,14;105,3263,2612141730,4,15;3263,118,2612201700,4,16;2925,3263,2701021130,4,17;3263,4007,2701051730,4,18;107,3263,2701091945,4,19;111,3263,2701172000,4,20;3263,115,2701242000,4,21;3263,113,2701312000,4,22;17530,3263,2702072000,4,23;3263,105,2702142000,4,24;103,3263,2702212000,4,25;3263,112,2702282000,4,26;4007,3263,2703072000,4,27;3263,104,2703141800,4,28;109,3263,2703211800,4,29;3263,110,2704041800,4,30;4057,3263,2704111800,4,31;239,3263,2704181800,4,32;3263,3997,2704251800,4,33;118,3263,2705021800,4,34;3263,2925,2705091800,4,35;114,3263,2705161800,4,36;3263,107,2705231800,4,37;2572,3263,2705301800,4,38|3307@3307,133,2611281430,7,11;132,3307,2612041930,7,12;3307,10388,2612121430,7,13;3841,3307,2612191430,7,14;3307,11420,2701091430,7,15;598,3307,2701131930,7,16;3307,122,2701161430,7,17;3307,2950,2701231430,7,18;126,3307,2701302000,7,19;3307,124,2702062000,7,20;7911,3307,2702132000,7,21;134,3307,2702202000,7,22;3307,137,2702272000,7,23;127,3307,2703032000,7,24;3307,268,2703062000,7,25;125,3307,2703132000,7,26;3307,131,2703201800,7,27;133,3307,2704031800,7,28;3307,132,2704101800,7,29;10388,3307,2704171800,7,30;3307,3841,2704241800,7,31;11420,3307,2705081800,7,32;3307,598,2705151800,7,33;122,3307,2705221330,7,34|3751@3751,1068,2611281730,0,14;5419,3751,2612012000,3,;97,3751,2612061300,0,15;3751,243,2612112000,0,16;96,3751,2612202000,0,17;99,3751,2701032000,0,18;3751,2922,2701102000,0,19;83,3751,2701172000,0,21;3751,101,2701242000,0,21;244,3751,2701312000,0,22;3751,1538,2702072000,0,23;3751,90,2702142000,0,24;1068,3751,2702212000,0,25;89,3751,2702282000,0,26;3751,99,2703072000,0,27;3751,102,2703141800,0,28;243,3751,2703211800,0,29;3751,96,2704041800,0,30;85,3751,2704111800,0,31;3751,97,2704181800,0,32;86,3751,2704211800,0,33;3751,88,2705021800,0,34;2922,3751,2705091800,0,35;3751,93,2705161800,0,36;94,3751,2705231800,0,37;3751,87,2705301800,0,38|3841@7911,3841,2611291630,7,11;121,3841,2612021945,8,;3841,122,2612051430,7,12;124,3841,2612121430,7,13;3841,3307,2612191430,7,14;134,3841,2701091430,7,15;3841,268,2701121930,7,16;127,3841,2701161430,7,17;133,3841,2701231430,7,18;3841,125,2701302000,7,19;131,3841,2702062000,7,20;3841,137,2702132000,7,21;132,3841,2702202000,7,22;3841,10388,2702272000,7,23;598,3841,2703032000,7,24;126,3841,2703062000,7,25;3841,11420,2703132000,7,26;2950,3841,2703201800,7,27;3841,7911,2704031800,7,28;122,3841,2704101800,7,29;3841,124,2704171800,7,30;3307,3841,2704241800,7,31;3841,134,2705081800,7,32;268,3841,2705151800,7,33;3841,127,2705221330,7,34|3997@3997,114,2611291400,4,13;111,3997,2612032000,5,;17530,3997,2612071730,4,14;113,3997,2612121700,4,15;3997,115,2612191400,4,16;110,3997,2701031130,4,17;3997,118,2701071730,4,18;2925,3997,2701111730,4,19;3997,4007,2701172000,4,20;109,3997,2701242000,4,21;3997,2572,2701312000,4,22;111,3997,2702072000,4,23;239,3997,2702142000,4,24;3997,104,2702212000,4,25;115,3997,2702282000,4,26;3997,107,2703072000,4,27;103,3997,2703141800,4,28;3997,2925,2703211800,4,29;3997,105,2704041800,4,30;114,3997,2704111800,4,31;3997,113,2704181800,4,32;3263,3997,2704251800,4,33;3997,4057,2705021800,4,34;112,3997,2705091800,4,35;3997,17530,2705161800,4,36;118,3997,2705231800,4,37;3997,110,2705301800,4,38|4007@104,4007,2611291700,4,13;4007,2572,2612051400,4,14;111,4007,2612141945,4,15;17530,4007,2612201400,4,16;4007,103,2701021945,4,17;3263,4007,2701051730,4,18;4007,4057,2701091400,4,19;103,4007,2701132000,5,;3997,4007,2701172000,4,20;4007,112,2701242000,4,21;4007,104,2701312000,4,22;2572,4007,2702072000,4,23;4007,113,2702142000,4,24;105,4007,2702212000,4,25;4007,111,2702282000,4,26;4007,3263,2703072000,4,27;4057,4007,2703141800,4,28;4007,107,2703211800,4,29;103,4007,2704041800,4,30;118,4007,2704111800,4,31;4007,110,2704181800,4,32;2925,4007,2704251800,4,33;4007,17530,2705021800,4,34;114,4007,2705091800,4,35;4007,115,2705161800,4,36;109,4007,2705231800,4,37;4007,239,2705301800,4,38|4057@4057,115,2611281400,4,13;4057,110,2612051700,4,14;118,4057,2612111945,4,15;4057,112,2612181730,4,16;104,4057,2701021700,4,17;4057,107,2701061400,4,18;4007,4057,2701091400,4,19;17530,4057,2701172000,4,20;4057,103,2701242000,4,21;239,4057,2701312000,4,22;115,4057,2702072000,4,23;4057,109,2702142000,4,24;113,4057,2702212000,4,25;4057,114,2702282000,4,26;112,4057,2703072000,4,27;4057,4007,2703141800,4,28;110,4057,2703211800,4,29;4057,118,2704041800,4,30;4057,3263,2704111800,4,31;2572,4057,2704181800,4,32;4057,104,2704251800,4,33;3997,4057,2705021800,4,34;4057,105,2705091800,4,35;107,4057,2705161800,4,36;4057,2925,2705231800,4,37;111,4057,2705301800,4,38|6851@6997,6851,2611271945,9,12;6851,2697,2612051945,9,13;160,6851,2612121615,9,14;6851,3236,2701031615,9,15;6851,179,2701171400,9,16;166,6851,2701231615,9,17;6851,172,2701301945,9,18;180,6851,2702062000,9,19;6851,170,2702132000,9,20;7868,6851,2702202000,9,21;2697,6851,2702272000,9,22;6851,6997,2703062000,9,23;6851,273,2703132000,9,24;169,6851,2703201800,9,25;6851,160,2704031800,9,26;2502,6851,2704101800,9,27;179,6851,2704171800,9,28;6851,175,2704241800,9,29;3236,6851,2705011800,9,30;6851,166,2705081800,9,31;174,6851,2705161800,9,32;6851,176,2705221800,9,33;167,6851,2705291800,9,34|6997@6997,6851,2611271945,9,12;169,6997,2612061615,9,13;6997,170,2612121945,9,14;6997,176,2701021600,9,15;174,6997,2701171615,9,16;175,6997,2701231945,9,17;6997,180,2701291945,9,18;2502,6997,2702062000,9,19;6997,169,2702132000,9,20;160,6997,2702202000,9,21;6997,174,2702272000,9,22;6851,6997,2703062000,9,23;6997,166,2703132000,9,24;179,6997,2703201800,9,25;6997,273,2704031800,9,26;176,6997,2704101800,9,27;6997,2697,2704171800,9,28;167,6997,2704241800,9,29;170,6997,2705011800,9,30;6997,172,2705081800,9,31;6997,3236,2705161800,9,32;7868,6997,2705221800,9,33;6997,175,2705291800,9,34|7868@7868,175,2611281615,9,12;174,7868,2612051945,9,13;7868,180,2612121945,9,14;179,7868,2701022000,9,15;7868,160,2701161615,9,16;2697,7868,2701231945,9,17;7868,3236,2701301945,9,18;175,7868,2702062000,9,19;176,7868,2702132000,9,20;7868,6851,2702202000,9,21;273,7868,2702272000,9,22;7868,172,2703062000,9,23;180,7868,2703132000,9,24;7868,2697,2703201800,9,25;7868,174,2704031800,9,26;170,7868,2704101800,9,27;7868,167,2704171800,9,28;2502,7868,2704241800,9,29;160,7868,2705011800,9,30;7868,179,2705081800,9,31;166,7868,2705161800,9,32;7868,6997,2705221800,9,33;169,7868,2705291800,9,34|7911@7911,3746,2611262000,2,;7911,3841,2611291630,7,11;126,7911,2612051430,7,12;441,7911,2612101745,2,;7911,132,2612131630,7,13;598,7911,2612201630,7,14;7911,10388,2701091430,7,15;2950,7911,2701121930,7,16;7911,11420,2701161430,7,17;435,7911,2701211745,2,;7911,122,2701241830,7,18;7911,622,2701282000,2,;124,7911,2701302000,7,19;134,7911,2702062000,7,20;7911,3307,2702132000,7,21;127,7911,2702202000,7,22;7911,268,2702272000,7,23;131,7911,2703032000,7,24;7911,137,2703062000,7,25;133,7911,2703132000,7,26;7911,125,2703201800,7,27;3841,7911,2704031800,7,28;7911,126,2704101800,7,29;132,7911,2704171800,7,30;7911,598,2704241800,7,31;10388,7911,2705081800,7,32;7911,2950,2705151800,7,33;11420,7911,2705221330,7,34|10388@122,10388,2611281430,7,11;10388,134,2612061630,7,12;3307,10388,2612121430,7,13;10388,127,2612191430,7,14;7911,10388,2701091430,7,15;10388,125,2701131730,7,16;137,10388,2701171430,7,17;131,10388,2701241630,7,18;10388,268,2701302000,7,19;132,10388,2702062000,7,20;10388,133,2702132000,7,21;10388,598,2702202000,7,22;3841,10388,2702272000,7,23;10388,11420,2703032000,7,24;2950,10388,2703062000,7,25;10388,124,2703132000,7,26;126,10388,2703201800,7,27;10388,122,2704031800,7,28;134,10388,2704101800,7,29;10388,3307,2704171800,7,30;127,10388,2704241800,7,31;10388,7911,2705081800,7,32;125,10388,2705151800,7,33;10388,137,2705221330,7,34|11420@126,11420,2611291430,7,11;131,11420,2612021700,8,;11420,2950,2612051430,7,12;360,11420,2612082000,1,;122,11420,2612121430,7,13;11420,124,2612191730,7,14;3307,11420,2701091430,7,15;11420,134,2701121730,7,16;7911,11420,2701161430,7,17;11420,493,2701202000,1,;268,11420,2701231430,7,18;142,11420,2701272000,1,;11420,137,2701302000,7,19;127,11420,2702062000,7,20;11420,131,2702132000,7,21;125,11420,2702202000,7,22;11420,132,2702272000,7,23;10388,11420,2703032000,7,24;11420,133,2703062000,7,25;3841,11420,2703132000,7,26;11420,598,2703201800,7,27;11420,126,2704031800,7,28;2950,11420,2704101800,7,29;11420,122,2704171800,7,30;124,11420,2704241800,7,31;11420,3307,2705081800,7,32;134,11420,2705151800,7,33;11420,7911,2705221330,7,34|17530@17530,107,2611271945,4,13;17530,3997,2612071730,4,14;2925,17530,2612121400,4,15;17530,4007,2612201400,4,16;239,17530,2701021400,4,17;17530,104,2701051730,4,18;115,17530,2701101400,4,19;17530,4057,2701172000,4,20;110,17530,2701242000,4,21;112,17530,2701312000,4,22;17530,3263,2702072000,4,23;118,17530,2702142000,4,24;17530,2925,2702212000,4,25;104,17530,2702282000,4,26;109,17530,2703072000,4,27;17530,105,2703141800,4,28;114,17530,2703211800,4,29;17530,115,2704041800,4,30;107,17530,2704111800,4,31;17530,111,2704181800,4,32;17530,239,2704251800,4,33;4007,17530,2705021800,4,34;17530,2572,2705091800,4,35;3997,17530,2705161800,4,36;17530,103,2705231800,4,37;113,17530,2705301800,4,38';
let FIXTURE_ROWS = {};
function fixtureRows(teamId) {
    const key = String(teamId);
    if (FIXTURE_ROWS[key]) return FIXTURE_ROWS[key];
    const marker = '|' + key + '@';
    let start = FIXTURE_DATA.indexOf(marker);
    const rows = [];
    if (start >= 0) {
        start += marker.length;
        let end = FIXTURE_DATA.indexOf('|', start);
        if (end < 0) end = FIXTURE_DATA.length;
        const block = FIXTURE_DATA.slice(start, end);
        for (const line of block.split(';')) {
            const p = line.split(',');
            rows.push({ h: p[0], a: p[1], k: Number(p[2]), l: p[3] ? FIXTURE_LEAGUES[Number(p[3])] : '', r: Number(p[4]) || 0 });
        }
    }
    FIXTURE_ROWS[key] = rows;
    return rows;
}
// 赛程行只保留压缩后的数字时间（YYMMDDHHMM），需要完整时间串时再还原，避免每行都做字符串拼接。
function rowDate(item) {
    const s = String(item.k);
    return '20' + s.slice(0, 2) + '-' + s.slice(2, 4) + '-' + s.slice(4, 6) + 'T' + s.slice(6, 8) + ':' + s.slice(8, 10) + 'Z';
}
function stampKey(ms) {
    const iso = new Date(ms).toISOString();
    return Number(iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10) + iso.slice(11, 13) + iso.slice(14, 16));
}
// 只解析关注球队所在的事件；响应中没有关注球队时直接返回空，不做整块 JSON 解析。
const pickEvents = (text, whoList, allowPost, todayDay, nowMs) => {
    const ids = whoList.map(who => '"id":"' + who.id + '"');
    if (!ids.length) return { events: [] };
    const idPattern = new RegExp('"id":"(?:' + whoList.map(who => who.id).join('|') + ')"');
    if (!idPattern.test(text)) return { events: [] };
    const at = text.indexOf('"events":[');
    if (at < 0) return null;
    const body = text.slice(at + 10);
    const starts = [];
    let p = body.indexOf('"shortName":"');
    while (p >= 0) {
        const seg = body.slice(p, p + 320);
        if (seg.indexOf('"season":') >= 0) {
            const start = body.lastIndexOf('{', p);
            if (start >= 0) starts.push(start);
        }
        p = body.indexOf('"shortName":"', p + 12);
    }
    if (!starts.length) return { events: [] };
    // 直播事件优先解析；没有直播时再看一条完场事件，用来留住刚结束的比分。
    // 事件起点靠 "shortName" 与 "season" 粗定位，进球明细里也有 shortName，
    // 同一场比赛内可能多定位出假起点，所以只有关注球队的段落才尝试解析，
    // 解析失败就把下一段并进来重试，避免假起点把事件切碎。
    const liveEvents = [];
    const postEvents = [];
    // 当天还没开赛的比赛：既进首页列表，也留给「比赛提醒」用；按关注球队数量封顶，控制解析开销。
    const preToday = [];
    let k = 0;
    // 直播按关注球队的数量解析，最多 6 场；当天没开赛的补齐剩下的球队。提醒要的赛事可能排在后面，所以达到上限后仍继续往下找。
    // 一支球队当天只有一场球，所以「直播 + 未开赛」总数不超过关注球队数，够数就不再解析剩下的。
    const dayLo = nowMs ? new Date(nowMs - 86400000).toISOString().slice(0, 10) : "";
    const dayHi = nowMs ? new Date(nowMs + 86400000).toISOString().slice(0, 10) : "";
    while (k < starts.length) {
        const preBudget = Math.max(0, whoList.length - liveEvents.length);
        const wantLive = liveEvents.length < LIVE_CHUNK_LIMIT;
        const wantPost = allowPost && !postEvents.length && wantLive;
        const wantPre = todayDay && nowMs && preToday.length < preBudget;
        if (!wantLive && !wantPost && !wantPre) break;
        const from = starts[k];
        // 只为提醒扫尾时，先看事件头部的日期；不当天的段落不做整段解析。
        if (!wantLive && !wantPost) {
            const head = body.slice(from, from + 90);
            const at = head.indexOf('"date":"');
            const day = at < 0 ? "" : head.slice(at + 8, at + 18);
            if (!day || day < dayLo || day > dayHi) { k += 1; continue; }
        }
        let idx = k + 1;
        let event = null;
        let foreign = false;
        while (idx <= starts.length) {
            const next = idx < starts.length ? starts[idx] : -1;
            let end = next;
            if (end < 0) {
                let depth = 0, str = false, esc = false;
                for (let i = from; i < body.length; i += 1) {
                    const ch = body[i];
                    if (str) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === "\"") str = false; continue; }
                    if (ch === "\"") { str = true; continue; }
                    if (ch === "{") depth += 1;
                    else if (ch === "}") { depth -= 1; if (depth === 0) { end = i + 1; break; } }
                }
            }
            if (end < 0) break;
            let chunk = body.slice(from, end).trim();
            if (chunk.endsWith(",")) chunk = chunk.slice(0, -1);
            if (!ids.some(id => chunk.indexOf(id) >= 0)) { foreign = true; break; }
            try { event = JSON.parse(chunk); } catch (e) { event = null; }
            if (event) break;
            idx += 1;
        }
        if (event) {
            const comp = event.competitions && event.competitions[0];
            const state = comp && comp.status && comp.status.type ? comp.status.type.state : "";
            if (state === "in" && liveEvents.length < LIVE_CHUNK_LIMIT) liveEvents.push(event);
            else if (state === "post" && !postEvents.length) postEvents.push(event);
            else if (state === "pre" && todayDay && preToday.length < preBudget) {
                const kickoff = Date.parse(event.date);
                // 用 6 小时前到 30 小时后的窗口兜住跨时区的「今天」，最终再按当地日期过滤。
                if (Number.isFinite(kickoff) && kickoff >= nowMs - 6 * 3600000 && kickoff <= nowMs + 30 * 3600000) {
                    preToday.push(event);
                }
            }
            k = Math.max(idx, k + 1);
        } else if (foreign) {
            k += 1;
        } else {
            k = Math.max(idx, k + 1);
        }
    }
    const parts = allowPost ? liveEvents.concat(postEvents) : liveEvents;
    return { events: parts, preToday };
};

