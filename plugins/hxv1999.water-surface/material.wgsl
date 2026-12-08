// 涟漪水面 · 岛仔 GPU 材质 v1
// 高度场行进波（方向可调）→ 解析梯度做法线 → 水体吸收 / 焦散 / 菲涅尔 / 镜面高光 / 水下折射。
// 与「液态玻璃」类实现的取样/圆角法线写法无关，全部为独立实现。
// 只依赖宿主 prelude：frame / param / rr_sdf / body_sdf / body_sdf_exact / sample_backdrop。

const WS_SKY : vec3<f32> = vec3<f32>(0.56, 0.70, 0.86);
const WS_VIEW : vec3<f32> = vec3<f32>(0.0, 0.0, 1.0);
const WS_PI : f32 = 3.14159265;
const WS_SHALLOW : vec3<f32> = vec3<f32>(0.16, 0.52, 0.66);
const WS_DEEP : vec3<f32> = vec3<f32>(0.04, 0.26, 0.44);

// 指针涟漪：两种形态，由设置「涟漪形态」切换（param(14)：0 = 同心圆，1 = 混合，2 = 双螺旋）。
// 同心圆：最像"石子落水"，但径线对称，鼠标平移时整片环硬移，快移时会读成"跳"。
// 双螺旋：没有径向对称，同样的平移被眼睛读成打转/涌动，位移感小得多。
// 两者都用高斯衰减，振幅平滑趋于 0 → 外圈逐渐消散，没有可见的圆形边界。
// 「涟漪范围」控制半径。
const WS_RIP_K : f32 = 0.165;   // 同心圆主环密度（环距约 38px）
const WS_RIP_S : f32 = 4.2;     // 同心圆主环流速
const WS_RIP_K2 : f32 = 0.284;  // 同心圆细环密度
const WS_RIP_S2 : f32 = 2.8;    // 同心圆细环流速
const WS_RIP_SK : f32 = 0.215;  // 螺旋径向密度（臂间距约 29px）
const WS_RIP_SS : f32 = 5.4;    // 螺旋相位速度
const WS_RIP_SK2 : f32 = 0.330; // 螺旋细纹密度
const WS_RIP_SS2 : f32 = 2.6;   // 螺旋细纹速度
const WS_RIP_SINK : f32 = 0.26; // 指针正下方的下陷量
// 环境细波：固定在水面上（世界锚定），给眼睛一个"世界没动"的参考系。
const WS_AMB_K : f32 = 0.052;   // 环境波密度（环距约 121px）
const WS_AMB_S : f32 = 1.5;     // 环境波速度
const WS_AMB_W : f32 = 0.17;    // 环境波权重

// 高斯权重：避免 pow(负数, 2.0) 在 WGSL 中未定义。
fn ws_gauss(x : f32) -> f32 {
    return exp(-x * x);
}

// 涟漪高度（未乘 amp）：同心圆与双螺旋按 style 插值 × 高斯衰减 + 环境细波 + 指针下陷。
// style: 0 = 同心圆，1 = 双螺旋（中间值也可以，会得到两者的混合）。
fn ws_ripple(p : vec2<f32>, cursor : vec2<f32>, size : vec2<f32>, t : f32, smt : f32, style : f32) -> f32 {
    let s = clamp(smt, 0.0, 1.0);
    let w = clamp(style, 0.0, 1.0);
    let r = mix(33.0, 68.0, s);               // 作用半径（px）
    let v = (p - cursor) * size;              // 指针指向当前点的向量（px）
    let d = length(v);
    let ang = atan2(v.y, v.x);
    let fade = ws_gauss(d / r);               // 平滑消散

    // 同心圆：两层，第二层圆心略偏，打散绝对对称的靶心感。
    let d2 = length(v + vec2<f32>(6.0, -4.5));
    let ring = sin(d * WS_RIP_K - t * WS_RIP_S) * 0.72
             + sin(d2 * WS_RIP_K2 - t * WS_RIP_S2 + 1.9) * 0.28;

    // 双螺旋：臂数取 2，atan2 在 ±π 跳 2π 时 sin 仍连续，无接缝；细纹取 3 臂与之互质。
    let spiral = sin(d * WS_RIP_SK + 2.0 * ang - t * WS_RIP_SS) * 0.74
               + sin(d * WS_RIP_SK2 + 3.0 * ang + t * WS_RIP_SS2 + 1.9) * 0.26;

    // 环境细波：以岛心为极点，钉在水面上不动。
    let dc = length((p - vec2<f32>(0.5)) * size);
    let amb = sin(dc * WS_AMB_K - t * WS_AMB_S) * WS_AMB_W;

    let sink = WS_RIP_SINK * ws_gauss(d / (r * 0.5));
    return mix(ring, spiral, w) * fade - sink * fade + amb;
}

