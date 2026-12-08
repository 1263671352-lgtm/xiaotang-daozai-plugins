// 島仔小柴 · 像素柴犬桌寵材質（岛仔 GPU 材质接口 api: 1）
// 小柴會沿著島的下緣散步、發呆、坐下；停下來時游標靠近，牠會轉頭看你並冒出愛心。
// 只負責畫面，不攔截任何點擊。島身是純色底，按鈕畫成略亮的圓角塊。

const ISLAND_BASE : vec3<f32> = vec3<f32>(0.035, 0.037, 0.045);
const CONTROL_FILL : vec3<f32> = vec3<f32>(0.115, 0.120, 0.135);
const C_HEART : vec3<f32> = vec3<f32>(1.0, 0.42, 0.55);

const F_IDLE : u32 = 0u;
const F_WALK : u32 = 1u;
const F_RUN : u32 = 2u;
const F_SIT : u32 = 3u;

// 3 種身形（柴犬、柯基、臘腸）× 4 個影格 × 12 列，每列 16 像素，每像素 2 bit（0 透明、1 輪廓、2 橘毛、3 奶油白），最左邊在最低位。
const DOG : array<u32, 144> = array<u32, 144>(
    0x04100000u, 0x19640000u, 0x1aa40150u, 0x69a406a4u, 0x7ea906e4u, 0x3eaa5690u,
    0x7eaaaa90u, 0x7faaaa90u, 0x5feaaa40u, 0x57d55f40u, 0x01d00740u, 0x00500140u,
    0x04100000u, 0x19640000u, 0x1aa40150u, 0x69a406a4u, 0x7ea906e4u, 0x3eaa5690u,
    0x7eaaaa90u, 0x7faaaa90u, 0x5feaaa40u, 0x57d55f40u, 0x074001d0u, 0x05000050u,
    0x04100000u, 0x19640000u, 0x1aa40150u, 0x69a406a4u, 0x7ea906e4u, 0x3faa57d0u,
    0x5faaaa90u, 0x7eaaaaa4u, 0x1feaaa91u, 0x15f55741u, 0x1d400050u, 0x10000000u,
    0x04100000u, 0x19640000u, 0x1aa40000u, 0x69a40000u, 0x7ea90000u, 0xfea90150u,
    0x7eaa46a4u, 0x1faa96e4u, 0x7faaa690u, 0x7faaaa40u, 0x776aaa40u, 0x05555540u,
    0x10100000u, 0x64640000u, 0x69a40000u, 0x6aa40000u, 0x6a640000u, 0x7ea90001u,
    0x5faa5555u, 0x7faaaaa9u, 0x7ffaaaa9u, 0x5fffaaa4u, 0x05f555f4u, 0x01400014u,
    0x10100000u, 0x64640000u, 0x69a40000u, 0x6aa40000u, 0x6a640000u, 0x7ea90001u,
    0x5faa5555u, 0x7faaaaa9u, 0x7ffaaaa9u, 0x5fffaaa4u, 0x05f555f4u, 0x04400011u,
    0x10100000u, 0x64640000u, 0x69a40000u, 0x6aa40000u, 0x6a640000u, 0x7ea90001u,
    0x5faa5555u, 0x7faaaaa9u, 0x7ffaaaa9u, 0x5fffaaa4u, 0x05f555f5u, 0x00400000u,
    0x10100000u, 0x64640000u, 0x69a40000u, 0x6aa40000u, 0x6a640000u, 0x7ea90000u,
    0x7faa4000u, 0x7fea9000u, 0x7feaa450u, 0x7feaa9a4u, 0x75eaaaa4u, 0x15555550u,
    0x00000000u, 0x00000000u, 0x00000000u, 0x05500000u, 0x1aa40000u, 0x6a640000u,
    0x6aa90001u, 0x05f95554u, 0x06faaaa4u, 0x06aaaaa4u, 0x05755750u, 0x00140050u,
    0x00000000u, 0x00000000u, 0x00000000u, 0x05500000u, 0x1aa40000u, 0x6a640000u,
    0x6aa90001u, 0x05f95554u, 0x16faaaa4u, 0x06aaaaa4u, 0x05755750u, 0x00410104u,
    0x00000000u, 0x00000000u, 0x00000000u, 0x05500000u, 0x1aa40000u, 0x6a640000u,
    0x6aa90001u, 0x05f95554u, 0x16faaaa4u, 0x06aaaaa4u, 0x05755750u, 0x00410104u,
    0x00000000u, 0x00000000u, 0x05500000u, 0x1aa40000u, 0x6a640000u, 0x6aa40000u,
    0x5aa90000u, 0x05fa4000u, 0x06fa9000u, 0x06aaa410u, 0x5aaaa940u, 0x55555500u
);

