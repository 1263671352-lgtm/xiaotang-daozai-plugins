// 方块三界 · 岛仔外观材质（岛仔 GPU 材质接口 api: 1）
// 灵感来自 Minecraft 的整岛换装材质：主世界（草皮+泥土）、下界（下界岩+熔岩）、末地（虚空+末地石）。
// 吉祥物（苦力怕 / 猪灵头颅 / 末影龙）为本插件原创的 8×8 像素绘制，沿岛的下缘散步、发呆；
// 停下来时游标靠近，牠会转向你并冒出爱心；末影龙会在空域内飞行。纯外观材质包：
// 着色器本身只使用岛身几何与设置，不读取屏幕像素。本插件与 Mojang Studios / Microsoft
// 无关联、未经其认可，非官方产品（详见 README 与 Minecraft 官方使用指南）。
//
// 设置（param 按清单 settings 顺序）：
//   param(0u) 世界风格 1–3（主世界 / 下界 / 末地）
//   param(1u) 吉祥物像素大小 1–3
//   param(2u) 散步速度 0.2–3
//   param(3u) 互动距离 30–200 px
//
// 改编来源（均 MIT 许可，包内 LICENSE 已保留原版权与许可声明）：
//   控件几何读法改编自 @cayww「液态玻璃」官方样例 pick_control
//   https://github.com/Renly1994/xiaotang-daozai-plugins/blob/main/plugins/cayww.liquid-glass/material.wgsl
//   散步状态机与爱心互动改编自 @黃丞唯「島仔小柴」官方样例 dog_state
//   https://github.com/Renly1994/xiaotang-daozai-plugins/blob/main/plugins/vitohuang.shiba-pet/material.wgsl

// —— 主题调色 ——
const C_SKY : vec3<f32> = vec3<f32>(0.471, 0.655, 1.0);
const C_CLOUD : vec3<f32> = vec3<f32>(1.0, 1.0, 1.0);
const C_GRASS : vec3<f32> = vec3<f32>(0.369, 0.651, 0.227);
const C_GRASS_L : vec3<f32> = vec3<f32>(0.486, 0.741, 0.275);
const C_GRASS_D : vec3<f32> = vec3<f32>(0.298, 0.561, 0.192);
const C_DIRT_DD : vec3<f32> = vec3<f32>(0.310, 0.196, 0.133);
const C_DIRT_D : vec3<f32> = vec3<f32>(0.349, 0.239, 0.161);
const C_DIRT : vec3<f32> = vec3<f32>(0.475, 0.333, 0.227);
const C_DIRT_L : vec3<f32> = vec3<f32>(0.525, 0.376, 0.263);
const C_DIRT_H : vec3<f32> = vec3<f32>(0.608, 0.463, 0.325);
const C_STONE_GRAY : vec3<f32> = vec3<f32>(0.541, 0.541, 0.541);
const C_STONE_BLUE : vec3<f32> = vec3<f32>(0.431, 0.522, 0.596);
const C_NETHER_SKY : vec3<f32> = vec3<f32>(0.118, 0.043, 0.043);
const C_NETHERRACK_DD : vec3<f32> = vec3<f32>(0.329, 0.125, 0.098);
const C_NETHERRACK_D : vec3<f32> = vec3<f32>(0.431, 0.157, 0.145);
const C_NETHERRACK : vec3<f32> = vec3<f32>(0.494, 0.227, 0.200);
const C_NETHERRACK_L : vec3<f32> = vec3<f32>(0.557, 0.290, 0.259);
const C_NETHERRACK_H : vec3<f32> = vec3<f32>(0.627, 0.353, 0.322);
const C_LAVA : vec3<f32> = vec3<f32>(1.0, 0.549, 0.102);
const C_LAVA_HOT : vec3<f32> = vec3<f32>(1.0, 0.761, 0.302);
const C_LAVA_BRIGHT : vec3<f32> = vec3<f32>(1.0, 0.878, 0.400);
const C_LAVA_DARK : vec3<f32> = vec3<f32>(0.702, 0.267, 0.094);
const C_VOID : vec3<f32> = vec3<f32>(0.082, 0.063, 0.153);
const C_VOID_L : vec3<f32> = vec3<f32>(0.110, 0.086, 0.200);
const C_ENDSTONE_DD : vec3<f32> = vec3<f32>(0.612, 0.580, 0.408);
const C_ENDSTONE_D : vec3<f32> = vec3<f32>(0.675, 0.643, 0.459);
const C_ENDSTONE : vec3<f32> = vec3<f32>(0.788, 0.757, 0.576);
const C_ENDSTONE_L : vec3<f32> = vec3<f32>(0.910, 0.918, 0.698);
const C_ENDSTONE_H : vec3<f32> = vec3<f32>(0.961, 0.969, 0.808);
const C_PURPLE : vec3<f32> = vec3<f32>(0.541, 0.310, 0.784);
const C_CREEPER : vec3<f32> = vec3<f32>(0.373, 0.725, 0.251);
const C_CREEPER_DARK : vec3<f32> = vec3<f32>(0.110, 0.180, 0.078);
const C_CREEPER_L : vec3<f32> = vec3<f32>(0.486, 0.741, 0.275);
const C_PIGLIN : vec3<f32> = vec3<f32>(0.914, 0.663, 0.537);
const C_PIGLIN_DARK : vec3<f32> = vec3<f32>(0.353, 0.208, 0.173);
const C_PIGLIN_SNOUT : vec3<f32> = vec3<f32>(0.949, 0.851, 0.702);
const C_DRAGON : vec3<f32> = vec3<f32>(0.106, 0.090, 0.149);
const C_DRAGON_GRAY : vec3<f32> = vec3<f32>(0.243, 0.220, 0.322);
const C_DRAGON_EYE : vec3<f32> = vec3<f32>(0.706, 0.294, 0.882);
const C_HEART : vec3<f32> = vec3<f32>(1.0, 0.42, 0.55);

