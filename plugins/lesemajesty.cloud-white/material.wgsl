// 悬浮白云 · 岛仔材质（api: 1）
// 把岛体底色画成白色，叠一层缓慢飘动的云影，再按「透过度」透出模糊后的桌面。
//
// 宿主会在本文件前拼接 prelude，其中已经提供：
//   struct Frame / frame、struct MaterialIn、
//   param(i)、rr_sdf()、notch_sdf()、body_sdf()、body_sdf_exact()、sample_backdrop()
// 所以这里只能写 fn material(i : MaterialIn) -> vec4<f32>，
// 不得声明绑定、@vertex / @fragment，也不得重复声明 prelude 里的名字。
// 输出为预乘 alpha；岛体轮廓（body_sdf_exact）之外必须透明。

fn wc_blob(p : vec2<f32>, c : vec2<f32>, r : f32) -> f32 {
    let d = length(p - c) / max(r, 0.0001);
    return 1.0 - smoothstep(0.0, 1.0, d);
}

// 四团云：取最大值而不是叠加，团与团之间留出亮缝，白底上才有云的层次。
// p 按岛体高度归一化，所以同一套云在药丸和展开面板上都成立。
fn wc_mist(p : vec2<f32>, t : f32) -> f32 {
    var v = wc_blob(p, vec2<f32>(-1.62 + 0.26 * sin(t * 0.21), 0.14 + 0.06 * sin(t * 0.33)), 0.78);
    v = max(v, wc_blob(p, vec2<f32>(-0.40 + 0.22 * sin(t * 0.17 + 1.1), -0.22 + 0.05 * cos(t * 0.25)), 0.62));
    v = max(v, wc_blob(p, vec2<f32>(0.74 + 0.24 * sin(t * 0.23 + 2.4), 0.16 + 0.05 * sin(t * 0.19)), 0.72));
    v = max(v, wc_blob(p, vec2<f32>(1.88 + 0.18 * cos(t * 0.15 + 0.7), -0.14 + 0.04 * cos(t * 0.29)), 0.88));
    return clamp((v - 0.30) / 0.70, 0.0, 1.0);
}

// 跟随光标的一团散光。原型取自悬浮云（src/fluid.rs）的「光标光晕」：
// e = exp(-(dx^2 + dy^2) * 1.5)，横向半径 152 DIP、纵向 100 DIP。
// 白底上白光晕看不出来，这里换成压暗的灰影。
fn wc_glow(px : vec2<f32>, c : vec2<f32>, rx : f32, ry : f32) -> f32 {
    let dx = (px.x - c.x) / max(rx, 1.0);
    let dy = (px.y - c.y) / max(ry, 1.0);
    return exp(-(dx * dx + dy * dy) * 1.5);
}

// 背景模糊：宿主只给「按像素坐标取一次底片」，没有 mip 也没有预模糊，
// 所以这里用黄金角螺旋在圆盘上取 12 个点求加权平均，近似一次高斯模糊。
// 半径小于 1 物理像素时只取一次，等于不模糊（背景模糊拉到 0 就没有额外开销）。
fn wc_blur(px : vec2<f32>, radius : f32) -> vec3<f32> {
    if (radius < 1.0) {
        return sample_backdrop(px);
    }
    var sum = sample_backdrop(px) * 3.0;
    var wsum = 3.0;
    for (var k = 0u; k < 12u; k = k + 1u) {
        let fk = f32(k) + 0.5;
        // 半径按 sqrt 分布，圆盘内均匀取点；权重向中心倾斜，接近高斯核
        let rr = sqrt(fk / 12.0) * radius;
        let ang = fk * 2.39996323;
        let offset = vec2<f32>(cos(ang), sin(ang)) * rr;
        let rel = rr / radius;
        let w = 1.0 / (1.0 + 2.2 * rel * rel);
        sum = sum + sample_backdrop(px + offset) * w;
        wsum = wsum + w;
    }
    return sum / wsum;
}

