/* 扫雷 · 岛仔状态页插件
 *
 * 7×7 的小沙盘，一局两三分钟。点格子开格；把模式切到「旗」再点，就是插旗。
 * 数字四周的旗插满了，点数字本身可以一口气开周围——省掉一次双击。
 * 踩雷即止，「重开」还是这张图，「换一局」重新埋。
 * 画布最多 64 个点击区域：49 格 + 模式键 + 难度、配色两个胶囊 + 两个按钮 = 54。 */

var W = 387;
var H = 330;

var N = 7;                    // 边长
var CELL = 34;
var GX = 18;
var GY = 36;
var SPAN = N * CELL;          // 238

var PANEL_X = 266;
var PANEL_W = 110;

var BTN_Y = 288;
var BTN_H = 30;
var BTN_W = 166;

// 用时进度条走满要几秒：7×7 一局通常一两分钟，留三分钟的量
var BAR_SPAN = 180;

// 三档只改雷数，盘面都是 7×7：雷占 14% / 20% / 27%
var MINES = { easy: 7, normal: 10, hard: 13 };

// 数字的颜色要两头都能读：深色皮肤下不至于糊进底里，浅色皮肤下也不刺眼，
// 所以都取中间亮度，不用纯饱和色。
var NUM_COLOR = ["", "#5B8FC9", "#45A06D", "#D9634B", "#8B7BC4",
    "#B8834A", "#3FA0A0", "$muted", "$muted"];

// ---------------------------------------------------------------- 四季的插画
// 画布是矢量图元（rect / circle / line / path / text / group），fill 除了纯色还能给
// 渐变：{ linear: [[x1,y1],[x2,y2]], stops: [[0,"#.."],[1,"#.."]] }，radial 同理，
// 色标可以带 alpha——日晕、月晕就是「径向渐变 + 透明末端」画出来的。
// 没有旋转、没有模糊、没有位图：形状得按最终朝向直接写坐标（叶子的朝向靠算顶点解决）。
// 场景画在 [11,29,252,252] 这块棋盘范围里（和 board 那块同位置）。
function round1(v) {
    return Math.round(v * 10) / 10;
}

function grad(linear, stops) {
    return { linear: linear, stops: stops };
}

function rgrad(cx, cy, r, inner, outer) {
    return { radial: [[cx, cy], r], stops: [[0, inner], [1, outer]] };
}

// 一朵五瓣花
function bloom(cx, cy, r, petal, core) {
    var out = [];
    for (var k = 0; k < 5; k++) {
        var a = -Math.PI / 2 + k * Math.PI * 2 / 5;
        out.push({ circle: [round1(cx + Math.cos(a) * r * 1.15),
            round1(cy + Math.sin(a) * r * 1.15), round1(r)], fill: petal });
    }
    out.push({ circle: [cx, cy, round1(r * 0.55)], fill: core });
    return out;
}

// 一片雪花：三条过中心的线，就是六角
function flake(cx, cy, r, color, w) {
    var out = [];
    for (var k = 0; k < 3; k++) {
        var a = Math.PI * k / 3;
        var dx = Math.cos(a) * r, dy = Math.sin(a) * r;
        out.push({ line: [round1(cx - dx), round1(cy - dy), round1(cx + dx), round1(cy + dy)],
            stroke: color, width: w, cap: "round" });
    }
    return out;
}

// 一片叶子：水滴形，两头尖。没有旋转图元，朝向靠转顶点——把长轴对准 ang 方向
function leaf(cx, cy, s, color, ang) {
    var a = ang || 0, ca = Math.cos(a), sa = Math.sin(a);
    function p(dx, dy) {
        return round1(cx + dx * ca - dy * sa) + " " + round1(cy + dx * sa + dy * ca);
    }
    return { path: "M" + p(0, -s * 0.62)
        + "C" + p(s * 0.58, -s * 0.52) + " " + p(s * 0.42, s * 0.34) + " " + p(0, s * 0.62)
        + "C" + p(-s * 0.42, s * 0.34) + " " + p(-s * 0.58, -s * 0.52) + " " + p(0, -s * 0.62)
        + "Z", fill: color };
}

// 一朵云：三个圆加一条圆角底
function cloud(cx, cy, s, color) {
    return [
        { circle: [round1(cx - 14 * s), round1(cy + 4 * s), round1(9 * s)], fill: color },
        { circle: [cx, round1(cy - 2 * s), round1(12 * s)], fill: color },
        { circle: [round1(cx + 14 * s), round1(cy + 4 * s), round1(9 * s)], fill: color },
        { rect: [round1(cx - 22 * s), round1(cy + 4 * s), round1(44 * s), round1(9 * s)],
            r: round1(4.5 * s), fill: color }
    ];
}

// 一棵小松树：两个叠起来的三角
function pine(x, y, s, color) {
    return [
        { path: "M" + x + " " + y + "L" + round1(x - 7 * s) + " " + round1(y + 18 * s)
            + "L" + round1(x + 7 * s) + " " + round1(y + 18 * s) + "Z", fill: color },
        { path: "M" + x + " " + round1(y + 11 * s) + "L" + round1(x - 9.5 * s) + " " + round1(y + 30 * s)
            + "L" + round1(x + 9.5 * s) + " " + round1(y + 30 * s) + "Z", fill: color }
    ];
}

// 一只小鸟：两道圆头短线拼个 M
function bird(x, y, s, color) {
    return [
        { line: [round1(x - s), round1(y - s * 0.3), x, y], stroke: color, width: 1.3, cap: "round" },
        { line: [x, y, round1(x + s), round1(y - s * 0.3)], stroke: color, width: 1.3, cap: "round" }
    ];
}

function springArt() {
    var A = [
        // 天：上粉、中暖、近地透白，三层过渡
        { rect: [11, 29, 252, 252], r: 12, fill: grad([[11, 29], [11, 281]],
            [[0, "#F0C8DA"], [0.42, "#F8E0E2"], [0.72, "#FCEEE7"], [1, "#FDF5EE"]]) },
        // 日晕：中心暖，边上整个散掉
        { circle: [178, 112, 58], fill: rgrad(178, 112, 58, "#FBE2C6", "#FBE2C600") },
        { circle: [178, 112, 22], fill: "#F7D9B8", opacity: 0.7 }
    ];
    A = A.concat(
        cloud(70, 62, 0.9, "#FBEAF1"), cloud(148, 46, 0.7, "#FBEAF1"),
        cloud(216, 74, 0.75, "#FBEAF1"),
        bird(96, 92, 6, "#C79BB0"), bird(114, 82, 5, "#C79BB0"), bird(84, 80, 4.5, "#C79BB0"),
        [
            // 三层远山，越远越淡
            { path: "M11 206L62 172L108 198L152 164L206 196L263 172L263 281L11 281Z", fill: "#DCC9E2" },
            { path: "M11 224L58 194L110 218L158 188L210 214L263 194L263 281L11 281Z", fill: "#C4B2D8" },
            // 主峰 + 雪帽
            { path: "M18 252L112 128L206 252Z", fill: "#A9B8D4" },
            { path: "M112 128L88 162L136 162Z", fill: "#F7FAFD" },
            // 草坡两层
            { path: "M11 248C60 238 110 242 160 250C210 258 240 256 263 248L263 281L11 281Z", fill: "#E9D2D9" },
            { path: "M11 266C62 258 112 262 162 270C212 278 242 276 263 268L263 281L11 281Z", fill: "#DFC1CB" },
            // 樱花树干：右下长上来，四根枝子
            { path: "M234 262C230 236 228 212 234 188C238 172 246 158 256 146", stroke: "#8E6B57", width: 6, cap: "round" },
            { path: "M234 196C222 186 210 180 196 176", stroke: "#8E6B57", width: 3.6, cap: "round" },
            { path: "M238 176C230 162 222 152 210 144", stroke: "#8E6B57", width: 3, cap: "round" },
            { path: "M244 162C240 148 238 136 240 122", stroke: "#8E6B57", width: 2.6, cap: "round" },
            { path: "M230 214C218 210 206 210 194 212", stroke: "#8E6B57", width: 2.8, cap: "round" },
            // 鸟居：两柱 + 双层笠木 + 贯
            { rect: [36, 224, 6, 44], r: 1.5, fill: "#C4576E" },
            { rect: [64, 224, 6, 44], r: 1.5, fill: "#C4576E" },
            { rect: [28, 218, 50, 5], r: 1.5, fill: "#C4576E" },
            { rect: [24, 210, 58, 4.5], r: 1.5, fill: "#B84C62" },
            { rect: [45, 226, 16, 3], r: 1, fill: "#B84C62" }
        ]
    );
    // 树上的花：沿枝子一簇一簇，越靠枝梢越密
    A = A.concat(
        bloom(196, 168, 8, "#F2BFCC", "#F6DCC2"),
        bloom(212, 152, 9, "#EFB3C2", "#F6DCC2"),
        bloom(230, 138, 8.5, "#F2BFCC", "#F6DCC2"),
        bloom(248, 128, 9.5, "#EFB3C2", "#F6DCC2"),
        bloom(222, 176, 7.5, "#EFB3C2", "#F6DCC2"),
        bloom(240, 160, 8, "#F2BFCC", "#F6DCC2"),
        bloom(252, 148, 7, "#EFB3C2", "#F6DCC2"),
        bloom(204, 190, 7, "#F2BFCC", "#F6DCC2"),
        bloom(188, 182, 6.5, "#EFB3C2", "#F6DCC2"),
        bloom(236, 118, 6, "#F2BFCC", "#F6DCC2"));
    // 飘落的花瓣：大小、透明度都错开
    var petals = [[150, 62, 2.4, 0.5], [176, 98, 2.2, 0.6], [120, 112, 2.4, 0.5],
        [206, 46, 2, 0.65], [142, 168, 2.2, 0.55], [96, 198, 2.4, 0.5],
        [162, 132, 1.8, 0.6], [110, 150, 2, 0.5], [188, 118, 1.8, 0.65], [74, 172, 2, 0.5]];
    for (var i = 0; i < petals.length; i++) {
        A.push({ circle: [petals[i][0], petals[i][1], petals[i][2]], fill: "#E79EB2", opacity: petals[i][3] });
    }
    // 草坡上散几朵小花
    return A.concat(bloom(52, 268, 4, "#F2BFCC", "#F6DCC2"),
        bloom(120, 272, 3.5, "#EFB3C2", "#F6DCC2"),
        bloom(182, 266, 4, "#F2BFCC", "#F6DCC2"),
        bloom(232, 272, 3.5, "#EFB3C2", "#F6DCC2"));
}

