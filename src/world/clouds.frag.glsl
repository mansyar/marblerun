uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 horizon;
uniform vec3 cloudLit;
uniform vec3 cloudShade;
uniform vec3 deep;
uniform float uDerivDist;
uniform float uDetail;

varying vec3 vWorld;

// Smooth analytic fbm (layered rotated sines): no lattice hashing, so it stays seamless and
// holds up in fragment precision across a kilometres-wide plane.
float octave(vec2 q, float f, float fi) {
    float a = sin(q.x * f + 1.7 * sin(q.y * f * 0.7 + fi * 1.3));
    float b = sin(q.y * f * 1.13 + 1.3 * sin(q.x * f * 0.61 + fi * 0.7));
    return 0.5 + 0.5 * a * b;
}

float field(vec2 p) {
    float v = 0.0;
    // Precomputed rotation matrices for ang = 0.6, 1.65, 2.70, 3.75 (avoids per-pixel sin/cos).
    v += 0.5000 * octave(vec2(p.x *  0.8253 - p.y *  0.5646, p.x *  0.5646 + p.y *  0.8253), 0.0500, 0.0);
    v += 0.2500 * octave(vec2(p.x * -0.0791 - p.y *  0.9969, p.x *  0.9969 + p.y * -0.0791), 0.1035, 1.0);
    v += 0.1250 * octave(vec2(p.x * -0.9041 - p.y *  0.4274, p.x *  0.4274 + p.y * -0.9041), 0.2142, 2.0);
    if (uDetail > 0.5) {
        v += 0.0625 * octave(vec2(p.x * -0.8206 - p.y * -0.5716, p.x * -0.5716 + p.y * -0.8206), 0.4435, 3.0);
        return v * 1.0667;
    }
    return v * 1.1429;
}

void main() {
    vec2 p = vWorld.xz;
    float d = length(p - vec2(14.0, -5.0));

    // Skip expensive fbm completely beyond the horizon haze cutoff.
    if (d >= 430.0) {
        gl_FragColor = vec4(horizon, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
    }

    float h = field(p);
    float lit = 0.6;
    if (d < uDerivDist) {
        // Directional derivative toward the sun gives soft fake lighting on nearby cloud tops.
        vec2 sun = normalize(sunDir.xz) * 14.0;
        float hSun = field(p + sun);
        lit = clamp((h - hSun) * 4.0 + 0.6, 0.0, 1.0);
    }

    vec3 shadeCol = mix(deep, cloudShade, smoothstep(0.2, 0.5, h));
    float cover = smoothstep(0.34, 0.62, h);
    vec3 col = mix(shadeCol, cloudLit, cover * (0.5 + 0.5 * lit));
    // Mood-tinted sun-kissed rims on the tallest puffs.
    col += sunColor * smoothstep(0.58, 0.8, h) * lit * 0.32;
    // Blue gaps between cloud banks.
    col = mix(mix(deep, cloudShade, 0.3), col, 0.25 + 0.75 * smoothstep(0.26, 0.42, h));

    // Melt into the horizon haze with distance from the course centre.
    float haze = smoothstep(60.0, 430.0, d);
    col = mix(col, horizon, haze);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}
