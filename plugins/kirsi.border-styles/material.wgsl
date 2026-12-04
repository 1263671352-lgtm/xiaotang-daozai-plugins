// 多彩描边 kirsi.border-styles v1.2.0
// 只在岛体轮廓附近画光效，中间保持透明，透出当前皮肤（例如悬浮云）。
// param：0 效果 1 配色 2 速度 3 粗细 4 亮度 5 展开淡出 6 流光长度 7 色相 8 饱和度

const TAU: f32 = 6.28318530718;
const HALF_PI: f32 = 1.57079632679;

fn wrap01(x: f32) -> f32 {
    return fract(x + 1.0);
}

fn hue_rgb(h: f32) -> vec3<f32> {
    let x = wrap01(h);
    let r = clamp(abs(x * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    let g = clamp(2.0 - abs(x * 6.0 - 2.0), 0.0, 1.0);
    let b = clamp(2.0 - abs(x * 6.0 - 4.0), 0.0, 1.0);
    return vec3<f32>(r, g, b);
}

fn hsv(h: f32, s: f32, v: f32) -> vec3<f32> {
    return vec3<f32>(v) * mix(vec3<f32>(1.0), hue_rgb(h), clamp(s, 0.0, 1.0));
}

fn ramp4(u: f32, a: vec3<f32>, b: vec3<f32>, c: vec3<f32>, d: vec3<f32>) -> vec3<f32> {
    let x = wrap01(u) * 4.0;
    let f = fract(x);
    let s = f * f * (3.0 - 2.0 * f);
    let i = floor(x);
    if (i < 1.0) {
        return mix(a, b, s);
    } else if (i < 2.0) {
        return mix(b, c, s);
    } else if (i < 3.0) {
        return mix(c, d, s);
    }
    return mix(d, a, s);
}

// 配色 1 幻彩 / 2 极光 / 3 炫彩 / 4 霓虹 / 5 素银 / 6 自定义
fn palette_color(pal: i32, u: f32, hue_deg: f32, sat_c: f32) -> vec3<f32> {
    let t = wrap01(u);
    if (pal == 1) {
        let c0 = vec3<f32>(0.22, 0.50, 0.98);
        let c1 = vec3<f32>(0.62, 0.30, 0.96);
        let c2 = vec3<f32>(0.96, 0.38, 0.70);
        let c3 = vec3<f32>(0.98, 0.58, 0.20);
        return ramp4(t, c0, c1, c2, c3);
    } else if (pal == 2) {
        let c0 = vec3<f32>(0.72, 0.94, 0.86);
        let c1 = vec3<f32>(0.84, 0.78, 0.96);
        let c2 = vec3<f32>(0.97, 0.84, 0.90);
        let c3 = vec3<f32>(0.72, 0.92, 0.96);
        return mix(ramp4(t, c0, c1, c2, c3), vec3<f32>(0.96, 0.95, 0.97), 0.12);
    } else if (pal == 3) {
        return mix(hsv(t + 0.52, 0.92, 1.0), vec3<f32>(1.0), 0.04);
    } else if (pal == 4) {
        let c0 = vec3<f32>(1.00, 0.20, 0.78);
        let c1 = vec3<f32>(0.62, 0.22, 1.00);
        let c2 = vec3<f32>(0.28, 0.42, 1.00);
        let c3 = vec3<f32>(0.12, 0.92, 1.00);
        return ramp4(t, c0, c1, c2, c3);
    } else if (pal == 5) {
        let base = vec3<f32>(0.90, 0.92, 0.96);
        let tint = vec3<f32>(0.82, 0.88, 0.95);
        let hi = vec3<f32>(0.97, 0.98, 1.00);
        let cool = mix(base, tint, 0.5 + 0.5 * sin(t * TAU));
        return mix(cool, hi, 0.35 + 0.25 * cos(t * TAU * 2.0));
    }
    return hsv(hue_deg / 360.0 + 0.035 * sin(t * TAU), clamp(sat_c, 0.0, 1.0), 1.0);
}

fn beam_env(k: f32, len: f32) -> f32 {
    let length = clamp(len, 0.15, 0.6);
    let lead = 0.022;
    let ahead = 1.0 - k;
    if (ahead < lead) {
        return exp(-pow(ahead / max(lead * 0.50, 0.004), 2.0)) * 0.62;
    }
    if (k > length) {
        return 0.0;
    }
    let t = k / length;
    let body = pow(1.0 - t, 1.12) * (1.0 - t * t * 0.22);
    let tail = 1.0 - smoothstep(0.72, 1.0, t);
    return body * tail;
}

fn flare_speed(t: f32, flare: f32, fh: f32) -> f32 {
    let u = max(1.0 - t, 0.0);
    let dx = -2.4 * flare * pow(u, 1.4);
    return sqrt(dx * dx + fh * fh);
}

fn flare_len_to(t_end: f32, flare: f32, fh: f32) -> f32 {
    let te = clamp(t_end, 0.0, 1.0);
    if (te <= 0.0) {
        return 0.0;
    }
    let n = 10.0;
    let dt = te / n;
    var acc = 0.5 * flare_speed(0.0, flare, fh);
    for (var i = 1u; i < 10u; i = i + 1u) {
        acc = acc + flare_speed(dt * f32(i), flare, fh);
    }
    acc = acc + 0.5 * flare_speed(te, flare, fh);
    return acc * dt;
}

fn rr_perimeter(b: vec2<f32>, r: f32) -> f32 {
    let rr = max(r, 0.0001);
    let ix = max(b.x - rr, 0.0);
    let iy = max(b.y - rr, 0.0);
    return 4.0 * (ix + iy) + TAU * rr;
}

fn rr_arclen(p: vec2<f32>, b: vec2<f32>, r: f32) -> f32 {
    let rr = max(r, 0.0001);
    let ix = max(b.x - rr, 0.0);
    let iy = max(b.y - rr, 0.0);
    let q = HALF_PI * rr;
    let ax = abs(p.x);
    let ay = abs(p.y);
    if (ax > ix && ay > iy) {
        let ang = atan2(ay - iy, ax - ix);
        if (p.x >= 0.0 && p.y < 0.0) {
            return ix + (HALF_PI - ang) * rr;
        } else if (p.x >= 0.0 && p.y >= 0.0) {
            return ix + q + 2.0 * iy + ang * rr;
        } else if (p.x < 0.0 && p.y >= 0.0) {
            return 3.0 * ix + 2.0 * q + 2.0 * iy + (HALF_PI - ang) * rr;
        } else {
            return 3.0 * ix + 3.0 * q + 4.0 * iy + ang * rr;
        }
    } else if (ax - ix > ay - iy) {
        if (p.x >= 0.0) {
            let y = clamp(p.y, -iy, iy);
            return ix + q + (y + iy);
        } else {
            let y = clamp(p.y, -iy, iy);
            return 3.0 * ix + 3.0 * q + 2.0 * iy + (iy - y);
        }
    } else {
        if (p.y >= 0.0) {
            let x = clamp(p.x, -ix, ix);
            return ix + 2.0 * q + 2.0 * iy + (ix - x);
        } else {
            let x = clamp(p.x, -ix, ix);
            if (x >= 0.0) {
                return x;
            }
            return 4.0 * ix + 4.0 * q + 4.0 * iy + x;
        }
    }
}

struct NotchGeom {
    r: f32,
    t_join: f32,
    top_half: f32,
    fl_len: f32,
    mid_len: f32,
    q: f32,
    bot: f32,
    perim: f32,
    ix: f32,
    iy: f32,
    fh: f32,
    flare: f32,
    bx: f32,
    by: f32,
}

fn make_notch(b: vec2<f32>, r: f32, flare: f32, fh_in: f32) -> NotchGeom {
    let rr = max(r, 0.0001);
    let fh = max(fh_in, 0.0001);
    let t_join = clamp((2.0 * b.y - rr) / fh, 0.0, 1.0);
    let top_half = b.x + flare;
    let fl_len = flare_len_to(t_join, flare, fh);
    let mid_len = max(0.0, 2.0 * b.y - rr - min(fh, 2.0 * b.y - rr));
    let q = HALF_PI * rr;
    let bot = 2.0 * max(b.x - rr, 0.0);
    let perim = 2.0 * top_half + 2.0 * fl_len + 2.0 * mid_len + 2.0 * q + bot;
    let ix = max(b.x - rr, 0.0);
    let iy = b.y - rr;
    return NotchGeom(rr, t_join, top_half, fl_len, mid_len, q, bot, perim, ix, iy, fh, flare, b.x, b.y);
}

fn notch_arclen(p: vec2<f32>, g: NotchGeom) -> f32 {
    let y_flare_end = -g.by + g.fh * g.t_join;
    if (p.y > g.iy) {
        if (abs(p.x) > g.ix) {
            if (p.x >= 0.0) {
                let ang = clamp(atan2(max(p.y - g.iy, 0.0), max(p.x - g.ix, 0.0)), 0.0, HALF_PI);
                return g.top_half + g.fl_len + g.mid_len + ang * g.r;
            } else {
                let ang = clamp(atan2(max(p.y - g.iy, 0.0), max(-(p.x + g.ix), 0.0)), 0.0, HALF_PI);
                return g.top_half + g.fl_len + g.mid_len + g.q + g.bot + (HALF_PI - ang) * g.r;
            }
        } else {
            let x = clamp(p.x, -g.ix, g.ix);
            return g.top_half + g.fl_len + g.mid_len + g.q + (g.ix - x);
        }
    }
    let t = clamp((p.y + g.by) / g.fh, 0.0, g.t_join);
    let hx = g.bx + g.flare * pow(max(1.0 - t, 0.0), 2.4);
    let d_top = abs(p.y + g.by);
    let d_side = abs(abs(p.x) - hx);
    let in_flare = p.y <= y_flare_end + 0.0001;
    if (in_flare && ((d_top <= d_side && abs(p.x) <= g.top_half + 2.0) || (p.y < -g.by))) {
        let x = clamp(p.x, -g.top_half, g.top_half);
        if (x >= 0.0) {
            return x;
        }
        return g.perim + x;
    }
    if (in_flare && p.y < g.iy) {
        if (p.x >= 0.0) {
            return g.top_half + flare_len_to(t, g.flare, g.fh);
        }
        return g.perim - g.top_half - flare_len_to(t, g.flare, g.fh);
    }
    let y = clamp(p.y, y_flare_end, g.iy);
    if (p.x >= 0.0) {
        return g.top_half + g.fl_len + (y - y_flare_end);
    }
    return g.top_half + g.fl_len + g.mid_len + g.q + g.bot + g.q + (g.iy - y);
}

struct BodyLocal {
    p: vec2<f32>,
    half: vec2<f32>,
    radius: f32,
    is_notch: bool,
    flare: f32,
    fh: f32,
}

fn body_frame(p: vec2<f32>) -> BodyLocal {
    var half_size = frame.body.zw * 0.5;
    var local = p - frame.body.xy - half_size;
    let radius = max(min(frame.shape.x, min(half_size.x, half_size.y)), 0.0);
    let is_notch = frame.notch.z > 0.5;
    if (is_notch) {
        if (frame.count.y == 1u) {
            local = local.yx;
            half_size = half_size.yx;
        } else if (frame.count.y == 2u) {
            local = vec2<f32>(local.y, -local.x);
            half_size = half_size.yx;
        } else if (frame.count.y == 3u) {
            local.y = -local.y;
        }
    }
    let fh = max(min(frame.notch.y, half_size.y), 0.5 * frame.env.z);
    return BodyLocal(local, half_size, radius, is_notch, frame.notch.x, max(fh, 0.0001));
}

fn outline_param(p: vec2<f32>) -> vec2<f32> {
    let b = body_frame(p);
    if (b.is_notch) {
        let g = make_notch(b.half, b.radius, b.flare, b.fh);
        return vec2<f32>(notch_arclen(b.p, g), max(g.perim, 1.0));
    }
    let perim = max(rr_perimeter(b.half, b.radius), 1.0);
    return vec2<f32>(rr_arclen(b.p, b.half, b.radius), perim);
}

fn rim_stroke(d: f32, thickness: f32) -> f32 {
    let outer = 1.0 - smoothstep(0.0, 1.6, d);
    let inner = 1.0 - smoothstep(thickness, thickness + 1.4, -d);
    return clamp(outer * inner, 0.0, 1.0);
}

fn desktop_edge(p: vec2<f32>) -> vec3<f32> {
    // 返回：沿朝向桌面的长边的 0..1 位置、到该边的向内距离、端头淡出。
    let b = frame.body;
    let dock = frame.count.y;
    var pos = 0.5;
    var inward = 0.0;
    var span = 1.0;
    if (dock == 0u) {
        span = max(b.z, 1.0);
        pos = (p.x - b.x) / span;
        inward = (b.y + b.w) - p.y;
    } else if (dock == 3u) {
        span = max(b.z, 1.0);
        pos = (p.x - b.x) / span;
        inward = p.y - b.y;
    } else if (dock == 1u) {
        span = max(b.w, 1.0);
        pos = (p.y - b.y) / span;
        inward = (b.x + b.z) - p.x;
    } else {
        span = max(b.w, 1.0);
        pos = (p.y - b.y) / span;
        inward = p.x - b.x;
    }
    let end = smoothstep(0.0, 0.08, pos) * smoothstep(1.0, 0.92, pos);
    return vec3<f32>(wrap01(pos), inward, end);
}

fn material(input: MaterialIn) -> vec4<f32> {
    let d = body_sdf_exact(input.px);
    if (d > 2.0) {
        return vec4<f32>(0.0);
    }

    let effect = i32(round(clamp(param(0u), 1.0, 7.0)));
    let pal = i32(round(clamp(param(1u), 1.0, 6.0)));
    let speed = clamp(param(2u), 0.2, 3.0);
    let ppp = max(frame.env.z, 0.001);
    let thickness = clamp(param(3u), 0.5, 8.0) * ppp;
    let brightness = clamp(param(4u), 0.0, 1.0);
    let fade_amt = clamp(param(5u), 0.0, 1.0);
    let beam_len = clamp(param(6u), 0.15, 0.6);
    let hue_deg = clamp(param(7u), 0.0, 360.0);
    let sat_c = clamp(param(8u), 0.0, 1.0);
    let expand = clamp(frame.shape.y, 0.0, 1.0);
    let fade = 1.0 - fade_amt * smoothstep(0.08, 0.88, expand);
    let time = frame.env.x * speed;

    var max_depth = thickness + 3.0;
    if (effect == 3) {
        max_depth = max(thickness * 4.2, 11.0) + 4.0;
    } else if (effect == 5) {
        max_depth = max(thickness * 5.0, 10.0) + 4.0;
    } else if (effect == 6) {
        max_depth = max(thickness * 4.5, 11.0) + 4.0;
    } else if (effect == 7) {
        max_depth = 2.2;
    }
    if (d < -max_depth) {
        return vec4<f32>(0.0);
    }

    let outer = 1.0 - smoothstep(0.0, 1.6, d);
    let stroke = rim_stroke(d, thickness);
    var col = vec3<f32>(1.0);
    var alpha = 0.0;

    if (effect == 4) {
        let breathe = 0.60 + 0.40 * (0.5 + 0.5 * sin(time * 2.05));
        let core_w = max(thickness * 0.22, 0.35);
        let core = outer * exp(-(d * d) / (2.0 * core_w * core_w));
        let halo = outer * exp(-max(-d, 0.0) / max(thickness * 1.85, 2.3));
        let neon = palette_color(pal, 0.50 + 0.12 * sin(time * 0.32), hue_deg, sat_c);
        col = mix(neon, vec3<f32>(1.0), clamp(core * 1.15, 0.0, 1.0));
        alpha = clamp(core * 0.96 + halo * 0.48, 0.0, 1.0) * breathe;
    } else if (effect == 5) {
        let edge = desktop_edge(input.px);
        let head = wrap01(edge.x - time / 3.6);
        let beam = beam_env(head, beam_len);
        let band = exp(-max(edge.y, 0.0) / max(thickness * 2.4, 3.6));
        let inside = 1.0 - smoothstep(0.0, 1.6, d);
        col = palette_color(pal, edge.x, hue_deg, sat_c);
        let tip = exp(-pow(head / max(beam_len * 0.20, 0.02), 2.0));
        col = mix(col, mix(col, vec3<f32>(1.0), 0.48), tip * 0.75);
        alpha = clamp(band * inside * beam * edge.z * 0.95, 0.0, 1.0);
    } else if (effect == 7) {
        let pulse = 0.50 + 0.50 * (0.5 + 0.5 * sin(time * 2.05));
        let halo = (1.0 - smoothstep(0.0, 2.0, d)) * (1.0 - smoothstep(-1.15, -0.12, d));
        let sp = outline_param(input.px);
        let along = wrap01(sp.x / sp.y);
        col = palette_color(pal, along + time * 0.03, hue_deg, sat_c);
        alpha = halo * mix(0.38, 0.92, pulse);
    } else {
        let sp = outline_param(input.px);
        let along = wrap01(sp.x / sp.y);

        if (effect == 1) {
            let head = wrap01(along - time / 3.8);
            let beam = beam_env(head, beam_len);
            let glow = outer * exp(-max(-d, 0.0) / max(thickness * 2.15, 3.2)) * beam;
            let soft = rim_stroke(d, thickness * 1.05);
            col = palette_color(pal, along, hue_deg, sat_c);
            let tip = exp(-pow(head / max(beam_len * 0.20, 0.02), 2.0));
            col = mix(col, mix(col, vec3<f32>(1.0), 0.52), tip * 0.82);
            alpha = clamp(soft * beam * 0.96 + glow * 0.42, 0.0, 1.0);
        } else if (effect == 2) {
            col = palette_color(pal, along - time / 10.0, hue_deg, sat_c);
            alpha = stroke * 0.86;
        } else if (effect == 3) {
            let u1 = wrap01(along * 2.0 - time / 7.2);
            let u2 = wrap01(along * 1.45 + time / 11.5);
            let w1 = pow(0.5 + 0.5 * cos(u1 * TAU), 1.25);
            let w2 = pow(0.5 + 0.5 * cos(u2 * TAU), 1.25);
            let c1 = palette_color(pal, u1, hue_deg, sat_c);
            let c2 = palette_color(pal, u2 + 0.18, hue_deg, sat_c);
            col = c1 * (0.55 + 0.45 * w1) + c2 * (0.40 + 0.40 * w2);
            let mx = max(col.r, max(col.g, col.b));
            if (mx > 1.0) {
                col = col / mx;
            }
            let bloom1 = outer * exp(-max(-d, 0.0) / max(thickness * 2.4, 3.2));
            let bloom2 = outer * exp(-max(-d, 0.0) / max(thickness * 3.6, 5.2));
            let d3 = body_sdf(input.px);
            let inner_fade = 1.0 - smoothstep(2.0, 8.5, -d3);
            alpha = clamp((bloom1 * (0.32 + 0.52 * w1) + bloom2 * 0.30 * w2) * inner_fade, 0.0, 0.90);
        } else {
            // 6 内脉冲
            let pulse = 0.5 + 0.5 * sin(time * 2.05);
            let depth = mix(thickness * 1.15, thickness * 3.6, pulse);
            let glow = outer * exp(-max(-d, 0.0) / max(depth, 1.0));
            let rim = rim_stroke(d, thickness * 0.75);
            let d3 = body_sdf(input.px);
            let inner_fade = 1.0 - smoothstep(2.0, 9.0, -d3);
            col = palette_color(pal, along + time * 0.025, hue_deg, sat_c);
            alpha = clamp((glow * mix(0.34, 0.82, pulse) + rim * 0.22) * inner_fade, 0.0, 1.0);
        }
    }

    let a = clamp(alpha * fade * brightness, 0.0, 1.0);
    return vec4<f32>(col * a, a);
}