function summerArt() {
    var A = [
        // 天：上海蓝、下暖沙，四段过渡
        { rect: [11, 29, 252, 252], r: 12, fill: grad([[11, 29], [11, 281]],
            [[0, "#BFE0EE"], [0.38, "#DDF0F2"], [0.7, "#FBEBCB"], [1, "#F5E2B8"]]) },
        // 太阳 + 光晕
        { circle: [200, 62, 46], fill: rgrad(200, 62, 46, "#FCE7B0", "#FCE7B000") },
        { circle: [200, 62, 14], fill: "#F8D288" },
        // 八道光芒
        { line: [200, 38, 200, 30], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [200, 86, 200, 94], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [176, 62, 168, 62], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [224, 62, 232, 62], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [183, 45, 177, 39], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [217, 45, 223, 39], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [183, 79, 177, 85], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 },
        { line: [217, 79, 223, 85], stroke: "#EFC97E", width: 2, cap: "round", opacity: 0.85 }
    ];
    A = A.concat(cloud(64, 56, 0.85, "#FFFFFF"), cloud(132, 44, 0.65, "#FFFFFF"),
        bird(96, 88, 6, "#7FA6B8"), bird(114, 78, 5, "#7FA6B8"), bird(82, 76, 4.5, "#7FA6B8"),
        [
            // 海：三道，越近越深；每道上沿是一条弯
            { path: "M11 148L263 148L263 178C210 186 160 182 110 176C70 170 40 172 11 176Z", fill: "#7FCBD2" },
            { path: "M11 176C40 172 70 170 110 176C160 182 210 186 263 178L263 210C210 218 160 214 110 208C70 202 40 204 11 208Z", fill: "#68BEC8" },
            { path: "M11 208C40 204 70 202 110 208C160 214 210 218 263 210L263 236C210 244 160 240 110 234C70 228 40 230 11 234Z", fill: "#55B0BC" },
            // 浪花
            { path: "M28 170C48 165 68 165 88 170", stroke: "#FFFFFF", width: 2, cap: "round", opacity: 0.75 },
            { path: "M120 182C142 177 164 177 186 182", stroke: "#FFFFFF", width: 2, cap: "round", opacity: 0.7 },
            { path: "M60 202C82 197 104 197 126 202", stroke: "#FFFFFF", width: 2, cap: "round", opacity: 0.7 },
            { path: "M160 220C184 215 208 215 232 220", stroke: "#FFFFFF", width: 2.2, cap: "round", opacity: 0.7 },
            // 小帆船
            { path: "M96 148L96 116L120 148Z", fill: "#FFFFFF" },
            { path: "M88 148L128 148L122 158L94 158Z", fill: "#C4576E" },
            // 沙滩两层
            { path: "M11 232C60 222 110 226 160 234C210 242 240 240 263 232L263 281L11 281Z", fill: "#EFDCB2" },
            { path: "M11 254C60 246 110 250 160 258C210 266 240 264 263 256L263 281L11 281Z", fill: "#E7D0A0" },
            // 椰子树：弯干 + 五片叶
            { path: "M42 268C44 240 40 214 32 192", stroke: "#8E6B57", width: 6, cap: "round" },
            { path: "M32 192C20 182 12 168 12 152C24 158 32 172 36 186Z", fill: "#5FA86B" },
            { path: "M32 192C42 178 56 168 72 164C64 178 50 188 36 194Z", fill: "#6FB878" },
            { path: "M32 192C24 176 22 158 26 140C36 152 40 172 38 190Z", fill: "#5FA86B" },
            { path: "M32 192C46 186 62 186 78 192C64 198 48 200 34 198Z", fill: "#6FB878" },
            { path: "M32 192C22 196 10 204 2 214C12 216 26 210 34 200Z", fill: "#5FA86B" },
            // 遮阳伞：杆 + 伞面 + 两道条纹
            { rect: [196, 232, 3, 34], r: 1, fill: "#B98A62" },
            { path: "M164 234C170 210 188 198 208 198C228 198 244 212 250 234Z", fill: "#E2766B" },
            { path: "M186 198C190 210 192 224 192 234L182 234C182 220 183 208 185 198Z", fill: "#F6E7D8" },
            { path: "M212 198C214 210 216 224 216 234L206 234C206 220 209 208 211 198Z", fill: "#F6E7D8" },
            // 西瓜：皮 → 白瓤 → 红瓤 → 籽
            { path: "M204 258Q230 216 256 258Z", fill: "#4FA85C" },
            { path: "M207 255Q230 222 253 255Z", fill: "#F7F2E2" },
            { path: "M210 252Q230 228 250 252Z", fill: "#E8534E" },
            { circle: [221, 244, 1.7], fill: "#2E2A26" },
            { circle: [231, 239, 1.7], fill: "#2E2A26" },
            { circle: [240, 245, 1.7], fill: "#2E2A26" },
            { circle: [226, 250, 1.7], fill: "#2E2A26" },
            // 海星 + 小贝壳
            { path: "M72 258L75 266L83 266L77 271L79 279L72 274L65 279L67 271L61 266L69 266Z", fill: "#E2926B" },
            { circle: [112, 272, 3.2], fill: "#F2D9B8" },
            { circle: [112, 272, 1.6], fill: "#E2B98C" }
        ]);
    return A;
}

