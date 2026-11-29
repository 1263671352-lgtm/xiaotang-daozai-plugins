fn material(input: MaterialIn) -> vec4<f32> {
    let panel_opacity = smoothstep(0.02, 0.55, frame.shape.y);
    let edge_coverage = 1.0 - smoothstep(0.0, 1.0, body_sdf_exact(input.px));
    let alpha = panel_opacity * edge_coverage;

    // Match the host's light or dark foreground palette for readable controls.
    let dark = vec3<f32>(24.0, 27.0, 33.0) / 255.0;
    let light = vec3<f32>(248.0, 248.0, 250.0) / 255.0;
    let color = select(dark, light, frame.motion.y > 0.5);
    return vec4<f32>(color * alpha, alpha);
}
