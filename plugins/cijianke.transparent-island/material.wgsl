fn material(input: MaterialIn) -> vec4<f32> {
    let cover_opacity = 1.0 - smoothstep(0.02, 0.35, frame.shape.y);
    let edge_coverage = 1.0 - smoothstep(0.0, 1.0, body_sdf_exact(input.px));
    let alpha = cover_opacity * edge_coverage;
    let backdrop_color = sample_backdrop(input.px);
    return vec4<f32>(backdrop_color * alpha, alpha);
}