function autumnArt() {
    var A = [
        // 天：金黄，近地更暖
        { rect: [11, 29, 252, 252], r: 12, fill: grad([[11, 29], [11, 281]],
            [[0, "#EFC99A"], [0.42, "#F8E6BE"], [0.72, "#F6E2B2"], [1, "#F0DCA6"]]) },
        // 落日 + 大光晕（晕比日面大三圈，才有「夕照」的意思）
        { circle: [206, 92, 58], fill: rgrad(206, 92, 58, "#F8D894", "#F8D89400") },
        { circle: [206, 92, 17], fill: "#F2B96B" }
    ];
    A = A.concat(
        cloud(58, 72, 1, "#FCF1D8"), cloud(140, 54, 0.8, "#FCF1D8"), cloud(226, 122, 0.7, "#FCF1D8"),
        bird(120, 88, 6, "#A9855E"), bird(138, 78, 5, "#A9855E"), bird(104, 76, 4.5, "#A9855E"),
        bird(152, 66, 4, "#A9855E"),
        [
            // 四层丘陵：远淡近浓
            { path: "M11 188L54 168L98 184L142 162L188 182L228 166L263 180L263 281L11 281Z", fill: "#E4C48E" },
            { path: "M11 208C50 194 92 200 132 210C176 220 220 212 263 202L263 281L11 281Z", fill: "#CCBF86" },
            { path: "M11 232C58 218 108 226 156 238C202 248 236 244 263 234L263 281L11 281Z", fill: "#ACA663" },
            { path: "M11 258C64 248 118 254 168 264C212 272 242 270 263 262L263 281L11 281Z", fill: "#848B44" },
            // 树干 + 枝
            { path: "M96 262C94 238 92 216 96 196", stroke: "#7E5B3E", width: 7, cap: "round" },
            { path: "M96 214C84 202 72 194 58 188", stroke: "#7E5B3E", width: 3.6, cap: "round" },
            { path: "M96 202C108 190 122 182 136 178", stroke: "#7E5B3E", width: 3.6, cap: "round" },
            { path: "M96 190C90 176 86 162 88 148", stroke: "#7E5B3E", width: 3, cap: "round" },
            // 栅栏（右）
            { rect: [196, 234, 3.6, 30], r: 1, fill: "#A98A62" },
            { rect: [216, 238, 3.6, 30], r: 1, fill: "#A98A62" },
            { rect: [236, 234, 3.6, 30], r: 1, fill: "#A98A62" },
            { rect: [192, 242, 52, 3], r: 1, fill: "#B99A72" },
            { rect: [192, 254, 52, 3], r: 1, fill: "#B99A72" },
            // 南瓜两只（左下）
            { circle: [36, 266, 9], fill: "#D9782F" },
            { circle: [30, 266, 6], fill: "#C96826" },
            { circle: [42, 266, 6], fill: "#E2853A" },
            { rect: [34.5, 254, 3, 5], r: 1, fill: "#6E7F42" },
            { circle: [58, 272, 6.5], fill: "#D9782F" },
            { circle: [58, 272, 3.6], fill: "#C96826" }
        ]);
    // 树冠：一圈圈深浅不同的叶子堆起来
    var canopy = [[66, 178, 15, "#D9663B"], [88, 158, 17, "#E28B4A"], [112, 150, 16, "#EBAE5E"],
        [132, 164, 14, "#D9663B"], [108, 176, 15, "#C4552F"], [82, 172, 14, "#E28B4A"],
        [126, 142, 12, "#EBAE5E"], [70, 152, 12, "#EBAE5E"], [98, 186, 12, "#C4552F"],
        [142, 180, 11, "#E28B4A"], [58, 196, 10, "#D9663B"], [120, 190, 10, "#D9663B"]];
    for (var i = 0; i < canopy.length; i++) {
        A.push({ circle: [canopy[i][0], canopy[i][1], canopy[i][2]], fill: canopy[i][3] });
    }
    // 飘叶：朝向各不相同（没有旋转图元，靠转顶点）
    var leaves = [[40, 120, 7, "#D9663B", 0.7], [62, 104, 6, "#E28B4A", -0.5],
        [150, 110, 6.5, "#C4552F", 1.1], [172, 138, 6, "#EBAE5E", -0.9],
        [36, 152, 5.5, "#E28B4A", 0.3], [148, 160, 5.5, "#D9663B", -1.2],
        [182, 108, 5, "#EBAE5E", 0.6], [22, 182, 5.5, "#C4552F", -0.4]];
    for (var j = 0; j < leaves.length; j++) {
        A.push(leaf(leaves[j][0], leaves[j][1], leaves[j][2], leaves[j][3], leaves[j][4]));
    }
    return A;
}

function winterArt() {
    var A = [
        // 天：冷蓝，近地发白
        { rect: [11, 29, 252, 252], r: 12, fill: grad([[11, 29], [11, 281]],
            [[0, "#B7CFE8"], [0.45, "#D6E5F2"], [0.75, "#EAF2F9"], [1, "#F3F8FC"]]) },
        // 月亮 + 月晕
        { circle: [212, 70, 44], fill: rgrad(212, 70, 44, "#F6F0DC", "#F6F0DC00") },
        { circle: [212, 70, 13], fill: "#F8F3E2" },
        { circle: [208, 66, 3.6], fill: "#EDE4C8" },
        { circle: [217, 75, 2.4], fill: "#EDE4C8" }
    ];
    // 星星：大小、亮度错开
    var stars = [[40, 52, 1.5, 0.8], [72, 42, 1.1, 0.6], [104, 62, 1.6, 0.9],
        [138, 44, 1.2, 0.65], [162, 74, 1.4, 0.75], [56, 88, 1.1, 0.55],
        [188, 42, 1.3, 0.7], [246, 44, 1.5, 0.8], [238, 100, 1.1, 0.55],
        [30, 108, 1.2, 0.6], [120, 96, 1.3, 0.65]];
    for (var i = 0; i < stars.length; i++) {
        A.push({ circle: [stars[i][0], stars[i][1], stars[i][2]], fill: "#FFFFFF", opacity: stars[i][3] });
    }
    A = A.concat([
        // 两层雪峰：远淡近浓
        { path: "M11 214L64 158L112 202L158 150L206 196L263 162L263 281L11 281Z", fill: "#DCE8F4" },
        { path: "M11 238L70 148L118 206L152 142L214 228L263 192L263 281L11 281Z", fill: "#B5CDE3" },
        // 两顶雪帽
        { path: "M70 148L88 174L52 174Z", fill: "#FFFFFF" },
        { path: "M152 142L170 168L134 168Z", fill: "#FFFFFF" },
        // 雪地两层
        { path: "M11 252C62 238 112 246 162 258C210 268 242 264 263 252L263 281L11 281Z", fill: "#FFFFFF" },
        { path: "M11 270C62 262 116 268 166 276C210 282 242 280 263 272L263 281L11 281Z", fill: "#EDF4FA" },
        // 小木屋：墙 + 顶 + 烟囱 + 暖窗
        { rect: [118, 226, 34, 26], r: 2, fill: "#8A6248" },
        { path: "M110 228L135 206L160 228Z", fill: "#6E4B38" },
        { path: "M110 228L135 206L160 228L160 231L110 231Z", fill: "#FFFFFF" },
        { rect: [146, 208, 6, 12], r: 1, fill: "#6E4B38" },
        { rect: [128, 232, 12, 11], r: 1.5, fill: "#F6C96B" },
        { line: [134, 232, 134, 243], stroke: "#D9A84E", width: 1 },
        { line: [128, 237.5, 140, 237.5], stroke: "#D9A84E", width: 1 },
        // 烟：三口，越飘越淡
        { circle: [149, 198, 3.2], fill: "#FFFFFF", opacity: 0.75 },
        { circle: [153, 188, 4], fill: "#FFFFFF", opacity: 0.55 },
        { circle: [158, 176, 5], fill: "#FFFFFF", opacity: 0.35 },
        // 红果枝（右）
        { path: "M263 214C252 222 242 230 230 236", stroke: "#6B5646", width: 2.4, cap: "round" },
        { path: "M244 228C238 224 232 222 226 222", stroke: "#6B5646", width: 1.6, cap: "round" },
        { circle: [238, 226, 2.8], fill: "#C9556B" },
        { circle: [228, 238, 2.8], fill: "#C9556B" },
        { circle: [246, 216, 2.8], fill: "#C9556B" },
        { circle: [224, 220, 2.2], fill: "#D9697E" }
    ]);
    // 松树：四棵，远小近大
    A = A.concat(pine(40, 226, 1.05, "#4F6B85"), pine(68, 236, 0.85, "#4A6480"),
        pine(22, 242, 0.75, "#546F8A"), pine(238, 232, 1, "#4A6480"),
        // 雪压在树冠上：树顶各补一小块白
        [{ path: "M40 226L34 236L46 236Z", fill: "#FFFFFF" },
            { path: "M68 236L63 244L73 244Z", fill: "#FFFFFF" },
            { path: "M22 242L18 249L26 249Z", fill: "#FFFFFF" },
            { path: "M238 232L233 240L243 240Z", fill: "#FFFFFF" }]);
    // 雪人（左下）：两球 + 眼鼻 + 手臂
    A = A.concat([
        { circle: [92, 262, 12], fill: "#FFFFFF" },
        { circle: [92, 242, 9], fill: "#FFFFFF" },
        { circle: [92, 228, 6.5], fill: "#FFFFFF" },
        { circle: [89.6, 226, 1.1], fill: "#4A5568" },
        { circle: [94.4, 226, 1.1], fill: "#4A5568" },
        { path: "M92 229L98 230L92 231.4Z", fill: "#E88B4A" },
        { line: [82, 248, 70, 240], stroke: "#8E6B57", width: 1.6, cap: "round" },
        { line: [102, 248, 114, 240], stroke: "#8E6B57", width: 1.6, cap: "round" },
        { circle: [92, 236, 1.2], fill: "#4A5568" },
        { circle: [92, 242, 1.2], fill: "#4A5568" }
    ]);
    // 雪花：大小、透明度都错开，四角是六角花
    var snow = [[40, 70, 2, 0.9], [92, 56, 1.6, 0.85], [136, 88, 2.2, 0.9],
        [180, 62, 1.8, 0.8], [214, 96, 2, 0.9], [64, 116, 1.6, 0.8],
        [118, 130, 2, 0.85], [166, 152, 1.6, 0.8], [228, 148, 2.2, 0.9],
        [86, 180, 1.8, 0.8], [152, 196, 1.6, 0.75], [206, 178, 2, 0.85],
        [46, 148, 1.4, 0.7], [128, 168, 1.5, 0.7], [190, 128, 1.4, 0.7],
        [74, 208, 1.6, 0.75], [172, 214, 1.4, 0.7], [240, 200, 1.6, 0.75]];
    for (var j = 0; j < snow.length; j++) {
        A.push({ circle: [snow[j][0], snow[j][1], snow[j][2]], fill: "#FFFFFF", opacity: snow[j][3] });
    }
    return A.concat(flake(58, 130, 5.5, "#FFFFFF", 1.4), flake(158, 110, 5, "#FFFFFF", 1.3),
        flake(228, 168, 5, "#FFFFFF", 1.3));
}