fn hash11(n : f32) -> f32 {
    return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

// 品種：1 柴犬、2 黑柴、3 柯基、4 哈士奇、5 薩摩耶、6 臘腸
fn breed_index() -> u32 {
    return u32(clamp(round(param(3u)), 1.0, 6.0)) - 1u;
}

fn breed_shape(breed : u32) -> u32 {
    if (breed == 2u) { return 1u; }
    if (breed == 5u) { return 2u; }
    return 0u;
}

// 每個品種三個顏色：輪廓、主毛色、淺色毛。
fn breed_color(breed : u32, texel : u32) -> vec3<f32> {
    var pal = array<vec3<f32>, 18>(
        vec3<f32>(0.118, 0.086, 0.071), vec3<f32>(0.839, 0.486, 0.204), vec3<f32>(0.973, 0.910, 0.808),
        vec3<f32>(0.047, 0.039, 0.039), vec3<f32>(0.188, 0.165, 0.157), vec3<f32>(0.910, 0.745, 0.549),
        vec3<f32>(0.118, 0.086, 0.071), vec3<f32>(0.871, 0.541, 0.235), vec3<f32>(0.980, 0.957, 0.910),
        vec3<f32>(0.086, 0.094, 0.118), vec3<f32>(0.439, 0.478, 0.541), vec3<f32>(0.957, 0.965, 0.980),
        vec3<f32>(0.275, 0.275, 0.314), vec3<f32>(0.965, 0.957, 0.933), vec3<f32>(1.0, 1.0, 1.0),
        vec3<f32>(0.102, 0.055, 0.039), vec3<f32>(0.588, 0.282, 0.141), vec3<f32>(0.769, 0.431, 0.235)
    );
    return pal[breed * 3u + texel - 1u];
}

fn dog_texel(shape : u32, frame_index : u32, px : u32, py : u32) -> u32 {
    var rows = DOG;
    let row = rows[shape * 48u + frame_index * 12u + py];
    return (row >> (px * 2u)) & 3u;
}

struct DogState {
    x : f32,
    frame : u32,
    face : f32,
    bob : f32,
    heart : f32,
};

fn dog_state(left : f32, right : f32, foot_y : f32, center_x : f32, ppp : f32) -> DogState {
    let speed = clamp(param(1u), 0.2, 3.0);
    let span = max(right - left, 0.0);
    let t = frame.env.x * speed;

    // 散步：每 5 秒挑一個新目標，前 55% 的時間走過去，剩下的時間發呆或坐下。
    let seg_len = 5.0;
    let seg = floor(t / seg_len);
    let f = fract(t / seg_len);
    let a = left + span * hash11(seg);
    let b = left + span * hash11(seg + 1.0);
    let walk_x = mix(a, b, smoothstep(0.0, 0.55, f));
    let moving = f < 0.55 && abs(b - a) > 2.0 * ppp;

    var state = DogState(walk_x, F_IDLE, select(-1.0, 1.0, b >= a), 0.0, 0.0);
    if (moving) {
        state.frame = select(F_IDLE, F_WALK, fract(t * 3.0) > 0.5);
    } else if (hash11(seg * 7.3 + 1.0) > 0.45) {
        state.frame = F_SIT;
    } else {
        // 發呆時偶爾回頭看
        state.face = select(state.face, -state.face, fract(t * 0.7 + hash11(seg)) > 0.6);
    }

    // 互動：游標靠近時，停著的狗狗會轉頭看你，頭上冒愛心；走路時不理你。
    let pointer = frame.shape.zw;
    let has_pointer = all(pointer != vec2<f32>(-1.0));
    if (has_pointer && !moving) {
        let radius = clamp(param(2u), 30.0, 200.0) * ppp;
        if (length(pointer - vec2<f32>(walk_x, foot_y)) < radius) {
            state.face = select(-1.0, 1.0, pointer.x > walk_x);
            state.heart = 1.0;
        }
    }
    return state;
}

// 島上的按鈕底板（宿主按面積從大到小提供，小的蓋在大的上面）。
// 控件幾何的讀法改編自 @cayww 的岛仔「液态玻璃」官方样例 pick_control（MIT 许可，见 LICENSE）。
fn draw_controls(p : vec2<f32>, base : vec3<f32>) -> vec3<f32> {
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
        col = mix(col, CONTROL_FILL, a);
    }
    return col;
}