// 基础高度场（未乘 amp）：四组方向行进波 + 交叉涌动。不含涟漪。
fn ws_base(p : vec2<f32>, t : f32, angle : f32) -> f32 {
    let c = cos(angle);
    let s = sin(angle);
    let q = vec2<f32>(p.x * c + p.y * s, -p.x * s + p.y * c);
    var h = 0.0;
    h += 0.46 * sin(dot(q, vec2<f32>(1.00,  0.00)) * 8.5  + t * 1.30);
    h += 0.30 * sin(dot(q, vec2<f32>(0.90,  0.44)) * 12.0 - t * 1.70 + 0.8);
    h += 0.20 * sin(dot(q, vec2<f32>(0.96, -0.28)) * 17.0 + t * 2.30 + 2.1);
    h += 0.14 * sin((q.x * 6.0 + q.y * 1.8) * cos(t * 0.42) + t * 0.9);
    return h;
}

// 三点色散取样：R/G/B 沿水面法线方向分别偏移，不是十字五点。
fn ws_tap(px : vec2<f32>, along : vec2<f32>, ca : f32) -> vec3<f32> {
    return vec3<f32>(
        sample_backdrop(px + along * ca).r,
        sample_backdrop(px).g,
        sample_backdrop(px - along * ca).b
    );
}