// 六套配色。
// skin（默认）：只用宿主给的主题色，皮肤是深是浅、主色是什么，画布跟着走，不会突兀。
// 另外五套都是铺满整块的实色（page + board），所以格身不必再往中灰里混：
// 底是自己铺的，明暗已知，直接用实色画格子最省事，也最像「换了一张桌布」。
// 浮雕不用「亮色线 / 暗色线」这种实色——换成带 alpha 的白和黑，底色深或浅都成立。
var PALETTES = {
    skin: {
        page: null,                // 不铺整块底，让皮肤自己透出来
        // 棋盘底、已开格、收局蒙版都不铺色：画布底不一定是页面的底色，铺一层 $bg 就会在页面上
        // 显出一块块硬边的方块，看着像没透过去。已开格给全透明，只为挂住点击区。
        board: null,
        cover: "$track",           // 未翻开 = 凸起来的小键，比底深一档
        // 顶部那道日光高光不画了。它和 coverRim 的顶边几乎贴在同一条线上，
        // 两层白叠一起，在有 $track 本身就是纯白的皮肤上就成了一条明显偏白的粗带：
        // 每个格子顶上多出一小块，看着像另有东西盖在上面。
        // 一格只留三样——中灰拉开距离、一圈浅描边、底部一条暗线，已经够立体了。
        coverHi: null,
        coverEdge: "#000000AA",
        coverAlpha: 0.92,          // 格子浓度：留一点透就够，再淡就飘成一片雾
        // 格身往「中灰」里混一层：这是唯一一层能同时在白底和深底上起作用的颜色。
        // 白底上混灰 = 变暗，深底上混灰 = 变亮，两边都跟页面拉开距离。
        // 之前试过「叠一层黑 + 叠一层白」各管一边，结果两层叠在一起互相抵消：
        // 白页面上 7% 黑压下去，8% 白又提回来，净变化只剩 1%，等于没画。
        // 中灰不会抵消自己：离页面越远的两头，效果越明显。
        coverMid: "#8080802E",     // 18% 中灰
        coverLine: "#00000029",    // 格的边：16% 黑。12% 在白页面上细看才看得见，白磨砂里等于没有
        // 格身自己的一圈浅色描边：沿边提亮一档，格子看起来是凸起来的。
        // 它比的是「格身 vs 格身自己」，不是「格身 vs 页面」，所以白底深底都成立。
        coverRim: "#FFFFFF3D",
        open: "#00000000",         // 翻开 = 一点都不画，页面原样透上来；节点留着只为挂「点数字开一片」的点击区
        // 别给 1% 这种「几乎透明」：49 个 31px 的淡方块叠在亮底上就是一层灰格子，
        // 收局全开时最明显（胜利/失败都中招）。全透明才是真透。
        // 想让人看出「这里有格子」就靠描边，不靠填色：一圈 1px 的线不会连成一片灰。
        openEdge: "#00000014",     // 已开格的边：只有线，没有底
        pop: "$card",              // 浮层卡片：比底亮一档
        popEdge: "#00000024",      // 卡片自己那圈边：白页面上卡片和底同色，全靠这一圈定形
        track: "$track",           // 进度条的空槽
        card: "$card",
        cardOn: "$track",
        ink: "$text",
        soft: "$muted",
        accent: "#C9664C",       // 旗子、主按钮：这一抹红是扫雷自己的，不跟皮肤
        danger: "#E05A3E",
        good: "#3FA06B"
    },
    paper: {
        page: "#FCF8F2",
        board: "#F0E7D9",
        cover: "#DCCBAF",
        coverHi: "#EFE4CD",
        coverEdge: "#C0AB88",
        coverAlpha: 0.9,
        coverMid: null,            // 纸面本来就是实色，不用往灰里混
        coverLine: "#B9A58244",
        coverRim: null,            // 纸面格子是实色，边已经够清楚，不用再提亮
        open: "#FFFCF6",
        openEdge: "#D8C7AACC",
        pop: "#FFFCF6",
        popEdge: "#DCCBAF",
        track: "#E2D5BE",
        card: "#F5EDE1",
        cardOn: "#E9D9BE",
        ink: "#3A342C",
        soft: "#8B8073",
        accent: "#C9664C",
        danger: "#E05A3E",
        good: "#2F7A52"
    },
    // ---- 四季：棋盘上先画一幅画，再把格子盖上去。
    // 未开格是实色的（画被完全挡住，格子依旧清清楚楚）；已开格是全透明的，
    // 所以挖开的地方画就露出来了——一局打完，整幅图才完整。格缝和棋盘四周那 7px
    // 留白也能透出画，开局时就有一圈淡淡的地平线在那儿。
    // 画里只用大块面（山、日月、云）：31px 的格子框着看，细线稿会碎成一地像素。
    spring: {
        page: "#F5FAF0", board: "#E9F4DB",
        cover: "#FFFFFF", coverHi: null, coverEdge: "#A98E96",
        coverAlpha: 0.72, coverMid: null, coverRim: null,
        coverLine: "#0000003D",
        open: "#FFFFFF4D", openEdge: "#C0D6AACC",
        pop: "#FDFEFB", popEdge: "#C9DCB4",
        track: "#DCEBCB", card: "#F1F8E8", cardOn: "#E3F0D3",
        ink: "#2E3B26", soft: "#6E7F60",
        accent: "#C9664C", danger: "#E05A3E", good: "#2F7A52",
        art: springArt,
        // 顶上空着的那块（208..324）放一枚季节小图案：开局什么都没挖开，
        // 不搁点东西，四季看起来就只是「换了块色布」。
        badge: function () { return bloom(258, 18, 4.2, "#EFB9C6", "#F3DE95"); }
    },
    summer: {
        page: "#F0F9FD", board: "#E6F4FB",
        cover: "#FFFFFF", coverHi: null, coverEdge: "#8FA79C",
        coverAlpha: 0.72, coverMid: null, coverRim: null,
        coverLine: "#0000003D",
        open: "#FFFFFF4D", openEdge: "#B4D2DFCC",
        pop: "#FCFEFF", popEdge: "#B9D6E2",
        track: "#D3E9F3", card: "#EDF8FD", cardOn: "#DDEEF7",
        ink: "#1E3742", soft: "#5C7C89",
        // 太阳那点橙红：留在浅蓝上比红色跳，旗子一眼能找到
        accent: "#D9691F", danger: "#D9542F", good: "#2E8C7A",
        art: summerArt,
        badge: function () {
            // 太阳 + 四道短光：光别伸到 y>28，再往下就压到棋盘的顶边了
            return [{ circle: [258, 18, 6.4], fill: "#F3C377" },
                { line: [258, 7.6, 258, 4.6], stroke: "#E8A851", width: 1.6, cap: "round" },
                { line: [258, 28.4, 258, 31.4], stroke: "#E8A851", width: 1.6, cap: "round" },
                { line: [247.6, 18, 244.6, 18], stroke: "#E8A851", width: 1.6, cap: "round" },
                { line: [268.4, 18, 271.4, 18], stroke: "#E8A851", width: 1.6, cap: "round" }];
        }
    },
    autumn: {
        page: "#FCF5EA", board: "#F7E9D2",
        cover: "#FFFFFF", coverHi: null, coverEdge: "#A89272",
        coverAlpha: 0.72, coverMid: null, coverRim: null,
        coverLine: "#0000003D",
        open: "#FFFFFF4D", openEdge: "#DBC29FCC",
        pop: "#FFFCF6", popEdge: "#DDC4A1",
        track: "#EEDCC2", card: "#FAEEDD", cardOn: "#F1E0C8",
        ink: "#3F2F1D", soft: "#88714F",
        accent: "#B4512E", danger: "#CE4A28", good: "#3E7A4B",
        art: autumnArt,
        badge: function () { return [leaf(258, 18, 8.4, "#BE7443")]; }
    },
    winter: {
        page: "#FBFDFF", board: "#EFF6FC",
        cover: "#FFFFFF", coverHi: null, coverEdge: "#8FA5B8",
        coverAlpha: 0.72, coverMid: null, coverRim: null,
        coverLine: "#0000003D",
        open: "#FFFFFF4D", openEdge: "#C7D6E3CC",
        pop: "#FFFFFF", popEdge: "#CBD9E5",
        track: "#E1ECF5", card: "#F5FAFE", cardOn: "#E7F0F7",
        ink: "#22323F", soft: "#69808F",
        accent: "#C0563F", danger: "#D0503A", good: "#2F7A74",
        art: winterArt,
        badge: function () { return flake(258, 18, 7.6, "#9FBCD4", 2); }
    }
};

var C = PALETTES.skin;

// ---------------------------------------------------------------- 小工具