fn material(i : MaterialIn) -> vec4<f32> {
    let p = i.px;
    let ppp = max(frame.env.z, 1.0);
    let d = body_sdf_exact(p);
    if (d > 1.5) { return vec4<f32>(0.0); }
    let coverage = 1.0 - smoothstep(-1.0, 1.0, d);
    var col = draw_controls(p, ISLAND_BASE);

    // 像素大小：設定值 × 縮放，但不超過島高度能容納的大小。
    let inset = max(frame.shape.x * 0.35, 3.0 * ppp);
    let room = max(frame.body.w - 2.0 * inset, 12.0);
    let s = max(1.0, floor(min(clamp(param(0u), 1.0, 3.0) * ppp, room / 12.0)));
    let dog_w = 16.0 * s;
    let dog_h = 12.0 * s;

    let pad = max(frame.shape.x * 0.8, 4.0 * ppp) + dog_w * 0.5;
    let center_x = frame.body.x + frame.body.z * 0.5;
    var left = frame.body.x + pad;
    var right = frame.body.x + frame.body.z - pad;
    if (right < left) {
        left = center_x;
        right = center_x;
    }
    let foot_y = frame.body.y + frame.body.w - inset;

    let dog = dog_state(left, right, foot_y, center_x, ppp);
    let origin = vec2<f32>(floor(dog.x - dog_w * 0.5), floor(foot_y - dog_h - dog.bob * s));
    let q = (p - origin) / s;
    if (q.x >= 0.0 && q.y >= 0.0 && q.x < 16.0 && q.y < 12.0) {
        var px = u32(q.x);
        if (dog.face < 0.0) { px = 15u - px; }
        let breed = breed_index();
        let texel = dog_texel(breed_shape(breed), dog.frame, px, u32(q.y));
        if (texel != 0u) { col = breed_color(breed, texel); }
    }

    // 愛心（5×5），在頭的上方輕輕上下浮動。
    if (dog.heart > 0.5) {
        let head_x = select(3.0, 12.0, dog.face > 0.0);
        let float_y = floor(sin(frame.env.x * 4.0) * 1.0 + 0.5);
        let h0 = origin + vec2<f32>((head_x - 2.0) * s, (-6.0 + float_y) * s);
        let hq = (p - h0) / s;
        if (hq.x >= 0.0 && hq.y >= 0.0 && hq.x < 5.0 && hq.y < 5.0) {
            var heart_rows = array<u32, 5>(10u, 31u, 31u, 14u, 4u);
            if (((heart_rows[u32(hq.y)] >> u32(hq.x)) & 1u) == 1u) { col = C_HEART; }
        }
    }

    return vec4<f32>(col * coverage, coverage);
}