fn material(i : MaterialIn) -> vec4<f32> {
    let d = body_sdf_exact(i.px);
    let fill = 1.0 - smoothstep(-0.7, 0.8, d);
    if (fill <= 0.001) { return vec4<f32>(0.0); }

    let size = max(frame.body.zw, vec2<f32>(1.0));
    let p = (i.px - frame.body.xy) / size;
    let t = frame.env.x * param(0);
    let amp = param(1);
    let cursor = (frame.shape.zw - frame.body.xy) / size;
    let e = 1.5 / min(size.x, size.y);
    let angle = param(7) * WS_PI / 180.0;

    // 涟漪门控：展开态、且指针在岛体上时显示；中心实时跟随鼠标。
    let expand = clamp(frame.shape.y, 0.0, 1.0);
    let has_pointer = all(frame.shape.zw != vec2<f32>(-1.0));
    let ripple_gate = smoothstep(0.40, 0.85, expand) * select(0.0, 1.0, has_pointer);
    let ripple_amt = clamp(param(5), 0.0, 2.0) * ripple_gate;
    // 涟漪范围：0 = 一小圈，1 = 铺得更开。
    let rsmooth = clamp(param(13), 0.0, 1.0);
    // 涟漪形态：0 = 同心圆，1 = 混合，2 = 双螺旋（材质运行时只允许数字设置，故用三档滑杆）。
    let rstyle = clamp(param(14), 0.0, 2.0) * 0.5;
    let rscale = ripple_amt * 0.235;

    // 基准高度：基础波与涟漪各算一次。
    let base0 = ws_base(p, t, angle);
    let rp = ws_ripple(p, cursor, size, t, rsmooth, rstyle);
    let h = (base0 + rscale * rp) * amp;

    // 法线：前向差分。基准点复用 base0 / rp，只在 p+e 两处补算，涟漪 sin 共 3 次。
    let basex = ws_base(p + vec2<f32>(e, 0.0), t, angle);
    let rpx = ws_ripple(p + vec2<f32>(e, 0.0), cursor, size, t, rsmooth, rstyle);
    let basey = ws_base(p + vec2<f32>(0.0, e), t, angle);
    let rpy = ws_ripple(p + vec2<f32>(0.0, e), cursor, size, t, rsmooth, rstyle);
    let hx = ((basex - base0) + rscale * (rpx - rp)) * amp;
    let hy = ((basey - base0) + rscale * (rpy - rp)) * amp;
    let n = normalize(vec3<f32>(-hx / e, -hy / e, 1.0));

    let ndv = clamp(dot(n, WS_VIEW), 0.0, 1.0);
    let f5 = 1.0 - ndv;
    let fres = param(4) * (0.04 + 0.96 * f5 * f5 * f5 * f5 * f5);

    // 水下折射：沿法线方向偏移取样，并做轻微色散。
    let shift = n.xy * param(2);
    var col = ws_tap(i.px + shift, n.xy, param(6));

    // 水体吸收：给折射底色加入蓝绿水色，并保留原底色亮度。
    let luma = dot(col, vec3<f32>(0.299, 0.587, 0.114));
    let water = mix(WS_SHALLOW, WS_DEEP, clamp(p.y, 0.0, 1.0));
    col = mix(col, water * (0.45 + 0.55 * luma), clamp(param(8), 0.0, 1.0));

    // 镜面高光（Blinn-Phong），锐度可调。
    let light = normalize(vec3<f32>(-0.42, -0.60, 0.68));
    let half_v = normalize(light + WS_VIEW);
    let spec = pow(max(dot(n, half_v), 0.0), param(11)) * param(3);
    col += vec3<f32>(0.76, 0.86, 1.0) * spec;

    // 掠射角的冷色天空反射。
    col = mix(col, WS_SKY * (0.55 + 0.45 * dot(col, vec3<f32>(0.299, 0.587, 0.114))), fres * 0.42);

    // 波峰亮脊：高度落在中段时提亮，形成水面涌动的白线（复用 h）。
    let crest = smoothstep(0.18, 0.58, h) * (1.0 - smoothstep(0.58, 0.98, h));
    col += vec3<f32>(0.28, 0.46, 0.64) * crest * param(10) * amp;

    // 焦散水纹：另一组基础波场的零交叉，生成不依赖背景的亮纹（不含涟漪，省计算）。
    let ch = ws_base(p + vec2<f32>(0.17, 0.23), t * 1.13, angle + 1.1) * (amp * 0.8);
    let cc = 1.0 - smoothstep(0.0, 0.32, abs(ch));
    let caustic = cc * cc * clamp(param(12), 0.0, 1.0);
    col += vec3<f32>(0.42, 0.78, 1.0) * caustic * 0.28;

    // 波谷压暗，增加水的体积感。
    col *= 1.0 - 0.10 * (1.0 - smoothstep(-0.9, 0.0, h)) * min(amp, 1.0);

    // 岛体边缘：内圈水深 + 外圈水线（亮线强度可调）。
    let inner = (d + 2.0) / 3.0;
    col *= 1.0 - 0.12 * exp(-inner * inner);
    let outer = (d + 0.5) / 0.9;
    let rim = exp(-outer * outer) * (0.45 + 0.55 * pow(1.0 - ndv, 1.5));
    col = mix(col, vec3<f32>(0.92, 0.97, 1.0), clamp(rim * param(9), 0.0, 1.0));

    // 涟漪亮环：复用基准点的 rp，波峰波谷都成环，避免波谷帧变淡。
    if (ripple_amt > 0.001) {
        col += vec3<f32>(0.42, 0.72, 1.0) * abs(rp) * ripple_amt * 0.22;
    }

    var alpha = fill * 0.95;

    return vec4<f32>(max(col, vec3<f32>(0.0)) * alpha, alpha);
}