function toInt(v, dft) {
    var x = Number(v);
    return isFinite(x) ? Math.trunc(x) : dft;
}

function pad2(v) {
    return v < 10 ? "0" + v : String(v);
}

// 秒表：毫秒进，m:ss 出。没开局时给 0:00，不写 --:--（等宽短横看着像虚线）
function clock(ms) {
    if (!(ms > 0)) return "0:00";
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ":" + pad2(s % 60);
}

// mulberry32：同一个种子在同一台机器上永远埋出同一张图
function rngOf(seed) {
    var s = seed >>> 0;
    return function () {
        s = (s + 0x6D2B79F5) >>> 0;
        var t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function zeros(n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(0);
    return a;
}

function decodeBits(s, n) {
    var a = zeros(n);
    if (typeof s !== "string" || s.length !== n) return a;
    for (var i = 0; i < n; i++) if (s.charAt(i) === "1") a[i] = 1;
    return a;
}

function encodeBits(a) {
    var s = "";
    for (var i = 0; i < a.length; i++) s += a[i] ? "1" : "0";
    return s;
}

// ---------------------------------------------------------------- 盘面

function levelOf(settings) {
    var v = String(settings.level || "normal");
    return MINES[v] !== undefined ? v : "normal";
}

function levelName(v) {
    return v === "hard" ? "硬核" : (v === "easy" ? "轻松" : "标准");
}

// 每个难度各记一个最好成绩
function bestKeyOf(level) {
    return "best" + (level === "hard" ? "Hard" : (level === "easy" ? "Easy" : "Normal"));
}

// 点难度胶囊按这个顺序转圈
var LEVEL_ORDER = ["easy", "normal", "hard"];

// 点皮肤胶囊按这个顺序转圈。默认那档「跟随皮肤」放第一个，转一圈正好回来。
var LOOK_ORDER = ["skin", "paper", "spring", "summer", "autumn", "winter"];
var LOOK_LABEL = {
    skin: "跟随皮肤",
    paper: "米黄纸面",
    spring: "春意盎然",
    summer: "夏日炎炎",
    autumn: "秋风瑟瑟",
    winter: "冬雪纷飞"
};

function lookName(v) {
    return LOOK_LABEL[v] || LOOK_LABEL.skin;
}

function neighbors(i) {
    var r = Math.floor(i / N);
    var c = i % N;
    var out = [];
    for (var dr = -1; dr <= 1; dr++) {
        for (var dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            var rr = r + dr;
            var cc = c + dc;
            if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
            out.push(rr * N + cc);
        }
    }
    return out;
}

// 首次点击一定安全：把点和它周围一圈排除在埋雷池外，保证开局能开出一片。
//
// 13 雷塞进 7×7 是 26.5% 的密度，比扫雷专家级还高。纯随机洗牌的盘面只有约 4%
// 能不靠猜推完——剩下的局面玩家只能在那儿 50/50 蒙。所以这里洗完牌再过一遍
// 求解器：只用「数字 = 周围旗数」「数字 = 周围未开格数」和两条数字差集规则，
// 能从首点一路推到全开才收下，否则换一组随机数重洗。
//
// 实测（1000 局/档）：轻松平均 0.3 次、标准 2.2 次、硬核 13.1 次（最多 106 次），
// 每局重算耗时 0.5~1.3 ms，远低于宿主的刷新预算；上限 500 次兜底，实测无失败。
// 関数保持同步且确定：同一个 seed + 首点，永远埋出同一张图（老存档能重算）。
var MAX_DEAL = 500;

// 求解器：给一组雷和首点，看能不能只用逻辑推完全盘（不需要猜）
function noGuessSolvable(mines, first) {
    var total = N * N;
    var open = zeros(total), flag = zeros(total);
    var mine = {};
    for (var m = 0; m < mines.length; m++) mine[mines[m]] = 1;

    function cnt(i) {
        var nb = neighbors(i), c = 0;
        for (var k = 0; k < nb.length; k++) if (mine[nb[k]]) c++;
        return c;
    }
    function dig(i) {
        var stack = [i];
        while (stack.length) {
            var c = stack.pop();
            if (open[c] || flag[c] || mine[c]) continue;
            open[c] = 1;
            if (cnt(c) === 0) {
                var nb = neighbors(c);
                for (var k = 0; k < nb.length; k++) {
                    if (!open[nb[k]] && !flag[nb[k]]) stack.push(nb[k]);
                }
            }
        }
    }

    dig(first);
    var changed = true;
    while (changed) {
        changed = false;
        // 单格：旗够了就开剩下的；剩下的格数正好等于雷数就全插旗
        for (var i = 0; i < total; i++) {
            if (!open[i]) continue;
            var n = cnt(i), nb = neighbors(i), closed = [], flags = 0;
            for (var k = 0; k < nb.length; k++) {
                if (flag[nb[k]]) flags++;
                else if (!open[nb[k]]) closed.push(nb[k]);
            }
            if (!closed.length) continue;
            if (flags === n) {
                for (var a = 0; a < closed.length; a++) dig(closed[a]);
                changed = true;
            } else if (closed.length === n - flags) {
                for (var b = 0; b < closed.length; b++) flag[closed[b]] = 1;
                changed = true;
            }
        }
        // 差集：A 的未开邻居是 B 的子集时，多出来的那部分能单独定。
        // 这一步能解掉 1-2-1、1-2-2-1 这类单格规则啃不动的角。
        changed = diffStep(open, flag, mine, cnt, dig) || changed;
    }

    var safe = total - mines.length, opened = 0;
    for (var s = 0; s < total; s++) if (open[s]) opened++;
    return opened === safe;
}

// 两条相邻数字之差。返回这一轮有没有推进。
function diffStep(open, flag, mine, cnt, dig) {
    var total = N * N, progressed = false;
    for (var i = 0; i < total && !progressed; i++) {
        if (!open[i]) continue;
        var nbi = neighbors(i);
        for (var j = 0; j < total; j++) {
            if (i === j || !open[j] || nbi.indexOf(j) < 0) continue;
            var a = [], b = [], fa = 0, fb = 0, nbj = neighbors(j);
            var k;
            for (k = 0; k < nbi.length; k++) {
                if (flag[nbi[k]]) fa++;
                else if (!open[nbi[k]]) a.push(nbi[k]);
            }
            for (k = 0; k < nbj.length; k++) {
                if (flag[nbj[k]]) fb++;
                else if (!open[nbj[k]]) b.push(nbj[k]);
            }
            if (!a.length || a.length >= b.length) continue;
            var subset = true;
            for (k = 0; k < a.length; k++) if (b.indexOf(a[k]) < 0) { subset = false; break; }
            if (!subset) continue;
            var rest = [];
            for (k = 0; k < b.length; k++) if (a.indexOf(b[k]) < 0) rest.push(b[k]);
            var diff = (cnt(j) - fb) - (cnt(i) - fa);
            if (diff === 0) {
                for (k = 0; k < rest.length; k++) dig(rest[k]);
                progressed = true;
            } else if (diff === rest.length) {
                for (k = 0; k < rest.length; k++) flag[rest[k]] = 1;
                progressed = true;
            }
            if (progressed) break;
        }
    }
    return progressed;
}

function placeMines(seed, safe, count) {
    var rnd = rngOf(seed);
    var ban = {};
    ban[safe] = 1;
    var ring = neighbors(safe);
    for (var i = 0; i < ring.length; i++) ban[ring[i]] = 1;

    var pool = [];
    for (var t = 0; t < N * N; t++) if (!ban[t]) pool.push(t);
    var take = Math.min(count, pool.length);
    var chosen = [];

    for (var deal = 0; deal < MAX_DEAL; deal++) {
        for (var k = pool.length - 1; k > 0; k--) {
            var j = Math.floor(rnd() * (k + 1));
            var tmp = pool[k];
            pool[k] = pool[j];
            pool[j] = tmp;
        }
        chosen = pool.slice(0, take);
        if (noGuessSolvable(chosen, safe)) break;
    }
    chosen.sort(function (a, b) { return a - b; });
    return chosen;
}

function mineAt(st, i) {
    for (var k = 0; k < st.mines.length; k++) if (st.mines[k] === i) return true;
    return false;
}

function counts(st, i) {
    var nb = neighbors(i);
    var c = 0;
    for (var k = 0; k < nb.length; k++) if (mineAt(st, nb[k])) c++;
    return c;
}

function openCount(st) {
    var c = 0;
    for (var i = 0; i < N * N; i++) if (st.open[i]) c++;
    return c;
}

function flagCount(st) {
    var c = 0;
    for (var i = 0; i < N * N; i++) if (st.flags[i]) c++;
    return c;
}

function dig(st, i) {
    if (st.open[i] || st.flags[i]) return;

    if (mineAt(st, i)) {
        st.boom = i;
        st.state = "lose";
        st.t1 = st.now;
        return;
    }

    var stack = [i];
    while (stack.length) {
        var c = stack.pop();
        if (st.open[c] || st.flags[c]) continue;
        if (mineAt(st, c)) continue;
        st.open[c] = 1;
        if (counts(st, c) === 0) {
            var nb = neighbors(c);
            for (var k = 0; k < nb.length; k++) {
                if (!st.open[nb[k]] && !st.flags[nb[k]]) stack.push(nb[k]);
            }
        }
    }
    settle(st);
}

// 数字周围的旗插满了，再点这个数字就开周围
function chord(st, i) {
    var need = counts(st, i);
    if (!need) return;
    var nb = neighbors(i);
    var f = 0;
    for (var k = 0; k < nb.length; k++) if (st.flags[nb[k]]) f++;
    if (f !== need) return;
    for (var m = 0; m < nb.length; m++) {
        if (st.state === "lose") return;
        if (st.flags[nb[m]] || st.open[nb[m]]) continue;
        dig(st, nb[m]);
    }
}

function settle(st) {
    var free = N * N - st.mines.length;
    if (openCount(st) < free) return;
    st.state = "win";
    st.t1 = st.now;
    for (var k = 0; k < st.mines.length; k++) st.flags[st.mines[k]] = 1;
    var used = st.t1 - st.t0;
    if (used > 0 && (!st.best || used < st.best)) st.best = used;
}

// keepMap=true 是「重开这局」：种子和首点都留着，重开后还是同一张雷图。
// 只清开格、旗、计时；first 不能清——一清掉，下次点哪格都会按新首点重新布雷，
// 那就不叫「重开这局」了，跟「换一局」没区别。
function resetBoard(st, keepMap) {
    st.open = zeros(N * N);
    st.flags = zeros(N * N);
    if (!keepMap) {
        st.mines = [];
        st.first = -1;
    }
    st.boom = -1;
    st.state = "idle";
    st.t0 = 0;
    st.t1 = 0;
}

function load(input) {
    var settings = input.settings || {};
    var store = input.storage || {};
    var nowMs = Number(input.now);
    if (!isFinite(nowMs)) nowMs = Date.now();

    // 难度也走自己的存档：设置通道改完宿主不重新下发（跟配色同一个坑）。
    // 设置里的值只在第一次兜个底。
    var level = MINES[store.level] !== undefined ? String(store.level) : levelOf(settings);
    var total = N * N;

    // 配色同理，第一次用设置里的值兜底，之后就认存档
    var look = LOOK_ORDER.indexOf(String(store.look)) >= 0
        ? String(store.look)
        : (LOOK_ORDER.indexOf(String(settings.look)) >= 0 ? String(settings.look) : "skin");

    var fresh = store.level !== level ||
        typeof store.open !== "string" || store.open.length !== total ||
        typeof store.flags !== "string" || store.flags.length !== total;

    var bestKey = bestKeyOf(level);
    var best = Math.max(0, toInt(store[bestKey], 0));

    var st = {
        level: level,
        look: look,
        mineCount: MINES[level],
        now: nowMs,
        seed: fresh ? (nowMs % 2147483647) : toInt(store.seed, 1),
        open: fresh ? zeros(total) : decodeBits(store.open, total),
        flags: fresh ? zeros(total) : decodeBits(store.flags, total),
        mines: [],
        boom: fresh ? -1 : toInt(store.boom, -1),
        first: fresh ? -1 : toInt(store.first, -1),
        state: fresh ? "idle" : String(store.state || "idle"),
        mode: fresh ? 0 : (toInt(store.mode, 0) ? 1 : 0),
        t0: fresh ? 0 : Math.max(0, toInt(store.t0, 0)),
        t1: fresh ? 0 : Math.max(0, toInt(store.t1, 0)),
        best: best,
        bestKey: bestKey,
        round: fresh ? 1 : Math.max(1, toInt(store.round, 1))
    };
    if (st.state !== "play" && st.state !== "win" && st.state !== "lose") st.state = "idle";

    // 雷用种子重算，不存列表：存档只有几十字节，也顺手杜绝了改存档作弊
    // first>=0 就说明雷已经定好了（含「重开这局」保留首点的情形），刷新页面也得是同一张图
    if (st.first >= 0) {
        st.mines = minesFor(st.seed, st, st.first);
    }
    if (st.state === "lose" && (st.boom < 0 || st.boom >= total)) st.boom = -1;
    return st;
}

// 首格安全区依赖"第一下点的是哪格"，所以要把它一起存下来
function minesFor(seed, st, first) {
    if (first < 0 || first >= N * N) return [];
    return placeMines(seed + first * 7919, first, st.mineCount);
}

function apply(st, id) {
    if (id === "level") {
        // 换难度等于换张图：盘面清空，雷数跟着换，最好成绩也换成那一档的
        var i = LEVEL_ORDER.indexOf(st.level);
        st.level = LEVEL_ORDER[(i + 1) % LEVEL_ORDER.length];
        st.mineCount = MINES[st.level];
        st.bestKey = bestKeyOf(st.level);
        st.round = 1;
        resetBoard(st, false);
        return;
    }
    if (id === "look") {
        var li = LOOK_ORDER.indexOf(st.look);
        st.look = LOOK_ORDER[(li + 1) % LOOK_ORDER.length];
        return;
    }
    if (id === "mode") {
        st.mode = st.mode ? 0 : 1;
        return;
    }
    if (id === "again") {
        resetBoard(st, true);
        return;
    }
    if (id === "next") {
        st.seed = (st.seed + 7919) % 2147483647;
        st.round = st.round + 1;
        resetBoard(st, false);
        return;
    }
    if (id.charAt(0) !== "k") return;

    var i = toInt(id.slice(1), -1);
    if (i < 0 || i >= N * N) return;

    // 收局之后点格子不能没反应——那看着就像插件坏了。
    // 踩雷了就着这格重开（同一张图），通关了就换一局。
    if (st.state === "lose") {
        resetBoard(st, true);
        return;
    }
    if (st.state === "win") {
        st.seed = (st.seed + 7919) % 2147483647;
        st.round = st.round + 1;
        resetBoard(st, false);
        return;
    }

    // 数字格：只做开周围，不改标记
    if (st.open[i]) {
        chord(st, i);
        return;
    }
    if (st.mode) {
        st.flags[i] = st.flags[i] ? 0 : 1;
        return;
    }
    if (st.state === "idle") {
        st.state = "play";
        st.t0 = st.now;
        // 「重开这局」已经把首点和雷位留下来了，这时再按点下的格子重布一次，
        // 同一张图就变样了。只有真正的新局（first=-1）才现布雷。
        if (st.first < 0) {
            st.first = i;
            st.mines = minesFor(st.seed, st, i);
        }
        st.boom = -1;
    }
    dig(st, i);
}

// ---------------------------------------------------------------- 画面

function cellLeft(i) {
    return GX + (i % N) * CELL;
}

function cellTop(i) {
    return GY + Math.floor(i / N) * CELL;
}

function mineGlyph(cx, cy, color) {
    var out = [{ circle: [cx, cy, 6], fill: color }];
    var d = 9;
    out.push({ line: [cx - d, cy, cx + d, cy], stroke: color, width: 1.6, cap: "round" });
    out.push({ line: [cx, cy - d, cx, cy + d], stroke: color, width: 1.6, cap: "round" });
    out.push({ line: [cx - 6, cy - 6, cx + 6, cy + 6], stroke: color, width: 1.6, cap: "round" });
    out.push({ line: [cx - 6, cy + 6, cx + 6, cy - 6], stroke: color, width: 1.6, cap: "round" });
    return out;
}

function flagGlyph(cx, cy, color) {
    return [
        { path: "M" + (cx - 2) + " " + (cy - 6) + "L" + (cx - 2) + " " + (cy + 6),
            stroke: color, width: 1.8, cap: "round" },
        { path: "M" + (cx - 1.6) + " " + (cy - 6) + "L" + (cx + 5.6) + " " + (cy - 3)
            + "L" + (cx - 1.6) + " " + (cy + 0.2) + "Z", fill: color }
    ];
}

function toCanvas(st) {
    var nodes = [];
    var binds = {};
    var total = N * N;
    var ended = st.state === "win" || st.state === "lose";

    // 纸面模式铺一块整底；跟随皮肤时不铺，让皮肤自己透出来
    if (C.page) nodes.push({ rect: [0, 0, W, H], fill: C.page });
    if (C.board) nodes.push({ rect: [GX - 7, GY - 7, SPAN + 14, SPAN + 14], r: 12, fill: C.board });
    // 四季的插画夹在棋盘底和格子之间：格子是磨砂的，画从后面透出来，
    // 翻开之后那格变清，等于把霜擦掉一块。
    if (C.art) nodes = nodes.concat(C.art());

    for (var i = 0; i < total; i++) {
        var x = cellLeft(i);
        var y = cellTop(i);
        var showMine = st.state === "lose" && mineAt(st, i);
        var wrongFlag = st.state === "lose" && st.flags[i] && !mineAt(st, i);
        // 踩雷就把整张图摊开：错在哪一眼能看见，不用猜
        var showOpen = st.open[i] || (st.state === "lose" && !mineAt(st, i));
        var revealed = !st.open[i];

        // 缝留 3px，格子再半透明（C.coverAlpha）：格是叠在棋盘底上的一层薄片，
        // 缝里透出的底和格子里透出的底是同一个，缝就不会显得比格子白一档。
        // 之前试过整格铺满 + 描边划界，格子是实的，一片下去像块砖；半透明才轻。
        var gap = 3;
        if (!showOpen && !showMine && !wrongFlag) {
            // 点击区就挂在看得见的这块上：不另铺透明遮罩。
            // 描边是给「白色磨砂」那种底准备的：那种皮肤下 $track 和页面几乎同色，
            // 填色等于白填，只剩底部那条暗线在唱戏，整片看着像一排横线。
            // 用中性 16% 黑，白底上是一条浅灰边，深底上几乎无感，不会抢戏。
            nodes.push({ rect: [x, y, CELL - gap, CELL - gap], r: 5,
                fill: C.cover, opacity: C.coverAlpha, stroke: C.coverLine, width: 1,
                hit: { action: "k" + i } });
            // 格身往中灰里混一层：白底变暗、深底变亮，一层管两头，不像「黑一层白一层」那样互相抵消。
            if (C.coverMid) {
                nodes.push({ rect: [x, y, CELL - gap, CELL - gap], r: 5, fill: C.coverMid });
            }
            // 一圈浅色描边：内缩 1px 画一整圈，格子像自己凸起来一点。
            // 不内缩就会和 coverLine 那圈深边叠在一条线上，看着发脏。
            if (C.coverRim) {
                nodes.push({ rect: [x + 1, y + 1, CELL - gap - 2, CELL - gap - 2], r: 4,
                    stroke: C.coverRim, width: 1 });
            }
            // 底部一条暗边当投影。顶部的日光高光只有纸面模式才画（skin 那档已经关掉，
            // 原因见调色板里 coverHi 那段）：两条线就够，不要铺色块。
            // 底暗线别压太重，不然格子看不见、线先跳出来。
            if (C.coverHi) {
                nodes.push({ line: [x + 3.4, y + 2.8, x + CELL - gap - 2.4, y + 2.8],
                    stroke: C.coverHi, width: 1.6, cap: "round", opacity: 0.85 });
            }
            nodes.push({ line: [x + 2.8, y + CELL - gap + 0.4, x + CELL - gap - 1.8, y + CELL - gap + 0.4],
                stroke: C.coverEdge, width: 1, opacity: 0.42 });
            if (st.flags[i]) {
                nodes = nodes.concat(flagGlyph(x + CELL / 2 - 0.5, y + CELL / 2 + 0.5, C.accent));
            }
            continue;
        }

        // 已开格 / 揭开后的雷
        var boom = i === st.boom;
        var box = { rect: [x, y, CELL - gap, CELL - gap], r: boom ? 5 : 4,
            fill: boom ? C.danger : C.open, hit: { action: "k" + i } };
        // 已开格只给一圈浅描边：填色必须留空（见上面 open 那条），
        // 但线能让人看出格子的位置，不至于开完一片全散在页面里。
        if (!boom) { box.stroke = C.openEdge; box.width = 1; }
        if (boom) box.opacity = 0.3;   // 踩中那一格：主色压暗一档，不糊死
        nodes.push(box);

        if (showMine) {
            nodes = nodes.concat(mineGlyph(x + CELL / 2, y + CELL / 2, boom ? C.danger : C.ink));
        } else if (wrongFlag) {
            nodes = nodes.concat(flagGlyph(x + CELL / 2 - 0.5, y + CELL / 2 + 0.5, C.soft));
            nodes.push({ line: [x + 7, y + 7, x + CELL - 9, y + CELL - 9], stroke: C.danger, width: 1.6, cap: "round" });
            nodes.push({ line: [x + CELL - 9, y + 7, x + 7, y + CELL - 9], stroke: C.danger, width: 1.6, cap: "round" });
        } else {
            var n = counts(st, i);
            if (n > 0) {
                nodes.push({
                    text: String(n),
                    at: [x + CELL / 2, y + CELL / 2 + 5.5],
                    size: 16, weight: 700, align: "center",
                    fill: NUM_COLOR[n] || C.ink,
                    opacity: revealed ? 0.45 : 1
                });
            }
        }
    }

    // 顶部两个小胶囊：难度、皮肤样式。点一下切一档，就地重绘。
    // 胶囊前带一段小字说明它是干什么的：光看「标准」「跟随皮肤」，
    // 不知道点的是难度还是配色。说明字用 soft，真值在胶囊里。
    // 宽度按字数给：两字的难度、四字的配色，别把四字挤成一团。返回右边缘，好接下一个。
    function pill(x, actionId, tag, label) {
        nodes.push({ text: tag, at: [x, 23.5], size: 9, weight: 600,
            align: "left", fill: C.soft });
        var px = x + tag.length * 9 + 4;
        var pw = label.length * 9 + 14;
        // 胶囊的边用 14% 黑：白页面上 $card 和底同色，全靠这一圈把「可以点」这件事说出来
        nodes.push({ rect: [px, 11, pw, 17], r: 8.5, fill: C.card,
            stroke: C.popEdge, width: 1, hit: { action: actionId } });
        nodes.push({ text: label, at: [px + pw / 2, 23.5], size: 9, weight: 600,
            align: "center", fill: C.soft, max_width: pw - 8 });
        return px + pw;
    }

    // 右侧三张卡：剩雷 / 模式 / 用时
    function card(y, label, value, valueColor, hot, actionId) {
        var bg = { rect: [PANEL_X, y, PANEL_W, 58], r: 10, fill: hot ? C.cardOn : C.card };
        if (actionId) bg.hit = { action: actionId };
        nodes.push(bg);
        nodes.push({ text: label, at: [PANEL_X + 11, y + 17], size: 9.5, weight: 600,
            align: "left", fill: C.soft });
        nodes.push({ text: value, at: [PANEL_X + 11, y + 43], size: 20, weight: 700,
            align: "left", fill: valueColor || C.ink, max_width: PANEL_W - 20 });
    }

    var leftMines = Math.max(0, st.mineCount - flagCount(st));
    card(29, "剩余雷", st.state === "win" ? "0" : String(leftMines),
        st.state === "win" ? C.good : (st.mode ? C.accent : C.ink));
    card(95, "模式", st.mode ? "旗" : "挖", st.mode ? C.accent : C.ink, st.mode ? 1 : 0, "mode");

    // 秒表：普通文本只能等宿主刷新（最短 60 秒一次），所以数字会「点一下才跳」。
    // 用 canvas 绑定的 counter，宿主自己每帧算一遍，「{elapsed}」就会自己往下数。
    // counter 只能线性增长、给不出 M:SS 这种进位格式，所以这一格直接显示秒数。
    var secs = st.state === "win" || st.state === "lose"
        ? (st.t1 > st.t0 ? Math.round((st.t1 - st.t0) / 1000) : 0)
        : (st.t0 ? Math.round((st.now - st.t0) / 1000) : 0);
    if (st.state === "play") {
        binds.elapsed = { counter: { start_value: 0, per_second: 1, decimals: 0,
            start_at: Math.floor(st.t0 / 1000) } };
    }
    card(161, "用时 · 秒", st.state === "play" ? "{elapsed}" : String(secs),
        st.state === "win" ? C.good : C.ink);

    // 秒表本身的数字只能跟着宿主刷新走（最短 60 秒一次），
    // 但这条进度条是宿主逐帧自己推进的：progress 绑定按墙上时间插值，
    // 不用等 refresh，看着就是一直在长。
    // 数字下面这根细条是第二重「在动」：progress 按墙上时间插值，
    // 跟 counter 各走各的，三分钟走满一槽，纯粹给个节奏感。
    var barW = PANEL_W - 22;
    var barH = 4;
    var barR = 2;
    var barY = 161 + 49;
    nodes.push({ rect: [PANEL_X + 11, barY, barW, barH], r: barR, fill: C.track });
    if (st.t0 > 0) {
        if (st.state === "play") {
            var startSec = Math.floor(st.t0 / 1000);
            binds.bar = { progress: [startSec, startSec + BAR_SPAN] };
            nodes.push({ rect: [PANEL_X + 11, barY, { bind: "bar", map: [0, barW] }, barH],
                r: barR, fill: C.accent });
        } else {
            // 收局后不再按时间比例画，直接给满条：绿=拿下，红=踩雷。
            // 精确秒数上面已经写了，这里只表「这一局结束了」。
            nodes.push({ rect: [PANEL_X + 11, barY, barW, barH],
                r: barR, fill: st.state === "win" ? C.good : C.danger });
        }
    }

    // 面板下方三行小字只讲规则。收局后浮层会接管提示，这里就不画了：
    // 浮层卡片的下沿正好压着这几行，露出来半截反而脏。
    if (st.state === "idle" || st.state === "play") {
        var tips = ["数字周围的旗", "插满后点数字", "可一次开一片"];
        for (var t2 = 0; t2 < tips.length; t2++) {
            nodes.push({ text: tips[t2], at: [PANEL_X, 234 + t2 * 14],
                size: 9, weight: 500, align: "left", fill: C.soft });
        }
    }

    // 顶部：两个带说明的小胶囊；已开计数在右上角卡片区上方
    // 胶囊是唯一能立刻生效的入口——设置项改完宿主不重新下发（实测点了没反应），
    // 而点击是 action，一定跑 refresh。难度和配色都挪到这儿了。
    // 不写标题：状态页本身就算着插件名，画布上再来一遍是多余的，横排也让给了下面这串说明。
    var pillEnd = pill(GX, "level", "难度：", levelName(st.level));
    pill(pillEnd + 14, "look", "皮肤样式：", lookName(st.look));

    // 季节小图案：只在四季那几档画，位置在胶囊和「已开」之间的空档里
    if (C.badge) nodes = nodes.concat(C.badge());

    // 计数放到三个卡片的头顶上：横排挤不下「难度：标准  皮肤样式：跟随皮肤」这一串，
    // 右边这块 110px 的空档正好空着，还跟「剩余雷」那张卡竖着对齐。
    nodes.push({ text: "已开 " + openCount(st) + "/" + (total - st.mineCount), at: [PANEL_X + PANEL_W, 22],
        size: 10.5, weight: 600, align: "right", fill: C.soft });

    // 底部两个按钮：收局时收起，位置留给浮层，免得按钮重复
    if (st.state === "idle" || st.state === "play") {
        nodes.push({ rect: [GX, BTN_Y, BTN_W, BTN_H], r: 9, fill: C.card, hit: { action: "again" } });
        nodes.push({ text: "重开这局", at: [GX + BTN_W / 2, BTN_Y + 19], size: 11.5, weight: 600,
            align: "center", fill: C.ink });
        nodes.push({ rect: [GX + BTN_W + 17, BTN_Y, BTN_W, BTN_H], r: 9, fill: C.card,
            hit: { action: "next" } });
        nodes.push({ text: "换一局", at: [GX + BTN_W + 17 + BTN_W / 2, BTN_Y + 19], size: 11.5,
            weight: 600, align: "center", fill: C.ink });
    }

    // 收局浮层：胜/负各一张，按到最上层。
    // 不要整块蒙版——画布是透明的，蒙一层就是一个灰色方框，四周的边一眼可见。
    // 也不要「叠几层黑当投影」：画布没有模糊，每一层都是硬边的圆角矩形，
    // 叠起来就是一块比卡片大一圈的灰板，浅色皮肤下尤其明显。所以干脆不投。
    // 边界交给 popEdge 那一圈 14% 黑——中性色，深浅皮肤上都成立。
    if (st.state === "win" || st.state === "lose") {
        var won = st.state === "win";
        var cardW = 272, cardH = 162;
        var cardX = (W - cardW) / 2, cardY = (H - cardH) / 2;

        nodes.push({ rect: [cardX, cardY, cardW, cardH], r: 14, fill: C.pop,
            stroke: C.popEdge, width: 1 });
        nodes.push({ rect: [W / 2 - 12, cardY + 30, 24, 2.4], r: 1.2,
            fill: won ? C.good : C.danger, opacity: 0.85 });

        nodes.push({ text: won ? "游戏胜利" : "游戏失败", at: [W / 2, cardY + 56],
            size: 21, weight: 800, align: "center", fill: won ? C.good : C.danger });
        nodes.push({ text: won ? secs + " 秒清完" : secs + " 秒踩空", at: [W / 2, cardY + 80],
            size: 10.5, weight: 500, align: "center", fill: C.soft });

        var bh = 34, by = cardY + cardH - 16 - bh;
        if (won) {
            // 赢了就一条路：重开一局（换张图）
            var bw1 = 196, bx1 = (W - bw1) / 2;
            nodes.push({ rect: [bx1, by, bw1, bh], r: 10, fill: C.accent, hit: { action: "next" } });
            nodes.push({ text: "重开一局", at: [W / 2, by + 22], size: 12.5, weight: 700,
                align: "center", fill: "#FFFFFF" });
        } else {
            // 输了给两条：这张图再来一次，或者换张图
            var bw = 118, gap = 12, bx = (W - (bw * 2 + gap)) / 2;
            nodes.push({ rect: [bx, by, bw, bh], r: 10, fill: C.cardOn, stroke: "#80808066", width: 1,
                hit: { action: "again" } });
            nodes.push({ text: "重开这局", at: [bx + bw / 2, by + 22], size: 12, weight: 700,
                align: "center", fill: C.ink });
            nodes.push({ rect: [bx + bw + gap, by, bw, bh], r: 10, fill: C.accent,
                hit: { action: "next" } });
            nodes.push({ text: "重开一局", at: [bx + bw + gap + bw / 2, by + 22], size: 12,
                weight: 700, align: "center", fill: "#FFFFFF" });
        }
    }

    var out = { height: H, nodes: nodes };
    if (binds.elapsed || binds.bar) out.binds = binds;
    return out;
}

// ---------------------------------------------------------------- 常驻小签

function pinnedOf(st) {
    // 岛上就一巴掌大的地方，只放两样东西：一个方形小标，一句当前状况。
    // 一句里「剩」和数字分开写：说明字小、数字大，扫一眼先看见数。
    var left = Math.max(0, st.mineCount - flagCount(st));
    var over = st.state === "win" || st.state === "lose";
    var nodes = [
        { rect: [0, 2, 18, 18], r: 6, fill: "$track" },
        { text: "扫", at: [9, 15.4], size: 10, weight: 800, align: "center", fill: "#C9664C" }
    ];
    if (over) {
        nodes.push({ text: st.state === "win" ? "完成" : "踩雷", at: [25, 15.8],
            size: 11, weight: 700, max_width: 48,
            fill: st.state === "win" ? "#3FA06B" : "#E05A3E" });
    } else {
        nodes.push({ text: "剩", at: [24, 14.8], size: 9.5, weight: 600, fill: "$muted" });
        nodes.push({ text: String(left), at: [35, 16.6], size: 13, weight: 800, fill: "$text" });
    }
    // 宽度按内容给：「剩 10」短，「踩雷」两个字长，别让字顶到边
    return { canvas: { width: over ? 66 : 58, nodes: nodes } };
}

// ---------------------------------------------------------------- 入口

function refresh(input) {
    var settings = input.settings || {};
    var st = load(input);
    var id = input.action && input.action.id ? String(input.action.id) : "";
    if (id) apply(st, id);

    // 配色跟着存档走（见 load 里那段），默认跟随皮肤。
    // 要放在 apply 之后：点了胶囊才切得动，同一帧就得是新配色。
    C = PALETTES[st.look] || PALETTES.skin;

    // 难度刚换过：最好成绩得从存档里按新难度重取一遍，不然会显示上一档的
    if (id === "level") st.best = Math.max(0, toInt((input.storage || {})[st.bestKey], 0));

    var summary;
    if (st.state === "win") {
        summary = levelName(st.level) + " · 完成 " + clock(st.t1 - st.t0) + "，点格子换一局";
    } else if (st.state === "lose") {
        summary = levelName(st.level) + " · 踩雷了，点格子重开";
    } else if (st.state === "idle") {
        summary = levelName(st.level) + " · " + st.mineCount + " 个雷";
    } else {
        summary = levelName(st.level) + " · 剩 " + st.mineCount + " 雷";
    }

    var nowMs = st.now;
    var out = {
        status: { state: "idle", label: "扫雷", summary: summary },
        canvas: toCanvas(st),
        storage: {
            level: st.level,
            look: st.look,
            seed: st.seed,
            round: st.round,
            open: encodeBits(st.open),
            flags: encodeBits(st.flags),
            first: st.first === undefined ? -1 : st.first,
            boom: st.boom,
            state: st.state,
            mode: st.mode,
            t0: st.t0,
            t1: st.t1,
            bestEasy: st.level === "easy" ? st.best : toInt((input.storage || {}).bestEasy, 0),
            bestNormal: st.level === "normal" ? st.best : toInt((input.storage || {}).bestNormal, 0),
            bestHard: st.level === "hard" ? st.best : toInt((input.storage || {}).bestHard, 0)
        },
        next_refresh_at: Math.floor(nowMs / 1000) + 60
    };
    // 常驻小签一直给，开不开由宿主「岛上常驻」那个开关管——插件不该自己再造一个同名设置，
    // 那个 key 是宿主留着自己用的，撞上了会变成一个点不动的开关。
    out.pinned = pinnedOf(st);
    return out;
}

function action(input) {
    return refresh(input);
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        refresh: refresh, action: action, load: load, apply: apply,
        toCanvas: toCanvas, placeMines: placeMines, neighbors: neighbors,
        noGuessSolvable: noGuessSolvable
    };
}