fn material(i : MaterialIn) -> vec4<f32> {
    let d = body_sdf_exact(i.px);
    let cover = 1.0 - smoothstep(-1.4, 0.9, d);
    if (cover <= 0.003) {
        return vec4<f32>(0.0, 0.0, 0.0, 0.0);
    }

    let size = max(frame.body.zw, vec2<f32>(1.0, 1.0));
    let center = frame.body.xy + size * 0.5;
    let p = (i.px - center) / max(size.y, 1.0);
    let t = frame.env.x;
    let ppp = max(frame.env.z, 0.5);

    let white_p = clamp(param(0u) / 100.0, 0.0, 1.0);
    let shade_p = clamp(param(1u) / 100.0, 0.0, 1.0);
    let mist_p = clamp(param(2u) / 100.0, 0.0, 1.0);
    let cool_p = clamp(param(3u) / 100.0, 0.0, 1.0);
    let cursor_p = clamp(param(4u) / 100.0, 0.0, 1.0);
    // 背景模糊按逻辑像素给值，乘 ppp 换成着色器里的物理像素
    let blur_px = clamp(param(5u), 0.0, 40.0) * ppp;
    let trans_p = clamp(param(6u) / 100.0, 0.0, 1.0);

    let mist = wc_mist(p, t) * mist_p;
    let down = clamp(0.5 - p.y, 0.0, 1.0);
    let edge = 1.0 - smoothstep(-12.0, -2.0, d);

    // 白纱底：白度把 0.975 抬到纯白
    var veil = vec3<f32>(mix(0.975, 1.0, white_p));

    // 冷暖：偏低偏暖（奶白），偏高偏冷（霜白）
    let warm_tint = vec3<f32>(1.0, 0.994, 0.978);
    let cool_tint = vec3<f32>(0.976, 0.986, 1.0);
    veil = veil * mix(warm_tint, cool_tint, cool_p);

    // 云影：云团处极轻地压暗，上半浅、下半沉，形成体积
    let amount = shade_p * (0.02 + 0.095 * mist) * (0.55 + 0.45 * down);
    veil = veil - vec3<f32>(amount, amount * 1.02, amount * 1.06);

    // 边缘轻微收暗，纯白壁纸上也能看出轮廓
    veil = veil - vec3<f32>(0.03) * edge * (0.4 + 0.6 * shade_p);

    // 只取桌面的一点色偏（去掉亮度分量），白纱不死板、也不会被压灰
    let amb = sample_backdrop(i.px);
    let amb_lum = dot(amb, vec3<f32>(0.2126, 0.7152, 0.0722));
    veil = veil + (amb - vec3<f32>(amb_lum)) * 0.12;

    veil = clamp(veil, vec3<f32>(0.8, 0.8, 0.8), vec3<f32>(1.0, 1.0, 1.0));

    // 透过度：0 是实心白纱，100 是完全透出模糊桌面。
    // 模糊只在真的需要透出时才采样，透过度为 0 时不多花一次纹理读取。
    var color = veil;
    if (trans_p > 0.002) {
        let behind = wc_blur(i.px, blur_px);
        color = mix(veil, behind, trans_p);
    }

    // 跟随鼠标的灰影：半径按岛体大小收（药丸上是窄窄一团，展开面板上铺开），
    // 中心比光标略低一点，看起来像光标压出来的影子。shape.z < 0 是「鼠标不在岛上」。
    // 再按光标在岛体内的深度淡入淡出：光标滑到轮廓边缘时强度已经归零，
    // 所以移出岛的瞬间不会突然消失（着色器无状态，做不到宿主那种时间插值）。
    // 这一层放在混合之后，玻璃状态下也还留得住压影。
    let hover_at = vec2<f32>(frame.shape.z, frame.shape.w);
    let glow_rx = clamp(size.x * 0.30, 46.0 * ppp, 120.0 * ppp);
    let glow_ry = clamp(size.y * 0.45, 22.0 * ppp, 78.0 * ppp);
    var halo = 0.0;
    if (hover_at.x >= 0.0 && hover_at.y >= 0.0) {
        let depth = -body_sdf_exact(hover_at);
        halo = wc_glow(i.px, hover_at + vec2<f32>(0.0, glow_ry * 0.18), glow_rx, glow_ry)
            * smoothstep(0.0, 10.0 * ppp, depth);
    }
    let drop = 0.17 * cursor_p * halo;
    color = color - vec3<f32>(drop * 0.98, drop, drop * 1.06);

    color = clamp(color, vec3<f32>(0.0, 0.0, 0.0), vec3<f32>(1.0, 1.0, 1.0));
    return vec4<f32>(color * cover, cover);
}