// 吉祥物像素位图：每行 16 像素 × 2 bit（0 透明、1 主色、2 细节、3 强调），最左在最低位。
// 苦力怕头颅 8×8（0–7）/ 猪灵头颅 16×16（8–23）/ 末影龙头颅 8×8（24–31），共 32 行。
const PET : array<u32, 32> = array<u32, 32>(
    // 苦力怕头颅 8×8
    0x5555u, 0x6969u, 0x6969u, 0x5695u,
    0x5AA5u, 0x5AA5u, 0x5965u, 0x5965u,
    // 猪灵头颅 16×16
    0xA555555Au, 0xA555555Au, 0x69555569u,
    0x69555569u, 0x56555595u, 0x56955695u,
    0x56955695u, 0x55555555u, 0x55FFFF55u,
    0x55E96B55u, 0x55E96B55u, 0x55FFFF55u,
    0x55755D55u, 0x55D55755u, 0x95555555u,
    0xAA9555AAu,
    // 末影龙头颅 8×8
    0x6559u, 0xA55Au, 0x5555u, 0x755Du,
    0x5555u, 0x6AA9u, 0x5555u, 0x5AA5u
);

fn hash11(n : f32) -> f32 {
    return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

// 世界风格：1 主世界 / 2 下界 / 3 末地
fn style() -> u32 {
    return u32(clamp(round(param(0u)), 1.0, 3.0));
}

// 吉祥物调色：texel 1 主色 / 2 细节 / 3 强调
fn pet_color(t : u32, texel : u32) -> vec3<f32> {
    if (t == 1u) {
        if (texel == 2u) { return C_CREEPER_DARK; }
        if (texel == 3u) { return C_CREEPER_L; }
        return C_CREEPER;
    } else if (t == 2u) {
        if (texel == 2u) { return C_PIGLIN_DARK; }
        if (texel == 3u) { return C_PIGLIN_SNOUT; }
        return C_PIGLIN;
    }
    if (texel == 2u) { return C_DRAGON_GRAY; }
    if (texel == 3u) { return C_DRAGON_EYE; }
    return C_DRAGON;
}

// 控件（宿主按面积从大到小提供，小的盖在大的上面）画成略亮的圆角块。
// 控件几何的读法改编自 @cayww「液态玻璃」官方样例 pick_control（MIT 许可）。
fn draw_controls(p : vec2<f32>, base : vec3<f32>, fill : vec3<f32>) -> vec3<f32> {
    var col = base;
    let count = min(frame.count.x, 16u);
    for (var index = 0u; index < count; index = index + 1u) {
        let ctrl = frame.ctl_shape[index];
        if (ctrl.y < 0.5) { continue; }
        let rect = frame.ctl_rect[index];
        let spring = frame.ctl_spring[index];
        let half_size = max(rect.zw * (0.5 * spring.z) - vec2<f32>(0.5), vec2<f32>(1.0));
        let radius = clamp(ctrl.x * spring.z - 0.5, 0.0, min(half_size.x, half_size.y));
        let local = p - rect.xy - rect.zw * 0.5 - spring.xy;
        let dist = rr_sdf(local, half_size, radius);
        let a = 1.0 - smoothstep(-1.0, 1.0, dist);
        col = mix(col, fill, a);
    }
    return col;
}

// 控件底色：石块色，在天空和地面上都读得清
fn control_fill(t : u32) -> vec3<f32> {
    if (t == 1u) { return vec3<f32>(0.850, 0.870, 0.900); }
    if (t == 2u) { return vec3<f32>(0.360, 0.190, 0.170); }
    return vec3<f32>(0.200, 0.170, 0.300);
}

// 地表线（岛身内的高度比例）：主世界 60%、下界 66%、末地 68% 处，地面在下、天空在上
fn ground_top(t : u32) -> f32 {
    let top = frame.body.y;
    let h = frame.body.w;
    if (t == 1u) { return top + h * 0.60; }
    if (t == 2u) { return top + h * 0.66; }
    return top + h * 0.68;
}

// 岩浆池：横向内嵌于岛宽 70%–88%，从地表贯穿到岛底（两侧留下界岩，猪灵不进入）
fn lava_l() -> f32 {
    return frame.body.x + frame.body.z * 0.70;
}

fn lava_r() -> f32 {
    return frame.body.x + frame.body.z * 0.88;
}

// 下界岩贴图（方块马赛克，暗色点斑收敛到 6%）
fn netherrack_texel(n : f32) -> vec3<f32> {
    if (n < 0.06) { return C_NETHERRACK_DD; }
    if (n < 0.40) { return C_NETHERRACK_D; }
    if (n < 0.76) { return C_NETHERRACK; }
    if (n < 0.94) { return C_NETHERRACK_L; }
    return C_NETHERRACK_H;
}

// 泥土贴图（对照原版泥土：棕色马赛克 + 少量灰 / 蓝灰碎石斑）
fn dirt_texel(n : f32) -> vec3<f32> {
    if (n < 0.12) { return C_DIRT_DD; }
    if (n < 0.35) { return C_DIRT_D; }
    if (n < 0.62) { return C_DIRT; }
    if (n < 0.85) { return C_DIRT_L; }
    if (n < 0.95) { return C_DIRT_H; }
    if (n < 0.975) { return C_STONE_GRAY; }
    return C_STONE_BLUE;
}

// 末地石贴图（黄绿马赛克，明暗两端斑点收敛到 6%）
fn endstone_texel(n : f32) -> vec3<f32> {
    if (n < 0.06) { return C_ENDSTONE_DD; }
    if (n < 0.38) { return C_ENDSTONE_D; }
    if (n < 0.68) { return C_ENDSTONE; }
    if (n < 0.94) { return C_ENDSTONE_L; }
    return C_ENDSTONE_H;
}

// 岛身方块质地：锚定岛身原点，随岛移动；每格用 hash 做明暗抖动
fn body_texture(p : vec2<f32>, ppp : f32, t : u32) -> vec3<f32> {
    let local_y = p.y - frame.body.y;
    let h = frame.body.w;
    let s = max(3.0, floor(ppp * 2.0));   // 纹理像素放大：约 3–4 物理像素一格
    let cell = floor((p - frame.body.xy) / s);
    let n = hash11(cell.x * 57.0 + cell.y * 131.0);
    let g = ground_top(t) - frame.body.y;
    var col = C_SKY;
    if (t == 1u) {
        // 主世界：蓝天 + 条状像素云 + 草方块（锯齿草皮）+ 泥土马赛克
        let grass_h = clamp(h * 0.10, 2.5 * ppp, 8.0 * ppp);
        let step = floor(hash11(floor(cell.x) * 17.7) * 3.0);
        let grass_bottom = g + grass_h + step * s;
        if (local_y < g - 1.0) {
            col = mix(C_SKY, vec3<f32>(0.55, 0.72, 1.0), n * 0.25);
            let ccol = floor(cell.x / 6.0);
            let crow = floor(local_y / (5.0 * ppp));
            if (hash11(ccol * 53.0 + crow * 17.0) > 0.94 && local_y > 2.0 * ppp) {
                col = C_CLOUD;
            }
        } else if (local_y < grass_bottom) {
            // 草方块层：顶部受光，向下草色渐深、带深绿斑
            if (local_y < g + 1.5 * ppp) {
                col = C_GRASS_L;
            } else if (n < 0.18) {
                col = C_GRASS_D;
            } else {
                col = mix(C_GRASS, C_GRASS_L, n * 0.5);
            }
        } else {
            // 泥土层（图1：棕马赛克 + 碎石斑）
            col = dirt_texel(n);
        }
    } else if (t == 2u) {
        // 下界：暗红天空 + 下界岩马赛克地面 + 最右侧贯穿到底的岩浆池
        if (local_y < g - 1.0) {
            col = mix(C_NETHER_SKY, vec3<f32>(0.160, 0.060, 0.050), n * 0.3);
        } else if (p.x >= lava_l() && p.x <= lava_r()) {
            // 岩浆块质感：橙底 + 成簇亮黄斑 + 少量暗斑；池缘一圈深色岩边
            let n3 = hash11(cell.x * 7.7 + cell.y * 23.1);
            let n4 = hash11(floor(cell.x / 2.0) * 31.7 + floor(cell.y / 2.0) * 11.3);
            col = C_LAVA;
            if (n4 > 0.60 && n3 > 0.28) { col = C_LAVA_HOT; }
            if (n4 > 0.78 && n3 > 0.50) { col = C_LAVA_BRIGHT; }
            if (n3 < 0.08) { col = C_LAVA_DARK; }
            if (p.x < lava_l() + 2.0 * ppp || p.x > lava_r() - 2.0 * ppp) { col = C_LAVA_DARK; }
        } else {
            col = netherrack_texel(n);
        }
    } else {
        // 末地：稀疏星空 + 台阶状末地石岛（黄绿马赛克贴图）
        let step = floor(hash11(floor(cell.x / 2.0) * 91.7) * 3.0);
        let island_top = g - step * s;
        if (local_y < island_top - 1.0) {
            col = mix(C_VOID, C_VOID_L, n * 0.35);
            let sc = floor((p - frame.body.xy) / (s * 3.0));
            let n2 = hash11(sc.x * 37.7 + sc.y * 91.3);
            if (n2 > 0.985) {
                col = C_ENDSTONE_L;
            } else if (n2 > 0.980) {
                col = C_PURPLE;
            }
        } else {
            if (local_y < island_top + 1.5 * ppp) {
                col = endstone_texel(n * 0.5 + 0.45);
            } else {
                col = endstone_texel(n);
            }
        }
    }
    return col;
}

struct PetState {
    x : f32,
    face : f32,
    bob : f32,
    heart : f32,
};

// 散步状态机：每 5 秒挑一个新目标，前 55% 走过去，剩下发呆；
// 发呆时偶尔回头；游标靠近会转向你并冒爱心（改编自「島仔小柴」dog_state）。
fn pet_state(left : f32, right : f32, foot_y : f32, ppp : f32, s : f32, flying : bool, amp_s : f32) -> PetState {
    let speed = clamp(param(2u), 0.2, 3.0);
    let span = max(right - left, 0.0);
    let t = frame.env.x * speed;

    let seg_len = 5.0;
    let seg = floor(t / seg_len);
    let f = fract(t / seg_len);
    let a = left + span * hash11(seg);
    let b = left + span * hash11(seg + 1.0);
    let walk_x = mix(a, b, smoothstep(0.0, 0.55, f));
    let moving = f < 0.55 && abs(b - a) > 2.0 * ppp;

    var st = PetState(walk_x, select(-1.0, 1.0, b >= a), 0.0, 0.0);
    if (flying) {
        // 末影龙飞行：在允许的空域内缓慢起伏，叠加快速扑翼微颤
        let drift = (0.5 + 0.5 * sin(t * 1.2)) * amp_s;
        let flap = select(0.0, 0.6, sin(t * 8.0) > 0.0);
        st.bob = max(drift + flap, 0.0);
    } else if (moving) {
        st.bob = floor(abs(sin(t * 8.0)) * 1.5);
    } else if (hash11(seg * 7.3 + 1.0) > 0.5) {
        st.face = -st.face;
    }

    let pointer = frame.shape.zw;
    let has_pointer = all(pointer != vec2<f32>(-1.0));
    if (has_pointer && (flying || !moving)) {
        let radius = clamp(param(3u), 30.0, 200.0) * ppp;
        if (length(pointer - vec2<f32>(st.x, foot_y)) < radius) {
            st.face = select(-1.0, 1.0, pointer.x > st.x);
            st.heart = 1.0;
        }
    }
    return st;
}

fn material(i : MaterialIn) -> vec4<f32> {
    let p = i.px;
    let ppp = max(frame.env.z, 1.0);
    let d = body_sdf_exact(p);
    if (d > 1.5) { return vec4<f32>(0.0); }
    let coverage = 1.0 - smoothstep(-1.0, 1.0, d);
    let t = style();
    var col = draw_controls(p, body_texture(p, ppp, t), control_fill(t));

    // 吉祥物：站在各地表线上（草皮 / 下界岩 / 末地石），大小不超过地表以上的空域
    let inset = max(frame.shape.x * 0.35, 3.0 * ppp);
    let foot_y = ground_top(t);
    let g_local = foot_y - frame.body.y;
    let pet_cells = select(select(8u, 16u, t == 2u), 8u, t == 1u);
    // 猪灵 16 行细节头颅的格子减半，使三只头颅在屏上的实际大小一致
    let cell_scale = select(1.0, 0.5, t == 2u);
    let s = max(1.0, floor(min(clamp(param(1u), 1.0, 3.0) * ppp * 1.5 * cell_scale, g_local / f32(pet_cells))));
    let pet_w = f32(pet_cells) * s;
    let pet_h = f32(pet_cells) * s;

    let pad = max(frame.shape.x * 0.8, 4.0 * ppp) + pet_w * 0.5;
    let center_x = frame.body.x + frame.body.z * 0.5;
    var left = frame.body.x + pad;
    var right = frame.body.x + frame.body.z - pad;
    if (t == 2u) {
        // 猪灵不涉足岩浆：散步右界收到岩浆池左沿
        right = min(right, lava_l() - pet_w * 0.5 - 2.0);
    }
    if (right < left) {
        left = center_x;
        right = center_x;
    }

    // 末影龙全岛飞行：在地表到岛顶的整个空域内起伏巡游（头顶留 2px 安全边距）
    var amp_s = 0.0;
    if (t == 3u) {
        amp_s = max(0.0, floor((g_local - pet_h - inset - 2.0) / s) - 1.0);
    }
    let pet = pet_state(left, right, foot_y, ppp, s, t == 3u, amp_s);
    let origin = vec2<f32>(floor(pet.x - pet_w * 0.5), floor(foot_y - pet_h - pet.bob * s));
    let q = (p - origin) / s;
    if (q.x >= 0.0 && q.y >= 0.0 && q.x < f32(pet_cells) && q.y < f32(pet_cells)) {
        var px = u32(q.x);
        if (pet.face < 0.0) { px = pet_cells - 1u - px; }
        let off = select(select(24u, 8u, t == 2u), 0u, t == 1u);
        var rows = PET;
        let row = rows[off + u32(q.y)];
        let texel = (row >> (px * 2u)) & 3u;
        if (texel != 0u) { col = pet_color(t, texel); }
    }

    // 爱心（5×5），在头的上方轻轻上下浮动
    if (pet.heart > 0.5) {
        let float_y = floor(sin(frame.env.x * 4.0) * 1.0 + 0.5);
        let h0 = origin + vec2<f32>(pet_w + s, (4.0 + float_y) * s);
        let hq = (p - h0) / s;
        if (hq.x >= 0.0 && hq.y >= 0.0 && hq.x < 5.0 && hq.y < 5.0) {
            var heart_rows = array<u32, 5>(10u, 31u, 31u, 14u, 4u);
            if (((heart_rows[u32(hq.y)] >> u32(hq.x)) & 1u) == 1u) { col = C_HEART; }
        }
    }

    return vec4<f32>(col * coverage, coverage);
}
